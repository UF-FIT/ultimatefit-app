import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, CalendarDays, CheckCircle2, ChevronRight, Copy, Flag, Medal, Pencil, Plus, RefreshCw,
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

function StaffCard({ challenge, count, today, canManage, onOpen, onDuplicate }) {
  const timeline = challengeTimeline(challenge, today);
  return <article className="ufChCard">
    <button type="button" className="ufChCardMain" onClick={() => onOpen(challenge.id)}>
      <div className="ufChCardTop"><span className={`ufChTag ${tagTone[challenge.status] || ''}`}>{challengeStatusLabel(challenge.status)}</span><ChevronRight/></div>
      <h3>{challenge.title}</h3>
      <ChallengeMeta challenge={challenge}/>
      <div className="ufChBar" aria-hidden="true"><i style={{ width: `${timeline.percent}%` }}/></div>
      <div className="ufChFoot"><span>{timeline.phase === 'running' ? `Dia ${timeline.day} de ${timeline.total} · ${timeline.label}` : timeline.label}</span><span>{plural(count, 'participante', 'participantes')}</span></div>
    </button>
    <div className="ufChActions">
      <button type="button" className="secondary" onClick={() => onOpen(challenge.id)}><Trophy size={15}/>Ver ranking</button>
      {canManage && <button type="button" className="secondary" onClick={() => onDuplicate(challenge)}><Copy size={15}/>Duplicar</button>}
    </div>
  </article>;
}

function StaffChallengeList({ challenges, counts, canManage, title, subtitle, onOpen, onCreate, onDuplicate }) {
  const today = todayLisbon();
  const groups = useMemo(() => {
    const g = { active: [], done: [], draft: [] };
    challenges.forEach(c => g[challengeTab(c.status)].push(c));
    return g;
  }, [challenges]);
  const [tab, setTab] = useState(() => groups.active.length ? 'active' : groups.done.length ? 'done' : 'active');
  const enrolled = groups.active.reduce((sum, c) => sum + (counts[c.id] || 0), 0);
  const list = groups[tab];
  const tabs = [['active', 'Ativos'], ['done', 'Concluídos'], ['draft', 'Rascunhos']];
  return <div className="ufCh">
    <header className="ufChHead"><div><h1>{title}</h1><p>{subtitle}</p></div>{canManage && <button type="button" className="primary" onClick={onCreate}><Plus size={16}/>Novo</button>}</header>
    <ChallengeStrip/>
    <div className="ufChStats">
      <div className="isHighlight"><b>{groups.active.length}</b><span>Ativos</span></div>
      <div><b>{enrolled}</b><span>Inscritos</span></div>
      <div><b>{groups.done.length}</b><span>Concluídos</span></div>
    </div>
    <div className="ufChTabs" role="tablist">{tabs.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'isOn' : ''} onClick={() => setTab(key)}>{label}<em>{groups[key].length}</em></button>)}</div>
    {list.length
      ? <div className="ufChList">{list.map(c => <StaffCard key={c.id} challenge={c} count={counts[c.id] ?? (c.challenge_participants || []).filter(p => p.status === 'active').length} today={today} canManage={canManage} onOpen={onOpen} onDuplicate={onDuplicate}/>)}</div>
      : <div className="ufChEmpty"><b>{tab === 'active' ? 'Sem desafios ativos' : tab === 'draft' ? 'Sem rascunhos' : 'Ainda não há desafios concluídos'}</b><span>{tab === 'active' ? 'Lança um desafio e os alunos podem aceitá-lo na app.' : tab === 'draft' ? 'Os desafios em preparação aparecem aqui antes de serem ativados.' : 'Os desafios terminados ficam aqui com o ranking final.'}</span></div>}
    {canManage && tab !== 'done' && <button type="button" className="primary ufChFull" onClick={onCreate}><Plus size={16}/>Criar desafio</button>}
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
  const todayRecord = standing.records.find(r => r.record_date === today);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { setValue(todayRecord ? String(todayRecord.value) : ''); }, [todayRecord?.value]);
  const progress = challengeProgress(standing.total, challenge.target_total);
  const canRecord = timeline.phase === 'running';
  async function save(event) {
    event.preventDefault();
    setBusy(true); setMessage('');
    try { await saveChallengeRecord(participant.id, today, value || 0); await standing.reload(); setMessage('Registo de hoje guardado.'); }
    catch (err) { setMessage(err.message || 'Não foi possível guardar.'); }
    finally { setBusy(false); }
  }
  return <article className="ufChMine">
    <button type="button" className="ufChCardMain" onClick={() => onOpen(challenge.id)}>
      <div className="ufChCardTop"><span className="ufChTag isRunning">{timeline.phase === 'running' ? `Em curso · dia ${timeline.day} de ${timeline.total}` : timeline.label}</span><ChevronRight/></div>
      <h3>{challenge.title}</h3>
      <div className="ufChScore">
        <b>{num(standing.total)}<small> / {num(challenge.target_total)}</small></b>
        <div><b>{standing.rank ? `${standing.rank}.º` : '—'}</b><span>no ranking</span></div>
      </div>
      <div className="ufChBar" aria-hidden="true"><i style={{ width: `${progress}%` }}/></div>
      <div className="ufChFoot"><span>{progress} %{challenge.daily_target != null ? ` · meta de hoje: ${num(challenge.daily_target)}` : ''}</span><span>{plural(count, 'participante', 'participantes')}</span></div>
    </button>
    {canRecord && <form className="ufChQuick" onSubmit={save}>
      <input type="number" inputMode="decimal" min="0" step="0.01" aria-label={`Registo de hoje (${challenge.unit})`} placeholder={`Registo de hoje (${challenge.unit})`} value={value} onChange={e => setValue(e.target.value)}/>
      <button className="primary" disabled={busy || value === ''}>{busy ? 'A guardar…' : todayRecord ? 'Atualizar' : 'Guardar'}</button>
    </form>}
    {message && <p className="ufChMessage" role="status">{message}</p>}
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
    <header className="ufChHead"><div><h1>Desafios</h1><p>Aceita, regista todos os dias e sobe no ranking.</p></div></header>
    {!running.length && <ChallengeStrip/>}
    {running.length > 0 && <section><h2 className="ufChSection">{running.length === 1 ? 'O meu desafio' : 'Os meus desafios'}</h2><div className="ufChList">{running.map(c => <MyChallengeCard key={c.id} challenge={c} participant={mine(c)} studentId={student.id} count={counts[c.id] || 0} onOpen={onOpen}/>)}</div></section>}
    <section><h2 className="ufChSection">Disponíveis para aceitar</h2>
      {available.length ? <div className="ufChList">{available.map(c => <AvailableCard key={c.id} challenge={c} count={counts[c.id] || 0} onOpen={onOpen} onJoined={onReload}/>)}</div>
        : <div className="ufChEmpty"><b>{running.length ? 'Já aceitaste todos os desafios ativos' : 'Sem desafios disponíveis'}</b><span>Quando o estúdio lançar um novo desafio, aparece aqui para aceitares.</span></div>}
    </section>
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
    <button className="backButton" onClick={onCancel}><ArrowLeft size={17}/>Voltar aos desafios</button>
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
  const [selectedDate, setSelectedDate] = useState('');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const dates = useMemo(() => buildDates(challenge.start_date, challenge.end_date), [challenge.start_date, challenge.end_date]);
  const today = isoDate(new Date());

  async function reload() {
    const [recordRows, rankingRows] = await Promise.all([fetchChallengeRecords(participant.id), fetchChallengeLeaderboard(challenge.id)]);
    setRecords(recordRows); setLeaderboard(rankingRows);
  }
  useEffect(() => { reload().catch(err => setMessage(err.message)); }, [participant.id, challenge.id]);
  useEffect(() => {
    const initial = dates.includes(today) ? today : dates.filter(d => d <= today).at(-1) || dates[0] || '';
    setSelectedDate(initial);
  }, [challenge.id]);
  useEffect(() => { const row = records.find(item => item.record_date === selectedDate); setValue(row ? String(row.value) : ''); }, [selectedDate, records]);

  const total = records.reduce((sum, row) => sum + Number(row.value || 0), 0);
  const best = records.reduce((max, row) => Math.max(max, Number(row.value || 0)), 0);
  const progress = challengeProgress(total, challenge.target_total);
  const recordMap = new Map(records.map(row => [row.record_date, row]));

  async function save() {
    setBusy(true); setMessage('');
    try { await saveChallengeRecord(participant.id, selectedDate, value || 0); setMessage('Registo atualizado.'); await reload(); }
    catch (err) { setMessage(err.message || 'Não foi possível guardar o registo.'); }
    finally { setBusy(false); }
  }

  return <div className="challengeDetailPage">
    <button className="backButton" onClick={onBack}><ArrowLeft size={17}/>Escolher outro desafio</button>
    <section className="challengeHero"><div><span className="eyebrow">DESAFIO ATIVO</span><h1>{challenge.title}</h1><p>{challenge.description}</p></div>{challenge.prize_text && <div className="challengePrize"><Trophy/><span>{challenge.prize_text}</span></div>}</section>
    <div className="challengeStats"><div><Flag/><small>Total realizado</small><strong>{total.toLocaleString('pt-PT')}</strong><span>/ {Number(challenge.target_total).toLocaleString('pt-PT')} {challenge.unit}</span></div><div><CalendarDays/><small>Dias preenchidos</small><strong>{records.length}</strong><span>/ {dates.length}</span></div><div><Target/><small>Objetivo diário</small><strong>{challenge.daily_target ?? '—'}</strong><span>{challenge.unit}</span></div><div><Trophy/><small>Melhor dia</small><strong>{best || '—'}</strong><span>{challenge.unit}</span></div></div>
    <div className="challengeProgress"><div><span>Progresso</span><b>{progress}% concluído</b></div><div className="progress"><span style={{ width: `${progress}%` }}/></div></div>

    <section className="card pad challengeDaysPanel"><div className="panelTitle"><div><h2>Registo diário</h2><p>Seleciona um dia para consultar ou atualizar o valor.</p></div><Pencil size={22}/></div><div className="challengeDayGrid">{dates.map((date, index) => { const row = recordMap.get(date); const future = date > today; return <button key={date} disabled={future} className={`${selectedDate === date ? 'selected' : ''} ${row ? 'filled' : ''}`} onClick={() => setSelectedDate(date)}><small>DIA {index + 1}</small><b>{row ? Number(row.value).toLocaleString('pt-PT') : '—'}</b>{row ? <CheckCircle2 size={16}/> : <span className="emptyDot"/>}</button>; })}</div></section>

    <section className="card pad challengeRecordEditor"><div><span className="eyebrow">ATUALIZAR REGISTO</span><h2>{selectedDate ? fmtDate(selectedDate) : 'Seleciona um dia'}</h2></div><label>Valor ({challenge.unit})<input type="number" min="0" step="0.01" value={value} onChange={e => setValue(e.target.value)} disabled={!selectedDate}/></label><button className="primary" onClick={save} disabled={!selectedDate || busy}>{busy ? 'A guardar…' : 'Atualizar registo'}</button>{message && <span className="challengeInlineMessage">{message}</span>}</section>
    <Leaderboard rows={leaderboard}/>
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
    <button className="backButton" onClick={onBack}><ArrowLeft size={17}/>Escolher outro desafio</button>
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
  return <div className="challengeDetailPage"><div className="challengeDetailActions"><button className="backButton" onClick={onBack}><ArrowLeft size={17}/>Voltar aos desafios</button>{canManage && <button className="secondary" onClick={onEdit}><Pencil size={16}/>Editar desafio</button>}</div>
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
  if (loading) return <div className="card pad loadingCard"><div className="loader"/><p>A carregar desafios…</p></div>;
  if (currentUser.role === 'aluno') {
    if (!student) return <div className="ufChEmpty"><b>Perfil de aluno indisponível</b><span>Fala com o estúdio para ativar a tua conta.</span></div>;
    return <StudentChallengeList challenges={visible} student={student} counts={counts} onOpen={openChallenge} onReload={reload}/>;
  }
  return <StaffChallengeList
    challenges={visible} counts={counts} canManage={canManage && !profileStudent}
    title={profileStudent ? `Desafios · ${profileStudent.name}` : 'Desafios'}
    subtitle={profileStudent ? 'Desafios em que este aluno está inscrito.' : 'Cria, inscreve alunos e acompanha o ranking.'}
    onOpen={openChallenge} onCreate={() => setCreating(true)} onDuplicate={duplicateFrom}/>;
}
