import React, { useEffect, useMemo, useRef, useState } from 'react';
import DetailBar from './DetailBar';
import { createPortal } from 'react-dom';
import {
  ArrowLeft, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle,
  Dumbbell, Flame, History, MoreVertical, Play, Repeat, SkipForward, Timer, Volume2, VolumeX, X
} from 'lucide-react';
import ExerciseMedia from './ExerciseMedia';
import '../styles/plan-editor-wizard.css';
import StudentTrainingProgress from './StudentTrainingProgress';
import StudentTrainingProgressPage from './StudentTrainingProgressPage';
import {
  buildWorkoutRunState,
  cancelWorkoutRun,
  completeWorkoutRun,
  elapsedRunSeconds,
  fetchActiveWorkoutRun,
  fetchLegacyWorkoutLoads,
  fetchWorkoutRuns,
  fetchWorkoutSetHistory,
  normaliseRunState,
  saveWorkoutRunState,
  startWorkoutRun,
  workoutRunSummary,
} from '../lib/studentWorkoutRuns';
import '../styles/student-training-experience.css';
import '../styles/training-compact.css';
import { getViewAs, setViewAs } from '../lib/viewAs';
import { getSessionStretchingRecommendations } from '../lib/stretching';

const MAX_SESSION_STRETCHES = 3;
const cx = (...items) => items.filter(Boolean).join(' ');
const cloneValue = value => typeof structuredClone === 'function'
  ? structuredClone(value)
  : JSON.parse(JSON.stringify(value));

// Mensagem de erro honesta: só fala em internet quando o problema é mesmo de ligação.
function workoutErrorMessage(error, fallback) {
  const message = String(error?.message || '');
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (offline || /failed to fetch|networkerror|load failed|network request failed/i.test(message)) {
    return `${fallback} Parece que estás sem ligação à internet: verifica a ligação e tenta novamente.`;
  }
  return message ? `${fallback} ${message}` : fallback;
}

function isoLocal(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function startOfWeek(date) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const day = (result.getDay() + 6) % 7;
  result.setDate(result.getDate() - day);
  return result;
}

function addDays(date, amount) {
  const next = new Date(date);
  next.setDate(next.getDate() + amount);
  return next;
}

function formatDuration(totalSeconds = 0) {
  const seconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatKg(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '—';
  return new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 1 }).format(number);
}

function weightsLabel(weights = []) {
  const values = weights
    .filter(value => value != null && value !== '' && Number.isFinite(Number(value)))
    .map(Number);
  if (!values.length) return '';
  const unique = [...new Set(values)];
  return `${unique.map(formatKg).join(' / ')} kg`;
}

// Resumo do que vem a seguir, para o aluno preparar a máquina e o peso durante o descanso.
function activityLoadPreview(activity, historyRows = []) {
  if (!activity) return null;
  const shown = activity.useAlternative && activity.alternative ? activity.alternative : activity;
  const sets = activity.sets || [];
  let prescription = '';
  if (activity.type === 'cardio') prescription = `${activity.cardio?.minutes || 0} min${activity.cardio?.intensity != null && activity.cardio?.intensity !== '' ? ` · ${activity.cardio.intensity}%` : ''}`;
  else if (activity.type === 'timed') prescription = sets.length ? `${sets.length} × ${activity.durationSeconds}s` : '';
  else if (sets.length) prescription = `${sets.length} × ${activity.plannedReps || sets[0].reps}`;
  const lastDay = historyRows[0];
  const last = lastDay?.sets?.length
    ? `${lastDay.sets[0].reps} × ${weightsLabel(lastDay.sets.map(set => set.weight)) || 'sem carga'}`
    : '';
  return {
    name: activity.type === 'manual' ? (activity.manualName || 'Texto livre') : shown.name,
    group: activity.type === 'manual' ? 'Texto livre' : (shown.group || activity.group || ''),
    prescription,
    load: activity.type === 'exercise' ? weightsLabel(sets.map(set => set.weightKg)) : '',
    showLoad: activity.type === 'exercise',
    last,
    hasMedia: activity.type !== 'manual' && Boolean(shown.mediaUrl || shown.externalMediaUrl),
    media: shown,
  };
}

function numberFrom(value) {
  if (value == null || value === '') return null;
  const number = Number(String(value).replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

function repsDisplay(value) {
  if (value == null || value === '') return '—';
  return String(value);
}

function weightDraftFrom(value) {
  if (value == null || value === '') return '';
  return String(value).replace('.', ',');
}

function sanitizeWeightDraft(value) {
  const cleaned = String(value).replace(/[^0-9,.]/g, '');
  const separator = cleaned.search(/[,.]/);
  if (separator < 0) return cleaned;
  return cleaned.slice(0, separator + 1) + cleaned.slice(separator + 1).replace(/[,.]/g, '');
}

function parseCompleteWeight(value) {
  const raw = String(value ?? '').trim();
  if (!raw || !/^(?:\d+(?:[,.]\d+)?|[,.]\d+)$/.test(raw)) return null;
  const number = Number(raw.replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

function GuidedWeightInput({ value, onChange, readOnly = false }) {
  const inputRef = useRef(null);
  const [draft, setDraft] = useState(() => weightDraftFrom(value));

  useEffect(() => {
    if (document.activeElement !== inputRef.current) setDraft(weightDraftFrom(value));
  }, [value]);

  function commitDraft() {
    if (readOnly) return;
    const raw = draft.trim();
    if (!raw) {
      onChange(null);
      setDraft('');
      return;
    }
    const completed = /^\d+[,.]$/.test(raw) ? raw.slice(0, -1) : raw;
    const parsed = parseCompleteWeight(completed);
    if (parsed == null) {
      setDraft(weightDraftFrom(value));
      return;
    }
    onChange(parsed);
    setDraft(weightDraftFrom(parsed));
  }

  return <input
    ref={inputRef}
    type="text"
    inputMode="decimal"
    value={draft}
    readOnly={readOnly}
    onChange={event => {
      const next = sanitizeWeightDraft(event.target.value);
      setDraft(next);
      if (!next) onChange(null);
      else {
        const parsed = parseCompleteWeight(next);
        if (parsed != null) onChange(parsed);
      }
    }}
    onBlur={commitDraft}
    placeholder="—"
    aria-label="Carga da série em quilogramas"
  />;
}

function planSort(a, b) {
  if (a.active !== b.active) return a.active ? -1 : 1;
  return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
}

function sessionLabel(index) {
  return `TREINO ${index + 1}`;
}

function sessionGroups(session) {
  const groups = [];
  (session?.blocks || []).forEach(block => (block.items || []).forEach(item => {
    const group = String(item?.exercise?.group || '').trim();
    if (group && !groups.includes(group)) groups.push(group);
  }));
  return groups.slice(0, 4);
}

function sessionExerciseCount(session) {
  return (session?.blocks || []).reduce((sum, block) => sum + (block.items || []).length, 0);
}

function sessionMinutes(session) {
  let seconds = 0;
  (session?.blocks || []).forEach(block => (block.items || []).forEach(item => {
    const sets = Math.max(1, Number(item.sets) || 1) * (block.type !== 'standard' ? Math.max(1, Number(block.rounds) || 1) : 1);
    const work = Number(item.durationSeconds) || 40;
    seconds += sets * (work + (Number(item.restSeconds) || 30));
  }));
  return Math.max(5, Math.round(seconds / 300) * 5);
}

function sessionShortName(session, index) {
  return `Treino ${index + 1}`;
}

const WEEKDAYS_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const WEEKDAYS_SHORT = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'];
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function isoToDate(iso) {
  const [year, month, day] = String(iso || '').split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12);
}

// "quarta, 16 dez"
function longDayLabel(iso) {
  const date = isoToDate(iso);
  return `${WEEKDAYS_LONG[date.getDay()]}, ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

// "seg., 14 dez"
function shortDayLabel(iso) {
  const date = isoToDate(iso);
  return `${WEEKDAYS_SHORT[date.getDay()]}, ${date.getDate()} ${MONTHS_SHORT[date.getMonth()]}`;
}

// Treino sugerido: o que vem a seguir ao último feito deste plano (rotação 1 → 2 → 3 → 1).
function suggestedSessionFor(plan, completions = []) {
  const sessions = plan?.sessions || [];
  if (!sessions.length) return null;
  const last = completions
    .filter(item => item.planId === plan.id && item.sessionId && item.completedOn)
    .sort((a, b) => String(a.completedOn).localeCompare(String(b.completedOn)))
    .pop();
  const index = last ? sessions.findIndex(session => session.id === last.sessionId) : -1;
  return sessions[index >= 0 ? (index + 1) % sessions.length : 0];
}

function itemPrescription(item) {
  const sets = Number(item.sets) || 0;
  const volume = item.durationSeconds && !item.reps ? `${sets ? sets + ' × ' : ''}${Number(item.durationSeconds) >= 60 ? Math.round(Number(item.durationSeconds) / 60) + ' min' : item.durationSeconds + 's'}` : item.reps ? `${sets ? sets + ' × ' : ''}${item.reps}` : sets ? `${sets} séries` : '';
  return [volume, item.loadText].filter(Boolean).join(' · ');
}

function sessionDistribution(session) {
  const totals = new Map(); let total = 0;
  (session?.blocks || []).forEach(block => (block.items || []).forEach(item => {
    if (!item.exercise) return;
    const sets = Math.max(1, Number(item.sets) || 1);
    const group = item.exercise.group || 'Outro';
    totals.set(group, (totals.get(group) || 0) + sets); total += sets;
  }));
  return [...totals.entries()].map(([group, sets]) => ({ group, percent: total ? Math.round(sets / total * 100) : 0 })).sort((a, b) => b.percent - a.percent);
}

function groupHistoryRows(setHistory, legacyLoads, activity) {
  const matches = (setHistory || []).filter(row =>
    (activity.workoutItemId && row.workout_item_id === activity.workoutItemId)
    || (activity.exerciseId && row.exercise_id === activity.exerciseId)
  );
  const legacy = (legacyLoads || []).filter(row =>
    (activity.workoutItemId && row.workout_item_id === activity.workoutItemId)
    || (activity.exerciseId && row.exercise_id === activity.exerciseId)
  );
  const byDay = new Map();
  matches.forEach(row => {
    const key = row.completed_on;
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push({
      setIndex: Number(row.set_index) || 1,
      reps: Number(row.reps_completed) || 1,
      weight: row.weight_kg == null ? null : Number(row.weight_kg),
      source: 'run',
    });
  });
  legacy.forEach(row => {
    const key = row.completed_on;
    if (byDay.has(key)) return;
    const sets = Math.max(1, Number(row.sets_completed) || 1);
    byDay.set(key, Array.from({ length: sets }, (_, index) => ({
      setIndex: index + 1,
      reps: Number(row.reps_completed) || 1,
      weight: row.weight_kg == null ? null : Number(row.weight_kg),
      source: 'legacy',
    })));
  });
  return [...byDay.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 8)
    .map(([date, sets]) => ({ date, sets: sets.sort((a, b) => a.setIndex - b.setIndex) }));
}

function latestSetFor(historyRows, setIndex) {
  for (const day of historyRows) {
    const exact = day.sets.find(set => set.setIndex === setIndex);
    if (exact) return exact;
    if (day.sets[0]) return day.sets[0];
  }
  return null;
}

function WeekStrip({ completions, selectedDate, onSelect }) {
  const [offset, setOffset] = useState(0);
  const touch = useRef(null);
  const completed = useMemo(() => new Set(completions.map(item => item.completedOn).filter(Boolean)), [completions]);
  const base = addDays(startOfWeek(new Date()), offset * 7);
  const days = Array.from({ length: 7 }, (_, index) => addDays(base, index));
  const labels = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];

  function move(delta) {
    setOffset(current => current + delta);
  }

  return <div
    className="ufTrainingWeekWrap"
    onTouchStart={event => { touch.current = event.touches?.[0]?.clientX ?? null; }}
    onTouchEnd={event => {
      if (touch.current == null) return;
      const end = event.changedTouches?.[0]?.clientX ?? touch.current;
      const delta = end - touch.current;
      touch.current = null;
      if (Math.abs(delta) < 45) return;
      move(delta > 0 ? -1 : 1);
    }}
  >
    <button type="button" className="ufTrainingWeekArrow left" onClick={() => move(-1)} aria-label="Semana anterior"><ChevronLeft size={17}/></button>
    <div className="ufTrainingWeek">
      {days.map((date, index) => {
        const iso = isoLocal(date);
        const done = completed.has(iso);
        const selected = selectedDate === iso;
        const today = iso === isoLocal();
        return <button
          type="button"
          className={cx('ufTrainingDay', selected && 'selected', done && 'completed', today && 'today')}
          key={iso}
          onClick={() => onSelect(iso)}
        >
          <span>{labels[index]}</span>
          <b aria-label={done ? 'Treino realizado' : undefined}>{date.getDate()}</b>
        </button>;
      })}
    </div>
    <button type="button" className="ufTrainingWeekArrow right" onClick={() => move(1)} aria-label="Semana seguinte"><ChevronRight size={17}/></button>
  </div>;
}

function VideoModal({ activity, onClose }) {
  if (!activity) return null;
  const exercise = {
    id: activity.exerciseId,
    name: activity.name,
    group: activity.group,
    description: activity.description,
    instructions: activity.instructions,
    mediaUrl: activity.mediaUrl,
    mediaKind: activity.mediaKind,
    externalMediaUrl: activity.externalMediaUrl,
  };
  return createPortal(<div className="ufWorkoutModalBackdrop" onClick={onClose}>
    <div className="ufWorkoutVideoModal" onClick={event => event.stopPropagation()}>
      <button type="button" className="ufWorkoutModalClose" onClick={onClose}><X/></button>
      <span className="ufWorkoutKicker">{activity.group || 'EXERCÍCIO'}</span>
      <h2>{activity.name}</h2>
      <div className="ufWorkoutVideoMedia"><ExerciseMedia exercise={exercise}/></div>
      {(activity.instructions || activity.description) && <p>{activity.instructions || activity.description}</p>}
    </div>
  </div>, document.body);
}

function HistoryModal({ activity, rows, onClose }) {
  if (!activity) return null;
  return createPortal(<div className="ufWorkoutModalBackdrop" onClick={onClose}>
    <div className="ufWorkoutHistoryModal" onClick={event => event.stopPropagation()}>
      <div className="ufWorkoutHistoryHead">
        <div><span className="ufWorkoutKicker">HISTÓRICO DA ATIVIDADE</span><h2>{activity.name}</h2></div>
        <button type="button" className="ufWorkoutModalClose static" onClick={onClose}><X/></button>
      </div>
      {rows.length ? <div className="ufWorkoutHistoryDays">{rows.map(day => <div key={day.date} className="ufWorkoutHistoryDay">
        <b>{new Intl.DateTimeFormat('pt-PT', { day:'2-digit', month:'2-digit', year:'numeric' }).format(new Date(`${day.date}T12:00:00`))}</b>
        <div>{day.sets.map(set => <span key={set.setIndex}>{set.reps} × {set.weight == null ? 'sem carga' : `${formatKg(set.weight)} kg`}</span>)}</div>
      </div>)}</div> : <div className="ufWorkoutEmptyHistory">Ainda não há registos anteriores para esta atividade.</div>}
    </div>
  </div>, document.body);
}

function QuickSetModal({ activity, set, onClose, onSave }) {
  const [reps, setReps] = useState(String(set?.reps ?? ''));
  const [weight, setWeight] = useState(set?.weightKg == null ? '' : String(set.weightKg).replace('.', ','));
  if (!activity || !set) return null;
  return createPortal(<div className="ufWorkoutModalBackdrop" onClick={onClose}>
    <div className="ufWorkoutQuickSetModal" onClick={event => event.stopPropagation()}>
      <span className="ufWorkoutKicker">{activity.name}</span>
      <h2>Série {set.index}</h2>
      <div className="ufWorkoutQuickSetFields">
        <label>Repetições<input inputMode="numeric" value={reps} onChange={event => setReps(event.target.value.replace(/[^0-9]/g,''))}/></label>
        <label>Carga (kg)<input inputMode="decimal" value={weight} onChange={event => setWeight(event.target.value.replace(/[^0-9,.]/g,''))} placeholder="Sem carga"/></label>
      </div>
      <div className="ufWorkoutModalActions">
        <button type="button" className="secondary" onClick={onClose}>Cancelar</button>
        <button type="button" className="primary" onClick={() => onSave({
          reps: Math.max(1, Number(reps) || 1),
          weightKg: numberFrom(weight),
        })}>Guardar</button>
      </div>
    </div>
  </div>, document.body);
}

function RestView({ rest, activity, nextActivity, nextPreview, simplified = false, onSkip, onVideo }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!rest?.active) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [rest?.active, rest?.endsAt]);
  if (!rest?.active || !rest?.endsAt) return null;
  const remaining = Math.max(0, Math.ceil((new Date(rest.endsAt).getTime() - now) / 1000));
  const total = Math.max(1, Math.round((new Date(rest.endsAt).getTime() - new Date(rest.startedAt || Date.now()).getTime()) / 1000));
  const progress = Math.max(0, Math.min(100, (remaining / total) * 100));
  const betweenSets = rest.kind === 'set';
  const nextSet = betweenSets ? activity?.sets?.[rest.nextSetIndex] : null;
  const nextSetLoad = nextSet && activity?.type === 'exercise'
    ? `${repsDisplay(nextSet.reps)} reps · ${nextSet.weightKg == null ? 'sem carga' : `${formatKg(nextSet.weightKg)} kg`}`
    : '';

  if (simplified) return <div className="ufSimplifiedRestCard">
    <button type="button" onClick={onSkip} aria-label="Pular intervalo"><X/></button>
    <b>{formatDuration(remaining)}</b>
    <div className="ufSimplifiedRestTrack"><span style={{ width: `${progress}%` }}/></div>
    <span>{betweenSets
      ? `Pausa para a série ${nextSet?.index || (rest.nextSetIndex + 1)}${nextSetLoad ? ` · ${nextSetLoad}` : ''}`
      : `A seguir: ${nextPreview?.name || 'próxima atividade'}${nextPreview?.load ? ` · ${nextPreview.load}` : ''}`}</span>
  </div>;

  return createPortal(<div className="ufWorkoutModalBackdrop dark">
    <div className="ufWorkoutRestModal">
      <h2>{betweenSets ? 'Descanso entre séries' : 'Intervalo'}</h2>
      <p>{betweenSets ? 'Recupera antes de começar a próxima série' : 'Aproveita para preparar o próximo exercício'}</p>
      <div className="ufWorkoutRestRing" style={{ '--rest-progress': `${progress * 3.6}deg` }}><b>{formatDuration(remaining)}</b></div>
      {betweenSets ? <div className="ufWorkoutNextActivity">
        <b>Próxima série · {nextSet?.index || (rest.nextSetIndex + 1)}</b>
        <strong>{activity?.name}</strong>
        {nextSetLoad && <em className="ufRestSetLoad">{nextSetLoad}</em>}
      </div>
        : nextPreview && <div className="ufWorkoutNextActivity ufRestNext">
          <b>Próxima atividade</b>
          {nextPreview.group && <span>{nextPreview.group}</span>}
          <strong>{nextPreview.name}</strong>
          {(nextPreview.prescription || nextPreview.showLoad) && <div className="ufRestNextLoad">
            {nextPreview.prescription && <div><small>Séries</small><b>{nextPreview.prescription}</b></div>}
            {nextPreview.showLoad && <div className="load"><small>Carga</small><b>{nextPreview.load || '—'}</b></div>}
          </div>}
          {nextPreview.last && <small className="ufRestNextLast">Último treino: {nextPreview.last}</small>}
          {nextPreview.hasMedia && onVideo && <button type="button" className="ufRestNextVideo" onClick={() => onVideo(nextPreview.media)}><Play size={15}/>Ver vídeo</button>}
        </div>}
      <button type="button" className="primary full" onClick={onSkip}>Pular</button>
    </div>
  </div>, document.body);
}

function StretchingScreen({ stretches, workedGroups, onBack, onDone }) {
  const [done, setDone] = useState(() => new Set());
  const [timer, setTimer] = useState(null); // { key, endsAt }
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!timer) return undefined;
    const interval = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= timer.endsAt) {
        setDone(previous => new Set(previous).add(timer.key));
        setTimer(null);
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [timer]);
  const toggle = key => setDone(previous => {
    const next = new Set(previous);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });
  const allDone = stretches.every(stretch => done.has(stretch.key));

  return <div className="ufWorkoutSummaryScreen ufStretchScreen">
    <button type="button" className="ufRoundBack dark" onClick={onBack} aria-label="Voltar ao treino"><ArrowLeft/></button>
    <span className="ufWorkoutKicker">ALONGAMENTOS</span>
    <h1>Alonga antes de terminar</h1>
    <p>{workedGroups.length ? `Para os músculos que treinaste hoje: ${workedGroups.join(', ')}.` : 'Para os músculos que treinaste hoje.'}</p>
    <div className="ufStretchRules"><span>20–30 s cada</span><span>1–2 vezes por lado</span><span>Sem dor</span></div>
    <div className="ufStretchList">
      {stretches.map(stretch => {
        const isDone = done.has(stretch.key);
        const running = timer?.key === stretch.key;
        const left = running ? Math.max(0, Math.ceil((timer.endsAt - now) / 1000)) : 0;
        const media = stretch.externalMediaUrl || stretch.mediaPath;
        return <article key={stretch.key} className={cx('ufStretchCard', isDone && 'done')}>
          <div className="ufStretchThumb">{media
            ? <ExerciseMedia exercise={{ name: stretch.title, mediaUrl: stretch.mediaUrl, mediaKind: stretch.mediaKind, externalMediaUrl: stretch.externalMediaUrl }} compact/>
            : <img src={stretch.image} alt={`Alongamento — ${stretch.title}`} loading="lazy"/>}</div>
          <div className="ufStretchCopy">
            <b>{stretch.title}</b>
            <small>{stretch.subtitle}</small>
            <p>{stretch.description}</p>
            <button type="button" className={cx('ufStretchTimer', running && 'running')} onClick={() => {
              if (running) { setTimer(null); return; }
              setNow(Date.now());
              setTimer({ key: stretch.key, endsAt: Date.now() + 30000 });
            }}><Timer size={14}/>{running ? `${left}s · parar` : 'Cronómetro 30 s'}</button>
          </div>
          <button type="button" className={cx('ufGuidedSetDone', isDone && 'done')} onClick={() => toggle(stretch.key)} aria-label={isDone ? 'Marcar como por fazer' : 'Marcar como feito'}>{isDone ? <Check/> : <Circle/>}</button>
        </article>;
      })}
    </div>
    <button type="button" className="ufBigYellowButton" onClick={onDone}>{allDone ? 'Ver resumo do treino' : 'Concluir alongamentos'}</button>
    {!allDone && <button type="button" className="ufStretchSkip" onClick={onDone}>Saltar alongamentos</button>}
  </div>;
}

function PlanExerciseCard({ item, blockType, expanded, onToggle, onVideo }) {
  const manual = !item.exercise;
  const setCount = Math.max(1, Number(item.sets) || 1);
  const chips = manual ? [] : Array.from({ length:setCount }, (_, index) => {
    if (item.durationSeconds) {
      const minutes = Math.max(1, Math.round(Number(item.durationSeconds) / 60));
      return `${minutes} min${item.loadText ? ` · ${item.loadText}` : ''}`;
    }
    return `${item.reps || '—'}${item.loadText ? ` × ${item.loadText}` : ''}`;
  });

  return <article className={cx('ufPlanExerciseCard', manual && 'manual')}>
    {blockType && blockType !== 'standard' && <span className="ufPlanSpecialTag">{String(blockType).replace(/-/g,' ').toUpperCase()}</span>}
    <div className="ufPlanExerciseTop">
      <div>
        <span className="ufWorkoutKicker">{manual ? 'DESCRITIVA' : (item.exercise?.group || 'EXERCÍCIO')}</span>
        <h3>{manual ? 'Texto livre' : item.exercise?.name}</h3>
      </div>
      {!manual && (item.exercise?.mediaUrl || item.exercise?.externalMediaUrl) && <button type="button" className="ufPlanVideoButton" onClick={onVideo}><Play size={16}/>Ver vídeo</button>}
    </div>
    {(item.notes || manual) && <p className="ufPlanExerciseNote">{item.notes || item.manualName}</p>}
    {!!chips.length && <div className="ufPlanSetChips">{chips.map((chip,index)=><span key={index}>{chip}</span>)}</div>}
    {(item.exercise?.instructions || item.exercise?.description || item.tempo || item.restSeconds) && <button type="button" className="ufPlanMore" onClick={onToggle}>{expanded ? 'VER MENOS' : 'VER MAIS'}<ChevronDown size={16}/></button>}
    {expanded && <div className="ufPlanExpandedCopy">
      {item.exercise?.instructions && <p>{item.exercise.instructions}</p>}
      {!item.exercise?.instructions && item.exercise?.description && <p>{item.exercise.description}</p>}
      <div>{item.tempo && <span>Tempo: {item.tempo}</span>}{item.restSeconds && <span>Intervalo: {item.restSeconds}s</span>}</div>
    </div>}
  </article>;
}

function PlanDetail({ plan, selectedSessionId, activeRun, completions = [], onBack, onStart, onAccessRun }) {
  const [sessionId, setSessionId] = useState(selectedSessionId || plan.sessions[0]?.id);
  const [expandedItem, setExpandedItem] = useState('');
  const [video, setVideo] = useState(null);
  const sessionIndex = Math.max(0, plan.sessions.findIndex(session => session.id === sessionId));
  const session = plan.sessions[sessionIndex] || plan.sessions[0];
  const distribution = useMemo(() => sessionDistribution(session), [session]);
  let number = 0;
  const openVideo = item => setVideo({
    exerciseId: item.exerciseId, name: item.exercise?.name, group: item.exercise?.group,
    description: item.exercise?.description, instructions: item.exercise?.instructions,
    mediaUrl: item.exercise?.mediaUrl, mediaKind: item.exercise?.mediaKind, externalMediaUrl: item.exercise?.externalMediaUrl,
  });
  const row = (item, key) => {
    number += 1;
    const manual = !item.exercise;
    const id = item.id || key;
    const open = expandedItem === id;
    const hasMedia = !manual && (item.exercise?.mediaUrl || item.exercise?.externalMediaUrl);
    const detail = [item.notes, item.exercise?.instructions || item.exercise?.description].filter(Boolean)[0] || '';
    const extra = [item.tempo && `Tempo ${item.tempo}`, Number(item.restSeconds) > 0 && `Descanso ${item.restSeconds}s`].filter(Boolean).join(' · ');
    return <div key={id} className={cx('ufCxRow', open && 'open')}>
      <button type="button" className="ufCxRowMain" onClick={() => setExpandedItem(open ? '' : id)}>
        <span className="ufCxNum">{number}</span>
        <span className="ufCxThumb">{manual ? <Dumbbell size={18}/> : <ExerciseMedia exercise={item.exercise} compact/>}</span>
        <span className="ufCxText"><b>{manual ? (item.manualName || 'Texto livre') : item.exercise.name}</b><small>{[manual ? 'Descritiva' : item.exercise.group, itemPrescription(item)].filter(Boolean).join(' · ')}</small></span>
      </button>
      {hasMedia && <button type="button" className="ufCxPlay" aria-label="Ver vídeo" onClick={() => openVideo(item)}><Play size={15}/></button>}
      {open && (detail || extra || item.alternativeExercise) && <div className="ufCxDetail">{detail && <p>{detail}</p>}{extra && <small>{extra}</small>}{item.alternativeExercise && <small>Alternativa: {item.alternativeExercise.name}</small>}</div>}
    </div>;
  };
  return <div className="ufStudentPlanDetail ufCx">
    <DetailBar title={plan.title} backLabel="Voltar ao meu treino" onBack={onBack}/>
    <h1 className="ufCxTitle">{session?.description ? `${sessionShortName(session, sessionIndex)} · ${session.description}` : sessionShortName(session, sessionIndex)}</h1>
    {!!distribution.length && <div className="ufCxChips">{distribution.slice(0, 3).map(item => <span key={item.group}>{item.group} {item.percent}%</span>)}{distribution.length > 3 && <span>+{distribution.length - 3}</span>}</div>}
    {plan.sessions.length > 1 && <div className="ufCxTabs">{plan.sessions.map((item, index) => <button key={item.id || index} type="button" className={item.id === session?.id ? 'on' : ''} onClick={() => { setSessionId(item.id); setExpandedItem(''); }}>{sessionShortName(item, index)}</button>)}</div>}
    <div className="ufCxList">
      {(session?.blocks || []).map((block, blockIndex) => block.type !== 'standard'
        ? <div key={block.id || blockIndex} className="ufCxBlock"><span className="ufCxTag">{(block.title || block.type).replace(/-/g, ' ')}{Number(block.rounds) > 1 ? ` · ${block.rounds} voltas` : ''}{Number(block.restAfterSeconds) > 0 ? ` · descanso ${block.restAfterSeconds}s` : ''}</span>{(block.items || []).map((item, itemIndex) => row(item, `${blockIndex}-${itemIndex}`))}</div>
        : (block.items || []).map((item, itemIndex) => row(item, `${blockIndex}-${itemIndex}`)))}
    </div>
    {plan.goal && <p className="ufCxGoal">Objetivo: {plan.goal}{plan.startDate ? ` · desde ${plan.startDate.slice(8, 10)}/${plan.startDate.slice(5, 7)}` : ''}</p>}
    <div className="ufCxSticky">{activeRun ? <button type="button" className="ufBigYellowButton" onClick={onAccessRun}>Aceder ao treino em curso</button>
      : <button type="button" className="ufBigYellowButton" onClick={() => onStart(session)}><Play size={17}/>Iniciar {sessionShortName(session, sessionIndex)}</button>}</div>
    <VideoModal activity={video} onClose={() => setVideo(null)}/>
  </div>;
}

function SummaryScreen({ run, state, elapsed, onBackToRun, onFinish, busy, error }) {
  const summary = workoutRunSummary(state, elapsed);
  return <div className="ufWorkoutSummaryScreen">
    <button type="button" className="ufRoundBack dark" disabled={busy} onClick={onBackToRun}><ArrowLeft/></button>
    <div className="ufWorkoutSummaryMedal"><CheckCircle2/></div>
    <h1>{busy ? 'A guardar o treino…' : 'Resumo do treino'}</h1>
    <p>A conclusão só fica registada depois de guardar com sucesso.</p>
    <p>{run?.planTitle || state.planTitle}</p>
    <div className="ufWorkoutSummaryInsight">
      <span>RESUMO DO TREINO</span>
      <strong>{summary.completionPercent}% concluído em {formatDuration(summary.durationSeconds)}</strong>
      <p>{summary.volumeKg > 0 ? `${formatKg(summary.volumeKg)} kg de volume a guardar.` : 'Sem volume de carga calculável.'}</p>
    </div>
    <div className="ufWorkoutSummaryGrid">
      <div><small>DURAÇÃO</small><b>{formatDuration(summary.durationSeconds)}</b></div>
      <div><small>VOLUME</small><b>{formatKg(summary.volumeKg)} kg</b></div>
      <div><small>CONCLUÍDO</small><b>{summary.completionPercent}%</b></div>
      <div><small>ATIVIDADES</small><b>{summary.completedActivities}/{summary.totalActivities}</b></div>
      <div><small>SÉRIES</small><b>{summary.completedSets}</b></div>
    </div>
    {error && <div className="errorBanner" role="alert">{error}</div>}
    <button type="button" className="ufBigYellowButton" disabled={busy} onClick={()=>onFinish(summary)}>{busy?'A guardar…':error?'Tentar guardar novamente':'Concluir e guardar treino'}</button>
  </div>;
}

function GuidedActivity({ activity, historyRows, onChangeSet, onToggleSet, onVideo, onHistory, onBrowsePrevious, onBrowseNext, activityPosition, activityCount, preview = false, readOnly = false, onTouchStart, onTouchEnd, trainerMode = false, onPatch }) {
  if (!activity) return null;
  const alt = activity.alternative;
  const shown = activity.useAlternative && alt ? { ...activity, name: alt.name, group: alt.group || activity.group, mediaUrl: alt.mediaUrl, mediaKind: alt.mediaKind, externalMediaUrl: alt.externalMediaUrl, instructions: alt.instructions || alt.description, description: alt.description } : activity;
  const manual = activity.type === 'manual';
  const cardio = activity.type === 'cardio';
  const timed = activity.type === 'timed';

  return <div className="ufGuidedActivityWrap" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}>
    <span className="ufGuidedActivityNumber">ATIVIDADE {activity.activityIndex + 1}</span>
    <section className={cx('ufGuidedActivityCard', manual && 'manual', preview && 'preview')}>
      {manual ? <>
        <h2>Texto livre</h2>
        <p className="ufGuidedManualText">{activity.manualName || activity.name}{activity.notes ? `\n\n${activity.notes}` : ''}</p>
      </> : <>
        <div className="ufGuidedActivityTop">
          <span>{shown.group || 'EXERCÍCIO'}</span>
          {(shown.mediaUrl || shown.externalMediaUrl) && <button type="button" onClick={()=>onVideo(shown)}><Play size={17}/>Ver vídeo</button>}
        </div>
        <h2>{shown.name}</h2>
        {alt && <button type="button" className={cx('ufAltSwitch', activity.useAlternative && 'on')} disabled={readOnly} onClick={()=>onPatch?.({ useAlternative: !activity.useAlternative })}><Repeat size={15}/>{activity.useAlternative ? `Voltar a: ${activity.name}` : `Alternativa: ${alt.name}`}</button>}
        {(shown.notes || shown.instructions) && <p className="ufGuidedInstructions">{shown.notes || shown.instructions}</p>}

        {cardio ? <div className="ufGuidedCardioGrid">
          <label><span>Minutos</span><input inputMode="numeric" value={activity.cardio?.minutes || ''} readOnly/></label>
          <label><span>Carga (%)</span><input inputMode="decimal" value={activity.cardio?.intensity ?? ''} readOnly/></label>
          <div><span>Último treino</span><b>—</b></div>
          <button type="button" className={cx('ufGuidedSetDone', activity.sets?.[0]?.completed && 'done')} onClick={()=>onToggleSet(0)} disabled={readOnly}>{activity.sets?.[0]?.completed?<Check/>:<Circle/>}</button>
        </div> : timed && activity.sets?.length ? <div className="ufGuidedTimedSets">
          <div className="ufGuidedTimedLabels"><span></span><span>Tempo</span><span></span></div>
          {activity.sets.map((set,index)=><div className={cx('ufGuidedTimedRow',set.completed&&'done')} key={set.index}>
            <b>{set.index}</b>
            <span>{set.durationSeconds || activity.durationSeconds}s</span>
            <button type="button" className={cx('ufSetDoneButton', set.completed && 'done')} onClick={()=>onToggleSet(index)} disabled={readOnly} aria-pressed={set.completed}>{set.completed?<><Check size={15}/>Feito</>:'Concluído'}</button>
          </div>)}
        </div> : activity.sets?.length ? <div className="ufGuidedSets">
          <div className="ufGuidedSetLabels"><span></span><span>Reps</span><span>Carga (kg)</span><span>Último treino</span><span></span></div>
          {activity.sets.map((set, index) => {
            const latest = latestSetFor(historyRows, set.index);
            return <div className={cx('ufGuidedSetRow', set.completed && 'done')} key={set.index}>
              <b>{set.index}</b>
              <input inputMode="numeric" value={set.reps} readOnly={readOnly} onChange={event=>onChangeSet(index,{reps:Math.max(1,Number(event.target.value)||1)})}/>
              <GuidedWeightInput key={`${activity.activityIndex}:${set.index}`} value={set.weightKg} readOnly={readOnly} onChange={weightKg=>onChangeSet(index,{weightKg})}/>
              <span>{latest ? (latest.weight == null ? `${latest.reps} reps` : `${latest.reps} × ${formatKg(latest.weight)} kg`) : '—'}</span>
              <button type="button" className={cx('ufSetDoneButton', set.completed && 'done')} onClick={()=>onToggleSet(index)} disabled={readOnly} aria-pressed={set.completed}>{set.completed?<><Check size={15}/>Feito</>:'Concluído'}</button>
            </div>;
          })}
        </div> : null}
        {!trainerMode && <label className="ufStudentNote"><span>Observações <small>(opcional · o teu professor vê)</small></span><textarea rows={2} maxLength={1000} value={activity.studentNote || ''} readOnly={readOnly} onChange={event=>onPatch?.({ studentNote: event.target.value })} placeholder="Ex.: senti dor no ombro, troquei de máquina…"/></label>}
        <button type="button" className="ufActivityHistoryButton" onClick={onHistory}><History size={19}/>HISTÓRICO DA ATIVIDADE</button>
      </>}
    </section>
    <nav className="ufGuidedExerciseNav" aria-label="Navegar pelos exercícios">
      <button type="button" onClick={onBrowsePrevious} disabled={activityPosition <= 0} aria-label="Ver exercício anterior"><ChevronLeft/><span>Anterior</span></button>
      <span className="ufGuidedExercisePosition">{activityPosition + 1} / {activityCount}</span>
      <button type="button" onClick={onBrowseNext} disabled={activityPosition >= activityCount - 1} aria-label="Ver exercício seguinte"><span>Seguinte</span><ChevronRight/></button>
    </nav>
    {preview && <p className="ufGuidedPreviewNotice" role="status">Pré-visualização — o teu progresso continua no exercício atual.</p>}
  </div>;
}

function SimplifiedActivityCard({ activity, blockTitle, onVideo, onComplete, onEditSet }) {
  const done = activity.status === 'completed';
  const skipped = activity.status === 'skipped';
  const manual = activity.type === 'manual';
  const cardio = activity.type === 'cardio';
  const timed = activity.type === 'timed';

  return <article className={cx('ufSimplifiedActivityCard', done && 'done', skipped && 'skipped')}>
    {blockTitle && <span className="ufSimplifiedBlockTitle">{blockTitle}</span>}
    <div className="ufSimplifiedActivityHead">
      <div className="ufSimplifiedActivityMeta">
        <span>{manual ? 'Texto livre' : (activity.group || 'EXERCÍCIO')}</span>
        {!manual && (activity.mediaUrl || activity.externalMediaUrl) && <button type="button" onClick={onVideo}><Play size={18}/>Ver vídeo</button>}
      </div>
      <button type="button" className={cx('ufSimplifiedDoneCircle', done && 'done', skipped && 'skipped')} onClick={onComplete}>{done?<Check/>:<Circle/>}</button>
    </div>
    <h3>{manual ? 'Texto livre' : activity.name}</h3>
    {manual ? <p className="ufSimplifiedManual">{activity.manualName || activity.name}{activity.notes ? `\n${activity.notes}` : ''}</p>
      : <>
        {activity.notes && <p>{activity.notes}</p>}
        {cardio ? <div className="ufSimplifiedSetChips"><button type="button">{activity.cardio?.minutes || 0} × {activity.cardio?.intensity ?? '—'}%</button></div>
          : <div className="ufSimplifiedSetChips">{activity.sets.map((set,index)=><button
              type="button"
              className={set.completed?'done':''}
              key={set.index}
              onClick={timed ? undefined : ()=>onEditSet(index)}
            >{timed ? (set.plannedReps || `${activity.durationSeconds}s`) : `${repsDisplay(set.plannedReps || set.reps)} × ${set.weightKg == null ? '—' : `${formatKg(set.weightKg)} kg`}`}</button>)}</div>}
      </>}
  </article>;
}

function ExitWorkoutModal({ busy, error, onContinue, onSaveAndExit, onCancelWorkout }) {
  return createPortal(<div className="ufWorkoutModalBackdrop dark">
    <section className="ufWorkoutExitModal" role="dialog" aria-modal="true" aria-labelledby="ufWorkoutExitTitle" aria-describedby="ufWorkoutExitDescription">
      <div className="ufWorkoutExitIcon"><ArrowLeft/></div>
      <span className="ufWorkoutKicker">TREINO EM CURSO</span>
      <h2 id="ufWorkoutExitTitle">Queres sair do treino?</h2>
      <p id="ufWorkoutExitDescription">Podes guardar o progresso para continuar mais tarde. O treino só entra no histórico quando o concluíres.</p>
      {error && <div className="errorBanner" role="alert">{error}</div>}
      <div className="ufWorkoutExitActions">
        <button type="button" className="primary" disabled={busy} onClick={onSaveAndExit}>{busy ? 'A guardar progresso…' : 'Guardar progresso e sair'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={onContinue}>Continuar treino</button>
        <button type="button" className="danger" disabled={busy} onClick={onCancelWorkout}>{busy ? 'A cancelar…' : 'Cancelar treino e sair'}</button>
      </div>
    </section>
  </div>, document.body);
}

function WorkoutRunner({
  run, initialState, historySets, legacyLoads,
  onExitToHome, onRunCancelled, onRunCompleted, trainerMode = false, preview = false, stretchingEnabled = true,
}) {
  const [state, setState] = useState(()=>normaliseRunState(initialState || run?.state || {}));
  const [mode, setMode] = useState(run?.mode || 'guided');
  const [exitPromptOpen, setExitPromptOpen] = useState(false);
  const [saveStatus, setSaveStatus] = useState('saved');
  const stateRef = useRef(state);
  const modeRef = useRef(mode);
  const saveQueueRef = useRef(Promise.resolve());
  const saveSequenceRef = useRef(0);
  const mountedRef = useRef(true);
  const skipUnmountSaveRef = useRef(false);
  stateRef.current = state;
  modeRef.current = mode;
  const [menuOpen, setMenuOpen] = useState(false);
  const [video, setVideo] = useState(null);
  const [historyActivity, setHistoryActivity] = useState(null);
  const [quickSet, setQuickSet] = useState(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [completionError, setCompletionError] = useState('');
  const [previewIndex, setPreviewIndex] = useState(null);
  const [stretchDone, setStretchDone] = useState(false);
  const browseTouchRef = useRef(null);
  const finalising = useRef(false);
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(()=>elapsedRunSeconds(run));
  const saveTimer = useRef(null);
  const lastRestActive = useRef(state.rest?.active === true);

  function queueRunStateSave(snapshot = stateRef.current, saveMode = modeRef.current) {
    if (!run?.id) return Promise.resolve(snapshot);
    const sequence = ++saveSequenceRef.current;
    if (mountedRef.current) setSaveStatus('saving');
    const operation = saveQueueRef.current
      .catch(() => null)
      .then(() => saveWorkoutRunState(run.id, saveMode, snapshot));
    saveQueueRef.current = operation;
    return operation.then(result => {
      if (mountedRef.current && sequence === saveSequenceRef.current) {
        setSaveStatus('saved');
        setSaveError('');
      }
      return result;
    }).catch(error => {
      if (mountedRef.current && sequence === saveSequenceRef.current) {
        setSaveStatus('error');
        setSaveError(workoutErrorMessage(error, 'Não foi possível guardar o progresso.'));
      }
      throw error;
    });
  }

  useEffect(() => {
    mountedRef.current = true;
    document.body.classList.add('ufWorkoutImmersiveOpen');
    return () => {
      document.body.classList.remove('ufWorkoutImmersiveOpen');
      window.clearTimeout(saveTimer.current);
      if (!skipUnmountSaveRef.current && !finalising.current && run?.id) {
        void queueRunStateSave(stateRef.current, modeRef.current).catch(() => {});
      }
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setElapsed(elapsedRunSeconds(run)), 1000);
    return () => window.clearInterval(timer);
  }, [run?.startedAt]);

  useEffect(() => {
    if (!state.activities.length) return;
    const index = Math.max(0, Math.min(state.currentIndex || 0, state.activities.length - 1));
    if (state.activities[index]?.status !== 'pending') return;
    setState(current => {
      const next = cloneValue(current);
      next.activities[index].status = 'active';
      next.activities[index].startedAt ||= new Date().toISOString();
      return next;
    });
  }, [state.currentIndex, state.activities.length]);

  useEffect(() => {
    if (!run?.id) return undefined;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      if (finalising.current) return;
      queueRunStateSave(state, mode).catch(() => {});
    }, 250);
    return () => window.clearTimeout(saveTimer.current);
  }, [run?.id, mode, state]);

  useEffect(() => {
    if (!run?.id) return undefined;
    const flush = () => {
      if (finalising.current) return;
      window.clearTimeout(saveTimer.current);
      void queueRunStateSave(stateRef.current, modeRef.current).catch(() => {});
    };
    const visibility = () => { if (document.hidden) flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [run?.id]);

  useEffect(() => {
    if (!run?.id) return undefined;
    const entryUrl = window.location.href;
    const entryState = window.history.state;
    const guardBack = event => {
      event.stopImmediatePropagation();
      window.history.pushState(entryState, '', entryUrl);
      if (!finalising.current) setExitPromptOpen(true);
    };
    const guardUnload = event => {
      if (finalising.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('popstate', guardBack, true);
    window.addEventListener('beforeunload', guardUnload);
    return () => {
      window.removeEventListener('popstate', guardBack, true);
      window.removeEventListener('beforeunload', guardUnload);
    };
  }, [run?.id]);

  useEffect(() => {
    if (!state.rest?.active || !state.rest?.endsAt) {
      lastRestActive.current = false;
      return undefined;
    }
    lastRestActive.current = true;
    const tick = () => {
      const remaining = new Date(state.rest.endsAt).getTime() - Date.now();
      if (remaining > 0) return;
      setState(current => ({ ...current, rest:{ active:false, startedAt:null, endsAt:null, afterActivityIndex:null } }));
      if (state.soundEnabled) {
        try {
          const AudioContextClass = window.AudioContext || window.webkitAudioContext;
          if (AudioContextClass) {
            const ctx = new AudioContextClass();
            const oscillator = ctx.createOscillator();
            const gain = ctx.createGain();
            oscillator.frequency.value = 720;
            gain.gain.value = .06;
            oscillator.connect(gain); gain.connect(ctx.destination);
            oscillator.start(); oscillator.stop(ctx.currentTime + .14);
          }
        } catch {}
      }
    };
    const timer = window.setInterval(tick, 250);
    tick();
    return () => window.clearInterval(timer);
  }, [state.rest?.active, state.rest?.endsAt, state.soundEnabled]);

  const activities = state.activities || [];
  const current = activities[state.currentIndex] || activities.find(item => !['completed','skipped'].includes(item.status)) || activities[activities.length - 1];
  const actualIndex = Math.max(0, activities.indexOf(current));
  useEffect(() => {
    setPreviewIndex(null);
    browseTouchRef.current = null;
  }, [actualIndex, mode]);
  const displayedIndex = previewIndex == null ? actualIndex : Math.max(0, Math.min(activities.length - 1, previewIndex));
  const displayActivity = activities[displayedIndex] || current;
  const isPreviewing = Boolean(displayActivity && displayedIndex !== actualIndex);
  const historyRows = displayActivity ? groupHistoryRows(historySets, legacyLoads, displayActivity) : [];
  const completedCount = activities.filter(item=>item.status==='completed').length;
  const progressPercent = activities.length ? (completedCount / activities.length) * 100 : 0;
  const currentSets = current?.sets || [];
  const currentRequiresSets = currentSets.length > 0;
  const currentSetsComplete = !currentRequiresSets || currentSets.every(set => set.completed);
  const canCompleteCurrent = Boolean(current) && currentSetsComplete;
  // Alongamentos no fim: só dos grupos musculares das atividades feitas nesta sessão.
  const stretchingPlan = useMemo(() => {
    if (!stretchingEnabled) return { stretches: [], groups: [] };
    const done = activities.filter(item => item.status === 'completed' && item.type !== 'manual');
    const items = done.map(item => {
      const alt = item.useAlternative && item.alternative ? item.alternative : null;
      return { exercise: { group: (alt && alt.group) || item.group, name: alt ? alt.name : item.name } };
    });
    const groups = [...new Set(items.map(item => item.exercise.group).filter(group => group && !/^outro$|texto livre/i.test(group)))];
    // No máximo 3, dando prioridade às zonas com mais séries feitas na sessão.
    const weight = new Map();
    done.forEach((activity, index) => {
      const sets = Math.max(1, (activity.sets || []).filter(set => set.completed).length);
      getSessionStretchingRecommendations({ blocks: [{ items: [items[index]] }] })
        .forEach(stretch => weight.set(stretch.key, (weight.get(stretch.key) || 0) + sets));
    });
    const stretches = getSessionStretchingRecommendations({ blocks: [{ items }] })
      .map((stretch, order) => ({ stretch, order, score: weight.get(stretch.key) || 0 }))
      .sort((x, y) => y.score - x.score || x.order - y.order)
      .slice(0, MAX_SESSION_STRETCHES)
      .map(entry => entry.stretch);
    return { stretches, groups };
  }, [stretchingEnabled, activities]);
  const showStretching = summaryOpen && !stretchDone && !busy && !completionError && stretchingPlan.stretches.length > 0;
  const restNextActivity = state.rest?.active && state.rest?.kind !== 'set' ? current : null;
  const restNextPreview = restNextActivity
    ? activityLoadPreview(restNextActivity, groupHistoryRows(historySets, legacyLoads, restNextActivity))
    : null;

  function moveExercisePreview(offset) {
    if (!activities.length) return;
    goToActivity(Math.max(0, Math.min(activities.length - 1, actualIndex + offset)));
  }

  // Mapa de exercícios: o aluno pode ir para qualquer exercício, por qualquer ordem.
  // Um exercício saltado ou concluído volta a ficar aberto para registar/editar.
  function goToActivity(index) {
    if (busy || index === actualIndex || !activities[index]) return;
    patchState(next => {
      const now = new Date().toISOString();
      const previous = next.activities[next.currentIndex];
      if (previous && previous.status === 'active' && !(previous.sets || []).some(set => set.completed)) previous.status = 'pending';
      const target = next.activities[index];
      if (target.status !== 'active') {
        target.status = 'active';
        target.startedAt ||= now;
        target.completedAt = null;
        target.skippedAt = null;
      }
      next.currentIndex = index;
      next.rest = { active:false, startedAt:null, endsAt:null, afterActivityIndex:null };
    });
  }

  function handleExerciseTouchStart(event) {
    const touch = event.touches?.[0];
    if (!touch || event.target.closest?.('button,input,textarea,select,a,[contenteditable="true"]')) return;
    browseTouchRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleExerciseTouchEnd(event) {
    const start = browseTouchRef.current;
    browseTouchRef.current = null;
    const touch = event.changedTouches?.[0];
    if (!start || !touch) return;
    const deltaX = touch.clientX - start.x;
    const deltaY = touch.clientY - start.y;
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.2) return;
    moveExercisePreview(deltaX < 0 ? 1 : -1);
  }

  function patchState(mutator) {
    if (finalising.current) return;
    const next = cloneValue(stateRef.current);
    mutator(next);
    stateRef.current = next;
    setState(next);
  }

  function patchActivity(activityIndex, patch) {
    patchState(next => { Object.assign(next.activities[activityIndex], patch); });
  }

  function patchSet(activityIndex, setIndex, patch) {
    patchState(next => {
      Object.assign(next.activities[activityIndex].sets[setIndex], patch);
    });
  }

  function toggleSet(activityIndex, setIndex) {
    patchState(next => {
      const activity = next.activities[activityIndex];
      const set = activity.sets[setIndex];
      const now = new Date();
      set.completed = !set.completed;
      set.completedAt = set.completed ? now.toISOString() : null;
      if (!set.completed) {
        if (next.rest?.kind === 'set' && next.rest.afterActivityIndex === activityIndex && next.rest.afterSetIndex === setIndex) {
          next.rest = { active:false, startedAt:null, endsAt:null, afterActivityIndex:null };
        }
        return;
      }
      const following = activity.sets.findIndex((item, index) => index > setIndex && !item.completed);
      const nextSetIndex = following >= 0 ? following : activity.sets.findIndex(item => !item.completed);
      if (nextSetIndex >= 0 && activity.restSeconds > 0) {
        next.rest = {
          active: true,
          kind: 'set',
          startedAt: now.toISOString(),
          endsAt: new Date(now.getTime() + activity.restSeconds * 1000).toISOString(),
          afterActivityIndex: activityIndex,
          afterSetIndex: setIndex,
          nextSetIndex,
        };
      }
    });
  }

  function requestComplete(index, completeAllSets = false) {
    const activity = activities[index];
    if (!activity || activity.status === 'completed') return;
    if (!completeAllSets && (activity.sets || []).length && !(activity.sets || []).every(set => set.completed)) return;
    finishActivity(index, completeAllSets);
  }

  function finishActivity(index, completeAllSets = false) {
    const now = new Date();
    patchState(next => {
      const activity = next.activities[index];
      activity.status = 'completed';
      activity.completedAt = now.toISOString();
      if (completeAllSets) {
        (activity.sets || []).forEach(set => {
          if (!set.completed) {
            set.completed = true;
            set.completedAt = now.toISOString();
          }
        });
      }
      const nextPending = next.activities.findIndex((item, itemIndex) => itemIndex > index && !['completed','skipped'].includes(item.status));
      const fallbackPending = next.activities.findIndex(item => !['completed','skipped'].includes(item.status));
      const nextIndex = nextPending >= 0 ? nextPending : fallbackPending;
      if (nextIndex >= 0) {
        next.currentIndex = nextIndex;
        next.activities[nextIndex].status = 'active';
        next.activities[nextIndex].startedAt ||= now.toISOString();
      }
      if (activity.restSeconds > 0 && nextIndex >= 0) {
        next.rest = {
          active:true,
          startedAt:now.toISOString(),
          endsAt:new Date(now.getTime() + activity.restSeconds * 1000).toISOString(),
          afterActivityIndex:index,
        };
      } else {
        next.rest = { active:false, startedAt:null, endsAt:null, afterActivityIndex:null };
      }
    });
    const after = activities.map((item,i)=>i===index?{...item,status:'completed'}:item);
    if (after.every(item => ['completed','skipped'].includes(item.status))) {
      window.setTimeout(()=>setSummaryOpen(true), 200);
    }
  }

  function skipActivity(index) {
    patchState(next => {
      const now = new Date().toISOString();
      next.activities[index].status = 'skipped';
      next.activities[index].skippedAt = now;
      const nextIndex = next.activities.findIndex((item, itemIndex) => itemIndex > index && !['completed','skipped'].includes(item.status));
      const fallback = next.activities.findIndex(item => !['completed','skipped'].includes(item.status));
      const resolved = nextIndex >= 0 ? nextIndex : fallback;
      if (resolved >= 0) {
        next.currentIndex = resolved;
        next.activities[resolved].status = 'active';
        next.activities[resolved].startedAt ||= now;
      }
      next.rest = { active:false, startedAt:null, endsAt:null, afterActivityIndex:null };
    });
  }

  function skipRest() {
    patchState(next => { next.rest = { active:false, startedAt:null, endsAt:null, afterActivityIndex:null }; });
  }

  async function cancelRun() {
    if (finalising.current || busy) return;
    if (preview || !run?.id) { skipUnmountSaveRef.current = true; setExitPromptOpen(false); onRunCancelled(); return; }
    setBusy(true);
    setSaveError('');
    window.clearTimeout(saveTimer.current);
    try {
      await saveQueueRef.current.catch(() => null);
      await cancelWorkoutRun(run.id);
      skipUnmountSaveRef.current = true;
      setExitPromptOpen(false);
      onRunCancelled();
    } catch (error) {
      setSaveError(workoutErrorMessage(error, 'Não foi possível cancelar o treino.'));
      setBusy(false);
    }
  }

  function requestExit() {
    if (finalising.current || busy) return;
    setMenuOpen(false);
    if (preview) { onRunCancelled(); return; }
    setExitPromptOpen(true);
  }

  async function saveAndExit() {
    if (finalising.current || busy) return;
    setBusy(true);
    window.clearTimeout(saveTimer.current);
    try {
      const savedState = await queueRunStateSave(stateRef.current, modeRef.current);
      skipUnmountSaveRef.current = true;
      setExitPromptOpen(false);
      onExitToHome(savedState, modeRef.current);
    } catch {
      setBusy(false);
    }
  }

  async function finalise(summary) {
    if (finalising.current) return;
    if (!run?.id) { onRunCancelled(); return; }
    finalising.current = true;
    window.clearTimeout(saveTimer.current);
    setSummaryOpen(true);
    setCompletionError('');
    setBusy(true);
    try {
      await completeWorkoutRun(run.id, state, summary);
    } catch (error) {
      setCompletionError(workoutErrorMessage(error, 'Não foi possível confirmar a conclusão. O progresso continua neste ecrã; tenta novamente.'));
      finalising.current = false;
      setBusy(false);
      return;
    }
    await onRunCompleted(summary);
  }

  const menu = <div className="ufWorkoutMoreMenu">
    <button type="button" onClick={()=>{const nextMode=mode==='guided'?'simplified':'guided';modeRef.current=nextMode;setMode(nextMode);setMenuOpen(false);}}>{mode==='guided'?'Modo simplificado':'Modo guiado'}</button>
    <button type="button" className="danger" onClick={requestExit}>{preview ? 'Sair da pré-visualização' : 'Cancelar treino'}</button>
  </div>;

  const topControls = <div className="ufWorkoutTopControls">
    <button type="button" className="ufWorkoutCircleButton" onClick={requestExit} aria-label="Sair do treino"><ArrowLeft/></button>
    <div className="ufWorkoutTopRight">
      <button type="button" className="ufWorkoutCircleButton sound" onClick={()=>patchState(next=>{next.soundEnabled=!next.soundEnabled;})}>{state.soundEnabled?<Volume2/>:<VolumeX/>}</button>
      {preview ? <button type="button" className="ufWorkoutEndButton" onClick={requestExit}><X/>Sair</button>
        : <button type="button" className="ufWorkoutEndButton" disabled={busy} onClick={()=>finalise(workoutRunSummary(state, elapsed))}><Check/>Concluir treino</button>}
      <div className="ufWorkoutMenuWrap">
        <button type="button" className="ufWorkoutCircleButton" onClick={()=>setMenuOpen(value=>!value)}><MoreVertical/></button>
        {menuOpen && menu}
      </div>
    </div>
  </div>;

  const runner = <div className={cx('ufWorkoutRunner', mode==='simplified' && 'simplified')}>
    {topControls}
    {saveError && !exitPromptOpen && <div className="errorBanner" role="alert">{saveError}</div>}
    {preview ? <div className="ufWorkoutSaveStatus" role="status">Pré-visualização (ver como aluno) · nada é gravado</div>
      : <div className={cx('ufWorkoutSaveStatus', saveStatus==='error' && 'error')} role="status" aria-live="polite">
      {saveStatus==='saving' ? 'A guardar progresso…' : saveStatus==='error' ? 'Progresso por sincronizar' : 'Progresso guardado'}
    </div>}
    {mode === 'guided' ? <>
      {activities.length > 1 && <div className="ufExerciseMap">
        <span className="ufExerciseMapLabel">Exercícios · toca para mudar (qualquer ordem)</span>
        <div className="ufExerciseMapDots">
          {activities.map((item, index) => <button
            type="button"
            key={item.key || index}
            className={cx(item.status === 'completed' && 'done', item.status === 'skipped' && 'skipped', index === actualIndex && 'current')}
            onClick={() => goToActivity(index)}
            disabled={busy}
            aria-current={index === actualIndex ? 'step' : undefined}
            aria-label={`Exercício ${index + 1}: ${item.type === 'manual' ? 'Texto livre' : item.name}${item.status === 'completed' ? ' (concluído)' : item.status === 'skipped' ? ' (saltado)' : ''}`}
          >{item.status === 'completed' && index !== actualIndex ? <Check size={15}/> : index + 1}</button>)}
        </div>
      </div>}
      <GuidedActivity
        activity={displayActivity}
        historyRows={historyRows}
        preview={isPreviewing}
        readOnly={isPreviewing}
        activityPosition={displayedIndex}
        activityCount={activities.length}
        onBrowsePrevious={()=>moveExercisePreview(-1)}
        onBrowseNext={()=>moveExercisePreview(1)}
        onTouchStart={handleExerciseTouchStart}
        onTouchEnd={handleExerciseTouchEnd}
        onChangeSet={(setIndex,patch)=>!isPreviewing && patchSet(displayActivity.activityIndex,setIndex,patch)}
        onToggleSet={setIndex=>!isPreviewing && toggleSet(displayActivity.activityIndex,setIndex)}
        onVideo={shown=>setVideo(shown||displayActivity)}
        trainerMode={trainerMode}
        onPatch={patch=>!isPreviewing && patchActivity(displayActivity.activityIndex,patch)}
        onHistory={()=>setHistoryActivity(displayActivity)}
      />
      {(() => { const next = activities[displayedIndex + 1]; if (!next) return null; const name = next.useAlternative && next.alternative ? next.alternative.name : (next.type === 'manual' ? 'Texto livre' : next.name); return <div className="ufCxNext"><span>A seguir</span><b>{name}</b>{next.plannedSets ? <small>{next.plannedSets} × {next.plannedReps || (next.durationSeconds ? next.durationSeconds + 's' : '')}</small> : null}</div>; })()}
      <div className="ufGuidedBottomBar">
        <div className="ufGuidedBottomMeta"><b>{run.planTitle || state.planTitle}</b><strong>{formatDuration(elapsed)}</strong></div>
        <div className="ufGuidedProgressSegments">{activities.map((item,index)=><span key={item.key||index} className={cx(item.status==='completed'&&'done',item.status==='skipped'&&'skipped',index===state.currentIndex&&'current')}/>)}</div>
        <div className={cx('ufGuidedBottomActions', isPreviewing && 'previewing')}>
          {isPreviewing ? <button type="button" className="ufReturnToCurrentButton" onClick={()=>setPreviewIndex(null)}><ArrowLeft/>Voltar ao exercício atual</button> : <>
            <button type="button" className="ufSkipButton" onClick={()=>skipActivity(current.activityIndex)} disabled={busy}><X/>Saltar</button>
            <button type="button" className="ufCompleteActivityButton" onClick={()=>requestComplete(current.activityIndex, false)} disabled={busy || !canCompleteCurrent} aria-disabled={busy || !canCompleteCurrent} title={!canCompleteCurrent ? 'Conclui primeiro todas as séries deste exercício.' : undefined}><CheckCircle2/>{currentRequiresSets && !currentSetsComplete ? `Concluir exercício (${currentSets.filter(set => set.completed).length}/${currentSets.length})` : 'Concluir exercício'}</button>
          </>}
        </div>
      </div>
      {!isPreviewing && <RestView rest={state.rest} activity={activities[state.rest?.afterActivityIndex]} nextActivity={current} nextPreview={restNextPreview} onSkip={skipRest} onVideo={shown=>setVideo(shown)}/>}
    </> : <>
      <div className="ufSimplifiedList">
        {state.blocks?.map((block, blockIndex) => {
          const blockActivities = activities.filter(activity => activity.blockId === block.id);
          if (!blockActivities.length) return null;
          if (block.type !== 'standard') return <section className="ufSimplifiedSpecialGroup" key={block.id||blockIndex}>
            <span className="ufSimplifiedSpecialTitle">{(block.title || block.type).replace(/-/g,' ').toUpperCase()}</span>
            {blockActivities.map(activity => <React.Fragment key={activity.key}>
              <SimplifiedActivityCard
                activity={activity}
                onVideo={()=>setVideo(activity)}
                onComplete={()=>requestComplete(activity.activityIndex, true)}
                onEditSet={setIndex=>setQuickSet({activityIndex:activity.activityIndex,setIndex})}
              />
              {state.rest?.active && state.rest.afterActivityIndex===activity.activityIndex && <RestView rest={state.rest} activity={activity} nextActivity={activities[state.currentIndex]} nextPreview={restNextPreview} simplified onSkip={skipRest}/>}
            </React.Fragment>)}
          </section>;
          return blockActivities.map(activity => <React.Fragment key={activity.key}>
            <SimplifiedActivityCard
              activity={activity}
              onVideo={()=>setVideo(activity)}
              onComplete={()=>requestComplete(activity.activityIndex, true)}
              onEditSet={setIndex=>setQuickSet({activityIndex:activity.activityIndex,setIndex})}
            />
            {state.rest?.active && state.rest.afterActivityIndex===activity.activityIndex && <RestView rest={state.rest} activity={activity} nextActivity={activities[state.currentIndex]} nextPreview={restNextPreview} simplified onSkip={skipRest}/>}
          </React.Fragment>);
        })}
      </div>
      <div className="ufSimplifiedFooter">
        <div><b>{run.planTitle || state.planTitle}</b><strong>{formatDuration(elapsed)}</strong></div>
        <i><span style={{width:`${progressPercent}%`}}/></i>
      </div>
    </>}

    <VideoModal activity={video} onClose={()=>setVideo(null)}/>
    <HistoryModal activity={historyActivity} rows={historyActivity?groupHistoryRows(historySets,legacyLoads,historyActivity):[]} onClose={()=>setHistoryActivity(null)}/>
    {quickSet && <QuickSetModal
      activity={activities[quickSet.activityIndex]}
      set={activities[quickSet.activityIndex]?.sets?.[quickSet.setIndex]}
      onClose={()=>setQuickSet(null)}
      onSave={patch=>{patchSet(quickSet.activityIndex,quickSet.setIndex,patch);setQuickSet(null);}}
    />}
    {showStretching && <StretchingScreen
      stretches={stretchingPlan.stretches}
      workedGroups={stretchingPlan.groups}
      onBack={()=>setSummaryOpen(false)}
      onDone={()=>setStretchDone(true)}
    />}
    {summaryOpen && !showStretching && <SummaryScreen run={run} state={state} elapsed={elapsed} busy={busy} error={completionError} onBackToRun={()=>setSummaryOpen(false)} onFinish={finalise}/>}
    {exitPromptOpen && <ExitWorkoutModal
      busy={busy}
      error={saveError}
      onContinue={()=>setExitPromptOpen(false)}
      onSaveAndExit={saveAndExit}
      onCancelWorkout={cancelRun}
    />}
  </div>;

  return createPortal(runner, document.body);
}

export default function StudentTrainingExperience({ student, plans = [], completions = [], onRefreshTraining, trainerMode = false, onExitTrainerMode }) {
  const studentId = student?.id || '';
  const publishedPlans = useMemo(() => plans.filter(plan =>
    plan.studentId===studentId
    && plan.status==='published'
    && plan.active !== false
    && !plan.archivedAt
  ).sort(planSort), [plans, studentId]);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedDate, setSelectedDate] = useState(isoLocal());
  const [view, setView] = useState('home');
  const [activeRun, setActiveRun] = useState(null);
  const [historySets, setHistorySets] = useState([]);
  const [legacyLoads, setLegacyLoads] = useState([]);
  const [workoutRuns, setWorkoutRuns] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [lastSummary, setLastSummary] = useState(null);
  // "Ver como aluno": o treino abre em pré-visualização local, sem gravar nada na base de dados.
  const viewingAs = Boolean(getViewAs());
  const [previewRun, setPreviewRun] = useState(null);

  const selectedPlan = publishedPlans.find(plan=>plan.id===selectedPlanId) || publishedPlans[0] || null;
  const suggestedSession = useMemo(() => suggestedSessionFor(selectedPlan, completions), [selectedPlan, completions]);
  const selectedSession = selectedPlan?.sessions?.find(session=>session.id===selectedSessionId) || suggestedSession || null;
  const todayIso = isoLocal();
  const weekStartIso = isoLocal(startOfWeek(new Date()));
  const weekWorkouts = new Set(completions.map(item => item.completedOn).filter(day => day && day >= weekStartIso && day <= todayIso)).size;
  const todayDone = completions.some(item => item.completedOn === todayIso);
  const lastDoneBySession = useMemo(() => {
    const map = new Map();
    completions.forEach(item => {
      if (!item.sessionId || !item.completedOn) return;
      if (!map.has(item.sessionId) || map.get(item.sessionId) < item.completedOn) map.set(item.sessionId, item.completedOn);
    });
    return map;
  }, [completions]);
  const monthStats = useMemo(() => {
    const monthPrefix = todayIso.slice(0, 7);
    const days = new Set(completions.map(item => item.completedOn).filter(day => day && day.startsWith(monthPrefix)));
    const runs = workoutRuns.filter(run => run.status === 'completed' && String(run.workoutDate || '').startsWith(monthPrefix));
    const seconds = runs.reduce((sum, run) => sum + (Number(run.summary?.durationSeconds) || 0), 0);
    const kg = runs.reduce((sum, run) => sum + (Number(run.summary?.volumeKg) || 0), 0);
    return {
      month: MONTHS_SHORT[new Date().getMonth()],
      workouts: days.size,
      hours: seconds >= 3600 ? `${Math.round(seconds / 360) / 10}`.replace('.', ',') + 'h' : seconds > 0 ? `${Math.round(seconds / 60)} min` : '',
      volume: kg >= 1000 ? `${(Math.round(kg / 100) / 10)}`.replace('.', ',') + ' t' : kg > 0 ? `${Math.round(kg)} kg` : '',
    };
  }, [completions, workoutRuns, todayIso]);
  const lastCompletionDate = useMemo(() => (completions || [])
    .map(item => item.completedOn)
    .filter(Boolean)
    .sort((a,b)=>b.localeCompare(a))[0] || '', [completions]);
  const daysSinceLastWorkout = lastCompletionDate
    ? Math.floor((new Date(`${isoLocal()}T12:00:00`).getTime() - new Date(`${lastCompletionDate}T12:00:00`).getTime()) / 86400000)
    : null;

  useEffect(() => {
    if (!selectedPlan && publishedPlans[0]) setSelectedPlanId(publishedPlans[0].id);
    else if (selectedPlan && selectedPlanId !== selectedPlan.id) setSelectedPlanId(selectedPlan.id);
  }, [publishedPlans.length, selectedPlan?.id]);

  useEffect(() => {
    if (!selectedPlan) return;
    const exists = selectedPlan.sessions?.some(session=>session.id===selectedSessionId);
    if (selectedSessionId && !exists) setSelectedSessionId('');
  }, [selectedPlan?.id, selectedPlan?.sessions?.length]);

  useEffect(() => {
    if (!studentId) return;
    let cancelled = false;
    Promise.all([
      fetchActiveWorkoutRun(studentId),
      fetchWorkoutSetHistory(studentId),
      fetchLegacyWorkoutLoads(studentId),
      fetchWorkoutRuns(studentId, { limit: 120 }),
    ]).then(([run, sets, legacy, runs]) => {
      if (cancelled) return;
      setActiveRun(run);
      setHistorySets(sets);
      setLegacyLoads(legacy);
      setWorkoutRuns(runs);
    }).catch(err => {
      if (!cancelled) setError(err.message || 'Não foi possível carregar o treino.');
    });
    return () => { cancelled = true; };
  }, [studentId]);

  async function reloadRunData() {
    const [run, sets, legacy, runs] = await Promise.all([
      fetchActiveWorkoutRun(studentId),
      fetchWorkoutSetHistory(studentId),
      fetchLegacyWorkoutLoads(studentId),
      fetchWorkoutRuns(studentId, { limit: 120 }),
    ]);
    setActiveRun(run);
    setHistorySets(sets);
    setLegacyLoads(legacy);
    setWorkoutRuns(runs);
    return run;
  }

  function openPreview(plan, session, existing = null) {
    setError('');
    setPreviewRun({
      id: null,
      studentId,
      mode: existing?.mode || 'guided',
      planTitle: existing?.planTitle || plan?.title || '',
      sessionTitle: existing?.sessionTitle || session?.title || '',
      workoutDate: isoLocal(),
      startedAt: new Date().toISOString(),
      endedAt: null,
      state: existing ? existing.state : buildWorkoutRunState(plan, session),
    });
    setView('runner');
  }

  function closePreview() {
    setPreviewRun(null);
    setView('home');
  }

  async function begin(session = selectedSession) {
    if (!studentId || !selectedPlan || !session) return;
    if (viewingAs) { openPreview(selectedPlan, session); return; }
    setBusy(true); setError('');
    try {
      const existing = await fetchActiveWorkoutRun(studentId);
      if (existing && !trainerMode) {
        if (existing.ledBy) { setActiveRun(existing); setError('O teu treinador está a registar este treino.'); return; }
        setActiveRun(existing);
        setView('runner');
        return;
      }
      const runPlan = existing ? (publishedPlans.find(plan => plan.id === existing.planId) || selectedPlan) : selectedPlan;
      const runSession = existing ? (runPlan?.sessions?.find(item => item.id === existing.sessionId) || session) : session;
      const run = await startWorkoutRun({ studentId, plan: existing && runPlan ? runPlan : selectedPlan, session: existing && runSession ? runSession : session });
      setActiveRun(run);
      setView('runner');
    } catch (err) {
      setError(err.message || 'Não foi possível iniciar o treino.');
    } finally { setBusy(false); }
  }

  async function handleCancelled() {
    setView('home');
    setActiveRun(null);
    setLastSummary(null);
    await reloadRunData();
  }

  async function resumeActiveRun() {
    if (trainerMode) return begin(selectedSession);
    if (viewingAs) { if (activeRun) openPreview(null, null, activeRun); return; }
    if (!studentId || busy) return;
    setBusy(true);
    setError('');
    try {
      const latest = await fetchActiveWorkoutRun(studentId);
      if (!latest) {
        setActiveRun(null);
        setError('O treino em curso já não está disponível. Atualiza a página e tenta novamente.');
        return;
      }
      setActiveRun(latest);
      setView('runner');
    } catch (err) {
      setError(err.message || 'Não foi possível retomar o treino.');
    } finally { setBusy(false); }
  }

  async function handleCompleted(summary) {
    setLastSummary(summary);
    setView('home');
    setActiveRun(null);
    setSelectedSessionId('');
    window.dispatchEvent(new Event('uf:exercise-load-saved'));
    setSelectedDate(activeRun.workoutDate);
    try {
      const refreshed = await onRefreshTraining?.();
      if (refreshed?.error) throw refreshed.error;
      await reloadRunData();
    } catch (err) {
      setError('O treino foi guardado, mas não foi possível atualizar o calendário. Atualiza a página para consultar o registo.');
    }
  }

  const dayCompletion = completions.find(item=>item.completedOn===selectedDate);
  const dayCompletionPlan = dayCompletion ? publishedPlans.find(plan => plan.id === dayCompletion.planId) : null;
  const dayCompletionSession = dayCompletionPlan?.sessions?.find(session => session.id === dayCompletion?.sessionId) || null;
  const selectedDateRuns = workoutRuns.filter(run => run.status === 'completed' && run.workoutDate === selectedDate);

  if (view==='progress') return <StudentTrainingProgressPage studentId={studentId} onBack={()=>setView('home')} week={<WeekStrip completions={completions} selectedDate={selectedDate} onSelect={(date)=>{setSelectedDate(date);setView('home');}}/>}/>;

  if (view==='plan' && selectedPlan) return <PlanDetail
    plan={selectedPlan}
    selectedSessionId={selectedSession?.id}
    activeRun={activeRun}
    completions={completions}
    onBack={()=>setView('home')}
    onStart={begin}
    onAccessRun={resumeActiveRun}
  />;

  return <>
    <div className="ufStudentTrainingExperience">
      <div className="ufCxHead">
        <div><h1>{trainerMode ? (student?.name || 'Aluno') : 'Meu treino'}</h1>{selectedPlan && <small>{selectedPlan.title}{trainerMode ? ' · modo treinador' : ''}</small>}</div>
        {weekWorkouts > 0 && <span className="ufCxStreak"><Flame size={15}/><b>{weekWorkouts}</b> {weekWorkouts===1?'treino':'treinos'} esta semana</span>}
      </div>

      <WeekStrip completions={completions} selectedDate={selectedDate} onSelect={setSelectedDate}/>

      {selectedDateRuns.length ? <div className="ufTrainingHistoryCards">
        {selectedDateRuns.map(run => {
          const summary = run.summary || {};
          return <article className="ufTrainingHistoryCard" key={run.id}>
            <div className="ufTrainingHistoryIcon"><CheckCircle2 size={20}/></div>
            <div className="ufTrainingHistoryMain">
              <b>{run.sessionTitle || run.planTitle || 'Treino realizado'}</b>
              <span>{selectedDate === todayIso ? 'Feito hoje' : `Feito ${longDayLabel(selectedDate)}`}</span>
              <div className="ufTrainingHistoryMeta">
                {summary.durationSeconds != null && <small><Timer size={12}/>{formatDuration(summary.durationSeconds)}</small>}
                {summary.volumeKg != null && <small><Dumbbell size={12}/>{formatKg(summary.volumeKg)} kg</small>}
                {summary.completionPercent != null && <small><CheckCircle2 size={12}/>{summary.completionPercent}%</small>}
              </div>
            </div>
          </article>;
        })}
      </div> : dayCompletion && <div className="ufTrainingDayHistoryNotice"><span><CheckCircle2 size={20}/></span><div><b>{dayCompletionSession?.title || dayCompletionPlan?.title || 'Treino realizado'}</b><small>{selectedDate === todayIso ? 'Feito hoje' : `Feito ${longDayLabel(selectedDate)}`}</small></div></div>}

      {error && <div className="errorBanner">{error}</div>}
      {lastSummary && <div className="ufTrainingSuccessNote"><CheckCircle2/><span>Treino concluído · {lastSummary.completionPercent}% · {formatDuration(lastSummary.durationSeconds)}</span></div>}

      {!selectedPlan ? <section className="ufTrainingNoPlan">
        <Dumbbell/>
        <div>
          <h2>Ainda não tens plano</h2>
          <p>O teu professor está a prepará-lo. Quando estiver pronto, aparece aqui.</p>
        </div>
      </section> : activeRun && activeRun.ledBy && !trainerMode ? <section className="ufTrainingCurrentCard active-run ufTrainerLock">
        <h2>{activeRun.sessionTitle || activeRun.planTitle || selectedPlan.title}</h2>
        {getViewAs() ? <>
          <p>Há um treino aberto em <b>modo treinador</b>{activeRun.startedAt ? ` desde ${new Date(activeRun.startedAt).toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}` : ''}. Enquanto não for concluído ou cancelado, o aluno não consegue fazer este treino na app dele.</p>
          <button type="button" className="ufBigYellowButton" onClick={()=>{ const id = studentId; setViewAs(null,{silent:true}); window.location.assign('/alunos?aluno='+encodeURIComponent(id)+'&treino=1'); }}>Abrir modo treinador</button>
        </> : <p>O teu treinador está a registar este treino agora. Quando terminar, vais vê-lo no teu histórico.</p>}
      </section> : activeRun ? <section className="ufTrainingCurrentCard active-run ufCxCard">
        <span className="ufCxKicker">Treino em curso</span>
        <h2>{activeRun.sessionTitle || activeRun.planTitle || selectedPlan.title}</h2>
        {trainerMode && !activeRun.ledBy && <p>O aluno tem este treino aberto na app dele. Ao continuar, passas a ser tu a registá-lo.</p>}
        <button type="button" className="ufBigYellowButton" disabled={busy} onClick={resumeActiveRun}>{busy?'A carregar…':trainerMode?'Continuar a registar':'Continuar treino'}</button>
      </section> : <><section className="ufTrainingCurrentCard ufCxCard ufCxToday">
        <span className="ufCxKicker">{todayDone ? 'Próximo treino' : `Hoje · ${longDayLabel(todayIso)}`}</span>
        {publishedPlans.length > 1 && <select className="ufCxPlanSelect" aria-label="Plano" value={selectedPlan.id} onChange={event=>{setSelectedPlanId(event.target.value);setSelectedSessionId('');}}>
          {publishedPlans.map(plan=><option key={plan.id} value={plan.id}>{plan.title}</option>)}
        </select>}
        <h2>{(() => { const index = (selectedPlan.sessions || []).findIndex(session => session.id === selectedSession?.id); const groups = sessionGroups(selectedSession).join(', ') || selectedSession?.description || ''; return (selectedPlan.sessions || []).length > 1 ? `${sessionShortName(selectedSession, Math.max(0, index))}${groups ? ' · ' + groups : ''}` : (groups || 'Treino'); })()}</h2>
        <small className="ufCxMeta">{sessionExerciseCount(selectedSession)} exercícios · cerca de {sessionMinutes(selectedSession)} min</small>
        <button type="button" className="ufBigYellowButton" disabled={busy} onClick={()=>begin(selectedSession)}><Play size={17}/>{busy?'A iniciar…':'Começar treino'}</button>
        <button type="button" className="ufCxLink" onClick={()=>setView('plan')}>Ver exercícios ›</button>
      </section>
      {(selectedPlan.sessions || []).length > 1 && <section className="ufCxPlanList">
        <span className="ufCxKicker">O teu plano</span>
        {(selectedPlan.sessions || []).map((session, index) => {
          const last = lastDoneBySession.get(session.id);
          const on = session.id === selectedSession?.id;
          const next = session.id === suggestedSession?.id;
          const groups = sessionGroups(session).join(', ') || session.description || '';
          return <button key={session.id || index} type="button" className={cx('ufCxPlanItem', on && 'on')} onClick={() => setSelectedSessionId(session.id)}>
            <span className="ufCxPlanNum">{index + 1}</span>
            <span className="ufCxPlanText">
              <b>{sessionShortName(session, index)}{groups ? ` · ${groups}` : ''}</b>
              <small className={next && last !== todayIso ? 'next' : ''}>{last === todayIso ? 'Feito hoje' : next ? 'Próximo' : last ? `Feito ${shortDayLabel(last)}` : 'Ainda não feito'}</small>
            </span>
            <ChevronRight size={18}/>
          </button>;
        })}
      </section>}</>}

      <StudentTrainingProgress studentId={studentId} onOpenPage={()=>setView('progress')} stats={monthStats}/>

      {daysSinceLastWorkout != null && daysSinceLastWorkout >= 7 && <p className="ufCxCaution">● {daysSinceLastWorkout} dias sem treinar — recomeça com calma.</p>}
    </div>

    {view==='runner' && previewRun && <WorkoutRunner
      preview
      stretchingEnabled={plans.find(plan=>plan.id===(previewRun.planId||previewRun.state?.planId))?.autoStretchingEnabled !== false}
      run={previewRun}
      initialState={previewRun.state}
      historySets={historySets}
      legacyLoads={legacyLoads}
      onExitToHome={closePreview}
      onRunCancelled={closePreview}
      onRunCompleted={closePreview}
    />}
    {view==='runner' && !previewRun && activeRun && <WorkoutRunner
      trainerMode={trainerMode}
      stretchingEnabled={plans.find(plan=>plan.id===(activeRun.planId||activeRun.state?.planId))?.autoStretchingEnabled !== false}
      run={activeRun}
      initialState={activeRun.state}
      historySets={historySets}
      legacyLoads={legacyLoads}
      onExitToHome={(savedState, mode)=> {
        setActiveRun(current => current ? {
          ...current,
          state: savedState || current.state,
          mode: mode || current.mode,
          currentActivityIndex: savedState?.currentIndex ?? current.currentActivityIndex,
          updatedAt: new Date().toISOString(),
        } : current);
        setView('home');
      }}
      onRunCancelled={handleCancelled}
      onRunCompleted={handleCompleted}
    />}
  </>;
}
