import { supabase } from './supabase';

export function challengeStatusLabel(status) {
  return ({ draft: 'Rascunho', active: 'Ativo', completed: 'Concluído', archived: 'Arquivado' })[status] || status;
}

export function challengeDays(challenge) {
  if (!challenge?.start_date || !challenge?.end_date) return 0;
  const start = new Date(`${challenge.start_date}T12:00:00`);
  const end = new Date(`${challenge.end_date}T12:00:00`);
  return Math.max(1, Math.round((end - start) / 86400000) + 1);
}

export function challengeProgress(total, target) {
  if (!target || Number(target) <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((Number(total || 0) / Number(target)) * 100)));
}

export async function fetchChallenges() {
  const { data, error } = await supabase
    .from('challenges')
    .select('id,title,slug,description,unit,target_total,daily_target,start_date,end_date,status,prize_text,rules,created_at,updated_at,challenge_participants(id,student_id,status,joined_at)')
    .order('start_date', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveChallenge(payload) {
  const clean = {
    title: String(payload.title || '').trim(),
    description: String(payload.description || '').trim() || null,
    unit: String(payload.unit || 'repetições').trim() || 'repetições',
    target_total: Number(payload.targetTotal || 0),
    daily_target: payload.dailyTarget === '' || payload.dailyTarget == null ? null : Number(payload.dailyTarget),
    start_date: payload.startDate,
    end_date: payload.endDate,
    status: payload.status || 'draft',
    prize_text: String(payload.prizeText || '').trim() || null,
    rules: String(payload.rules || '').trim() || null,
  };
  if (!clean.title || !clean.start_date || !clean.end_date || clean.target_total <= 0) {
    throw new Error('Preenche título, datas e objetivo total do desafio.');
  }
  if (payload.id) {
    const { data, error } = await supabase.from('challenges').update(clean).eq('id', payload.id).select().single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await supabase.from('challenges').insert(clean).select().single();
  if (error) throw error;
  return data;
}

export async function setChallengeParticipants(challengeId, studentIds) {
  const selected = [...new Set(studentIds || [])];
  const { data: existing, error: existingError } = await supabase
    .from('challenge_participants')
    .select('id,student_id,status')
    .eq('challenge_id', challengeId);
  if (existingError) throw existingError;

  const byStudent = new Map((existing || []).map(item => [item.student_id, item]));
  const inserts = selected.filter(id => !byStudent.has(id)).map(studentId => ({ challenge_id: challengeId, student_id: studentId, status: 'active' }));
  if (inserts.length) {
    const { error } = await supabase.from('challenge_participants').insert(inserts);
    if (error) throw error;
  }

  for (const studentId of selected) {
    const row = byStudent.get(studentId);
    if (row && row.status !== 'active') {
      const { error } = await supabase.from('challenge_participants').update({ status: 'active' }).eq('id', row.id);
      if (error) throw error;
    }
  }

  const toWithdraw = (existing || []).filter(item => item.status === 'active' && !selected.includes(item.student_id));
  if (toWithdraw.length) {
    const { error } = await supabase
      .from('challenge_participants')
      .update({ status: 'withdrawn' })
      .in('id', toWithdraw.map(item => item.id));
    if (error) throw error;
  }
}

export async function fetchChallengeRecords(participantId) {
  if (!participantId) return [];
  const { data, error } = await supabase
    .from('challenge_records')
    .select('id,participant_id,record_date,value,note,created_at,updated_at')
    .eq('participant_id', participantId)
    .order('record_date', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function saveChallengeRecord(participantId, recordDate, value) {
  const numeric = Number(value);
  if (!participantId || !recordDate || Number.isNaN(numeric) || numeric < 0) throw new Error('Indica um valor válido.');
  const { data, error } = await supabase
    .from('challenge_records')
    .upsert({ participant_id: participantId, record_date: recordDate, value: numeric }, { onConflict: 'participant_id,record_date' })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function joinChallenge(challengeId) {
  const { data, error } = await supabase.rpc('join_challenge', { target_challenge_id: challengeId });
  if (error) throw error;
  return data;
}

export async function canManageChallengeParticipants() {
  const { data, error } = await supabase.rpc('can_manage_challenges_global');
  if (error) return false;
  return Boolean(data);
}

export async function fetchChallengeLeaderboard(challengeId) {
  const { data, error } = await supabase.rpc('challenge_leaderboard', { target_challenge_id: challengeId });
  if (error) throw error;
  return data || [];
}

export async function fetchChallengeParticipantCounts() {
  const { data, error } = await supabase.rpc('challenge_participant_counts');
  if (error) return {};
  return Object.fromEntries((data || []).map(row => [row.challenge_id, Number(row.participants || 0)]));
}

// Separadores da lista da equipa.
export function challengeTab(status) {
  if (status === 'active') return 'active';
  if (status === 'draft') return 'draft';
  return 'done';
}

// Posição no calendário do desafio: antes, durante (dia N de M) ou depois.
export function challengeTimeline(challenge, today) {
  const total = challengeDays(challenge);
  if (!total) return { phase: 'unknown', total: 0, day: 0, percent: 0, label: '' };
  const start = new Date(`${challenge.start_date}T12:00:00Z`);
  const end = new Date(`${challenge.end_date}T12:00:00Z`);
  const now = new Date(`${today}T12:00:00Z`);
  const dayMs = 86400000;
  if (now < start) {
    const n = Math.round((start - now) / dayMs);
    return { phase: 'upcoming', total, day: 0, percent: 0, label: n === 1 ? 'Começa amanhã' : `Começa daqui a ${n} dias` };
  }
  if (now > end) {
    const n = Math.round((now - end) / dayMs);
    const months = Math.floor(n / 30);
    const label = n === 1 ? 'Terminou ontem' : months >= 1 ? `Terminou há ${months} ${months === 1 ? 'mês' : 'meses'}` : `Terminou há ${n} dias`;
    return { phase: 'ended', total, day: total, percent: 100, label };
  }
  const day = Math.round((now - start) / dayMs) + 1;
  const left = total - day;
  return { phase: 'running', total, day, percent: Math.round((day / total) * 100), label: left === 0 ? 'Último dia' : left === 1 ? 'Falta 1 dia' : `Faltam ${left} dias` };
}
