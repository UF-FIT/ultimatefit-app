import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import PageLoader from './PageLoader';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Archive, Check, Play, ArchiveRestore, CalendarDays, CheckCircle2, ChevronDown, ChevronRight,
  CirclePlay, Copy, Dumbbell, Edit3, Eye, FilePenLine, GripVertical, Layers3, LockKeyhole,
  ListPlus, MoreHorizontal, Plus, Save, Search, Timer, Trash2, UserRound, X
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import ExerciseMedia from './ExerciseMedia';
import StudentTrainingExperience from './StudentTrainingExperience';
import {
  archiveWorkoutPlan, restoreWorkoutPlan, canManageWorkoutPlans, deleteWorkoutPlanPermanently, formatSeconds, saveWorkoutPlan, recordWorkoutCompletion, updateWorkoutPlanSettings
} from '../lib/training';
import { getSessionStretchingRecommendations, stretchingRules } from '../lib/stretching';
import { showSuccessHud } from '../lib/successHud';
import '../styles/training-plans-fix.css';
import '../styles/plans-by-student.css';
import '../styles/plan-editor-wizard.css';
import '../styles/plan-viewer-actions.css';

const cx = (...items) => items.filter(Boolean).join(' ');
const workoutTitle = index => `Treino ${String.fromCharCode(65 + index)}`;
const normalizeWorkoutSessions = sessions => (sessions || []).map((session, index) => ({ ...session, title: workoutTitle(index) }));

function Badge({ children, tone = 'gray' }) { return <span className={`badge ${tone}`}>{children}</span>; }
function Card({ children, className = '' }) { return <div className={cx('card', className)}>{children}</div>; }

function emptyItem() {
  return { exerciseId: '', manualName: '', sets: 3, reps: '10', durationSeconds: '', restSeconds: 60, tempo: '', loadText: '', notes: '' };
}

function emptyBlock(type = 'standard') {
  return { type, title: '', rounds: 1, restAfterSeconds: '', items: [emptyItem()] };
}
function emptySession(index = 0) {
  return { title: workoutTitle(index), description: '', blocks: [emptyBlock()] };
}
function emptyPlan(studentId = '') {
  return { id: '', studentId, title: '', description: '', goal: '', status: 'draft', active: true, startDate: '', endDate: '', autoStretchingEnabled: true, sessions: [emptySession(0)] };
}
function deepCopyPlan(plan) {
  const clone = JSON.parse(JSON.stringify(plan));
  return { ...clone, sessions: normalizeWorkoutSessions(clone.sessions) };
}
function duplicatePlanFor(plan, studentId) {
  const clone = deepCopyPlan(plan);
  return {
    ...clone,
    id: '',
    studentId: studentId || clone.studentId,
    title: `Cópia de ${clone.title}`,
    status: 'draft',
    active: true,
    publishedAt: null,
    archivedAt: null,
    createdAt: null,
    updatedAt: null,
  };
}
function planStatus(plan) {
  if (plan.status === 'archived') return ['Arquivado', 'gray'];
  if (plan.status === 'published') return [plan.active ? 'Publicado · ativo' : 'Publicado', 'green'];
  return ['Rascunho', 'yellow'];
}
function getExerciseMedia(exercise, compact = false) {
  return <ExerciseMedia exercise={exercise} compact={compact}/>;
}

function itemExerciseName(item) { return item?.exercise?.name || item?.manualName || 'Exercício'; }
function localToday() { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }

function ExercisePrescription({ item }) {
  const details = [];
  if (item.sets) details.push(`${item.sets} séries`);
  if (item.reps) details.push(`${item.reps} reps`);
  if (item.durationSeconds) details.push(formatSeconds(item.durationSeconds));
  if (item.restSeconds) details.push(`descanso ${formatSeconds(item.restSeconds)}`);
  return <div className="prescriptionLine">{details.join(' · ') || 'Prescrição por definir'}</div>;
}

function AutomaticStretching({ session, studentFacing = false }) {
  const recommendations = getSessionStretchingRecommendations(session);
  const [openStretch, setOpenStretch] = useState(null);
  if (!recommendations.length) return null;

  return <section className="automaticStretching">
    <div className="automaticStretchingHead">
      <div>
        <span className="eyebrow">RECUPERAÇÃO</span>
        <h3>Alongamentos recomendados</h3>
        <p>{studentFacing ? 'Realiza estes alongamentos no final do treino.' : 'Selecionados automaticamente a partir dos grupos musculares trabalhados neste treino.'}</p>
      </div>
      {!studentFacing && <span className="autoStretchBadge">AUTOMÁTICO</span>}
    </div>

    <div className="stretchingRules">
      {stretchingRules.map(rule => <div key={rule.label}><strong>{rule.label}</strong><span>{rule.detail}</span></div>)}
    </div>

    <div className="stretchingGrid">
      {recommendations.map(stretch => <article className="stretchingCard" key={stretch.key}>
        <button type="button" className="stretchingImage" onClick={() => setOpenStretch(stretch)} aria-label={`Ampliar alongamento de ${stretch.title}`}>
          <img src={stretch.image} alt={`Alongamento — ${stretch.title}`} loading="lazy"/>
          <span className="stretchingZoomHint">Ampliar</span>
        </button>
        <div className="stretchingCopy">
          <div className="stretchingTitleRow"><div><small>ALONGAMENTO</small><h4>{stretch.title}</h4></div><span>20–30 s</span></div>
          <b>{stretch.subtitle}</b>
          <p>{stretch.description}</p>
          {!studentFacing && !!stretch.matchedGroups?.length && <div className="stretchingReason">Incluído porque treinaste: {stretch.matchedGroups.join(', ')}</div>}
        </div>
      </article>)}
    </div>

    <div className="stretchingSafety"><CheckCircle2 size={17}/><span><b>Alongar não deve doer.</b> Mantém uma tensão confortável, respira normalmente e evita movimentos bruscos.</span></div>

    {openStretch && <div className="overlay stretchingLightbox" onClick={() => setOpenStretch(null)}>
      <div className="stretchingLightboxCard" onClick={event => event.stopPropagation()}>
        <button className="iconButton stretchingLightboxClose" onClick={() => setOpenStretch(null)} aria-label="Fechar"><X/></button>
        <div className="stretchingLightboxImage"><img src={openStretch.image} alt={`Alongamento — ${openStretch.title}`}/></div>
        <div className="stretchingLightboxCopy"><span className="eyebrow">ALONGAMENTO</span><h3>{openStretch.title}</h3><b>{openStretch.subtitle}</b><p>{openStretch.description}</p><strong>20–30 s · 1–2 séries por lado</strong></div>
      </div>
    </div>}
  </section>;
}

// Ações do professor sobre o plano: Editar e Publicar sempre à vista, o resto no menu "…".
function PlanMainActions({ plan, busy, onEdit, onPublish, onRestore }) {
  return <>
    <button type="button" className="secondary" disabled={Boolean(busy)} onClick={onEdit}><Edit3 size={17}/>Editar</button>
    {plan.status === 'archived'
      ? <button type="button" className="primary" disabled={Boolean(busy)} onClick={onRestore}><ArchiveRestore size={17}/>{plan.publishedAt ? 'Reativar plano' : 'Restaurar rascunho'}</button>
      : plan.status === 'published'
        ? <span className="planPublishedState" role="status"><CheckCircle2 size={17}/>Publicado</span>
        : <button type="button" className="primary" disabled={Boolean(busy)} onClick={onPublish}><Check size={18}/>{busy === 'status' ? 'A publicar…' : 'Publicar plano'}</button>}
  </>;
}

function PlanMoreMenu({ plan, busy, onPreview, onDuplicate, onUnpublish, onArchive, onDelete }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  const choose = action => () => { setOpen(false); action(); };
  return <div className="planMoreMenu">
    <button type="button" className="planMoreButton" aria-label="Mais ações do plano" aria-haspopup="menu" aria-expanded={open} disabled={Boolean(busy)} onClick={() => setOpen(value => !value)}><MoreHorizontal size={20}/></button>
    {open && <>
      <div className="planMoreBackdrop" onClick={() => setOpen(false)}/>
      <div className="planMoreList" role="menu">
        <button type="button" role="menuitem" onClick={choose(onPreview)}><Eye size={17}/>Ver como aluno</button>
        <button type="button" role="menuitem" onClick={choose(onDuplicate)}><Copy size={17}/>Duplicar plano</button>
        {plan.status === 'published' && <button type="button" role="menuitem" onClick={choose(onUnpublish)}><FilePenLine size={17}/>Passar a rascunho</button>}
        {plan.status !== 'archived' && <button type="button" role="menuitem" onClick={choose(onArchive)}><Archive size={17}/>Arquivar</button>}
        <button type="button" role="menuitem" className="danger" onClick={choose(onDelete)}><Trash2 size={17}/>Eliminar definitivamente</button>
      </div>
    </>}
  </div>;
}

function PlanViewer({ plan, student, canManage, readOnlyReason = '', blockTypes = [], onBack, onEdit, busy = '', actionError = '', onPublish, onUnpublish, onToggleStretching, onArchive, onRestore, onDelete, onDuplicate, onPreview, previewMode = false, onExitPreview, studentView = false, completions = [], completionBusy = false, onCompleteSession }) {
  const [openExercise, setOpenExercise] = useState(null);
  const [label, tone] = planStatus(plan);
  const typeByCode = Object.fromEntries(blockTypes.map(type => [type.code, type]));
  const todayCompletion = completions.find(item => item.completedOn === localToday());
  const mainActions = canManage ? <PlanMainActions plan={plan} busy={busy} onEdit={onEdit} onPublish={onPublish} onRestore={onRestore}/> : null;
  return <div className={cx('trainingViewer', canManage && 'planManaged', previewMode && 'studentPreviewMode')} data-student-id={plan.studentId || student?.id || ''}>
    {previewMode ? <div className="studentPreviewBanner"><div><Eye size={18}/><span><b>Pré-visualização · visão do aluno</b><small>Estás a ver este plano sem os controlos de edição do professor.</small></span></div><button className="secondary" onClick={onExitPreview}>Voltar à visão do professor</button></div> : <button className="backButton" onClick={onBack}><ArrowLeft size={17}/>Voltar aos planos</button>}
    <section className="trainingPlanHero card pad">
      <div>
        <span className="eyebrow">PLANO DE TREINO</span>
        <h1>{plan.title}</h1>
        <p>{plan.description || plan.goal || 'Plano de treino individual.'}</p>
        <div className="trainingHeroMeta">
          <Badge tone={tone}>{canManage && plan.status === 'draft' ? 'Rascunho · o aluno não vê' : label}</Badge>
          {student && <span><UserRound size={14}/>{student.name}</span>}
          {(plan.startDate || plan.endDate) && <span><CalendarDays size={14}/>{plan.startDate || '—'} → {plan.endDate || '—'}</span>}
        </div>
      </div>
      {canManage && <PlanMoreMenu plan={plan} busy={busy} onPreview={onPreview} onDuplicate={onDuplicate} onUnpublish={onUnpublish} onArchive={onArchive} onDelete={onDelete}/>}
      {canManage && <div className="planHeroControls">
        <div className="ufWizSwitch planStretchSwitch">
          <div><b>Alongamentos automáticos</b><small>Junta alongamentos no fim de cada treino.</small></div>
          <label className="switchControl" title="Ativar ou desativar alongamentos automáticos"><input type="checkbox" aria-label="Alongamentos automáticos" checked={plan.autoStretchingEnabled !== false} disabled={Boolean(busy)} onChange={event => onToggleStretching(event.target.checked)}/><span aria-hidden="true"></span></label>
        </div>
        <div className="planActionsInline">{mainActions}</div>
      </div>}
      {canManage && actionError && <div className="errorBanner planActionError" role="alert">{actionError}</div>}
    </section>
    {canManage && createPortal(<div className="planActionsBar">{mainActions}</div>, document.body)}
    {readOnlyReason && !studentView && !previewMode && <div className="trainingReadOnlyBanner"><LockKeyhole size={18}/><div><b>Plano em modo só de leitura</b><span>{readOnlyReason}</span></div></div>}

    <div className="trainingSessionsView">
      {plan.sessions.map((session, sessionIndex) => <section className="card pad trainingSessionView" key={session.id || sessionIndex}>
        <div className="trainingSessionTitle"><div><h2>{workoutTitle(sessionIndex)}</h2>{session.description && <p>{session.description}</p>}</div><Dumbbell/></div>
        <div className="trainingBlocksView">
          {session.blocks.map((block, blockIndex) => { const definition = typeByCode[block.type] || { name:block.type, supportsRounds:block.type !== 'standard' }; return <div className={cx('trainingBlockView', block.type, block.type !== 'standard' && 'special')} key={block.id || blockIndex}>
            <div className="trainingBlockHeading"><div><Badge tone={block.type === 'standard' ? 'gray' : 'yellow'}>{definition.name}</Badge>{block.title && <b>{block.title}</b>}</div>{definition.supportsRounds && <span>{block.rounds || 1} volta(s){block.restAfterSeconds ? ` · ${formatSeconds(block.restAfterSeconds)} após bloco` : ''}</span>}</div>
            {block.items.map((item, itemIndex) => <button className={cx('trainingExerciseView', item.manualName && 'manual')} key={item.id || itemIndex} onClick={() => item.exercise && setOpenExercise(item)}>
              <div className="trainingExerciseThumb"><ExerciseMedia exercise={item.exercise || { name:item.manualName, group:'Texto livre' }} compact manual={!item.exercise}/></div>
              <div className="trainingExerciseCopy"><div><b>{itemExerciseName(item)}</b>{item.exercise && <ChevronRight size={17}/>}</div><small>{item.exercise ? `${item.exercise.group || ''}${item.exercise.equipment ? ` · ${item.exercise.equipment}` : ''}` : 'Texto livre · sem vídeo demonstrativo'}</small><ExercisePrescription item={item}/>{item.loadText && <span>Carga: {item.loadText}</span>}{item.notes && <p>{item.notes}</p>}</div>
            </button>)}
          </div>})}
        </div>
        {plan.autoStretchingEnabled !== false && <AutomaticStretching session={session} studentFacing={studentView || previewMode}/>} 
        {(studentView || previewMode) && <div className="trainingCompleteArea">{todayCompletion ? <div className="trainingCompletedToday"><CheckCircle2 size={20}/><div><b>Treino registado hoje</b><small>{todayCompletion.source==='trainer'?'Registado pelo teu professor.':'Marcado por ti como concluído.'}</small></div></div> : <button className="completeWorkoutButton" disabled={previewMode || completionBusy} onClick={()=>onCompleteSession?.(session)}><CheckCircle2 size={20}/>{previewMode?'Treino concluído':'Marcar treino como concluído'}</button>}</div>}
      </section>)}
    </div>

    {openExercise && <div className="overlay" onClick={() => setOpenExercise(null)}><div className="modal exerciseDemoModal" onClick={event => event.stopPropagation()}><div className="title"><div><span className="eyebrow">DEMONSTRAÇÃO</span><h2>{openExercise.exercise?.name}</h2></div><button className="iconButton" onClick={() => setOpenExercise(null)}><X/></button></div><div className="exerciseDemoMedia">{getExerciseMedia(openExercise.exercise, false)}</div><p>{openExercise.exercise?.description || 'Segue as indicações do teu professor.'}</p>{openExercise.exercise?.instructions && <div className="notice">{openExercise.exercise.instructions}</div>}<ExercisePrescription item={openExercise}/>{openExercise.notes && <div className="trainingNotes"><b>Notas do professor</b><p>{openExercise.notes}</p></div>}</div></div>}
  </div>;
}

function ExercisePicker({ item, exercises, onChange, libraryOnly = false, emptyLabel = 'Pesquisar e selecionar exercício…' }) {
  const selected = exercises.find(exercise => exercise.id === item.exerciseId) || item.exercise || null;
  const initialMode = item.manualName && !item.exerciseId ? 'manual' : 'library';
  const [mode, setMode] = useState(initialMode);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('Todos');
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState(null);

  const groups = useMemo(() => ['Todos', ...Array.from(new Set(exercises.filter(ex => ex.active).map(ex => ex.group).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'pt'))], [exercises]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises
      .filter(ex => ex.active)
      .filter(ex => group === 'Todos' || ex.group === group)
      .filter(ex => !q || ex.name.toLowerCase().includes(q) || (ex.aliases || []).some(alias => alias.toLowerCase().includes(q)))
      .sort((a,b) => {
        if (!q) return a.name.localeCompare(b.name,'pt');
        const aStart = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const bStart = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return aStart - bStart || a.name.localeCompare(b.name,'pt');
      })
      .slice(0, 36);
  }, [exercises, query, group]);

  function selectExercise(exercise) {
    onChange({ exerciseId: exercise.id, manualName: '' });
    setQuery(''); setOpen(false);
  }
  function changeMode(next) {
    setMode(next); setOpen(false); setQuery('');
    if (next === 'manual') onChange({ exerciseId:'', manualName:item.manualName || '' });
    else onChange({ exerciseId:item.exerciseId || '', manualName:'' });
  }

  return <div className="exercisePicker">
    {!libraryOnly && <div className="exercisePickerModes">
      <button type="button" className={mode==='library'?'active':''} onClick={()=>changeMode('library')}><Search size={14}/>Biblioteca</button>
      <button type="button" className={mode==='manual'?'active':''} onClick={()=>changeMode('manual')}><FilePenLine size={14}/>Texto livre</button>
    </div>}

    {mode === 'manual' ? <div className="manualExerciseInput">
      <input value={item.manualName || ''} onChange={event=>onChange({exerciseId:'',manualName:event.target.value})} placeholder="Escrever nome do exercício…"/>
      <small>O aluno verá apenas este nome e a prescrição. Não será enviado vídeo demonstrativo.</small>
    </div> : <>
      {selected && <div className="selectedExerciseCard">
        <button type="button" className="selectedExerciseThumb exercisePickerThumbButton" aria-label={'Ver vídeo de '+selected.name} onClick={()=>setPreview(selected)}><ExerciseMedia exercise={selected} compact/><span className="exercisePickerPlayBadge"><Play size={14}/></span></button>
        <div><b>{selected.name}</b><small>{selected.group}{selected.equipment ? ` · ${selected.equipment}` : ''}</small></div>
        <button type="button" className="secondary" onClick={()=>setOpen(current=>!current)}>{open?'Fechar':'Alterar'}</button>
      </div>}
      {!selected && <button type="button" className="exercisePickerOpen" onClick={()=>setOpen(true)}><Search size={16}/><span>{emptyLabel}</span></button>}
      {open && <div className="exercisePickerPanel">
        <div className="exercisePickerFilters">
          <div className="search"><Search size={16}/><input autoFocus value={query} onChange={event=>setQuery(event.target.value)} placeholder="Ex.: agachamento…"/></div>
          <select value={group} onChange={event=>setGroup(event.target.value)}>{groups.map(name=><option value={name} key={name}>{name}</option>)}</select>
        </div>
        <div className="exercisePickerHint">{query ? `${results.length} resultado(s) visíveis` : group !== 'Todos' ? `Exercícios de ${group}` : 'Escreve para encontrar rapidamente um exercício ou escolhe um grupo muscular.'}</div>
        <div className="exercisePickerResults">
          {results.map(exercise=><div className="exercisePickerResultRow" key={exercise.id}><button type="button" className="exercisePickerResult" onClick={()=>selectExercise(exercise)}>
            <span className="exercisePickerResultThumb"><ExerciseMedia exercise={exercise} compact/></span>
            <span><b>{exercise.name}</b><small>{exercise.group}{exercise.equipment ? ` · ${exercise.equipment}` : ''}</small></span>
          </button><button type="button" className="exercisePickerPreviewButton" aria-label={'Ver vídeo de '+exercise.name} onClick={()=>setPreview(exercise)}><Play size={16}/><span>Ver</span></button></div>)}
          {results.length===0 && <div className="exercisePickerEmpty">Nenhum exercício encontrado com estes filtros.</div>}
        </div>
      </div>}
    </>}
    {preview && createPortal(<div className="overlay exercisePreviewOverlay" onClick={()=>setPreview(null)}><div className="modal exerciseDemoModal exercisePreviewModal" onClick={event=>event.stopPropagation()}>
      <div className="title"><div><span className="eyebrow">PRÉ-VISUALIZAÇÃO</span><h2>{preview.name}</h2></div><button type="button" className="iconButton" aria-label="Fechar" onClick={()=>setPreview(null)}><X/></button></div>
      <div className="exerciseDemoMedia"><ExerciseMedia exercise={preview}/></div>
      <p>{[preview.group, preview.equipment].filter(Boolean).join(' · ')}</p>
      {preview.description && <p>{preview.description}</p>}
      <div className="exercisePreviewActions"><button type="button" className="secondary" onClick={()=>setPreview(null)}>Voltar</button>{(item.exerciseId!==preview.id) && <button type="button" className="primary" onClick={()=>{selectExercise(preview);setPreview(null);}}><Check size={16}/>Escolher este exercício</button>}</div>
    </div></div>, document.body)}
  </div>;
}

function PlanEditor({ initialPlan, students, exercises, blockTypes = [], onCancel, onSaved }) {
  const { refreshTraining } = useApp();
  const [draft, setDraft] = useState(() => deepCopyPlan(initialPlan));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [step, setStep] = useState(() => initialPlan?.id ? 2 : 1);
  const [sessionIdx, setSessionIdx] = useState(0);
  const [openItem, setOpenItem] = useState('');

  const activeBlockTypes = useMemo(() => blockTypes.filter(type => type.active), [blockTypes]);
  const typeByCode = useMemo(() => Object.fromEntries(blockTypes.map(type => [type.code, type])), [blockTypes]);
  const selectedStudent = useMemo(() => students.find(student => student.id === draft.studentId) || null, [students, draft.studentId]);
  const selectedStudentInitials = selectedStudent?.name?.split(' ').map(part => part[0]).slice(0, 2).join('') || 'AL';
  const selectedStudentPhoto = selectedStudent?.photoUrl || selectedStudent?.thumbUrl || '';

  function patchPlan(patch) { setDraft(current => ({ ...current, ...patch })); }
  function patchSession(sessionIndex, patch) { setDraft(current => ({ ...current, sessions: current.sessions.map((session,index) => index === sessionIndex ? { ...session, ...patch } : session) })); }
  function patchBlock(sessionIndex, blockIndex, patch) { setDraft(current => ({ ...current, sessions: current.sessions.map((session,index) => index !== sessionIndex ? session : { ...session, blocks: session.blocks.map((block,bIndex) => bIndex === blockIndex ? { ...block, ...patch } : block) }) })); }
  function patchItem(sessionIndex, blockIndex, itemIndex, patch) { setDraft(current => ({ ...current, sessions: current.sessions.map((session,index) => index !== sessionIndex ? session : { ...session, blocks: session.blocks.map((block,bIndex) => bIndex !== blockIndex ? block : { ...block, items: block.items.map((item,iIndex) => iIndex === itemIndex ? { ...item, ...patch } : item) }) }) })); }

  function addSession() {
    setDraft(current => ({ ...current, sessions: [...normalizeWorkoutSessions(current.sessions), emptySession(current.sessions.length)] }));
  }
  function removeSession(index) {
    setDraft(current => {
      if (current.sessions.length === 1) return current;
      return { ...current, sessions: normalizeWorkoutSessions(current.sessions.filter((_, i) => i !== index)) };
    });
  }
  function addBlock(sessionIndex, type='standard') { setDraft(current => ({ ...current, sessions: current.sessions.map((session,index) => index === sessionIndex ? { ...session, blocks: [...session.blocks, emptyBlock(type)] } : session) })); }
  function removeBlock(sessionIndex, blockIndex) { setDraft(current => ({ ...current, sessions: current.sessions.map((session,index) => index !== sessionIndex ? session : { ...session, blocks: session.blocks.filter((_,i) => i !== blockIndex) }) })); }
  function addItem(sessionIndex, blockIndex) { setDraft(current => ({ ...current, sessions: current.sessions.map((session,index) => index !== sessionIndex ? session : { ...session, blocks: session.blocks.map((block,bIndex) => bIndex !== blockIndex ? block : { ...block, items: [...block.items, emptyItem()] }) }) })); }
  function removeItem(sessionIndex, blockIndex, itemIndex) { setDraft(current => ({ ...current, sessions: current.sessions.map((session,index) => index !== sessionIndex ? session : { ...session, blocks: session.blocks.map((block,bIndex) => bIndex !== blockIndex ? block : { ...block, items: block.items.filter((_,i) => i !== itemIndex) }) }) })); }

  async function submit(status) {
    setError('');
    if (!draft.studentId) { setError('Seleciona o aluno.'); return; }
    if (!draft.title.trim()) { setError('Indica o nome do plano.'); return; }
    setBusy(true);
    try {
      const normalizedDraft = { ...draft, sessions: normalizeWorkoutSessions(draft.sessions) };
      const id = await saveWorkoutPlan({ ...normalizedDraft, status });
      await refreshTraining();
      onSaved(id);
    } catch (err) { setError(err.message || 'Não foi possível guardar o plano.'); }
    finally { setBusy(false); }
  }

  // Um plano já publicado guarda-se como publicado: nunca desaparece ao aluno por engano.
  const isPublished = Boolean(initialPlan?.id) && initialPlan.status === 'published';
  const stepTitles = ['Dados do plano', 'Treinos', isPublished ? 'Rever e guardar' : 'Rever e publicar'];
  const goStep = next => {
    setError('');
    if (next > 1 && !draft.studentId) { setStep(1); setError('Seleciona o aluno.'); return; }
    if (next > 1 && !draft.title.trim()) { setStep(1); setError('Indica o nome do plano.'); return; }
    setStep(next); window.scrollTo({ top: 0 });
  };
  const session = draft.sessions[Math.min(sessionIdx, draft.sessions.length - 1)];
  const currentSessionIndex = Math.min(sessionIdx, draft.sessions.length - 1);
  const exerciseById = id => exercises.find(exercise => exercise.id === id);
  const itemName = item => exerciseById(item.exerciseId)?.name || item.manualName || 'Escolher exercício';
  const itemSummary = item => {
    const volume = item.reps ? `${item.sets || 1} × ${item.reps}` : item.durationSeconds ? `${item.sets || 1} × ${item.durationSeconds}s` : `${item.sets || 1} série(s)`;
    return volume + (item.restSeconds !== '' && item.restSeconds != null ? ` · descanso ${item.restSeconds}s` : '');
  };
  const shortDate = value => value ? value.slice(8, 10) + '/' + value.slice(5, 7) : '';
  const subtitle = [selectedStudent?.name, draft.title, draft.startDate ? shortDate(draft.startDate) + (draft.endDate ? ' → ' + shortDate(draft.endDate) : '') : ''].filter(Boolean).join(' · ');
  const missing = draft.sessions.reduce((n, sess) => n + sess.blocks.reduce((m, block) => m + block.items.filter(item => !item.exerciseId && !item.manualName).length, 0), 0);
  function addItemOpen(sessionIndex, blockIndex, count) { addItem(sessionIndex, blockIndex); setOpenItem(`${sessionIndex}-${blockIndex}-${count}`); }

  return <div className="trainingEditor ufWiz">
    <div className="ufWizTop">
      <button type="button" className="ufWizBack" onClick={() => step === 1 ? onCancel() : goStep(step - 1)}><ArrowLeft size={16}/>{step === 1 ? 'Cancelar' : 'Anterior'}</button>
      <span>Passo {step} de 3</span>
    </div>
    <h1 className="ufWizTitle">{step === 1 ? (draft.id ? 'Editar plano' : 'Novo plano') : stepTitles[step - 1]}</h1>
    {step > 1 && subtitle && <p className="ufWizSub">{subtitle}</p>}
    <div className="ufWizSteps" role="tablist">{stepTitles.map((title, index) => <button key={title} type="button" role="tab" aria-label={title} aria-selected={step === index + 1} className={step >= index + 1 ? 'on' : ''} onClick={() => goStep(index + 1)}/>)}</div>
    {error && <div className="errorBanner">{error}</div>}

    {step === 1 && <section className="ufWizCard"><div className="formGrid">
      <label>Aluno*<select value={draft.studentId} onChange={event => patchPlan({ studentId: event.target.value })}><option value="">Selecionar aluno</option>{students.map(student => <option value={student.id} key={student.id}>{student.name}</option>)}</select></label>
      <label>Título do plano*<input value={draft.title} onChange={event => patchPlan({ title: event.target.value })} placeholder="Ex.: Fase 1 · Força e mobilidade"/></label>
      <label>Data de início<input type="date" value={draft.startDate || ''} onChange={event => patchPlan({ startDate: event.target.value })}/></label>
      <label>Data de fim<input type="date" value={draft.endDate || ''} onChange={event => patchPlan({ endDate: event.target.value })}/></label>
      <label className="wide">Objetivo do plano<input value={draft.goal} onChange={event => patchPlan({ goal: event.target.value })} placeholder="Ex.: ganho de força, hipertrofia…"/></label>
      <label className="wide">Notas gerais<textarea value={draft.description} onChange={event => patchPlan({ description: event.target.value })} placeholder="Indicações gerais para o aluno."/></label>
      <div className="wide ufWizSwitch">
        <div><b>Alongamentos automáticos</b><small>No final de cada treino, a app junta os alongamentos dos músculos trabalhados.</small></div>
        <label className="switchControl" title="Ativar ou desativar alongamentos automáticos"><input type="checkbox" checked={draft.autoStretchingEnabled !== false} onChange={event => patchPlan({ autoStretchingEnabled: event.target.checked })}/><span aria-hidden="true"></span></label>
      </div>
    </div></section>}

    {step === 2 && <>
      <div className="ufWizTabs">{draft.sessions.map((sess, index) => <button key={sess.id || index} type="button" className={index === currentSessionIndex ? 'on' : ''} onClick={() => { setSessionIdx(index); setOpenItem(''); }}>{String.fromCharCode(65 + index)}{sess.description ? ' · ' + sess.description : ''}</button>)}<button type="button" className="add" aria-label="Adicionar treino" onClick={() => { addSession(); setSessionIdx(draft.sessions.length); setOpenItem(''); }}><Plus size={16}/></button></div>
      <div className="ufWizSessionHead"><input value={session.description} onChange={event => patchSession(currentSessionIndex, { description: event.target.value })} placeholder={`Nome do ${workoutTitle(currentSessionIndex)} (ex.: Full Body)`} aria-label="Nome do treino"/>{draft.sessions.length > 1 && <button type="button" className="ufWizIcon danger" title="Remover treino" onClick={() => { removeSession(currentSessionIndex); setSessionIdx(0); setOpenItem(''); }}><Trash2 size={16}/></button>}</div>
      {session.blocks.map((block, blockIndex) => {
        const special = block.type !== 'standard';
        return <section key={block.id || blockIndex} className={cx('ufWizBlock', special && 'special')}>
          {(special || session.blocks.length > 1) && <div className="ufWizBlockHead"><select value={block.type} onChange={event => patchBlock(currentSessionIndex, blockIndex, { type: event.target.value })}>{activeBlockTypes.map(type => <option value={type.code} key={type.code}>{type.name}</option>)}</select>{(typeByCode[block.type]?.supportsRounds ?? special) && <><label>Voltas<input type="number" min="1" max="50" value={block.rounds} onChange={event => patchBlock(currentSessionIndex, blockIndex, { rounds: event.target.value })}/></label><label>Descanso<input type="number" min="0" value={block.restAfterSeconds} onChange={event => patchBlock(currentSessionIndex, blockIndex, { restAfterSeconds: event.target.value })} placeholder="seg"/></label></>}<button type="button" className="ufWizIcon danger" title="Remover bloco" onClick={() => removeBlock(currentSessionIndex, blockIndex)}><Trash2 size={15}/></button></div>}
          {block.items.map((item, itemIndex) => {
            const key = `${currentSessionIndex}-${blockIndex}-${itemIndex}`;
            const open = openItem === key;
            const exercise = exerciseById(item.exerciseId);
            return <div key={item.id || itemIndex} className={cx('ufWizItem', open && 'open')}>
              <button type="button" className="ufWizItemRow" onClick={() => setOpenItem(open ? '' : key)}>
                <span className="ufWizNum">{itemIndex + 1}</span>
                <span className="ufWizThumb">{exercise ? <ExerciseMedia exercise={exercise} compact/> : <Dumbbell size={18}/>}</span>
                <span className="ufWizItemText"><b className={!item.exerciseId && !item.manualName ? 'empty' : ''}>{itemName(item)}</b><small>{itemSummary(item)}{item.alternativeExerciseId ? ' · alt.: ' + (exerciseById(item.alternativeExerciseId)?.name || '') : ''}</small></span>
                <ChevronDown size={18} className="ufWizChevron"/>
              </button>
              {open && <div className="ufWizItemEdit trainingItemEditor">
                <ExercisePicker item={item} exercises={exercises} onChange={patch => patchItem(currentSessionIndex, blockIndex, itemIndex, patch)}/>
                {item.exerciseId && <div className="ufWizAlt"><span>Exercício alternativo <small>(opcional · o aluno pode trocar durante o treino)</small></span>
                  <ExercisePicker key={'alt-' + (item.alternativeExerciseId || 'none')} libraryOnly emptyLabel="Escolher alternativa…" item={{ exerciseId: item.alternativeExerciseId || '', manualName: '' }} exercises={exercises.filter(exercise => exercise.id !== item.exerciseId)} onChange={patch => patchItem(currentSessionIndex, blockIndex, itemIndex, { alternativeExerciseId: patch.exerciseId || '' })}/>
                  {item.alternativeExerciseId && <button type="button" className="ufWizLink danger" onClick={() => patchItem(currentSessionIndex, blockIndex, itemIndex, { alternativeExerciseId: '' })}><X size={14}/>Remover alternativa</button>}
                </div>}
                <div className="trainingPrescriptionGrid"><label>Séries<input type="number" min="1" value={item.sets ?? ''} onChange={event => patchItem(currentSessionIndex, blockIndex, itemIndex, { sets: event.target.value })}/></label><label>Repetições<input value={item.reps} onChange={event => patchItem(currentSessionIndex, blockIndex, itemIndex, { reps: event.target.value })} placeholder="10-12"/></label><label>Duração (seg)<input type="number" min="0" value={item.durationSeconds ?? ''} onChange={event => patchItem(currentSessionIndex, blockIndex, itemIndex, { durationSeconds: event.target.value })}/></label><label>Descanso (seg)<input type="number" min="0" value={item.restSeconds ?? ''} onChange={event => patchItem(currentSessionIndex, blockIndex, itemIndex, { restSeconds: event.target.value })}/></label><label>Tempo<input value={item.tempo} onChange={event => patchItem(currentSessionIndex, blockIndex, itemIndex, { tempo: event.target.value })} placeholder="3-1-1"/></label><label>Carga<input value={item.loadText} onChange={event => patchItem(currentSessionIndex, blockIndex, itemIndex, { loadText: event.target.value })} placeholder="20 kg / moderada"/></label><label className="wide">Notas<input value={item.notes} onChange={event => patchItem(currentSessionIndex, blockIndex, itemIndex, { notes: event.target.value })} placeholder="Indicações técnicas ou adaptações"/></label></div>
                <div className="ufWizItemActions"><button type="button" className="ufWizLink danger" onClick={() => { removeItem(currentSessionIndex, blockIndex, itemIndex); setOpenItem(''); }}><Trash2 size={15}/>Remover</button><button type="button" className="primary" onClick={() => setOpenItem('')}><Check size={16}/>Feito</button></div>
              </div>}
            </div>;
          })}
          <button type="button" className="ufWizAdd" onClick={() => addItemOpen(currentSessionIndex, blockIndex, block.items.length)}><Plus size={16}/>Adicionar exercício{special ? ' ao ' + (typeByCode[block.type]?.name || 'bloco').toLowerCase() : ''}</button>
        </section>;
      })}
      <div className="ufWizBlockTypes"><span>Adicionar bloco:</span>{activeBlockTypes.map(type => <button type="button" key={type.code} onClick={() => addBlock(currentSessionIndex, type.code)}>{type.code === 'standard' ? <Plus size={14}/> : type.code === 'circuit' ? <CirclePlay size={14}/> : <Layers3 size={14}/>}{type.name}</button>)}</div>
    </>}

    {step === 3 && <>
      <section className="ufWizCard ufWizReview">
        <div className="ufWizReviewHead"><span className="ufWizAvatar">{selectedStudentPhoto ? <img src={selectedStudentPhoto} alt=""/> : selectedStudentInitials}</span><div><b>{draft.title || 'Plano sem título'}</b><small>{selectedStudent?.name || 'Sem aluno'}{draft.startDate ? ' · ' + shortDate(draft.startDate) + (draft.endDate ? ' → ' + shortDate(draft.endDate) : '') : ''}</small>{draft.goal && <small>{draft.goal}</small>}</div><button type="button" className="ufWizIcon" title="Editar dados" onClick={() => goStep(1)}><Edit3 size={15}/></button></div>
        <small className="ufWizMeta">{draft.sessions.length} treino(s) · alongamentos automáticos {draft.autoStretchingEnabled !== false ? 'ligados' : 'desligados'}</small>
      </section>
      {missing > 0 && <div className="errorBanner">{missing} exercício(s) ainda sem nome. Volta aos Treinos para os completar ou remover.</div>}
      {draft.sessions.map((sess, sessionIndex) => <section key={sess.id || sessionIndex} className="ufWizCard">
        <div className="ufWizReviewSession"><b>{workoutTitle(sessionIndex)}{sess.description ? ' · ' + sess.description : ''}</b><button type="button" className="ufWizLink" onClick={() => { setSessionIdx(sessionIndex); goStep(2); }}>Editar</button></div>
        {sess.blocks.map((block, blockIndex) => <div key={block.id || blockIndex} className={cx('ufWizReviewBlock', block.type !== 'standard' && 'special')}>{block.type !== 'standard' && <span className="ufWizTag">{typeByCode[block.type]?.name || block.type}{block.rounds > 1 ? ' · ' + block.rounds + ' voltas' : ''}</span>}{block.items.map((item, itemIndex) => <div key={item.id || itemIndex} className="ufWizReviewItem"><span>{itemName(item)}</span><small>{itemSummary(item)}</small></div>)}</div>)}
      </section>)}
    </>}

    <div className="trainingStickyActions ufWizBar">
      {step < 3 ? <>
        <button type="button" className="secondary" disabled={busy} onClick={() => step === 1 ? onCancel() : submit(isPublished ? 'published' : 'draft')}>{step === 1 ? 'Cancelar' : <><Save size={16}/>{isPublished ? 'Guardar' : 'Guardar rascunho'}</>}</button>
        <button type="button" className="primary" disabled={busy} onClick={() => goStep(step + 1)}>Seguinte<ChevronRight size={17}/></button>
      </> : <>
        {isPublished
          ? <button type="button" className="secondary" disabled={busy} onClick={() => goStep(2)}><ArrowLeft size={16}/>Anterior</button>
          : <button type="button" className="secondary" disabled={busy} onClick={() => submit('draft')}><Save size={16}/>Guardar rascunho</button>}
        <button type="button" className="primary" disabled={busy} onClick={() => submit('published')}><CheckCircle2 size={17}/>{busy ? 'A guardar…' : isPublished ? 'Guardar alterações' : 'Publicar plano'}</button>
      </>}
    </div>
  </div>;
}

export default function TrainingPlansModule({ context = {}, onNavigate }) {
  const { data, currentUser, refreshTraining, trainingLoading, trainingError } = useApp();
  const location = useLocation();
  const routeNavigate = useNavigate();
  const planIdFromUrl = useMemo(() => new URLSearchParams(location.search).get('plano') || '', [location.search]);
  const [canManage, setCanManage] = useState(currentUser.role === 'admin');
  const [activePlanId, setActivePlanId] = useState(planIdFromUrl);
  const [editing, setEditing] = useState(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const [duplicateStudentId, setDuplicateStudentId] = useState('');
  const [completionBusy, setCompletionBusy] = useState(false);
  const [planBusy, setPlanBusy] = useState('');
  const [filterStudent, setFilterStudent] = useState(context.studentId || 'all');
  const [q, setQ] = useState('');
  const [error, setError] = useState('');

  const ownStudent = data.students.find(student => student.userId === currentUser.id);
  const visibleStudents = currentUser.role === 'aluno' ? (ownStudent ? [ownStudent] : []) : data.students.filter(student => !student.deletedAt);
  const isStudentAssignedToCurrentProfessional = student => Boolean(student && (student.trainerIds || []).includes(currentUser.id));
  const manageableStudents = currentUser.role === 'aluno' || !canManage ? [] : visibleStudents.filter(isStudentAssignedToCurrentProfessional);
  const canManageStudent = student => currentUser.role !== 'aluno' && canManage && isStudentAssignedToCurrentProfessional(student);
  const plans = useMemo(() => data.plans.filter(plan => {
    if (currentUser.role === 'aluno') return plan.studentId === ownStudent?.id && plan.status === 'published';
    if (filterStudent !== 'all' && plan.studentId !== filterStudent) return false;
    const query = q.trim().toLowerCase();
    const studentName = data.students.find(student => student.id === plan.studentId)?.name || '';
    return !query || plan.title.toLowerCase().includes(query) || studentName.toLowerCase().includes(query);
  }), [data.plans, data.students, currentUser.role, ownStudent?.id, filterStudent, q]);

  const [planTab, setPlanTab] = useState('active');
  const [planSearchOpen, setPlanSearchOpen] = useState(false);
  useEffect(() => { if (currentUser.role !== 'aluno') canManageWorkoutPlans().then(setCanManage); }, [currentUser.id, currentUser.role]);
  useEffect(() => { if (context.studentId) setFilterStudent(context.studentId); }, [context.studentId]);
  useEffect(() => { setActivePlanId(planIdFromUrl); setPreviewMode(false); setError(''); }, [planIdFromUrl]);

  const setPlanRoute = (planId, { replace = false } = {}) => {
    const params = new URLSearchParams(location.search);
    if (planId) params.set('plano', planId);
    else params.delete('plano');
    const search = params.toString();
    setActivePlanId(planId || '');
    routeNavigate({ pathname: location.pathname, search: search ? `?${search}` : '' }, { replace });
  };

  if (currentUser.role === 'aluno') {
    return <StudentTrainingExperience
      student={ownStudent}
      plans={plans}
      completions={(data.workoutCompletions || []).filter(item => item.studentId === ownStudent?.id)}
      onRefreshTraining={refreshTraining}
    />;
  }

  const activePlan = data.plans.find(plan => plan.id === activePlanId);
  if (editing) return <PlanEditor initialPlan={editing} students={manageableStudents} exercises={data.exercises} blockTypes={data.blockTypes||[]} onCancel={() => setEditing(null)} onSaved={async id => { setEditing(null); await refreshTraining(); setPlanRoute(id, { replace: true }); }}/>;
  if (activePlan) {
    const student=data.students.find(item=>item.id===activePlan.studentId);
    const canManageActivePlan = canManageStudent(student);
    const responsibleTrainerName = student?.primaryTrainer?.name || 'o professor responsável';
    const readOnlyReason = currentUser.role !== 'aluno' && !canManageActivePlan
      ? `Este aluno está associado a ${responsibleTrainerName}. Podes consultar o plano, mas apenas o professor responsável pode criar, editar, arquivar, restaurar, duplicar ou eliminar os seus planos.`
      : '';
    const changePlan = async (kind, changes, failure, done) => {
      if (!canManageActivePlan || planBusy) return;
      setPlanBusy(kind); setError('');
      try {
        await updateWorkoutPlanSettings(activePlan, changes);
        await refreshTraining();
        if (done) showSuccessHud(done[0], done[1], 2200);
      } catch (err) { setError(err.message || failure); }
      finally { setPlanBusy(''); }
    };
    const publishPlan = () => {
      if (!activePlan.sessions.some(session => session.blocks.some(block => block.items.length))) { setError('Para publicar, adiciona pelo menos um exercício ao plano.'); return; }
      changePlan('status', { status: 'published' }, 'Não foi possível publicar o plano.', ['Plano publicado', 'O aluno já o pode ver na app.']);
    };
    const unpublishPlan = () => {
      if (!window.confirm('Passar este plano a rascunho? O aluno deixa de o ver até voltares a publicar.')) return;
      changePlan('status', { status: 'draft' }, 'Não foi possível passar o plano a rascunho.');
    };
    const toggleStretching = enabled => changePlan('stretching', { autoStretchingEnabled: enabled }, 'Não foi possível alterar os alongamentos.');
    const openDuplicate=()=>{if(!canManageActivePlan)return;setDuplicateStudentId(activePlan.studentId);setDuplicateOpen(true)};
    const confirmDuplicate=()=>{
      const target=duplicateStudentId||activePlan.studentId;
      setDuplicateOpen(false);setPreviewMode(false);setPlanRoute('', { replace: true });setEditing(duplicatePlanFor(activePlan,target));
    };
    return <>
      <PlanViewer plan={activePlan} student={student} canManage={canManageActivePlan && !previewMode} readOnlyReason={readOnlyReason} blockTypes={data.blockTypes||[]} previewMode={previewMode} studentView={currentUser.role==='aluno'} completions={(data.workoutCompletions||[]).filter(item=>item.studentId===activePlan.studentId)} completionBusy={completionBusy} onCompleteSession={async session=>{if(!student||currentUser.role!=='aluno')return;setCompletionBusy(true);setError('');try{await recordWorkoutCompletion({studentId:student.id,planId:activePlan.id,sessionId:session.id,completedOn:localToday(),source:'student'});await refreshTraining()}catch(err){setError(err.message||'Não foi possível registar o treino.')}finally{setCompletionBusy(false)}}} onExitPreview={()=>setPreviewMode(false)} onBack={() => {setPreviewMode(false);setPlanRoute('')}} onPreview={()=>setPreviewMode(true)} onDuplicate={openDuplicate} onEdit={() => setEditing(deepCopyPlan(activePlan))} busy={planBusy} actionError={error} onPublish={publishPlan} onUnpublish={unpublishPlan} onToggleStretching={toggleStretching} onArchive={async () => { if (!window.confirm('Arquivar este plano? O aluno deixará de o ver como plano ativo. Poderás reativá-lo mais tarde.')) return; try { await archiveWorkoutPlan(activePlan.id); await refreshTraining(); setPlanRoute('', { replace: true }); } catch (err) { setError(err.message); } }} onRestore={async () => { const wasPublished = Boolean(activePlan.publishedAt); const message = wasPublished ? 'Reativar este plano? Voltará a ficar publicado e visível para o aluno.' : 'Restaurar este plano? Voltará ao estado de rascunho.'; if (!window.confirm(message)) return; try { await restoreWorkoutPlan(activePlan.id); await refreshTraining(); } catch (err) { setError(err.message || 'Não foi possível restaurar o plano.'); } }} onDelete={async () => { if (!window.confirm('Eliminar definitivamente este plano de treino? Esta ação não pode ser anulada. Os registos de treinos já concluídos pelo aluno são preservados.')) return; try { await deleteWorkoutPlanPermanently(activePlan.id); await refreshTraining(); setPreviewMode(false); setPlanRoute('', { replace: true }); } catch (err) { setError(err.message||'Não foi possível eliminar o plano.'); } }}/>
      {duplicateOpen && <div className="overlay" onClick={()=>setDuplicateOpen(false)}><div className="modal duplicatePlanModal" onClick={event=>event.stopPropagation()}><div className="title"><div><span className="eyebrow">DUPLICAR PLANO</span><h2>Aplicar a outro aluno</h2></div><button className="iconButton" onClick={()=>setDuplicateOpen(false)}><X/></button></div><p>É criada uma nova cópia em rascunho. O plano original não é alterado.</p><label className="duplicatePlanStudent">Aluno<select value={duplicateStudentId} onChange={event=>setDuplicateStudentId(event.target.value)}>{manageableStudents.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="modalActions"><button className="secondary" onClick={()=>setDuplicateOpen(false)}>Cancelar</button><button className="primary" onClick={confirmDuplicate}><Copy size={16}/>Criar cópia</button></div></div></div>}
    </>;
  }

  if (activePlanId && trainingLoading) return <PageLoader/>;
  if (activePlanId && !trainingLoading && !activePlan) {
    window.setTimeout(() => setPlanRoute('', { replace: true }), 0);
  }

  const targetStudent = filterStudent !== 'all' ? data.students.find(student => student.id === filterStudent) : null;
  const targetStudentManageable = targetStudent ? canManageStudent(targetStudent) : false;
  const canCreateForCurrentSelection = canManage && (targetStudent ? targetStudentManageable : manageableStudents.length > 0);
  const defaultNewPlanStudentId = targetStudentManageable ? targetStudent.id : (manageableStudents[0]?.id || '');
  if (currentUser.role !== 'aluno') {
    const tabOf = plan => plan.status === 'archived' ? 'archived' : plan.status === 'published' ? 'active' : 'draft';
    const counts = { active: 0, draft: 0, archived: 0 };
    plans.forEach(plan => { counts[tabOf(plan)] += 1; });
    const groups = new Map();
    plans.filter(plan => tabOf(plan) === planTab).forEach(plan => {
      if (!groups.has(plan.studentId)) groups.set(plan.studentId, []);
      groups.get(plan.studentId).push(plan);
    });
    const ordered = [...groups.entries()].map(([studentId, list]) => ({ student: data.students.find(item => item.id === studentId), list }))
      .sort((a, b) => (a.student?.name || '').localeCompare(b.student?.name || '', 'pt-PT'));
    const initials = name => (name || 'Aluno').trim().split(/\s+/).filter(Boolean).map(word => word[0]).slice(0, 2).join('').toUpperCase();
    const shortDate = value => value ? value.slice(8, 10) + '/' + value.slice(5, 7) : '';
    const tabLabel = { active: 'ativo', draft: 'rascunho', archived: 'arquivado' };
    return <div className="ufPlansB">
      <div className="ufPlansHead"><h1>{targetStudent ? 'Planos · ' + targetStudent.name.split(' ')[0] : 'Planos de treino'}</h1><div className="ufPlansHeadBtns">
        <button type="button" className="ufPlansRound" aria-label="Pesquisar plano ou aluno" aria-expanded={planSearchOpen} onClick={() => setPlanSearchOpen(open => !open)}><Search size={18}/></button>
        {canCreateForCurrentSelection && <button type="button" className="ufPlansRound yes" aria-label="Novo plano" onClick={() => setEditing(emptyPlan(defaultNewPlanStudentId))}><Plus size={20}/></button>}
      </div></div>
      {targetStudent && <button type="button" className="ufPlansClear" onClick={() => setFilterStudent('all')}>← Ver planos de todos os alunos</button>}
      {targetStudent && !targetStudentManageable && <div className="trainingReadOnlyBanner trainingReadOnlyBannerList"><LockKeyhole size={18}/><div><b>Aluno associado a outro professor</b><span>Podes consultar os planos deste aluno, mas não os podes alterar.</span></div></div>}
      {(trainingError || error) && <div className="errorBanner">{trainingError || error}</div>}
      <div className="ufPlansSeg" role="tablist">{[['active', 'Ativos'], ['draft', 'Rascunhos'], ['archived', 'Arquivados']].map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={planTab === key} className={planTab === key ? 'on' : ''} onClick={() => setPlanTab(key)}>{label} · {counts[key]}</button>)}</div>
      {planSearchOpen && <div className="ufPlansSearch"><Search size={16}/><input autoFocus type="search" value={q} onChange={event => setQ(event.target.value)} placeholder="Pesquisar plano ou aluno…" aria-label="Pesquisar plano ou aluno"/>{q && <button type="button" aria-label="Limpar" onClick={() => setQ('')}><X size={16}/></button>}</div>}
      {trainingLoading ? <PageLoader/> : !ordered.length ? <div className="ufPlansEmpty"><Dumbbell size={30}/><h2>{q ? 'Nenhum plano encontrado' : planTab === 'active' ? 'Ainda não há planos ativos' : planTab === 'draft' ? 'Sem rascunhos' : 'Sem planos arquivados'}</h2>{canCreateForCurrentSelection && planTab !== 'archived' && <button type="button" className="primary" onClick={() => setEditing(emptyPlan(defaultNewPlanStudentId))}><Plus size={17}/>Criar plano</button>}</div>
      : <div className="ufPlansGroups">{ordered.map(({ student, list }) => {
        const manageable = student ? canManageStudent(student) : false;
        return <section key={student?.id || list[0].studentId} className="ufPlansGroup">
          <header><span className="ufPlansAv" aria-hidden="true">{student?.thumbUrl ? <img src={student.thumbUrl} alt=""/> : initials(student?.name)}</span><div><b>{student?.name || 'Aluno'}</b><small>{list.length} {list.length === 1 ? 'plano ' + tabLabel[planTab] : 'planos ' + tabLabel[planTab] + 's'}{!manageable ? ' · só leitura' : ''}</small></div>
            {manageable && canManage && planTab !== 'archived' && <button type="button" className="ufPlansRound small" aria-label={'Novo plano para ' + (student?.name || 'aluno')} onClick={() => setEditing(emptyPlan(student.id))}><Plus size={16}/></button>}</header>
          {list.map(plan => {
            const exerciseCount = plan.sessions.reduce((sum, session) => sum + session.blocks.reduce((blockSum, block) => blockSum + block.items.length, 0), 0);
            return <button key={plan.id} type="button" className="ufPlansItem" onClick={() => setPlanRoute(plan.id)}><span><b>{plan.title || 'Plano sem título'}</b><small>{plan.sessions.length} {plan.sessions.length === 1 ? 'treino' : 'treinos'} · {exerciseCount} exercícios{plan.startDate ? ' · desde ' + shortDate(plan.startDate) : ''}</small></span><ChevronRight size={18}/></button>;
          })}
        </section>;
      })}</div>}
    </div>;
  }
  return <div className="trainingPlansPage">
    <div className={cx('heading', currentUser.role === 'aluno' && 'studentTrainingHeading')}><div><h1>{currentUser.role === 'aluno' ? 'Meu treino' : targetStudent ? `Planos · ${targetStudent.name}` : 'Planos de treino'}</h1><p>{currentUser.role === 'aluno' ? 'Consulta o plano publicado pelo teu professor.' : targetStudent && !targetStudentManageable ? `Modo só de leitura · ${targetStudent.primaryTrainer?.name || 'outro professor'} é o professor responsável por este aluno.` : 'Cria e publica prescrições individuais com treinos e séries especiais configuráveis.'}</p></div>{canCreateForCurrentSelection && <button className="primary" onClick={() => setEditing(emptyPlan(defaultNewPlanStudentId))}><Plus size={17}/>Novo plano</button>}</div>
    {currentUser.role !== 'aluno' && targetStudent && !targetStudentManageable && <div className="trainingReadOnlyBanner trainingReadOnlyBannerList"><LockKeyhole size={18}/><div><b>Aluno associado a outro professor</b><span>Podes consultar todos os planos deste aluno, mas não os podes alterar. A gestão fica reservada a {targetStudent.primaryTrainer?.name || 'quem estiver definido como professor responsável'}.</span></div></div>}
    {(trainingError || error) && <div className="errorBanner">{trainingError || error}</div>}
    {currentUser.role !== 'aluno' && <div className="filters trainingFilters"><div className="search"><Search size={18}/><input value={q} onChange={event => setQ(event.target.value)} placeholder="Pesquisar plano ou aluno…"/></div><select value={filterStudent} onChange={event => setFilterStudent(event.target.value)}><option value="all">Todos os alunos</option>{visibleStudents.map(student => <option value={student.id} key={student.id}>{student.name}</option>)}</select></div>}
    {trainingLoading ? <PageLoader/> : plans.length === 0 ? <Card className="pad trainingEmpty"><Dumbbell size={40}/><h2>{currentUser.role === 'aluno' ? 'Ainda não tens um plano publicado' : 'Ainda não existem planos nesta seleção'}</h2><p>{currentUser.role === 'aluno' ? 'Quando o teu professor publicar o plano, aparecerá aqui.' : 'Cria o primeiro plano e guarda-o como rascunho ou publica-o diretamente.'}</p>{canCreateForCurrentSelection && <button className="primary" onClick={() => setEditing(emptyPlan(defaultNewPlanStudentId))}><Plus size={17}/>Criar plano</button>}</Card> : <div className="trainingPlanGrid">{plans.map(plan => { const [label,tone] = planStatus(plan); const student = data.students.find(item => item.id === plan.studentId); const exerciseCount = plan.sessions.reduce((sum,session) => sum + session.blocks.reduce((blockSum,block) => blockSum + block.items.length,0),0); return <button className="card trainingPlanCard" key={plan.id} onClick={() => setPlanRoute(plan.id)}><div className="trainingPlanCardTop"><div className="trainingPlanCardIcon"><Dumbbell/></div><Badge tone={tone}>{label}</Badge></div><h2>{plan.title}</h2>{currentUser.role !== 'aluno' && <span className="trainingStudentName"><UserRound size={14}/>{student?.name || 'Aluno'}</span>}{currentUser.role !== 'aluno' && student && !canManageStudent(student) && <span className="trainingPlanLock"><LockKeyhole size={13}/>Só leitura · {student.primaryTrainer?.name || 'outro professor'}</span>}<p>{plan.goal || plan.description || 'Plano de treino individual.'}</p><div className="trainingPlanStats"><span><Dumbbell size={14}/>{plan.sessions.length} treino(s)</span><span><ListPlus size={14}/>{exerciseCount} exercício(s)</span></div><div className="trainingPlanCardFooter"><small>{plan.startDate ? `Início ${plan.startDate}` : 'Sem data definida'}</small><ChevronRight size={18}/></div></button>})}</div>}
  </div>;
}
