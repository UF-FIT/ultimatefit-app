import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import DetailBar from './DetailBar';
import '../styles/student-profile-compact.css';
import '../styles/student-profile-tabs.css';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, AlertTriangle, Apple, Archive, ArrowLeft, CalendarDays, Camera,
  Check, CheckCircle2, ChevronRight, Dumbbell, Edit3, ExternalLink, FileText,
  Mail, MessageCircle, MoreVertical, Plus, Power, RefreshCw, Search, Send,
  Target, Trash2, UserRound, Users, X, Flag, Eye,
TrendingUp, KeyRound, ChevronDown, CalendarClock, } from 'lucide-react';
import { nextAssessmentForecast } from '../lib/assessmentAlerts';
import LazyLineChart from './charts/LazyLineChart';
import { useApp } from '../contexts/AppContext';
import ParqStatusCard from './ParqStatusCard';
import StudentTrainingExperience from './StudentTrainingExperience';
import StudentExerciseNotes from './StudentExerciseNotes';
import '../styles/plan-editor-wizard.css';
import { JoinCodeButton, JoinCodeSheetButton, PendingJoinRequests, useJoinRequests } from './JoinCodePanel';
import StudentModuleAccess from './StudentModuleAccess';
import { supabase } from '../lib/supabase';
import { showSuccessHud } from '../lib/successHud';
import { authEmailCooldownLeft, markAuthEmailSent, rateLimitMessage } from '../lib/authEmailCooldown';
import TrainingActivityCalendar from './TrainingActivityCalendar';
import { AttendanceProfileCard, AttendanceRing, useAttendanceSummary } from './AttendanceSummary';
import ProfessorWorkoutAnalytics from './ProfessorWorkoutAnalytics';
import {
  buildStudentAccessMessage, fetchAvailableTrainers, invokeStudentAction,
  sexOptions, studentStatusLabels, trackingTypeOptions, uploadStudentAvatar,
  whatsappUrl,
} from '../lib/students';
import { fetchChallenges } from '../lib/challenges';
import { recordWorkoutCompletion } from '../lib/training';
import { cancelWorkoutRun, fetchActiveWorkoutRun } from '../lib/studentWorkoutRuns';
// O gerador de PDF (jsPDF, ~380 KB) só é descarregado quando se exporta.
const downloadAssessmentPdf = (...args) => import('../lib/assessmentPdf').then(m => m.downloadAssessmentPdf(...args));

const trackingLabels = Object.fromEntries(trackingTypeOptions.map(item => [item.value, item.label]));

function Modal({ title, close, children, wide = false }) {
  return <div className="overlay"><div className={`modal ${wide ? 'modalWide' : ''}`}><div className="title"><h2>{title}</h2><button className="iconButton" onClick={close}><X /></button></div>{children}</div></div>;
}

function StudentCreatedDialog({ message, onClose }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={dialogRef} className="modal" aria-labelledby="student-created-title"
    onCancel={onClose}
    style={{ width:'min(420px, calc(100% - 32px))', maxHeight:'85dvh', margin:'auto', color:'#fff', textAlign:'center', boxShadow:'0 24px 80px #000b' }}>
    <CheckCircle2 size={38} aria-hidden="true" style={{ color:'#facc15', marginBottom:12 }}/>
    <h2 id="student-created-title" style={{ fontSize:22, lineHeight:1.25 }}>Aluno criado com sucesso</h2>
    {message && <p style={{ fontSize:14, overflowWrap:'anywhere' }}>{message}</p>}
    <button type="button" className="primary full" autoFocus onClick={onClose} style={{ marginTop:12, minHeight:44 }}>OK</button>
  </dialog>;
}
function Field({ label, className = '', children }) {
  return <label className={className}>{label}{children}</label>;
}

// Modo treinador: avisa antes de sair se o treino que o professor está a registar fica em aberto.
function TrainerModeShell({ student, children }) {
  const [guard, setGuard] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bypass = useRef(false);
  const first = String(student.name || 'o aluno').split(' ')[0];
  async function leave(proceed) {
    let run = null;
    try { run = await fetchActiveWorkoutRun(student.id); } catch { run = null; }
    if (run && run.ledBy) { setError(''); setGuard({ run, proceed }); } else proceed();
  }
  useEffect(() => {
    const onClick = event => {
      if (bypass.current) return;
      const el = event.target.closest?.('.bottomNav button, .sidebar button, .sidebar a, .userTools button, .userTools a');
      if (!el) return;
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation?.();
      leave(() => { bypass.current = true; el.click(); bypass.current = false; });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [student.id]);
  const exitToProfile = () => window.location.assign('/alunos?aluno=' + encodeURIComponent(student.id));
  async function cancelAndLeave() {
    if (!guard) return;
    setBusy(true); setError('');
    try { await cancelWorkoutRun(guard.run.id); const go = guard.proceed; setGuard(null); go(); }
    catch (err) { setError(err.message || 'Não foi possível cancelar o treino.'); }
    finally { setBusy(false); }
  }
  return <div className="ufTrainerMode">
    <div className="ufTrainerModeBar"><button type="button" onClick={() => leave(exitToProfile)}><ArrowLeft size={17}/>Sair</button><span><Dumbbell size={15}/>Modo treinador</span></div>
    {children}
    {guard && <div className="ufExitGuard" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setGuard(null); }}>
      <div className="ufExitGuardBox" role="alertdialog" aria-modal="true" aria-labelledby="ufExitGuardTitle">
        <span className="ufExitGuardIcon"><AlertTriangle size={22}/></span>
        <h2 id="ufExitGuardTitle">O treino fica em aberto</h2>
        <p>Atenção: estás a sair e o treino de <b>{student.name}</b>{guard.run.sessionTitle ? ` (${guard.run.sessionTitle})` : ''} fica em aberto. Enquanto não o concluíres ou cancelares, {first} não consegue treinar na app.</p>
        {error && <p className="ufExitGuardError">{error}</p>}
        <button type="button" className="ufExitGuardPrimary" disabled={busy} onClick={() => setGuard(null)}>Continuar o treino</button>
        <button type="button" className="ufExitGuardDanger" disabled={busy} onClick={cancelAndLeave}>{busy ? 'A cancelar…' : 'Cancelar o treino e sair'}</button>
        <button type="button" className="ufExitGuardGhost" disabled={busy} onClick={() => { const go = guard.proceed; setGuard(null); go(); }}>Sair e deixar em aberto</button>
      </div>
    </div>}
  </div>;
}

function StudentPhoto({ student, large = false }) {
  const initials = student.name?.split(' ').map(item => item[0]).slice(0, 2).join('') || 'AL';
  return <div className={`studentPhoto ${large ? 'large' : ''}`}>{student.thumbUrl || student.photoUrl
    ? <img src={large ? (student.photoUrl || student.thumbUrl) : (student.thumbUrl || student.photoUrl)} alt={student.name} />
    : <span>{initials}</span>}</div>;
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('pt-PT').format(new Date(`${value}T12:00:00`));
}

function StudentForm({ student, trainers, currentUser, onCancel, onSaved }) {
  const editing = Boolean(student);
  const currentTrainer = trainers.find(item => item.profileId === currentUser.id);
  const initialResponsibleTrainerId = student?.primaryTrainer?.trainerProfileId
    || currentTrainer?.trainerProfileId
    || '';
  const [responsibleTrainerId, setResponsibleTrainerId] = useState(initialResponsibleTrainerId);
  const [photo, setPhoto] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const canAssign = currentUser.role === 'admin';
  const isStudentSelf = currentUser.role === 'aluno';

  async function submit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const nif = String(form.get('nif') || '').replace(/\D/g, '');
    if (nif && nif.length !== 9) {
      setError('O NIF, quando preenchido, deve ter exatamente 9 algarismos.');
      setSubmitting(false);
      return;
    }
    try {
      if (!editing) {
        const result = await invokeStudentAction({
          action: 'invite',
          firstName: form.get('firstName'),
          lastName: form.get('lastName'),
          email: form.get('email'),
          phone: form.get('phone'),
          birthDate: form.get('birthDate'),
          sex: form.get('sex'),
          nif,
          occupation: form.get('occupation'),
          address: form.get('address'),
          postalCode: form.get('postalCode'),
          city: form.get('city'),
          emergencyContactName: form.get('emergencyContactName'),
          emergencyContactPhone: form.get('emergencyContactPhone'),
          startDate: form.get('startDate'),
          trackingType: form.get('trackingType'),
          notes: form.get('notes'),
          trainerIds: responsibleTrainerId ? [responsibleTrainerId] : [],
          primaryTrainerId: responsibleTrainerId,
        });
        let photoWarning = '';
        if (photo && result.student?.id) {
          try { await uploadStudentAvatar(result.student.id, photo); }
          catch (uploadError) { photoWarning = ` A conta foi criada, mas a fotografia não foi carregada: ${uploadError.message}`; }
        }
        await onSaved(`${result.message}${photoWarning}`);
      } else {
        await invokeStudentAction({
          action: 'update_profile',
          studentId: student.id,
          firstName: form.get('firstName'),
          lastName: form.get('lastName'),
          phone: form.get('phone'),
          birthDate: form.get('birthDate'),
          sex: form.get('sex'),
          nif,
          occupation: form.get('occupation'),
          address: form.get('address'),
          postalCode: form.get('postalCode'),
          city: form.get('city'),
          emergencyContactName: form.get('emergencyContactName'),
          emergencyContactPhone: form.get('emergencyContactPhone'),
          startDate: form.get('startDate'),
          trackingType: form.get('trackingType'),
          notes: form.get('notes'),
        });
        if (canAssign) {
          await invokeStudentAction({
            action: 'assign_trainers',
            studentId: student.id,
            trainerIds: responsibleTrainerId ? [responsibleTrainerId] : [],
            primaryTrainerId: responsibleTrainerId,
          });
        }
        if (photo) await uploadStudentAvatar(student.id, photo);
        await onSaved('Perfil do aluno atualizado.');
      }
    } catch (err) {
      setError(err.message || 'Não foi possível guardar o aluno.');
    } finally {
      setSubmitting(false);
    }
  }

  return <form className="studentForm" onSubmit={submit}>
    {error && <div className="errorBanner wide"><AlertTriangle size={18} />{error}</div>}
    <section className="formSection wide"><h3><UserRound size={18} />Dados pessoais</h3><div className="formGrid">
      <Field label="Fotografia" className="wide"><div className="photoPicker"><Camera size={20}/><input type="file" accept="image/*" onChange={event => setPhoto(event.target.files?.[0] || null)} /><span>{photo?.name || 'JPG, PNG ou WebP — será otimizado automaticamente.'}</span></div></Field>
      <Field label="Nome *"><input name="firstName" defaultValue={student?.firstName || student?.name?.split(' ')[0] || ''} required /></Field>
      <Field label="Apelido *"><input name="lastName" defaultValue={student?.lastName || student?.name?.split(' ').slice(1).join(' ') || ''} required /></Field>
      <Field label="Email *" className="wide"><input name="email" type="email" defaultValue={student?.email || ''} required readOnly={editing} /></Field>
      {!isStudentSelf && <><Field label="Data de nascimento *"><input name="birthDate" type="date" defaultValue={student?.birth || ''} required /></Field>
      <Field label="Género"><select name="sex" defaultValue={student?.sex || ''}><option value="">Selecionar</option>{sexOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
      <Field label="NIF"><input name="nif" defaultValue={student?.nif || ''} inputMode="numeric" pattern="[0-9]{9}" maxLength="9" placeholder="9 algarismos" /></Field></>}
      <Field label="Profissão"><input name="occupation" defaultValue={student?.occupation || ''} /></Field>
    </div></section>

    <section className="formSection wide"><h3><MessageCircle size={18} />Contactos</h3><div className="formGrid">
      <Field label="Telemóvel / WhatsApp"><input name="phone" defaultValue={student?.phone || ''} inputMode="tel" placeholder="Ex.: 912 345 678" /></Field>
      <Field label="Morada"><input name="address" defaultValue={student?.address || ''} /></Field>
      <Field label="Código postal"><input name="postalCode" defaultValue={student?.postalCode || ''} /></Field>
      <Field label="Localidade"><input name="city" defaultValue={student?.city || ''} /></Field>
      <Field label="Contacto de emergência"><input name="emergencyContactPhone" defaultValue={student?.emergencyContactPhone || ''} inputMode="tel" placeholder="Telefone" /></Field>
      <Field label="Nome do contacto de emergência"><input name="emergencyContactName" defaultValue={student?.emergencyContactName || ''} placeholder="Nome da pessoa" /></Field>
    </div></section>

    {!isStudentSelf && <section className="formSection wide"><h3><Dumbbell size={18} />Acompanhamento</h3><div className="formGrid">
      <Field label="Tipo de acompanhamento *"><select name="trackingType" defaultValue={student?.trackingType || ''} required><option value="">Selecionar</option>{trackingTypeOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
      <Field label="Data de início"><input name="startDate" type="date" defaultValue={student?.startDate || new Date().toISOString().slice(0, 10)} /></Field>
      <Field label="Observações internas" className="wide"><textarea name="notes" defaultValue={student?.notes || ''} rows="4" /></Field>
    </div>

    {canAssign ? <div className="trainerAssignment">
      <div className="assignmentHeader"><div><b>Professor responsável *</b><small>Seleciona o único professor responsável pelo acompanhamento deste aluno. Esta atribuição define quem pode criar e editar avaliações e planos de treino, e quem surge como contacto por WhatsApp.</small></div></div>
      <Field label="Professor responsável">
        <select value={responsibleTrainerId} onChange={event => setResponsibleTrainerId(event.target.value)} required>
          <option value="">Selecionar</option>
          {trainers.map(item => <option key={item.trainerProfileId} value={item.trainerProfileId} disabled={!item.whatsappPhone}>{item.name}{!item.whatsappPhone ? ' — WhatsApp em falta' : ''}</option>)}
        </select>
      </Field>
    </div>
      : <div className="roleCreationNote"><Check size={18}/><p>O aluno ficará automaticamente atribuído a ti como professor responsável. O teu WhatsApp profissional tem de estar preenchido.</p></div>}
    </section>}

    <div className="modalActions wide"><button type="button" className="secondary" onClick={onCancel}>Cancelar</button><button className="primary" disabled={submitting}>{submitting ? 'A guardar…' : editing ? 'Guardar alterações' : 'Criar aluno e enviar convite'}</button></div>
  </form>;
}

function ProfileSummaryChart({ assessments = [] }) {
  const rows = assessments
    .filter(item => item.status === 'published')
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .slice(-5);
  return <section className="profileChart card">
    <div className="profileChartHeader"><div><span className="eyebrow">EVOLUÇÃO</span><h3>Últimas 5 avaliações</h3><p>Peso e cintura em leitura rápida. A área de Avaliação Física permite comparar as restantes métricas.</p></div><Activity size={24}/></div>
    {rows.length ? <><div className="profileChartLegend"><span><i className="weightDot"/>Peso</span><span><i className="waistDot"/>Cintura</span></div><LazyLineChart data={rows} height={230} xAxis={{ dataKey: 'date', tick: { fill: '#777', fontSize: 11 } }} yAxis={{ tick: { fill: '#777', fontSize: 11 } }} tooltip={{ contentStyle: { background: '#111', border: '1px solid #333' } }} lines={[{ type: 'monotone', dataKey: 'weight', name: 'Peso', stroke: '#facc15', strokeWidth: 3, connectNulls: true }, { type: 'monotone', dataKey: 'waist', name: 'Cintura', stroke: '#aaa', strokeWidth: 2, connectNulls: true }]} /></> : <div className="emptyChart"><Activity size={30}/><b>Sem avaliações publicadas</b><span>A evolução aparecerá aqui após as primeiras avaliações.</span></div>}
  </section>;
}

function StudentGoalPanel({ student, editable = false, onRefresh }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(student.mainGoal || '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => setValue(student.mainGoal || ''), [student.mainGoal]);
  async function save() {
    setBusy(true); setMessage('');
    try {
      const result = await invokeStudentAction({ action: 'update_goal', studentId: student.id, mainGoal: value });
      setMessage(result.message || 'Objetivo atualizado.'); setEditing(false); await onRefresh?.();
    } catch (err) { setMessage(err.message || 'Não foi possível guardar o objetivo.'); }
    finally { setBusy(false); }
  }
  return <section className="card pad studentGoalPanel"><div className="panelTitle"><div><span className="eyebrow">OBJETIVOS</span><h2>Foco do acompanhamento</h2><p>As metas ficam integradas no perfil do aluno.</p></div><Target size={25}/></div>
    {editing ? <div className="goalEditor"><textarea value={value} onChange={event => setValue(event.target.value)} rows="4" placeholder="Ex.: melhorar mobilidade, reduzir perímetro da cintura, ganhar força…"/><div className="modalActions"><button className="secondary" onClick={() => { setEditing(false); setValue(student.mainGoal || ''); }}>Cancelar</button><button className="primary" onClick={save} disabled={busy}>{busy ? 'A guardar…' : 'Guardar objetivo'}</button></div></div>
      : <div className="goalSummary"><strong>{student.mainGoal || 'Objetivo ainda não definido.'}</strong>{editable && <button className="secondary" onClick={() => setEditing(true)}><Edit3 size={16}/>{student.mainGoal ? 'Editar objetivo' : 'Definir objetivo'}</button>}</div>}
    {editable && <GoalWeightField student={student} onRefresh={onRefresh}/>}
    {message && <small className="challengeInlineMessage">{message}</small>}
  </section>;
}

// Peso objetivo: alimenta a régua "O teu objetivo" no Início do aluno.
function GoalWeightField({ student, onRefresh }) {
  const [value, setValue] = useState(student.goalWeightKg != null ? String(student.goalWeightKg).replace('.', ',') : '');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => setValue(student.goalWeightKg != null ? String(student.goalWeightKg).replace('.', ',') : ''), [student.goalWeightKg]);
  async function save(event) {
    event.preventDefault(); setBusy(true); setNote('');
    const parsed = value.trim() === '' ? null : Number(value.replace(',', '.'));
    try {
      if (parsed !== null && !Number.isFinite(parsed)) throw new Error('Indica um número, por exemplo 72,5.');
      const { error } = await supabase.rpc('set_student_goal_weight', { p_student: student.id, p_weight: parsed });
      if (error) throw new Error(error.message);
      setNote(parsed === null ? 'Peso objetivo removido.' : 'Peso objetivo guardado.'); await onRefresh?.();
    } catch (err) { setNote(err.message || 'Não foi possível guardar.'); }
    finally { setBusy(false); }
  }
  return <form className="goalWeightField" onSubmit={save}>
    <label>Peso objetivo (kg)<input inputMode="decimal" placeholder="Ex.: 72,5" value={value} onChange={event => setValue(event.target.value)}/></label>
    <button type="submit" className="secondary" disabled={busy}>{busy ? 'A guardar…' : 'Guardar'}</button>
    {note && <small>{note}</small>}
  </form>;
}

function useStudentChallengeSummary(studentId) {
  const [summary, setSummary] = useState({ loading: true, active: 0, total: 0 });
  useEffect(() => {
    let alive = true;
    if (!studentId) { setSummary({ loading: false, active: 0, total: 0 }); return () => {}; }
    fetchChallenges().then(rows => {
      if (!alive) return;
      const assigned = (rows || []).filter(challenge => (challenge.challenge_participants || []).some(item => item.student_id === studentId && item.status === 'active'));
      setSummary({ loading: false, active: assigned.filter(item => item.status === 'active').length, total: assigned.length });
    }).catch(() => { if (alive) setSummary({ loading: false, active: 0, total: 0 }); });
    return () => { alive = false; };
  }, [studentId]);
  return summary;
}

function AssignedTrainerProfile({ trainer, studentName }) {
  if (!trainer) return <section className="card pad trainerProfileCard empty"><UserRound size={27}/><div><span className="eyebrow">PROFESSOR PRINCIPAL</span><h2>Por definir</h2><p>O estúdio ainda não definiu o professor principal deste aluno.</p></div></section>;
  const contactUrl = whatsappUrl(trainer.whatsappPhone, `Olá ${trainer.name}, sou ${studentName}.`);
  const initials = trainer.name?.split(' ').map(item => item[0]).slice(0, 2).join('') || 'PT';
  return <section className="card pad trainerProfileCard">
    <div className="assignedTrainerPhoto">{trainer.thumbUrl || trainer.photoUrl ? <img src={trainer.thumbUrl || trainer.photoUrl} alt={trainer.name}/> : <span>{initials}</span>}</div>
    <div className="assignedTrainerInfo"><span className="eyebrow">PROFESSOR PRINCIPAL</span><h2>{trainer.name}</h2><p>{trainer.professionalTitle || 'Personal Trainer'}</p></div>
    <div className="assignedTrainerActions"><button className="primary" onClick={() => contactUrl && window.open(contactUrl, '_blank', 'noopener,noreferrer')} disabled={!contactUrl}><MessageCircle size={17}/>WhatsApp</button>{trainer.socialUrl && <a className="secondary" href={trainer.socialUrl} target="_blank" rel="noreferrer"><ExternalLink size={17}/>Rede social</a>}</div>
  </section>;
}

function StudentDetailsPanel({ student, self = false }) {
  return <section className="card pad studentDetails profileInfoPanel"><div className="panelTitle"><div><span className="eyebrow">PERFIL</span><h2>Dados do aluno</h2><p>{self ? 'Os teus dados pessoais e de acompanhamento.' : 'Informação essencial para o acompanhamento.'}</p></div><UserRound size={24}/></div><div className="detailsGrid profileDetailsGrid">
    <div><small>Email</small><b>{student.email || '—'}</b></div><div><small>Telemóvel</small><b>{student.phone || '—'}</b></div>
    <div><small>Nascimento</small><b>{formatDate(student.birth)}</b></div><div><small>Idade</small><b>{student.age ?? '—'} anos</b></div>
    <div><small>Tipo de acompanhamento</small><b>{trackingLabels[student.trackingType] || '—'}</b></div><div><small>Data de início</small><b>{formatDate(student.startDate)}</b></div>
    {student.occupation && <div><small>Profissão</small><b>{student.occupation}</b></div>}{student.city && <div><small>Localidade</small><b>{student.city}</b></div>}
    {student.emergencyContactPhone && <div className="wideDetail"><small>Contacto de emergência</small><b>{student.emergencyContactName ? `${student.emergencyContactName} · ` : ''}{student.emergencyContactPhone}</b></div>}
  </div></section>;
}

function ProfileModuleHub({ student, assessments = [], onNavigate, studentView = false }) {
  const { data } = useApp();
  const challengeSummary = useStudentChallengeSummary(student.id);
  const published = assessments.filter(item => item.status === 'published').sort((a,b) => String(b.date).localeCompare(String(a.date)));
  const latest = published[0];
  const plans = data.plans.filter(item => item.studentId === student.id);
  const foods = data.nutrition.filter(item => item.studentId === student.id);
  const activePlan = plans.find(item => item.status === 'published' && item.active) || plans.find(item => item.status === 'published') || plans[0];
  const currentFood = foods[0];
  const modules = [
    { key:'assessments', icon:Activity, title:'Avaliação física', caption: latest ? `Última: ${formatDate(latest.date)} · ${published.length} publicada(s)` : 'Ainda sem avaliações publicadas', context:{studentId:student.id}, status: latest ? 'Atualizada' : 'Por iniciar' },
    { key:'plans', icon:Dumbbell, title:'Plano de treino', caption: activePlan ? activePlan.title : 'Sem plano ativo', context:{studentId:student.id}, status: activePlan ? 'Disponível' : 'A preparar' },
    { key:'nutrition', icon:Apple, title:'Plano alimentar', caption: currentFood ? currentFood.title : 'Sem plano publicado', context:{studentId:student.id}, status: currentFood ? 'Disponível' : 'A preparar' },
    { key:'challenges', icon:Flag, title:'Desafios', caption: challengeSummary.loading ? 'A verificar desafios…' : challengeSummary.active ? `${challengeSummary.active} desafio(s) ativo(s)` : 'Sem desafios ativos', context:{studentId:student.id}, status: challengeSummary.active ? 'Em curso' : 'Disponível' },
  ];
  return <section className="profileHub"><div className="profileHubHeader"><div><span className="eyebrow">ÁREA DO ALUNO</span><h2>{studentView ? 'O meu acompanhamento' : 'Acompanhamento'}</h2><p>Todos os módulos deste aluno num único perfil.</p></div></div><div className="profileHubGrid">{modules.filter(module=>!studentView||module.key!=='assessments'||(student.assessmentPreference||'planned')==='planned').map(({key,icon:Icon,title,caption,context,status}) => <button key={key} className="profileHubCard" onClick={() => onNavigate?.(key, context)}><div className="profileHubIcon"><Icon/></div><div className="profileHubCopy"><div><b>{title}</b><span>{status}</span></div><p>{caption}</p></div><ChevronRight/></button>)}</div></section>;
}

function AssessmentSnapshot({ assessments = [], onOpen }) {
  const published = assessments.filter(item => item.status === 'published').sort((a,b) => String(b.date).localeCompare(String(a.date)));
  const latest = published[0];
  if (!latest) return <section className="card pad assessmentSnapshot empty"><div className="panelTitle"><div><span className="eyebrow">AVALIAÇÃO FÍSICA</span><h2>Sem avaliação publicada</h2><p>Quando existir uma avaliação, os indicadores principais aparecem aqui.</p></div><Activity size={24}/></div><button className="secondary" onClick={onOpen}>Abrir Avaliação Física</button></section>;
  return <section className="card pad assessmentSnapshot"><div className="panelTitle"><div><span className="eyebrow">ÚLTIMA AVALIAÇÃO · {formatDate(latest.date)}</span><h2>Resumo físico</h2><p>Leitura rápida da avaliação mais recente.</p></div><Activity size={24}/></div><div className="snapshotMetrics"><div><small>Peso</small><b>{latest.weight ?? '—'}{latest.weight != null ? ' kg' : ''}</b></div><div><small>Massa gorda</small><b>{latest.fat ?? '—'}{latest.fat != null ? ' %' : ''}</b></div><div><small>Massa muscular</small><b>{latest.muscle ?? '—'}{latest.muscle != null ? ' kg' : ''}</b></div><div><small>Cintura</small><b>{latest.waist ?? '—'}{latest.waist != null ? ' cm' : ''}</b></div></div><button className="secondary" onClick={onOpen}>Ver histórico e evolução <ChevronRight size={16}/></button></section>;
}

function AssessmentPreferencePanel({ student, currentUser }) {
  const { update } = useApp();
  const initial = student.assessmentPreference || 'planned';
  const [preference, setPreference] = useState(initial);
  const [note, setNote] = useState(student.assessmentPreferenceNote || '');
  const [saved, setSaved] = useState({ preference:initial, note:student.assessmentPreferenceNote || '' });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const editable = currentUser.role === 'admin' || (currentUser.role === 'professor' && (student.trainerIds || []).includes(currentUser.id));
  const dirty = preference !== saved.preference || note.trim() !== saved.note;
  async function save(event) {
    event.preventDefault();
    if (busy || !editable) return;
    setBusy(true); setFeedback(''); setError('');
    try {
      const {error: failure} = await supabase.rpc('set_student_assessment_preference', {
        p_student_id:student.id, p_preference:preference, p_note:note.trim()
      });
      if (failure) throw failure;
      update('students', rows=>rows.map(row=>row.id===student.id ? {...row,assessmentPreference:preference,assessmentPreferenceNote:note.trim()} : row));
      setSaved({preference,note:note.trim()});
      setFeedback('Preferência de avaliação guardada.');
    } catch (err) { setError(err.message || 'Não foi possível guardar. Tenta novamente.'); }
    finally { setBusy(false); }
  }
  return <section className="card pad assessmentPreferencePanel">
    <span className="eyebrow">ACOMPANHAMENTO</span>
    <h2>Avaliação física</h2>
    <form onSubmit={save} className="formGrid" style={{gridTemplateColumns:'minmax(0,1fr)',marginTop:14}}>
      <label>Preferência de avaliação<select aria-label="Preferência de avaliação" value={preference} onChange={e=>{setPreference(e.target.value);setFeedback('');}} disabled={!editable || busy}>
        <option value="planned">Prevista</option>
        <option value="declined">Não pretende realizar</option>
        <option value="not_applicable">Não aplicável</option>
      </select></label>
      <p style={{margin:0,fontSize:13}}>{preference === 'planned' ? 'O aluno pode ser incluído nos avisos de avaliações pendentes.' : 'Este aluno não será incluído nos avisos de avaliações pendentes.'}</p>
      <label>Observação opcional<textarea aria-label="Observação da preferência" value={note} onChange={e=>{setNote(e.target.value);setFeedback('');}} maxLength={1000} rows={2} disabled={!editable || busy}/></label>
      {feedback && <div className="successBanner" role="status">{feedback}</div>}
      {error && <div className="errorBanner" role="alert">{error}</div>}
      {editable && <button className="primary" type="submit" disabled={busy || !dirty}>{busy ? 'A guardar…' : 'Guardar preferência'}</button>}
    </form>
    <p style={{fontSize:12,marginBottom:0}}>O histórico é preservado e podes criar uma avaliação a qualquer momento.</p>
  </section>;
}
function StudentProfile({ student, currentUser, trainers, assessments, onBack, onEdit, onRefresh, onNavigate }) {
  const { startViewAs } = useApp();
  const [viewAsBusy, setViewAsBusy] = useState(false);
  async function viewAsStudent() { setViewAsBusy(true); try { await startViewAs(student); } catch { setViewAsBusy(false); } }
  const { data, refreshTraining } = useApp();
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [showTrainingLog, setShowTrainingLog] = useState(false);
  const [tab, setTab] = useState('resumo');
  const [trainingDate, setTrainingDate] = useState(()=>new Date().toISOString().slice(0,10));
  const [trainingNotes, setTrainingNotes] = useState('');
  const studentCompletions=(data.workoutCompletions||[]).filter(item=>item.studentId===student.id);
  const [trainerRun] = useState(() => new URLSearchParams(window.location.search).get('treino') === '1');
  const isAdmin = currentUser.role === 'admin';
  const canDelete = isAdmin;
  const canWhatsappStudent = Boolean(student.phone);

  async function action(type) {
    const confirmed = type === 'delete'
      ? window.confirm(`Eliminar definitivamente o aluno "${student.name}"?\n\nEsta ação apaga a conta, avaliações, planos, progresso, inscrições, documentos e ficheiros associados. Não pode ser anulada.\n\nSe pretendes apenas retirar o aluno sem perder o histórico, escolhe Arquivar.`)
      : window.confirm(`Confirmas que pretendes ${type === 'archive' ? 'arquivar o aluno' : type === 'deactivate' ? 'desativar o aluno' : 'reativar o aluno'}?`);
    if (!confirmed) return;
    setBusy(type);setError('');setMessage('');
    try { const result = await invokeStudentAction({ action: type, studentId: student.id }); setMessage(result.message); await onRefresh(); if (type === 'delete') onBack(); }
    catch (err) { setError(err.message); }
    finally { setBusy(''); }
  }
  function openWhatsApp(url) { if (url) window.open(url, '_blank', 'noopener,noreferrer'); }

  if (trainerRun) return <TrainerModeShell student={student}>
    <StudentTrainingExperience trainerMode student={student} plans={data.plans||[]} completions={studentCompletions} onRefreshTraining={refreshTraining}/>
  </TrainerModeShell>;

  const lisbonToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Lisbon'}).format(new Date());
  const weekStart=(()=>{const d=new Date(lisbonToday+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);})();
  const weekCount=studentCompletions.filter(c=>c.completedOn>=weekStart&&c.completedOn<=lisbonToday).length;
  const lastTraining=studentCompletions.reduce((m,c)=>c.completedOn>m?c.completedOn:m,'');
  const studentPlans=(data.plans||[]).filter(item=>item.studentId===student.id);
  const activePlan=studentPlans.find(item=>item.status==='published'&&item.active)||studentPlans.find(item=>item.status==='published');
  const publishedAssessments=assessments.filter(item=>item.status==='published').sort((x,y)=>String(y.date).localeCompare(String(x.date)));
  const latestAssessment=publishedAssessments[0];
  const assessmentDays=latestAssessment?Math.floor((Date.parse(lisbonToday)-Date.parse(latestAssessment.date))/86400000):null;
  const wantsAssessment=(student.assessmentPreference||'planned')==='planned';
  const nextAssessment=wantsAssessment?nextAssessmentForecast({lastDate:latestAssessment?.date,createdReference:student.invitation?.invited_at||student.startDate||student.createdAt,now:new Date(lisbonToday+'T12:00:00')}):null;
  const nextAssessmentTag=nextAssessment&&(()=>{const d=nextAssessment.daysLeft;const when=d>1?`em ${d} dias`:d===1?'amanhã':d===0?'hoje':null;const label=nextAssessment.status==='overdue'?'Em atraso':nextAssessment.status==='recommended'?'Recomendada':nextAssessment.status==='soon'?(when?`Em breve · ${when}`:'Em breve'):(when||'Por fazer');return <span className={`ufSpDue ${nextAssessment.status}`}>{label}</span>;})();
  const foods=(data.nutrition||[]).filter(item=>item.studentId===student.id);
  const todos=[
    !activePlan&&{label:'Criar plano de treino',go:()=>onNavigate?.('plans',{studentId:student.id})},
    wantsAssessment&&!latestAssessment&&{label:'Primeira avaliação física',go:()=>onNavigate?.('assessments',{studentId:student.id})},
    wantsAssessment&&latestAssessment&&assessmentDays>=90&&{label:`Reavaliar · última há ${assessmentDays} dias`,go:()=>onNavigate?.('assessments',{studentId:student.id})},
    student.invitation?.status==='pending'&&{label:'Convite da app por aceitar',go:()=>setTab('ficha')},
  ].filter(Boolean);
  const shortDate=value=>value?new Date(value+'T12:00:00Z').toLocaleDateString('pt-PT',{day:'numeric',month:'short',timeZone:'UTC'}).replace('.',''):'—';
  const SpRow=({icon:Icon,title,sub,onClick,right})=><button type="button" className="ufSpRow" onClick={onClick}><i><Icon size={17}/></i><span><b>{title}</b><small>{sub}</small></span>{right||<ChevronRight size={17} className="ufSpChev"/>}</button>;
  const tabs=[['resumo','Resumo'],['treino','Treino'],['avaliacoes','Avaliações'],['ficha','Ficha']];
  const menu=[
    {label:'Editar dados',onClick:onEdit},
    {label:'Registar treino',onClick:()=>setShowTrainingLog(true)},
    canWhatsappStudent&&{label:'WhatsApp',onClick:()=>openWhatsApp(whatsappUrl(student.phone))},
    canWhatsappStudent&&{label:'Enviar acesso à app',onClick:()=>openWhatsApp(whatsappUrl(student.phone, buildStudentAccessMessage(student)))},
  ];

  return <div className="studentProfilePage ufSp">
    <DetailBar title={student.name} backLabel="Voltar aos alunos" onBack={onBack} actions={menu}/>
    {message && <div className="successBanner"><CheckCircle2 size={18}/>{message}</div>}{error && <div className="errorBanner"><AlertTriangle size={18}/>{error}</div>}
    <header className="ufSpHead"><StudentPhoto student={student}/><div><h1>{student.name}</h1><p>{[student.age!=null?`${student.age} anos`:null,student.mainGoal||trackingLabels[student.trackingType]].filter(Boolean).join(' · ')}{' · '}<em className={student.active?'on':''}>{studentStatusLabels[student.status] || student.status}</em></p></div></header>
    <div className="ufSpActs">
      {currentUser.role !== 'aluno' && <button type="button" className="primary" onClick={()=>window.location.assign('/alunos?aluno='+encodeURIComponent(student.id)+'&treino=1')}><Dumbbell size={17}/>Dar treino</button>}
      {startViewAs && <button type="button" className="secondary" onClick={viewAsStudent} disabled={viewAsBusy}><Eye size={17}/>{viewAsBusy ? 'A abrir…' : 'Ver como aluno'}</button>}
    </div>
    <nav className="ufSpTabs" role="tablist">{tabs.map(([key,label])=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?'on':''} onClick={()=>setTab(key)}>{label}</button>)}</nav>

    {tab==='resumo'&&<div className="ufSpPane">
      {todos.length?<section className="ufSpTodo"><b>{todos.length===1?'1 coisa por fazer':`${todos.length} coisas por fazer`}</b>{todos.map(t=><button type="button" key={t.label} onClick={t.go}>{t.label}<ChevronRight size={15}/></button>)}</section>:<section className="ufSpTodo ok"><b>Tudo em dia</b><small>Plano ativo e avaliação em dia.</small></section>}
      <div className="ufSpKpis"><div><small>Esta semana</small><b>{weekCount} {weekCount===1?'treino':'treinos'}</b></div><div><small>Último treino</small><b>{shortDate(lastTraining)}</b></div></div>
      <TrainingActivityCalendar completions={studentCompletions} weekFirst/>
      {currentUser.role !== 'aluno' && <AttendanceProfileCard studentId={student.id}/>}
      <div className="ufSpList">
        <SpRow icon={Apple} title="Plano alimentar" sub={student.nutritionEnabled?(foods[0]?.title||'Sem plano'):'Secção desligada para o aluno'} onClick={()=>onNavigate?.('nutrition',{studentId:student.id})}/>
        <SpRow icon={Flag} title="Desafios" sub="Ver desafios do aluno" onClick={()=>onNavigate?.('challenges',{studentId:student.id})}/>
      </div>
    </div>}

    {tab==='treino'&&<div className="ufSpPane">
      <div className="ufSpList">
        <SpRow icon={Dumbbell} title="Plano de treino" sub={activePlan?.title||'Por criar'} onClick={()=>onNavigate?.('plans',{studentId:student.id})} right={activePlan?null:<span className="ufSpCta">Criar</span>}/>
        <SpRow icon={CheckCircle2} title="Registar treino" sub="Treino feito fora da app" onClick={()=>setShowTrainingLog(true)}/>
      </div>
      <TrainingActivityCalendar completions={studentCompletions}/>
      <StudentExerciseNotes studentId={student.id}/>
      <div className="card ufPAcc"><details className="ufPAccItem analytics"><summary><i><TrendingUp size={17}/></i><span><b>Cargas e volume</b><small>Duração, conclusão e evolução</small></span><ChevronDown className="ufPAccChevron" size={18}/></summary><div className="ufPAccBody"><ProfessorWorkoutAnalytics studentId={student.id}/></div></details></div>
    </div>}

    {tab==='avaliacoes'&&<div className="ufSpPane">
      {(wantsAssessment||latestAssessment)&&<div className="ufSpList">
        <SpRow icon={Activity} title="Avaliações físicas" sub={latestAssessment?`Última: ${formatDate(latestAssessment.date)} · ${publishedAssessments.length} no total`:wantsAssessment?'Nenhuma ainda':(student.assessmentPreference==='not_applicable'?'Não aplicável a este aluno':'O aluno não pretende realizar')} onClick={()=>onNavigate?.('assessments',{studentId:student.id})} right={latestAssessment||!wantsAssessment?null:<span className="ufSpCta">Avaliar</span>}/>
        {nextAssessment&&<SpRow icon={CalendarClock} title={nextAssessment.kind==='initial'?'Primeira avaliação':'Próxima avaliação'} sub={nextAssessment.kind==='initial'?`Prevista até ${formatDate(nextAssessment.dueDate)}`:`Prevista: ${formatDate(nextAssessment.dueDate)} · limite ${formatDate(nextAssessment.limitDate)}`} onClick={()=>onNavigate?.('assessments',{studentId:student.id})} right={nextAssessmentTag}/>}
      </div>}
      {latestAssessment&&<AssessmentSnapshot assessments={assessments} onOpen={() => onNavigate?.('assessments',{studentId:student.id})}/>}
      {publishedAssessments.length>1&&<ProfileSummaryChart assessments={assessments}/>}
      <ParqStatusCard studentId={student.id} studentName={student.name}/>
      <div className="card ufPAcc"><details className="ufPAccItem preference"><summary><i><Activity size={17}/></i><span><b>Preferência de avaliação</b><small>{({planned:'Prevista',declined:'Não pretende realizar',not_applicable:'Não aplicável'})[student.assessmentPreference || 'planned'] || 'Prevista'}</small></span><ChevronDown className="ufPAccChevron" size={18}/></summary><div className="ufPAccBody"><AssessmentPreferencePanel key={student.id} student={student} currentUser={currentUser}/></div></details></div>
    </div>}

    {tab==='ficha'&&<div className="ufSpPane">
      <StudentDetailsPanel student={student}/>
      <StudentGoalPanel student={student} editable={currentUser.role !== 'aluno'} onRefresh={onRefresh}/>
      <AssignedTrainerProfile trainer={student.primaryTrainer} studentName={student.name}/>
      <div className="card ufPAcc">
      <details className="ufPAccItem access"><summary><i><KeyRound size={17}/></i><span><b>Acessos do aluno</b><small>Agenda, pagamentos e faturas</small></span><ChevronDown className="ufPAccChevron" size={18}/></summary><div className="ufPAccBody"><StudentModuleAccess key={`access-${student.id}`} student={student} currentUser={currentUser}/></div></details>
      <details className="ufPAccItem appAccess" open={student.invitation?.status==='pending'||undefined}><summary><i><Power size={17}/></i><span><b>Acesso à aplicação</b><small>{studentStatusLabels[student.status] || student.status} · {student.invitation?.status === 'pending' ? 'convite pendente' : student.active ? 'acesso disponível' : student.status === 'archived' ? 'arquivado' : 'sem acesso'}</small></span><ChevronDown className="ufPAccChevron" size={18}/></summary><div className="ufPAccBody">
    <section className="card pad accessPanel profileAccessPanel"><div className="panelTitle"><div><span className="eyebrow">GESTÃO</span><h2>Acesso à aplicação</h2><p>Arquivar preserva o histórico. Eliminar definitivamente apaga todos os dados do aluno.</p></div><Power size={24}/></div><div className="accessStatus"><div><small>ESTADO</small><strong>{studentStatusLabels[student.status] || student.status}</strong><span>{student.invitation?.status === 'pending' ? 'Convite pendente' : student.active ? 'Acesso disponível' : student.status === 'archived' ? 'Arquivado · pode ser reativado' : 'Sem acesso'}</span></div><div className="accessButtons"><button className="secondary" onClick={async()=>{setMessage('');setError('');if(authEmailCooldownLeft(student.email)>0){setError(rateLimitMessage(authEmailCooldownLeft(student.email)));return}setBusy('resend');try{const r=await invokeStudentAction({action:'resend_access',studentId:student.id});markAuthEmailSent(student.email);showSuccessHud('Email enviado','Pede ao aluno para abrir o email mais recente')}catch(e){if(e.retryAfter)markAuthEmailSent(student.email,e.retryAfter);setError(e.message)}finally{setBusy('')}}} disabled={busy==='resend'}><Mail size={16}/>Reenviar email</button>{student.active ? <button className="secondary" onClick={()=>action('deactivate')} disabled={busy}><Power size={16}/>Desativar</button> : <button className="primary" onClick={()=>action('reactivate')} disabled={busy}><RefreshCw size={16}/>Reativar</button>}{student.status !== 'archived' && <button className="secondary" onClick={()=>action('archive')} disabled={busy}><Archive size={16}/>Arquivar</button>}{canDelete && <button className="dangerButton" onClick={()=>action('delete')} disabled={busy}><Trash2 size={16}/>Eliminar definitivamente</button>}</div></div></section>
      </div></details>
      </div>
    </div>}
    {showTrainingLog&&<Modal title={`Registar treino · ${student.name}`} close={()=>setShowTrainingLog(false)}><form className="manualTrainingForm" onSubmit={async event=>{event.preventDefault();setBusy('training');setError('');try{await recordWorkoutCompletion({studentId:student.id,completedOn:trainingDate,source:'trainer',notes:trainingNotes});await refreshTraining();setMessage(`Treino de ${formatDate(trainingDate)} registado com sucesso.`);setTrainingNotes('');setShowTrainingLog(false)}catch(err){setError(err.message||'Não foi possível registar o treino.')}finally{setBusy('')}}}><label>Data do treino<input type="date" max={new Date().toISOString().slice(0,10)} value={trainingDate} onChange={event=>setTrainingDate(event.target.value)} required/></label><label>Nota opcional<textarea value={trainingNotes} onChange={event=>setTrainingNotes(event.target.value)} placeholder="Ex.: treino presencial de Personal Training"/></label><div className="modalActions"><button type="button" className="secondary" onClick={()=>setShowTrainingLog(false)}>Cancelar</button><button type="submit" className="primary" disabled={busy==='training'}><CheckCircle2 size={16}/>Registar treino</button></div></form></Modal>}
  </div>;
}

export default function StudentDirectory({ onNavigate }) {
  const { data, currentUser, refreshStudents, studentsLoading, studentsError } = useApp();
  const canJoinCode = ['owner','admin','trainer'].includes(currentUser?.systemRole);
  const [joinRows, reloadJoinRows] = useJoinRequests(canJoinCode);
  const attendance = useAttendanceSummary(currentUser?.role !== 'aluno', 1);
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).get('separador') === 'pedidos' ? 'requests' : 'active');
  const location = useLocation();
  const routeNavigate = useNavigate();
  const studentIdFromUrl = useMemo(() => new URLSearchParams(location.search).get('aluno') || '', [location.search]);
  const [trainers, setTrainers] = useState([]);
  const [q, setQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [status, setStatus] = useState('all');
  const [tracking, setTracking] = useState('all');
  const [trainer, setTrainer] = useState('all');

  const [activeStudentId, setActiveStudentId] = useState(studentIdFromUrl);
  const [formStudent, setFormStudent] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [showFloatingAdd, setShowFloatingAdd] = useState(false);
  const studentsHeaderRef = useRef(null);
  const [createdMessage, setCreatedMessage] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const activeStudent = data.students.find(item => item.id === activeStudentId);

  function setStudentRoute(studentId, { replace = false } = {}) {
    const params = new URLSearchParams(location.search);
    if (studentId) params.set('aluno', studentId);
    else params.delete('aluno');
    const search = params.toString();
    setActiveStudentId(studentId || '');
    routeNavigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace });
  }

  useEffect(() => { fetchAvailableTrainers().then(setTrainers).catch(err => setError(err.message)); }, []);
  useEffect(() => { setActiveStudentId(studentIdFromUrl); }, [studentIdFromUrl]);
  // Abrir um perfil começa sempre no topo; ao voltar à lista, regressa ao sítio onde estava.
  const listScrollRef = useRef(0);
  const prevActiveRef = useRef(activeStudentId);
  useLayoutEffect(() => {
    const prev = prevActiveRef.current;
    prevActiveRef.current = activeStudentId;
    if (activeStudentId && activeStudentId !== prev) {
      if (!prev) listScrollRef.current = window.scrollY || 0;
      window.scrollTo(0, 0);
    } else if (!activeStudentId && prev) {
      const y = listScrollRef.current;
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
  }, [activeStudentId]);
  useEffect(() => {
    if (showForm || activeStudentId) {
      setShowFloatingAdd(false);
      return;
    }
    const header = studentsHeaderRef.current;
    if (!header || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      setShowFloatingAdd(!entry.isIntersecting);
    }, { threshold: 0, rootMargin: '-72px 0px 0px 0px' });
    observer.observe(header);
    return () => observer.disconnect();
  }, [activeStudentId, showForm]);

  const list = useMemo(() => data.students.filter(student => {
    const query = q.trim().toLowerCase();
    const matchesQuery = !query || student.name.toLowerCase().includes(query) || student.studentCode.toLowerCase().includes(query);
    const lifecycleStatus = student.status;
    const matchesStatus = status === 'all' || lifecycleStatus === status;
    const matchesTracking = tracking === 'all' || student.trackingType === tracking;
    const matchesTrainer = trainer === 'all' || student.trainerProfileIds.includes(trainer);
    const matchesTab = tab === 'inactive' ? !student.active : student.active;
    return matchesQuery && matchesStatus && matchesTracking && matchesTrainer && matchesTab;
  }).sort((a, b) => a.name.trim().localeCompare(b.name.trim(), 'pt-PT', { sensitivity: 'base' }) || String(a.studentCode).localeCompare(String(b.studentCode), 'pt-PT', { numeric: true })), [data.students, q, status, tracking, trainer, tab]);
  const activeCount = data.students.filter(student => student.active).length;
  const inactiveCount = data.students.length - activeCount;

  async function saved(message) {
    const created = !formStudent;
    if (created) setCreatedMessage(message || 'O aluno já está disponível na tua lista.');
    setShowForm(false);setFormStudent(null);setNotice(message);setError('');
    if (created) return; // Refresh unmounts this screen; wait for confirmation dismissal.
    await refreshStudents();
  }

  async function closeCreatedDialog() {
    setCreatedMessage(null);
    await refreshStudents();
  }

  if (showForm) return <div className="studentFormPage">
    <DetailBar title={formStudent ? formStudent.name : 'Novo aluno'} backLabel="Voltar aos alunos" onBack={()=>{setShowForm(false);setFormStudent(null)}}/>
    <div className="heading"><div><h1>{formStudent ? `Editar · ${formStudent.name}` : 'Novo aluno'}</h1><p>{formStudent ? 'Atualiza os dados do aluno e a respetiva atribuição.' : 'Cria o registo real e envia o convite de acesso.'}</p></div></div>
    <div className="card pad studentFormPageCard"><StudentForm student={formStudent} trainers={trainers} currentUser={currentUser} onCancel={()=>{setShowForm(false);setFormStudent(null)}} onSaved={saved}/></div>
  </div>;

  if (activeStudent) return <StudentProfile student={activeStudent} currentUser={currentUser} trainers={trainers} assessments={data.assessments.filter(item => item.studentId === activeStudent.id)} onBack={()=>setStudentRoute('')} onEdit={()=>{setFormStudent(activeStudent);setShowForm(true)}} onRefresh={refreshStudents} onNavigate={onNavigate}/>;

  return <>
    {createdMessage !== null && <StudentCreatedDialog message={createdMessage} onClose={closeCreatedDialog}/>}
    <div ref={studentsHeaderRef} className="ultimateStudentsHeader"><div className="ultimateStudentsTitle"><h1>Os meus alunos</h1><p>{activeCount} {activeCount===1?'aluno ativo':'alunos ativos'}</p></div><div className="ultimateStudentsActions">{canJoinCode&&<JoinCodeButton trainerName={currentUser.name||'o teu PT'}/>}<button type="button" className="ultimateStudentsSearchToggle" aria-label="Pesquisar aluno" title="Pesquisar aluno" aria-expanded={searchOpen} onClick={()=>setSearchOpen(open=>!open)}><Search size={24}/></button><button type="button" className={`ultimateStudentsAdd${showFloatingAdd ? ' isFloating' : ''}`} aria-label="Adicionar aluno" title="Adicionar aluno" onClick={()=>{setFormStudent(null);setShowForm(true)}}><Plus size={25}/></button></div></div>
    {notice && <div className="successBanner"><CheckCircle2 size={18}/>{notice}</div>}
    <nav className="ufStudentTabs" role="tablist" aria-label="Filtrar alunos">
      <button type="button" role="tab" aria-selected={tab==='active'} className={tab==='active'?'isOn':''} onClick={()=>setTab('active')}>Ativos <span>{activeCount}</span></button>
      {canJoinCode&&<button type="button" role="tab" aria-selected={tab==='requests'} className={(tab==='requests'?'isOn':'')+(joinRows.length?' hasNew':'')} onClick={()=>setTab('requests')}>Pedidos <span>{joinRows.length}</span></button>}
      <button type="button" role="tab" aria-selected={tab==='inactive'} className={tab==='inactive'?'isOn':''} onClick={()=>setTab('inactive')}>Inativos <span>{inactiveCount}</span></button>
    </nav>
    {(error || studentsError) && <div className="errorBanner"><AlertTriangle size={18}/>{error || studentsError}</div>}
    {searchOpen&&<div className="ultimateStudentsSearch"><Search size={18}/><input autoFocus value={q} onChange={event=>setQ(event.target.value)} placeholder="Pesquisar aluno…" aria-label="Pesquisar aluno"/>{q&&<button type="button" onClick={()=>setQ('')} aria-label="Limpar pesquisa"><X size={18}/></button>}</div>}
    {tab==='requests' ? <PendingJoinRequests rows={joinRows} reload={reloadJoinRows} showTrainer={false} onDecided={refreshStudents} emptyAction={<JoinCodeSheetButton className="primary" trainerName={currentUser.name||'o teu PT'}>Ver o meu código e QR</JoinCodeSheetButton>}/> : studentsLoading ? <div className="card pad loadingCard"><div className="loader"/><p>A carregar alunos…</p></div> : list.length ? <div className="studentDirectoryGrid">{list.map(student=><article className="studentDirectoryCard ultimateStudentsListItem" key={student.id} onClick={()=>setStudentRoute(student.id)}><StudentPhoto student={student}/><div className="studentCardIdentity"><span className="ultimateStudentsStatus"><i className={student.active?'active':'inactive'}/>{student.active?'Ativo':'Inativo'}</span><h3>{student.name}</h3><p>{student.age ?? '—'} anos</p><small><CalendarDays size={14}/> {formatDate(student.birth)}</small></div>{tab==='active'&&<AttendanceRing summary={attendance} studentId={student.id}/>}<button className="secondary full" onClick={event=>{event.stopPropagation();setStudentRoute(student.id)}}>Entrar no perfil <ChevronRight size={16}/></button></article>)}</div> : tab==='inactive' ? <div className="emptyState card pad"><Users size={36}/><h2>Sem alunos inativos</h2><p>Os alunos desativados aparecem aqui.</p></div> : <div className="emptyState card pad"><Users size={36}/><h2>Sem alunos</h2><p>Cria o primeiro registo real. O aluno receberá um email para definir a palavra-passe.</p><button className="primary" onClick={()=>setShowForm(true)}><Plus size={17}/>Novo aluno</button></div>}
  </>;
}

export function StudentSelfHome({ student, assessments = [], onNavigate, onRefresh }) {
  const { currentUser, data } = useApp();
  const [editing, setEditing] = useState(false);
  const [trainers, setTrainers] = useState([]);
  const [notice, setNotice] = useState('');
  useEffect(()=>{fetchAvailableTrainers().then(setTrainers).catch(()=>{})},[]);
  if (!student) return <div className="emptyState card pad"><UserRound size={36}/><h2>Perfil do aluno indisponível</h2><p>Contacta a administração para concluir a associação da conta.</p></div>;
  const showAssessments=(student.assessmentPreference||'planned')==='planned';
  const professorUrl = whatsappUrl(student.primaryTrainer?.whatsappPhone, `Olá ${student.primaryTrainer?.name || 'Professor'}, sou ${student.name}.`);
  const publishedAssessments=[...assessments].filter(item=>item.status==='published').sort((a,b)=>a.date.localeCompare(b.date));
  const latestAssessment=publishedAssessments.at(-1);
  const previousAssessment=publishedAssessments.at(-2)||null;
  function exportLatestAssessment(){if(!latestAssessment){setNotice('Ainda não existe uma avaliação publicada para exportar.');return;}try{downloadAssessmentPdf(student,latestAssessment,previousAssessment);setNotice('PDF da avaliação exportado com sucesso.');}catch(err){setNotice(err.message||'Não foi possível exportar o PDF.')}}
  return <div className="studentSelfProfilePage">
    {notice&&<div className="successBanner"><CheckCircle2 size={18}/>{notice}</div>}
    <section className="studentSelfHero profileHeroV2"><StudentPhoto student={student} large/><div><span className="eyebrow">A MINHA ÁREA</span><h1>{student.name}</h1><p>{student.age ?? '—'} anos · {trackingLabels[student.trackingType] || 'Acompanhamento ULTIMATE FIT'}</p><div className="profileChips"><span>Professor: {student.primaryTrainer?.name || 'Por definir'}</span><span>{studentStatusLabels[student.status] || student.status}</span></div></div><div className="selfActions"><button onClick={()=>setEditing(true)}><Edit3/><span>Editar perfil</span></button>{showAssessments&&<button onClick={exportLatestAssessment} disabled={!latestAssessment}><FileText/><span>Exportar avaliação em PDF</span></button>}<button onClick={()=>professorUrl&&window.open(professorUrl,'_blank','noopener,noreferrer')} disabled={!professorUrl}><MessageCircle/><span>Falar com o professor</span></button></div></section>
    <TrainingActivityCalendar completions={(data.workoutCompletions||[]).filter(item=>item.studentId===student.id)}/>
    <ProfileModuleHub student={student} assessments={assessments} onNavigate={onNavigate} studentView/>
    <AssignedTrainerProfile trainer={student.primaryTrainer} studentName={student.name}/>
    <div className="grid two profileOverviewGrid">{showAssessments&&<AssessmentSnapshot assessments={assessments} onOpen={() => onNavigate?.('assessments',{studentId:student.id})}/>}<StudentGoalPanel student={student} editable={false} onRefresh={onRefresh}/></div>
    <ParqStatusCard studentId={student.id} studentName={student.name}/>
    {showAssessments&&<ProfileSummaryChart assessments={assessments}/>}
    <StudentDetailsPanel student={student} self/>
    {editing&&<Modal title="Editar o meu perfil" close={()=>setEditing(false)} wide><StudentForm student={student} trainers={trainers} currentUser={currentUser} onCancel={()=>setEditing(false)} onSaved={async message=>{setEditing(false);setNotice(message);await onRefresh?.()}}/></Modal>}
  </div>;
}