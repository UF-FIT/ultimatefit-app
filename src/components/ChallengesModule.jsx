import React, { useEffect, useMemo, useState } from 'react';
import DetailBar from './DetailBar';
import PageLoader from './PageLoader';
import {
  ArrowLeft, CalendarDays, CheckCircle2, ChevronRight, Copy, Flag, Medal, MoreHorizontal, Pencil, Plus, RefreshCw,
  Save, Target, Trophy, Users,
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  canManageChallengeParticipants, challengeDays, challengeProgress, challengeStatusLabel,
  challengeTab, challengeTimeline, fetchChallengeLeaderboard, fetchChallengeParticipantCounts,
  fetchChallengeRecords, fetchChallenges, joinChallenge,
  saveChallenge, saveChallengeRecord, setChallengeParticipants,
} from '../lib/challenges';
import '../styles/challenges-v2.css';

function fmtDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${value}T12:00:00`));
}
function isoDate(date) { return date.toISOString().slice(0, 10); }
function buildDates(start, end) {
  if (!start || !end) return [];
  const rows = [];
  const cursor = new Date(`${start}T12:00:00`);
  const last = new Date(`${end}T12:00:00`);
  while (cursor <= last && rows.length < 370) {
    rows.push(isoDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return rows;
}
function tone(status) { return status === 'active' ? 'green' : status === 'draft' ? 'yellow' : 'gray'; }

function todayLisbon() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
function shortDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: '2-digit' }).format(new Date(`${value}T12:00:00`));
}
function num(value) { return Number(value || 0).toLocaleString('pt-PT'); }
function plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; }
const tagTone = { active: 'isActive', draft: 'isDraft', completed: '', archived: '' };

function ChallengeStrip() {
  return <section className="ufChStrip" aria-label="Aceita o desafio">
    <strong>ACEITA O <span>DESAFIO.</span></strong>
    <div><i><CheckCircle2/>Compromisso</i><i><Target/>Foco</i><i><RefreshCw/>Consistência</i></div>
  </section>;
}

function ChallengeMeta({ challenge }) {
  return <div className="ufChMeta">
    <span><Target/>{num(challenge.target_total)} {challenge.unit}{challenge.daily_target != null ? ` · ${num(challenge.daily_target)}/dia` : ''}</span>
    <span><CalendarDays/>{shortDate(challenge.start_date)} → {shortDate(challenge.end_date)} · {challengeDays(challenge)} dias</span>
  </div>;
}

// Linha compacta (opção A): anel com o dia, nome, dados e menu ⋯ (ranking, duplicar, editar).
function StaffRow({ challenge, count, today, canManage, onOpen, onDuplicate, onEdit }) {
  const timeline = challengeTimeline(challenge, today);
  const [menu, setMenu] = useState(false);
  const ref = React.useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const close = event => { if (!ref.current?.contains(event.target)) setMenu(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [menu]);
  const done = challenge.status !== 'active' && challenge.status !== 'draft';
  const draft = challenge.status === 'draft';
  const pct = done ? 100 : draft ? 0 : Math.max(0, Math.min(100, timeline.percent || 0));
  const ringLabel = done ? '✓' : draft ? '—' : timeline.phase === 'running' ? `${timeline.day}/${timeline.total}` : timeline.phase === 'upcoming' ? 'Em breve' : '✓';
  const info = [
    challenge.daily_target != null ? `${num(challenge.daily_target)}/dia` : `${num(challenge.target_total)} ${challenge.unit}`,
    plural(count, 'participante', 'participantes'),
    done ? `terminou ${shortDate(challenge.end_date)}` : draft ? (challenge.start_date ? `começa ${shortDate(challenge.start_date)}` : 'rascunho') : `até ${shortDate(challenge.end_date)}`,
  ].join(' · ');
  return <div className="ufChRow">
    <button type="button" className="ufChRowMain" onClick={() => onOpen(challenge.id)}>
      <span className={`ufChRing ${done ? 'done' : draft ? 'draft' : ''}`} style={{ '--p': `${pct}%` }}><span>{ringLabel}</span></span>
      <span className="ufChRowText"><b>{challenge.title}</b><small>{info}</small></span>
    </button>
    <div className="ufChRowMenu" ref={ref}>
      <button type="button" className="ufChMore" aria-label="Mais opções" aria-expanded={menu} onClick={() => setMenu(value => !value)}><MoreHorizontal size={20}/></button>
      {menu && <div className="ufChPop" role="menu">
        <button type="button" role="menuitem" onClick={() => { setMenu(false); onOpen(challenge.id); }}><Trophy size={16}/>Ver ranking</button>
        {canManage && <button type="button" role="menuitem" onClick={() => { setMenu(false); onDuplicate(challenge); }}><Copy size={16}/>Duplicar</button>}
        {canManage && <button type="button" role="menuitem" onClick={() => { setMenu(false); onEdit(challenge); }}><Pencil size={16}/>Editar</button>}
      </div>}
    </div>
  </div>;
}

function StaffChallengeList({ challenges, counts, canManage, title, subtitle, onOpen, onCreate, onDuplicate, onEdit }) {
  const today = todayLisbon();
  const groups = useMemo(() => {
    const g = { active: [], done: [], draft: [] };
    challenges.forEach(c => g[challengeTab(c.status)].push(c));
    return g;
  }, [challenges]);
  const [tab, setTab] = useState(() => groups.active.length ? 'active' : groups.done.length ? 'done' : 'active');
  const list = groups[tab];
  const tabs = [['active', 'Ativos'], ['done', 'Concluídos'], ['draft', 'Rascunhos']];
  return <div className="ufCh ufChA">
    <header className="ufChAHead"><h1>{title}</h1>{canManage && <button type="button" className="ufChAdd" aria-label="Novo desafio" onClick={onCreate}><Plus size={22}/></button>}</header>
    {subtitle && title !== 'Desafios' && <p className="ufChASub">{subtitle}</p>}
    <div className="ufChSeg" role="tablist">{tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label} · {groups[key].length}</button>)}</div>
    {list.length
      ? <div className="ufChRows">{list.map(c => <StaffRow key={c.id} challenge={c} count={counts[c.id] ?? (c.challenge_participants || []).filter(p => p.status === 'active').length} today={today} canManage={canManage} onOpen={onOpen} onDuplicate={onDuplicate} onEdit={onEdit}/>)}</div>
      : <div className="ufChEmpty"><b>{tab === 'active' ? 'Sem desafios ativos' : tab === 'draft' ? 'Sem rascunhos' : 'Ainda não há desafios concluídos'}</b><span>{tab === 'active' ? 'Toca em + para lançar um desafio.' : tab === 'draft' ? 'Os desafios em preparação aparecem aqui.' : 'Os desafios terminados ficam aqui com o ranking final.'}</span></div>}
  </div>;
}

function useChallengeStanding(challenge, participant, studentId) {
  const [state, setState] = useState({ records: [], leaderboard: [], loaded: false });
  async function load() {
    const [records, leaderboard] = await Promise.all([
      participant ? fetchChallengeRecords(participant.id) : Promise.resolve([]),
      fetchChallengeLeaderboard(challenge.id).catch(() => []),
    ]);
    setState({ records, leaderboard, loaded: true });
  }
  useEffect(() => { load().catch(() => setState(s => ({ ...s, loaded: true }))); }, [challenge.id, participant?.id]);
  const index = state.leaderboard.findIndex(row => row.student_id === studentId);
  const mine = index >= 0 ? state.leaderboard[index] : null;
  const total = mine ? Number(mine.total_value || 0) : state.records.reduce((sum, r) => sum + Number(r.value || 0), 0);
  return { ...state, total, rank: index >= 0 ? index + 1 : null, reload: load };
}

function MyChallengeCard({ challenge, participant, studentId, count, onOpen }) {
  const today = todayLisbon();
  const timeline = challengeTimeline(challenge, today);
  const standing = useChallengeStanding(challenge, participant, studentId);
  const recordedToday = standing.records.some(r => r.record_date === today);
  const progress = challengeProgress(standing.total, challenge.target_total);
  return <article className="ufChMine">
    <button type="button" className="ufChCardMain" onClick={() => onOpen(challenge.id)}>
      <div className="ufChCardTop"><span className="ufChTag isRunning">{timeline.phase === 'running' ? `Dia ${timeline.day} de ${timeline.total}` : timeline.label}</span><ChevronRight/></div>
      <h3>{challenge.title}</h3>
      <div className="ufChScore">
        <b>{num(standing.total)}<small> / {num(challenge.target_total)}</small></b>
      </div>
      <div className="ufChBar" aria-hidden="true"><i style={{ width: `${progress}%` }}/></div>
      <div className="ufChFoot"><span>{progress}%{standing.rank ? ` · ${standing.rank}.º lugar` : ''}</span><span className={timeline.phase === 'running' && !recordedToday ? 'ufChCta' : ''}>{timeline.phase !== 'running' ? plural(count, 'participante', 'participantes') : recordedToday ? 'Hoje registado ✓' : 'Registar hoje ›'}</span></div>
    </button>
  </article>;
}

function AvailableCard({ challenge, count, onOpen, onJoined }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function join() {
    setBusy(true); setError('');
    try { await joinChallenge(challenge.id); await onJoined(); }
    catch (err) { setError(err.message || 'Não foi possível fazer a inscrição.'); setBusy(false); }
  }
  return <article className="ufChCard">
    <button type="button" className="ufChCardMain" onClick={() => onOpen(challenge.id)}>
      <div className="ufChCardTop"><span className="ufChTag isOpen">Inscrições abertas</span><ChevronRight/></div>
      <h3>{challenge.title}</h3>
      <ChallengeMeta challenge={challenge}/>
      <div className="ufChFoot"><span>{challenge.prize_text ? <><Trophy size={13}/> {challenge.prize_text}</> : 'Desafio do estúdio'}</span><span>{count ? `${count} já ${count === 1 ? 'aceitou' : 'aceitaram'}` : 'Sê o primeiro'}</span></div>
    </button>
    {error && <p className="ufChMessage isError" role="alert">{error}</p>}
    <button type="button" className="primary ufChFull" onClick={join} disabled={busy}><CheckCircle2 size={16}/>{busy ? 'A inscrever…' : 'Aceitar desafio'}</button>
  </article>;
}

function FinishedRow({ challenge, participant, studentId, onOpen }) {
  const standing = useChallengeStanding(challenge, participant, studentId);
  return <button type="button" className="ufChRow" onClick={() => onOpen(challenge.id)}>
    <div><b>{challenge.title}</b><span>{challengeStatusLabel(challenge.status)}{standing.rank ? ` · ${standing.rank}.º lugar` : ''} · {num(standing.total)} {challenge.unit}</span></div>
    <ChevronRight/>
  </button>;
}

function StudentChallengeList({ challenges, student, counts, onOpen, onReload }) {
  const today = todayLisbon();
  const mine = p => (p.challenge_participants || []).find(x => x.student_id === student.id && x.status === 'active');
  const running = challenges.filter(c => c.status === 'active' && mine(c));
  const available = challenges.filter(c => c.status === 'active' && !mine(c) && c.end_date >= today);
  const finished = challenges.filter(c => c.status === 'completed' && mine(c));
  return <div className="ufCh">
    <header className="ufChHead"><div><h1>Desafios</h1>{!running.length && <p>Aceita, regista todos os dias e sobe no ranking.</p>}</div></header>
    {!running.length && <ChallengeStrip/>}
    {running.length > 0 && <div className="ufChList">{running.map(c => <MyChallengeCard key={c.id} challenge={c} participant={mine(c)} studentId={student.id} count={counts[c.id] || 0} onOpen={onOpen}/>)}</div>}
    {available.length > 0 ? <section><h2 className="ufChSection">Disponíveis para aceitar</h2><div className="ufChList">{available.map(c => <AvailableCard key={c.id} challenge={c} count={counts[c.id] || 0} onOpen={onOpen} onJoined={onReload}/>)}</div></section>
      : running.length ? <p className="ufChNone">Sem outros desafios por aceitar.</p>
      : <div className="ufChEmpty"><b>Sem desafios disponíveis</b><span>Quando o estúdio lançar um novo desafio, aparece aqui para aceitares.</span></div>}
    {finished.length > 0 && <section><h2 className="ufChSection">Terminados</h2><div className="ufChRows">{finished.map(c => <FinishedRow key={c.id} challenge={c} participant={mine(c)} studentId={student.id} onOpen={onOpen}/>)}</div></section>}
  </div>;
}

function ChallengeForm({ challenge, onCancel, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try {
      const saved = await saveChallenge({
        id: challenge?.id,
        title: form.get('title'), description: form.get('description'), unit: form.get('unit'),
        targetTotal: form.get('targetTotal'), dailyTarget: form.get('dailyTarget'),
        startDate: form.get('startDate'), endDate: form.get('endDate'), status: form.get('status'),
        prizeText: form.get('prizeText'), rules: form.get('rules'),
      });
      await onSaved(saved);
    } catch (err) { setError(err.message || 'Não foi possível guardar o desafio.'); }
    finally { setBusy(false); }
  }
  return <div className="challengeFormPage">
    <DetailBar title={challenge?.title || 'Novo desafio'} backLabel="Voltar aos desafios" onBack={onCancel}/>
    <div className="heading"><div><h1>{challenge?.id ? 'Editar desafio' : 'Novo desafio'}</h1><p>O desafio ficará ligado às mesmas contas da aplicação.</p></div></div>
    <form className="card pad challengeForm" onSubmit={submit}>
      {error && <div className="errorBanner wide">{error}</div>}
      <label className="wide">Título *<input name="title" defaultValue={challenge?.title || ''} required/></label>
      <label className="wide">Descrição<textarea name="description" defaultValue={challenge?.description || ''} rows="3"/></label>
      <label>Data de início *<input type="date" name="startDate" defaultValue={challenge?.start_date || ''} required/></label>
      <label>Data de fim *<input type="date" name="endDate" defaultValue={challenge?.end_date || ''} required/></label>
      <label>Objetivo total *<input type="number" min="0.01" step="0.01" name="targetTotal" defaultValue={challenge?.target_total || ''} required/></label>
      <label>Objetivo diário<input type="number" min="0" step="0.01" name="dailyTarget" defaultValue={challenge?.daily_target ?? ''}/></label>
      <label>Unidade<input name="unit" defaultValue={challenge?.unit || 'repetições'} placeholder="repetições, km, min…"/></label>
      <label>Estado<select name="status" defaultValue={challenge?.status || 'draft'}><option value="draft">Rascunho</option><option value="active">Ativo</option><option value="completed">Concluído</option><option value="archived">Arquivado</option></select></label>
      <label className="wide">Prémio / destaque<input name="prizeText" defaultValue={challenge?.prize_text || ''} placeholder="Ex.: Prémio para o 1.º classificado"/></label>
      <label className="wide">Regras / notas<textarea name="rules" defaultValue={challenge?.rules || ''} rows="4"/></label>
      <div className="modalActions wide"><button type="button" className="secondary" onClick={onCancel}>Cancelar</button><button className="primary" disabled={busy}><Save size={16}/>{busy ? 'A guardar…' : 'Guardar desafio'}</button></div>
    </form>
  </div>;
}

function ParticipantsEditor({ challenge, students, onSaved }) {
  const initial = useMemo(() => new Set((challenge.challenge_participants || []).filter(item => item.status === 'active').map(item => item.student_id)), [challenge]);
  const [selected, setSelected] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  function toggle(id) { setSelected(current => { const next = new Set(current); next.has(id) ? next.delete(id) : next.add(id); return next; }); }
  async function save() {
    setBusy(true); setMessage('');
    try { await setChallengeParticipants(challenge.id, [...selected]); setMessage('Participantes atualizados.'); await onSaved(); }
    catch (err) { setMessage(err.message || 'Não foi possível atualizar.'); }
    finally { setBusy(false); }
  }
  return <section className="card pad challengeParticipants"><div className="panelTitle"><div><h2>Participantes</h2><p>Atribui o desafio às contas de alunos existentes.</p></div><Users size={24}/></div>
    <div className="participantGrid">{students.filter(s => s.active && !s.deletedAt).map(student => <label key={student.id} className={selected.has(student.id) ? 'participantChoice selected' : 'participantChoice'}><input type="checkbox" checked={selected.has(student.id)} onChange={() => toggle(student.id)}/><span>{student.name}</span><small>{student.studentCode}</small></label>)}</div>
    {message && <p className="challengeInlineMessage">{message}</p>}
    <button className="primary" onClick={save} disabled={busy}>{busy ? 'A guardar…' : 'Guardar participantes'}</button>
  </section>;
}

function Leaderboard({ rows }) {
  return <section className="card pad challengeLeaderboard"><div className="panelTitle"><div><h2>Ranking</h2><p>Classificação pelo total registado.</p></div><Trophy size={25}/></div>
    {rows.length ? <div className="leaderboardList">{rows.map((row, index) => <div className="leaderboardRow" key={row.student_id}><span className="rank"><Medal size={17}/>{index + 1}</span><b>{row.student_name}</b><span>{Number(row.total_value || 0).toLocaleString('pt-PT')}</span><small>{row.days_recorded} dias</small></div>)}</div> : <div className="emptyMini">Ainda não existem registos para o ranking.</div>}
  </section>;
}

function StudentChallenge({ challenge, participant, onBack }) {
  const [records, setRecords] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [tab, setTab] = useState('registar');
  const [selectedDate, setSelectedDate] = useState('');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const dates = useMemo(() => buildDates(challenge.start_date, challenge.end_date), [challenge.start_date, challenge.end_date]);
  const today = todayLisbon();
  const timeline = challengeTimeline(challenge, today);

  async function reload() {
    const [recordRows, rankingRows] = await Promise.all([fetchChallengeRecords(participant.id), fetchChallengeLeaderboard(challenge.id)]);
    setRecords(recordRows); setLeaderboard(rankingRows);
  }
  useEffect(() => { reload().catch(err => setMessage(err.message)); }, [participant.id, challenge.id]);
  useEffect(() => {
    const initial = dates.includes(today) ? today : dates.filter(d => d <= today).at(-1) || dates[0] || '';
    setSelectedDate(initial);
  }, [challenge.id]);
  useEffect(() => { const row = records.find(item => item.record_date === selectedDate); setValue(row ? String(row.value) : ''); setMessage(''); }, [selectedDate, records]);

  const total = records.reduce((sum, row) => sum + Number(row.value || 0), 0);
  const progress = challengeProgress(total, challenge.target_total);
  const recordMap = new Map(records.map(row => [row.record_date, row]));
  const rankIndex = leaderboard.findIndex(row => row.student_id === participant.student_id);
  const editable = !!selectedDate && selectedDate <= today && timeline.phase !== 'upcoming';
  const daily = Number(challenge.daily_target || 0);
  const quick = [...new Set([50, 100, daily].filter(n => n > 0))].sort((x, y) => x - y);
  const dayIndex = dates.indexOf(selectedDate);

  async function save(event) {
    event?.preventDefault();
    setBusy(true); setMessage('');
    try { await saveChallengeRecord(participant.id, selectedDate, value || 0); await reload(); setMessage('Guardado.'); }
    catch (err) { setMessage(err.message || 'Não foi possível guardar o registo.'); }
    finally { setBusy(false); }
  }
  const add = n => setValue(v => String(Number(v || 0) + n));

  return <div className="challengeDetailPage ufChD">
    <DetailBar title={challenge.title} backLabel="Voltar aos desafios" onBack={onBack}/>
    <section className="ufChDSum">
      <div className="ufChDTop"><b>{num(total)}<small> / {num(challenge.target_total)}</small></b>{rankIndex >= 0 && <em>{rankIndex + 1}.º</em>}</div>
      <div className="ufChBar" aria-hidden="true"><i style={{ width: `${progress}%` }}/></div>
      <p>{timeline.phase === 'running' ? `Dia ${timeline.day} de ${timeline.total}` : timeline.label}{daily ? ` · meta ${num(daily)}/dia` : ''}{challenge.prize_text ? <span><Trophy size={13}/>{challenge.prize_text.replace(/^[^\p{L}\p{N}]+/u, '')}</span> : null}</p>
    </section>
    <nav className="ufChDTabs" role="tablist">{[['registar', 'Registar'], ['ranking', 'Ranking'], ['dias', 'Dias']].map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>)}</nav>

    {tab === 'registar' && <form className="ufChDCard" onSubmit={save}>
      <b>{selectedDate === today ? 'Quantos fizeste hoje?' : `Dia ${dayIndex + 1} · ${shortDate(selectedDate)}`}</b>
      {selectedDate !== today && dates.includes(today) && <button type="button" className="ufChDLink" onClick={() => setSelectedDate(today)}>Voltar a hoje</button>}
      <input className="ufChDInput" type="number" inputMode="numeric" min="0" step="1" placeholder="—" aria-label={`Valor (${challenge.unit})`} value={value} onChange={e => setValue(e.target.value)} disabled={!editable}/>
      <small className="ufChDUnit">{challenge.unit}</small>
      {editable && <div className="ufChDQuick">{quick.map(n => <button key={n} type="button" onClick={() => add(n)}>+{num(n)}</button>)}</div>}
      <button className="primary" disabled={!editable || busy || value === ''}>{busy ? 'A guardar…' : recordMap.has(selectedDate) ? 'Atualizar' : 'Guardar'}</button>
      {message && <p className="ufChMessage" role="status">{message}</p>}
    </form>}

    {(tab === 'registar' || tab === 'dias') && <section className={tab === 'dias' ? 'ufChDCard' : 'ufChDDaysWrap'}>
      <div className="ufChDDays">{dates.map((date, index) => { const row = recordMap.get(date); const future = date > today; return <button key={date} type="button" disabled={future} className={(row && Number(row.value) > 0 ? 'ok' : '') + (date === selectedDate ? ' today' : '')} onClick={() => { setSelectedDate(date); setTab('registar'); }} aria-label={`Dia ${index + 1}${row ? ': ' + row.value : ''}`}><small>{index + 1}</small>{tab === 'dias' && row && Number(row.value) > 0 ? <b>{num(row.value)}</b> : null}</button>; })}</div>
      {tab === 'dias' && <p className="ufChDHint">Toca num dia para corrigir o registo.</p>}
    </section>}

    {tab === 'ranking' && <section className="ufChDCard ufChDRank">
      {leaderboard.length ? leaderboard.map((row, index) => <div key={row.student_id} className={'ufChDRow' + (index === rankIndex ? ' me' : '')}><span className="n">{index + 1}</span><b>{index === rankIndex ? 'Tu' : row.student_name}</b><span className="v">{num(row.total_value)}</span></div>)
        : <p className="ufChDEmpty">Ainda não há registos no ranking.</p>}
    </section>}

  </div>;
}

function JoinChallenge({ challenge, onBack, onJoined }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = isoDate(new Date());
  const open = challenge.status === 'active' && challenge.end_date >= today;
  async function join() {
    setBusy(true); setError('');
    try { await joinChallenge(challenge.id); await onJoined(); }
    catch (err) { setError(err.message || 'Não foi possível fazer a inscrição.'); }
    finally { setBusy(false); }
  }
  return <div className="challengeDetailPage">
    <DetailBar title={challenge.title} backLabel="Voltar aos desafios" onBack={onBack}/>
    <section className="challengeHero"><div><span className="eyebrow">{open ? 'INSCRIÇÕES ABERTAS' : challengeStatusLabel(challenge.status).toUpperCase()}</span><h1>{challenge.title}</h1><p>{challenge.description || 'Desafio do estúdio.'}</p><div className="challengeHeroMeta"><span><CalendarDays size={16}/>{fmtDate(challenge.start_date)} → {fmtDate(challenge.end_date)}</span><span><Target size={16}/>{Number(challenge.target_total).toLocaleString('pt-PT')} {challenge.unit}</span>{challenge.daily_target != null && <span><Flag size={16}/>{Number(challenge.daily_target).toLocaleString('pt-PT')} {challenge.unit} por dia</span>}</div></div>{challenge.prize_text && <div className="challengePrize"><Trophy/><span>{challenge.prize_text}</span></div>}</section>
    {challenge.rules && <section className="card pad"><div className="panelTitle"><div><h2>Regras</h2></div></div><p style={{ whiteSpace: 'pre-line' }}>{challenge.rules}</p></section>}
    {error && <div className="errorBanner">{error}</div>}
    {open
      ? <button className="primary" onClick={join} disabled={busy}><CheckCircle2 size={17}/>{busy ? 'A inscrever…' : 'Aceitar desafio'}</button>
      : <div className="emptyMini">Este desafio já não está aberto a inscrições.</div>}
  </div>;
}

function StaffChallengeDetail({ challenge, students, canManage, canEnroll, onBack, onEdit, onReload }) {
  const [leaderboard, setLeaderboard] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => { fetchChallengeLeaderboard(challenge.id).then(setLeaderboard).catch(err => setError(err.message)); }, [challenge.id, challenge.challenge_participants?.length]);
  const activeParticipants = (challenge.challenge_participants || []).filter(item => item.status === 'active');
  return <div className="challengeDetailPage"><DetailBar title={challenge.title} backLabel="Voltar aos desafios" onBack={onBack} actions={canManage ? [{ label: 'Editar desafio', onClick: onEdit }] : []}/>
    <section className="challengeHero"><div><span className="eyebrow">{challengeStatusLabel(challenge.status).toUpperCase()}</span><h1>{challenge.title}</h1><p>{challenge.description || 'Sem descrição.'}</p><div className="challengeHeroMeta"><span><CalendarDays size={16}/>{fmtDate(challenge.start_date)} → {fmtDate(challenge.end_date)}</span><span><Target size={16}/>{Number(challenge.target_total).toLocaleString('pt-PT')} {challenge.unit}</span><span><Users size={16}/>{activeParticipants.length} participantes</span></div></div>{challenge.prize_text && <div className="challengePrize"><Trophy/><span>{challenge.prize_text}</span></div>}</section>
    {error && <div className="errorBanner">{error}</div>}
    <div className="grid two challengeAdminGrid">{canEnroll && <ParticipantsEditor challenge={challenge} students={students} onSaved={onReload}/>}<Leaderboard rows={leaderboard}/></div>
  </div>;
}

export default function ChallengesModule({ context = {}, onNavigate }) {
  const { currentUser, data } = useApp();
  const [challenges, setChallenges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedId, setSelectedId] = useState(context?.challengeId || '');
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [duplicate, setDuplicate] = useState(null);
  const [counts, setCounts] = useState({});
  const canManage = currentUser.role === 'admin';
  const [trainerCanEnroll, setTrainerCanEnroll] = useState(false);
  const canEnroll = canManage || trainerCanEnroll;
  const student = currentUser.role === 'aluno' ? data.students.find(item => item.userId === currentUser.id) : null;
  const profileStudent = context?.studentId ? data.students.find(item => item.id === context.studentId) : null;

  async function reload() {
    setLoading(true); setError('');
    try {
      const [rows, totals] = await Promise.all([fetchChallenges(), fetchChallengeParticipantCounts()]);
      setChallenges(rows); setCounts(totals);
    }
    catch (err) { setError(err.message || 'Não foi possível carregar os desafios. Confirma a Migração 006.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { reload(); }, [currentUser.id]);
  useEffect(() => {
    let active = true;
    if (currentUser.role !== 'professor') { setTrainerCanEnroll(false); return undefined; }
    canManageChallengeParticipants().then(value => { if (active) setTrainerCanEnroll(value); });
    return () => { active = false; };
  }, [currentUser.id, currentUser.role]);
  const isJoined = challenge => Boolean(student) && (challenge.challenge_participants || []).some(item => item.student_id === student.id && item.status === 'active');
  useEffect(() => { setSelectedId(context?.challengeId || ''); }, [context?.challengeId]);

  const openChallenge = id => { setSelectedId(id); onNavigate?.('challenges', { challengeId:id }); };
  const closeChallenge = () => { setSelectedId(''); onNavigate?.('challenges', {}); };

  const visible = useMemo(() => {
    if (currentUser.role === 'aluno') {
      if (!student) return [];
      // Desafios ativos ficam visíveis para inscrição; os concluídos só para quem participou.
      return challenges.filter(challenge => challenge.status === 'active' || (challenge.status === 'completed' && isJoined(challenge)));
    }
    if (profileStudent) return challenges.filter(challenge => (challenge.challenge_participants || []).some(item => item.student_id === profileStudent.id && item.status === 'active'));
    return challenges;
  }, [challenges, currentUser.role, student?.id, profileStudent?.id]);
  const selected = visible.find(item => item.id === selectedId) || challenges.find(item => item.id === selectedId);

  if (creating || editing || duplicate) return <ChallengeForm key={duplicate ? 'dup' : editing ? 'edit' : 'new'} challenge={editing ? selected : duplicate} onCancel={() => { setCreating(false); setEditing(false); setDuplicate(null); }} onSaved={async saved => { await reload(); setSelectedId(saved.id); setCreating(false); setEditing(false); setDuplicate(null); onNavigate?.('challenges', { challengeId:saved.id }); }}/>;
  if (selected) {
    if (currentUser.role === 'aluno') {
      const participant = (selected.challenge_participants || []).find(item => item.student_id === student?.id && item.status === 'active');
      if (participant) return <StudentChallenge challenge={selected} participant={participant} onBack={closeChallenge}/>;
      if (student) return <JoinChallenge challenge={selected} onBack={closeChallenge} onJoined={reload}/>;
      return <div className="emptyState card pad"><Flag size={36}/><h2>Desafio indisponível</h2><p>Este desafio não está disponível para a tua conta.</p><button className="secondary" onClick={closeChallenge}>Voltar</button></div>;
    }
    return <StaffChallengeDetail challenge={selected} students={data.students} canManage={canManage} canEnroll={canEnroll} onBack={closeChallenge} onEdit={() => setEditing(true)} onReload={reload}/>;
  }

  const duplicateFrom = challenge => setDuplicate({
    title: `${challenge.title} (nova edição)`, description: challenge.description, unit: challenge.unit,
    target_total: challenge.target_total, daily_target: challenge.daily_target, status: 'draft',
    prize_text: challenge.prize_text, rules: challenge.rules, start_date: '', end_date: '',
  });

  if (error) return <div className="ufCh"><header className="ufChHead"><div><h1>Desafios</h1></div></header><div className="errorBanner">{error}</div></div>;
  if (loading) return <PageLoader/>;
  if (currentUser.role === 'aluno') {
    if (!student) return <div className="ufChEmpty"><b>Perfil de aluno indisponível</b><span>Fala com o estúdio para ativar a tua conta.</span></div>;
    return <StudentChallengeList challenges={visible} student={student} counts={counts} onOpen={openChallenge} onReload={reload}/>;
  }
  return <StaffChallengeList
    challenges={visible} counts={counts} canManage={canManage && !profileStudent}
    title={profileStudent ? `Desafios · ${profileStudent.name}` : 'Desafios'}
    subtitle={profileStudent ? 'Desafios em que este aluno está inscrito.' : 'Cria, inscreve alunos e acompanha o ranking.'}
    onOpen={openChallenge} onCreate={() => setCreating(true)} onDuplicate={duplicateFrom} onEdit={challenge => { openChallenge(challenge.id); setEditing(true); }}/>;
}
