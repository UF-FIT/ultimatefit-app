import { rateLimitMessage, rateLimitSeconds } from './authEmailCooldown';
import { supabase } from './supabase';
import { optimiseStudentAvatar } from './image';

export const trackingTypeOptions = [
  { value: 'personal_training', label: 'Personal Training' },
  { value: 'online_training', label: 'Treino Online' },
  { value: 'home_training', label: 'Treino ao Domicílio' },
  { value: 'group_classes', label: 'Group Training' },
];

export const studentStatusLabels = {
  active: 'Ativo',
  inactive: 'Inativo',
  paused: 'Pausado',
  archived: 'Arquivado',
};

export const sexOptions = [
  { value: 'female', label: 'Feminino' },
  { value: 'male', label: 'Masculino' },
  { value: 'other', label: 'Outro' },
  { value: 'prefer_not_to_say', label: 'Prefere não indicar' },
];

export function formatStudentNumber(value) {
  if (!value) return '—';
  return `UF-${String(value).padStart(5, '0')}`;
}

export function calculateAge(birthDate) {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate}T12:00:00`);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const beforeBirthday = today.getMonth() < birth.getMonth()
    || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function mapBy(items, key) {
  return new Map((items || []).map(item => [item[key], item]));
}

// Student/professional avatar URLs are private signed URLs. Keep them valid long
// enough for normal PWA usage; AppContext also refreshes them when the app resumes.
async function signedUrl(bucket, path, expires = 86400) {
  if (!path) return '';
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expires);
  if (error) return '';
  return data?.signedUrl || '';
}

// Assina vários ficheiros de um bucket num só pedido (em vez de um pedido por foto).
// Devolve Map caminho → URL assinada.
async function signedUrlMap(bucket, paths, expires = 86400) {
  const unique = [...new Set((paths || []).filter(Boolean))];
  if (!unique.length) return new Map();
  try {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(unique, expires);
    if (error) return new Map();
    return new Map((data || []).filter(item => item?.signedUrl && !item.error).map(item => [item.path, item.signedUrl]));
  } catch {
    return new Map();
  }
}

export async function fetchStudents() {
  // Ronda 1 (em paralelo): alunos, pedidos de adesão pendentes e professores visíveis.
  const [studentsResult, pendingResult, trainersResult] = await Promise.all([
    supabase
      .from('student_profiles')
      .select('id,profile_id,student_number,nif,birth_date,sex,occupation,address,emergency_contact_name,emergency_contact_phone,start_date,status,notes,main_goal,goal_weight_kg,postal_code,city,tracking_type,assessment_preference,assessment_preference_note,nutrition_enabled,archived_at,deleted_at,created_at')
      .is('deleted_at', null)
      .order('student_number', { ascending: true }),
    supabase.rpc('pending_join_profile_ids').then(result => result, () => ({ data: null })),
    supabase
      .from('trainer_profiles')
      .select('id,profile_id,professional_title,whatsapp_phone,social_url,is_accepting_students'),
  ]);
  if (studentsResult.error) throw studentsResult.error;
  let studentRows = studentsResult.data;
  if (!studentRows?.length) return [];

  // Contas criadas por código de PT que ainda aguardam aprovação não aparecem na lista
  const pendingJoin = new Set((pendingResult?.data || []).map(row => (typeof row === 'string' ? row : row?.pending_join_profile_ids)));
  if (pendingJoin.size) studentRows = studentRows.filter(row => !pendingJoin.has(row.profile_id));

  const profileIds = studentRows.map(item => item.profile_id);
  const studentIds = studentRows.map(item => item.id);
  const visibleTrainerProfiles = trainersResult.error ? [] : (trainersResult.data || []);
  const trainerUserIds = visibleTrainerProfiles.map(item => item.profile_id);

  // Ronda 2 (em paralelo): perfis dos alunos e dos professores, ligações e convites.
  const [profilesResult, assignmentsResult, invitesResult] = await Promise.all([
    supabase
      .from('profiles')
      .select('id,email,full_name,first_name,last_name,phone,avatar_path,avatar_thumb_path,is_active,deleted_at,created_at')
      .in('id', [...new Set([...profileIds, ...trainerUserIds])]),
    supabase
      .from('trainer_students')
      .select('id,trainer_id,student_id,is_primary,assigned_at')
      .in('student_id', studentIds)
      .is('ended_at', null),
    supabase
      .from('student_invitations')
      .select('id,email,status,student_id,invited_at,accepted_at,last_sent_at')
      .in('student_id', studentIds)
      .order('invited_at', { ascending: false }),
  ]);

  const firstError = profilesResult.error || assignmentsResult.error || invitesResult.error;
  if (firstError) throw firstError;

  const assignments = assignmentsResult.data || [];
  const trainerIds = new Set(assignments.map(item => item.trainer_id));
  const trainerProfiles = visibleTrainerProfiles.filter(item => trainerIds.has(item.id));
  const trainerProfileUserIds = new Set(trainerProfiles.map(item => item.profile_id));
  const allProfiles = profilesResult.data || [];
  const trainerUserProfiles = allProfiles.filter(item => trainerProfileUserIds.has(item.id));
  const studentProfileIdSet = new Set(profileIds);
  const studentProfiles = allProfiles.filter(item => studentProfileIdSet.has(item.id) && !item.deleted_at);

  // Ronda 3 (em paralelo): fotos assinadas em lote, um pedido por bucket.
  const [trainerUrls, studentUrls] = await Promise.all([
    signedUrlMap('professional-avatars', trainerUserProfiles.flatMap(item => [item.avatar_path, item.avatar_thumb_path])),
    signedUrlMap('student-avatars', studentProfiles.flatMap(item => [item.avatar_path, item.avatar_thumb_path])),
  ]);
  const trainerAvatarByProfile = new Map(trainerUserProfiles.map(item => [item.id, {
    photoUrl: trainerUrls.get(item.avatar_path) || '',
    thumbUrl: trainerUrls.get(item.avatar_thumb_path || item.avatar_path) || '',
  }]));

  const profileById = mapBy(studentProfiles, 'id');
  const trainerById = mapBy(trainerProfiles, 'id');
  const trainerUserById = mapBy(trainerUserProfiles, 'id');
  const latestInviteByStudent = new Map();
  for (const invite of invitesResult.data || []) {
    if (!latestInviteByStudent.has(invite.student_id)) latestInviteByStudent.set(invite.student_id, invite);
  }

  const visibleStudentRows = studentRows.filter(row => profileById.has(row.profile_id));
  return visibleStudentRows.map(row => {
    const profile = profileById.get(row.profile_id) || {};
    const studentAssignments = assignments.filter(item => item.student_id === row.id);
    const trainers = studentAssignments.map(assignment => {
      const trainerProfile = trainerById.get(assignment.trainer_id) || {};
      const trainerUser = trainerUserById.get(trainerProfile.profile_id) || {};
      return {
        assignmentId: assignment.id,
        trainerProfileId: assignment.trainer_id,
        profileId: trainerProfile.profile_id,
        name: trainerUser.full_name || 'Professor',
        firstName: trainerUser.first_name || trainerUser.full_name?.split(' ')[0] || '',
        lastName: trainerUser.last_name || trainerUser.full_name?.split(' ').slice(1).join(' ') || '',
        email: trainerUser.email || '',
        whatsappPhone: trainerProfile.whatsapp_phone || '',
        professionalTitle: trainerProfile.professional_title || 'Personal Trainer',
        socialUrl: trainerProfile.social_url || '',
        photoUrl: trainerAvatarByProfile.get(trainerProfile.profile_id)?.photoUrl || '',
        thumbUrl: trainerAvatarByProfile.get(trainerProfile.profile_id)?.thumbUrl || '',
        isPrimary: assignment.is_primary,
        assignedAt: assignment.assigned_at,
      };
    });
    const primaryTrainer = trainers.find(item => item.isPrimary) || trainers[0] || null;
    const photoUrl = studentUrls.get(profile.avatar_path) || '';
    const thumbUrl = studentUrls.get(profile.avatar_thumb_path || profile.avatar_path) || '';

    return {
      id: row.id,
      profileId: row.profile_id,
      userId: row.profile_id,
      studentNumber: row.student_number,
      studentCode: formatStudentNumber(row.student_number),
      name: profile.full_name || profile.email || 'Aluno',
      firstName: profile.first_name || profile.full_name?.split(' ')[0] || '',
      lastName: profile.last_name || profile.full_name?.split(' ').slice(1).join(' ') || '',
      email: profile.email || '',
      phone: profile.phone || '',
      photoUrl,
      thumbUrl,
      avatarPath: profile.avatar_path || '',
      avatarThumbPath: profile.avatar_thumb_path || '',
      birth: row.birth_date,
      age: calculateAge(row.birth_date),
      sex: row.sex,
      nif: row.nif || '',
      occupation: row.occupation || '',
      address: row.address || '',
      postalCode: row.postal_code || '',
      city: row.city || '',
      emergencyContactName: row.emergency_contact_name || '',
      emergencyContactPhone: row.emergency_contact_phone || '',
      startDate: row.start_date,
      status: row.status,
      active: Boolean(profile.is_active && row.status === 'active' && !profile.deleted_at && !row.deleted_at),
      trackingType: row.tracking_type || '',
      assessmentPreference: row.assessment_preference || 'planned',
      nutritionEnabled: row.nutrition_enabled === true,
      assessmentPreferenceNote: row.assessment_preference_note || '',
      notes: row.notes || '',
      mainGoal: row.main_goal || '',
      goalWeightKg: row.goal_weight_kg == null ? null : Number(row.goal_weight_kg),
      archivedAt: row.archived_at,
      deletedAt: row.deleted_at || profile.deleted_at,
      trainerIds: trainers.map(item => item.profileId),
      trainerProfileIds: trainers.map(item => item.trainerProfileId),
      trainers,
      primaryTrainer,
      invitation: latestInviteByStudent.get(row.id) || null,
    };
  });
}

export async function fetchAvailableTrainers() {
  const { data: trainerProfiles, error: trainerError } = await supabase
    .from('trainer_profiles')
    .select('id,profile_id,professional_title,whatsapp_phone,social_url,is_accepting_students');
  if (trainerError) throw trainerError;
  const profileIds = (trainerProfiles || []).map(item => item.profile_id);
  if (!profileIds.length) return [];
  const { data: profiles, error: profileError } = await supabase
    .from('profiles')
    .select('id,full_name,first_name,last_name,email,avatar_path,avatar_thumb_path,role,is_active,deleted_at')
    .in('id', profileIds)
    .in('role', ['owner', 'admin', 'trainer']);
  if (profileError) throw profileError;
  const profileById = mapBy(profiles, 'id');
  const visible = (trainerProfiles || [])
    .map(item => ({ ...item, profile: profileById.get(item.profile_id) }))
    .filter(item => item.profile?.is_active && !item.profile?.deleted_at);
  return Promise.all(visible.map(async item => {
    const [photoUrl, thumbUrl] = await Promise.all([
      signedUrl('professional-avatars', item.profile.avatar_path),
      signedUrl('professional-avatars', item.profile.avatar_thumb_path || item.profile.avatar_path),
    ]);
    return {
      trainerProfileId: item.id,
      profileId: item.profile_id,
      name: item.profile.full_name,
      firstName: item.profile.first_name || item.profile.full_name?.split(' ')[0] || '',
      lastName: item.profile.last_name || item.profile.full_name?.split(' ').slice(1).join(' ') || '',
      email: item.profile.email,
      role: item.profile.role,
      professionalTitle: item.professional_title || 'Personal Trainer',
      whatsappPhone: item.whatsapp_phone || '',
      socialUrl: item.social_url || '',
      photoUrl,
      thumbUrl,
      isAcceptingStudents: item.is_accepting_students,
    };
  }));
}

export async function invokeStudentAction(body) {
  const { data, error } = await supabase.functions.invoke('manage-student', { body });
  if (error) {
    let message = error.message || 'Não foi possível concluir a operação.';
    try {
      const context = await error.context?.json?.();
      if (context?.error) message = context.error;
    } catch {
      // Keep original message.
    }
    const wait = rateLimitSeconds({ message, status: error.context?.status });
    if (wait) {
      const rateError = new Error(rateLimitMessage(wait));
      rateError.retryAfter = wait;
      throw rateError;
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export async function uploadStudentAvatar(studentId, file) {
  if (!file) return null;
  const optimised = await optimiseStudentAvatar(file);
  const avatarPath = `${studentId}/profile.webp`;
  const avatarThumbPath = `${studentId}/thumb.webp`;

  const [profileUpload, thumbUpload] = await Promise.all([
    supabase.storage.from('student-avatars').upload(avatarPath, optimised.profile, {
      contentType: 'image/webp',
      cacheControl: '3600',
      upsert: true,
    }),
    supabase.storage.from('student-avatars').upload(avatarThumbPath, optimised.thumb, {
      contentType: 'image/webp',
      cacheControl: '3600',
      upsert: true,
    }),
  ]);

  const uploadError = profileUpload.error || thumbUpload.error;
  if (uploadError) throw uploadError;

  await invokeStudentAction({ action: 'set_avatar', studentId, avatarPath, avatarThumbPath });
  return { avatarPath, avatarThumbPath };
}

export function buildStudentAccessMessage(student) {
  const firstName = student.name?.split(' ')[0] || 'Olá';
  const installUrl = 'https://app.ultimatefit.pt/instalar';
  return `${firstName}, a tua conta na ULTIMATE FIT APP está preparada.\n\nInstala a app aqui:\n${installUrl}\n\nEmail de acesso: ${student.email}\n\n1. Abre o email enviado pela ULTIMATE FIT e define a tua palavra-passe.\n2. Abre o link acima e segue as instruções para instalar a ULTIMATE FIT no telemóvel.\n3. Depois de instalada, entra com o email acima e a palavra-passe que definiste.\n\nCaso não te recordes da palavra-passe, podes usar “Esqueci-me da palavra-passe” no ecrã de login.\n\nNa app poderás consultar avaliações, evolução, objetivos, plano de treino, plano alimentar, atividades e desafios — tudo com o mesmo acesso.`;
}

export function whatsappUrl(phone, message = '') {
  let clean = String(phone || '').replace(/\D/g, '');
  if (!clean) return '';
  if (clean.length === 9 && clean.startsWith('9')) clean = `351${clean}`;
  return `https://wa.me/${clean}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
}
