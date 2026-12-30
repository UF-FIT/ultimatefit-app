import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import PageLoader,{useReady} from './PageLoader';
import {createPortal} from 'react-dom';
import {CalendarDays,Check,Plus,X} from 'lucide-react';
import {useApp} from '../contexts/AppContext';
import {fetchPayments,paymentRpc,today} from '../lib/payments';
import {addDays,agendaRpc,attendanceLabels,attendanceView,eventNameOptions,fetchPackNumbers,fitName,repeatedFirstNames,registerMarks,sessionRegisterState,pastDateWarning,sessionPackLabels,savedSessionMessage,localDateTime,monday,sessionKinds,shortDate} from '../lib/agenda';
import '../styles/payments.css';
import '../styles/agenda.css';
import {supabase} from '../lib/supabase';
import {Dialog,FormDialog,PacksStudent} from './Packs';

function packsFor(packs,studentId,duration,value){return packs.filter(p=>p.id===value||((p.student_id===studentId||p.partner_student_id===studentId)&&(!p.duration_minutes||!duration||Number(p.duration_minutes)===Number(duration))));}
// O aluno tem mensalidade definida (Pagamentos › Mensalidades definidas)?
function useMonthly(studentId){const [monthly,setMonthly]=useState(null);useEffect(()=>{let on=true;setMonthly(null);if(!studentId)return;supabase.from('student_billing').select('id').eq('student_id',studentId).eq('enabled',true).limit(1).then(({data})=>{if(on)setMonthly(!!data?.length);},()=>{if(on)setMonthly(false);});return()=>{on=false;};},[studentId]);return monthly;}
function PackSelect({packs,studentId,value,onChange,duration,monthly}){const available=packsFor(packs,studentId,duration,value);return <select aria-label="Pack associado" value={value||''} onChange={e=>onChange(e.target.value)}><option value="">{monthly===true?'Mensalidade':'Sem pack · mensalidade / sessão avulsa'}</option>{available.map(p=>{const left=p.total-p.used,full=left<=0&&p.id!==value;return <option key={p.id} value={p.id} disabled={full}>{p.title}{p.partner_name?' · Duo com '+p.partner_name:''} · {full?'esgotado ('+p.used+' de '+p.total+' usadas)':left+' de '+p.total+' disponíveis'}</option>;})}</select>;}
function hasSessionOverlap(form,sessions,attendance){
 const startValue=form?.starts_local||'';
 const duration=Number(form?.duration);
 if(startValue.length<16||!Number.isFinite(duration)||duration<=0)return false;
 const date=startValue.slice(0,10);
 const start=Number(startValue.slice(11,13))*60+Number(startValue.slice(14,16));
 const end=start+duration;
 return sessions.some(other=>{
  if(other.id===form.id)return false;
  const local=localDateTime(other.starts_at);
  if(local.slice(0,10)!==date)return false;
  if(!attendance.some(row=>row.session_id===other.id&&row.status!=='cancelled'))return false;
  const otherStart=Number(local.slice(11,13))*60+Number(local.slice(14,16));
  return start<otherStart+Number(other.duration)&&otherStart<end;
 });
}
function layoutOverlapLanes(events){
 const byDay=new Map();
 for(const event of events){const list=byDay.get(event.sessionDate)||[];list.push(event);byDay.set(event.sessionDate,list);}
 const layout=new Map();
 for(const list of byDay.values()){
  list.sort((a,b)=>a.startMinutes-b.startMinutes||b.endMinutes-a.endMinutes||a.id.localeCompare(b.id));
  let cluster=[],clusterEnd=-Infinity;
  const assignCluster=()=>{
   if(!cluster.length)return;
   const laneEnds=[],assigned=[];
   for(const event of cluster){
    let lane=laneEnds.findIndex(end=>end<=event.startMinutes);
    if(lane<0)lane=laneEnds.length;
    laneEnds[lane]=event.endMinutes;
    assigned.push({event,lane});
   }
   assigned.forEach(({event,lane})=>layout.set(event.id,{laneIndex:lane,laneCount:laneEnds.length}));
   cluster=[];clusterEnd=-Infinity;
  };
  for(const event of list){
   if(cluster.length&&event.startMinutes>=clusterEnd)assignCluster();
   cluster.push(event);
   clusterEnd=Math.max(clusterEnd,event.endMinutes);
  }
  assignCluster();
 }
 return events.map(event=>({...event,...(layout.get(event.id)||{laneIndex:0,laneCount:1})}));
}
export function SessionForm({session,attendance,students,packs,date,sessions=[],onClose,onSaved}){
 const [form,setForm]=useState(()=>session?{...session,starts_local:localDateTime(session.starts_at),participants:attendance.filter(a=>a.session_id===session.id).map(a=>({student_id:a.student_id,pack_id:a.pack_id||''}))}:{request_id:crypto.randomUUID(),kind:'individual',starts_local:date+'T09:00',duration:60,location:'',participants:[]});
 const [query,setQuery]=useState('');const set=(key,value)=>setForm(f=>({...f,[key]:value}));
 function toggle(id){setForm(f=>{const available=packs.filter(p=>(p.student_id===id||p.partner_student_id===id)&&p.total>p.used&&(!p.duration_minutes||Number(p.duration_minutes)===Number(f.duration)));const packId=f.kind!=='assessment'&&available.length===1?available[0].id:'';return {...f,participants:f.participants.some(p=>p.student_id===id)?f.participants.filter(p=>p.student_id!==id):[...(f.kind==='group'||(f.kind==='duo'&&f.participants.length<2)?f.participants:f.kind==='duo'?f.participants.slice(-1):[]),{student_id:id,pack_id:packId}]};});}
 const overlapping=hasSessionOverlap(form,sessions,attendance);
  async function save(){if(!form.participants.length)throw Error('Seleciona pelo menos um aluno.');if(form.kind==='duo'&&form.participants.length!==2)throw Error('O PT Duo tem 2 alunos.');if(form.kind==='group'&&form.participants.length<3)throw Error('O Group Training tem 3 ou mais alunos.');await agendaRpc('pt_save_session',{p_data:form});onSaved(savedSessionMessage(form.starts_local),form.starts_local.slice(0,10));}
 return <FormDialog title={session?'Editar sessão':'Nova sessão'} onClose={onClose} onSave={save} button="Guardar sessão">
  <label>Tipo<select aria-label="Tipo de sessão" value={form.kind} onChange={e=>setForm(f=>({...f,kind:e.target.value,participants:e.target.value==='group'?f.participants:e.target.value==='duo'?f.participants.slice(0,2):f.participants.slice(0,1)}))}>{Object.entries(sessionKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
  <div className="ufAgendaTwo"><label>Data<input type="date" required value={form.starts_local.slice(0,10)} onChange={e=>set('starts_local',e.target.value+'T'+form.starts_local.slice(11))}/>{pastDateWarning(form.starts_local.slice(0,10))&&<small className="ufAgendaDateWarning" role="status">{pastDateWarning(form.starts_local.slice(0,10))}</small>}</label><label>Hora<input type="time" required value={form.starts_local.slice(11)} onChange={e=>set('starts_local',form.starts_local.slice(0,10)+'T'+e.target.value)}/></label></div>
  <label>Duração (minutos)<input type="number" required min="5" max="480" value={form.duration} onChange={e=>{const duration=Number(e.target.value);setForm(f=>({...f,duration,participants:f.participants.map(item=>{const pack=packs.find(p=>p.id===item.pack_id);return pack?.duration_minutes&&Number(pack.duration_minutes)!==duration?{...item,pack_id:''}:item;})}));}}/></label>
   {overlapping&&<p className="ufAgendaOverlapNote" role="status">Este horário coincide com outra sessão. As sessões serão guardadas separadamente.</p>}
  <label>Local ou ligação (opcional)<input maxLength={200} value={form.location} onChange={e=>set('location',e.target.value)}/></label>
  <label>Pesquisar aluno<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nome do aluno"/></label>
  <div className="ufAgendaStudents">{students.filter(s=>s.name.toLocaleLowerCase('pt-PT').includes(query.toLocaleLowerCase('pt-PT'))).map(s=><label key={s.id} className="ufPaymentCheck"><input type="checkbox" checked={form.participants.some(p=>p.student_id===s.id)} onChange={()=>toggle(s.id)}/>{s.name}</label>)}</div>
  {form.participants.map(p=><label key={p.student_id}>{students.find(s=>s.id===p.student_id)?.name} · pack<PackSelect packs={packs} studentId={p.student_id} duration={form.duration} value={p.pack_id} onChange={value=>set('participants',form.participants.map(a=>a.student_id===p.student_id?{...a,pack_id:value}:a))}/></label>)}
  <p>Marcar uma sessão não desconta do pack. Horários em Portugal.</p>
 </FormDialog>;
}
export function AttendanceForm({row,name,packs,duration,onClose,onSaved,initialStatus}){
 const [status,setStatus]=useState(initialStatus||row.status),[pack,setPack]=useState(row.pack_id||''),[decision,setDecision]=useState(!initialStatus&&['absent','cancelled'].includes(row.status)?String(row.deduct):'');
 const needsDecision=!!pack&&['absent','cancelled'].includes(status);
 async function save(){if(needsDecision&&!decision)throw Error('Escolhe se esta sessão conta como utilizada no pack.');await agendaRpc('pt_mark_attendance',{p_session:row.session_id,p_student:row.student_id,p_status:status,p_deduct:pack?(decision===''?null:decision==='true'):false,p_pack:pack||null,p_version:row.version});onSaved(pack||row.pack_id?'Presença e sessões disponíveis do pack atualizadas.':'Presença atualizada.');}
 const monthly=useMonthly(row.student_id),hasPacks=packsFor(packs,row.student_id,duration,pack).length>0;
 const message=status==='booked'?(row.deduct?'A sessão anteriormente utilizada voltará a ficar disponível no pack.':'Esta sessão fica por registar, sem utilizar sessões de um pack.'):!pack?(monthly?'Aluno com mensalidade: esta presença não usa sessões de packs nem altera pagamentos.':'Este registo não utiliza sessões de packs nem altera pagamentos.'):status==='present'?'Esta sessão contará como utilizada no pack selecionado.':'A sessão só contará como utilizada no pack se escolheres essa opção.';
 return <FormDialog title={name} onClose={onClose} onSave={save}><label>Presença<select aria-label="Estado da presença" value={status} onChange={e=>{setStatus(e.target.value);setDecision('');}}>{Object.entries(attendanceLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 {hasPacks?<label>{monthly?'Pagamento':'Pack'}<PackSelect packs={packs} studentId={row.student_id} duration={duration} monthly={monthly} value={pack} onChange={value=>{setPack(value);setDecision('');}}/></label>
 :monthly===true?<div className="ufAttendPay"><span>Pagamento</span><b>Mensalidade</b></div>:null}
 {needsDecision&&<label>Contabilizar como sessão utilizada?<select required aria-label="Utilização de sessão do pack" value={decision} onChange={e=>setDecision(e.target.value)}><option value="">Selecionar</option><option value="false">Não utilizar sessão do pack</option><option value="true">Contabilizar 1 sessão utilizada</option></select></label>}
 <p>{message}</p>
 </FormDialog>;
}


function DeleteSessionDialog({session,members,participants,kindLabel,onClose,onSaved}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const blocked=members.some(a=>['present','absent'].includes(a.status)||a.deduct);
 const local=localDateTime(session.starts_at);
 const end=localDateTime(new Date(new Date(session.starts_at).getTime()+Number(session.duration)*60000));
 async function remove(){
  if(busy||blocked)return;
  setBusy(true);setError('');
  try{
   await agendaRpc('pt_delete_session',{p_session:session.id,p_version:session.version});
   onSaved('Sessão removida. O pack, os créditos e os pagamentos não foram alterados.');
  }catch(err){setError(err?.message||'Não foi possível eliminar a sessão.');}
  finally{setBusy(false);}
 }
 return <Dialog title="Eliminar sessão" onClose={()=>!busy&&onClose()}>
  <div className="ufPaymentFields">
   <p><strong>{local.slice(11,16)} — {end.slice(11,16)}</strong> · {kindLabel} · {session.duration} min</p>
   <p>{participants.join(' + ')}</p>
   <p>A sessão e os respetivos registos de presença serão removidos da Agenda. O pack associado, o saldo e os pagamentos ficam inalterados.</p>
   <p>Para preservar o histórico, não é possível eliminar sessões com presenças ou faltas efetivas, nem com créditos já utilizados.</p>
   {blocked&&<p className="ufAgendaDeleteBlocked" role="status">Esta sessão tem uma presença, falta ou crédito utilizado. Corrige esse registo antes de eliminar.</p>}
   {error&&<p className="ufPaymentError" role="alert">{error}</p>}
  </div>
  <footer><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button type="button" className="ufAgendaDeleteConfirm" disabled={busy||blocked} onClick={remove}>{busy?'A eliminar…':'Eliminar sessão'}</button></footer>
 </Dialog>;
}

function AttendanceActions({row,name,onMore,onSaved}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const view=attendanceView(row.status);
 async function markPresent(){
  if(busy||view.type!=='markPresent')return;
  setBusy(true);setError('');
  try{
   await agendaRpc('pt_mark_attendance',{p_session:row.session_id,p_student:row.student_id,p_status:'present',p_deduct:row.pack_id?null:false,p_pack:row.pack_id||null,p_version:row.version});
   onSaved(row.pack_id?'Presença marcada com sucesso. Foi utilizada uma sessão do pack.':'Presença marcada com sucesso.',row);
  }catch(err){setError(err?.message||'Não foi possível registar a presença.');}
  finally{setBusy(false);}
 }
 return <div className="ufAgendaAttendanceActions">
  {view.type==='badge'?<span className={'ufAgendaAttendanceBadge'+(view.tone==='absent'?' isAbsent':view.tone==='cancelled'?' isCancelled':'')} role="status">{view.label}</span>
   :<button type="button" className="ufAgendaMarkPresent" disabled={busy} aria-label={row.pack_id?`Marcar presença de ${name} e utilizar uma sessão do pack associado`:`Marcar presença de ${name} sem desconto de pack`} title={row.pack_id?'Marca presença e utiliza uma sessão do pack associado.':'Marca presença sem descontar pack.'} onClick={markPresent}>{busy?'A guardar…':'Marcar presença'}</button>}
  <button type="button" className="ufAgendaAttendanceMore" disabled={busy} aria-label={`Outras opções de presença para ${name}`} onClick={onMore}>Opções</button>
  {error&&<small className="ufAgendaAttendanceError" role="alert">{error}</small>}
 </div>;
}

// Largura do texto dos nomes na grelha (mesma letra que .ufAgendaEvent strong).
let measureContext;
function textWidth(text,size,weight=700){
 measureContext=measureContext||document.createElement('canvas').getContext('2d');
 measureContext.font=weight+' '+size+'px Montserrat, sans-serif';
 return measureContext.measureText(text).width;
}
function useMedia(query){
 const [match,setMatch]=useState(()=>window.matchMedia(query).matches);
 useEffect(()=>{const media=window.matchMedia(query);const update=()=>setMatch(media.matches);update();media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[query]);
 return match;
}
export default function AgendaModule(){
 const {data,currentUser}=useApp();
 const [day,setDay]=useState(today());
 const [view,setView]=useState(()=>currentUser?.role==='aluno'?'week':typeof window!=='undefined'&&window.matchMedia('(max-width: 760px)').matches?'day':'week');
 const [access,setAccess]=useState(null),[snapshot,setSnapshot]=useState({sessions:[],attendance:[],packs:[]}),[payments,setPayments]=useState([]),[packNumbers,setPackNumbers]=useState({}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[dialog,setDialog]=useState(null),[tab,setTab]=useState('agenda'),[openId,setOpenId]=useState(null),[revision,setRevision]=useState(0),[toast,setToast]=useState(null);
 const ready=useReady(loading);
 const quietRef=useRef(false),toastTimer=useRef(null);
 const week=monday(day),manager=access==='manage';
 const weekDays=Array.from({length:7},(_,i)=>addDays(week,i));
 const todayValue=today();
 const shortDays=['seg.','ter.','qua.','qui.','sex.','sáb.','dom.'];
 const fullDays=['segunda','terça','quarta','quinta','sexta','sábado','domingo'];
 const students=data.students.filter(s=>manager?s.trainerIds?.includes(currentUser.id)&&!s.deletedAt:s.userId===currentUser.id).sort((a,b)=>a.name.localeCompare(b.name,'pt-PT'));
 useEffect(()=>{let active=true;const quiet=quietRef.current;quietRef.current=false;if(!quiet)setLoading(true);setError('');(async()=>{try{const mode=await paymentRpc('student_module_access',{p_module:'agenda'});if(!active)return;setAccess(mode);if(mode==='none')return;const [result,financial]=await Promise.all([agendaRpc('pt_snapshot',{p_week:week}),fetchPayments()]);const numbers=await fetchPackNumbers(result.attendance).catch(()=>({}));if(active){setSnapshot(result);setPayments(financial.payments);setPackNumbers(numbers);}}catch(err){if(active&&!quiet)setError(err.message);}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[week,currentUser.id,revision]);
 useEffect(()=>()=>clearTimeout(toastTimer.current),[]);
 const markedPresent=(message,row)=>{
  setSnapshot(s=>({...s,attendance:s.attendance.map(a=>a.session_id===row.session_id&&a.student_id===row.student_id?{...a,status:'present',deduct:!!row.pack_id}:a)}));
  clearTimeout(toastTimer.current);setToast(message);toastTimer.current=setTimeout(()=>setToast(null),1800);
  quietRef.current=true;setRevision(n=>n+1);
 };
 const noticeTimer=useRef(null);
 useEffect(()=>()=>clearTimeout(noticeTimer.current),[]);
 const saved=(message,date)=>{setDialog(null);setNotice(message);clearTimeout(noticeTimer.current);noticeTimer.current=setTimeout(()=>setNotice(''),5000);if(date)setDay(date);setRevision(n=>n+1);};
 const weekEvents=layoutOverlapLanes(snapshot.sessions.map(session=>{
  const local=localDateTime(session.starts_at);
  const startMinutes=Number(local.slice(11,13))*60+Number(local.slice(14,16));
  return {...session,local,sessionDate:local.slice(0,10),startMinutes,endMinutes:startMinutes+Number(session.duration),members:snapshot.attendance.filter(a=>a.session_id===session.id)};
 }));
 const daySessions=weekEvents.filter(s=>s.sessionDate===day).sort((a,b)=>a.startMinutes-b.startMinutes||a.id.localeCompare(b.id));
 const firstHour=weekEvents.length?Math.floor(Math.min(...weekEvents.map(s=>s.startMinutes))/60):7;
 const lastHour=weekEvents.length?Math.ceil(Math.max(...weekEvents.map(s=>s.endMinutes))/60):22;
 const startHour=Math.max(0,Math.min(6,firstHour));
 const endHour=Math.min(24,Math.max(22,lastHour));
 const hourCount=Math.max(1,endHour-startHour);
 const tall=useMedia('(min-width: 1000px) and (min-height: 1080px)');
 const wide=useMedia('(min-width: 1000px)');
 const hourHeight=tall?56:44; // ecrãs altos: horas mais altas
 const hours=Array.from({length:hourCount},(_,i)=>startHour+i);
 // Aluno: a agenda abre no primeiro treino marcado da semana (a partir de hoje, se a semana for a atual).
 const autoWeekRef=useRef(''),calendarRef=useRef(null);
 const loadedWeek=snapshot.sessions.length?monday(localDateTime(snapshot.sessions[0].starts_at).slice(0,10)):'';
 useEffect(()=>{
  if(manager||loading||!ready||autoWeekRef.current===week)return;
  const dates=[...new Set(weekEvents.map(s=>s.sessionDate))].filter(d=>d>=week&&d<=addDays(week,6)).sort();
  if(loadedWeek&&loadedWeek!==week)return;
  autoWeekRef.current=week;
  if(!dates.length)return;
  const target=dates.find(d=>d>=todayValue)||dates[0];
  if(target!==day)setDay(target);
 },[manager,loading,ready,week,loadedWeek,weekEvents.length]);
 useLayoutEffect(()=>{
  if(view!=='week'||!ready)return;
  const box=calendarRef.current;if(!box)return;
  const col=box.querySelector('.ufAgendaWeekDay.isSelected');
  if(col){const left=col.offsetLeft-(box.clientWidth-col.offsetWidth)/2;box.scrollLeft=Math.max(0,left);}
  const first=weekEvents.filter(s=>s.sessionDate===day).sort((a,b)=>a.startMinutes-b.startMinutes)[0];
  if(first&&box.scrollHeight>box.clientHeight+4){box.scrollTop=Math.max(0,((first.startMinutes-startHour*60)/60)*hourHeight-hourHeight);}
 },[view,ready,day,week,weekEvents.length]);
 // Largura real de cada dia, para escolher o nome mais completo que cabe numa linha.
 const [dayWidth,setDayWidth]=useState(0),[,setFontsLoaded]=useState(0);
 const showGrid=manager&&view==='week'&&ready&&!error;
 useLayoutEffect(()=>{
  const column=showGrid&&calendarRef.current?.querySelector('.ufAgendaTimelineDay');
  if(!column)return;
  const read=()=>setDayWidth(column.clientWidth);
  read();
  const observer=new ResizeObserver(read);observer.observe(column);
  return()=>observer.disconnect();
 },[showGrid,week]);
 // As larguras só batem certo depois de a letra Montserrat carregar: volta a medir nessa altura.
 useEffect(()=>{
  const fonts=document.fonts;if(!showGrid||!fonts)return;
  let on=true;const again=()=>{if(on)setFontsLoaded(n=>n+1);};
  fonts.addEventListener?.('loadingdone',again);
  Promise.all(['700 10px Montserrat','800 10px Montserrat'].map(font=>fonts.load(font))).then(again,()=>{});
  return()=>{on=false;fonts.removeEventListener?.('loadingdone',again);};
 },[showGrid]);
 // Presenças por registar na semana aberta. O relógio avança sozinho: um treino passa a "por registar" quando começa.
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>{if(!showGrid)return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),60000);return()=>clearInterval(timer);},[showGrid]);
 const missingSessions=showGrid?weekEvents.filter(s=>sessionRegisterState(s,s.members,now)==='missing').sort((a,b)=>a.starts_at.localeCompare(b.starts_at)):[];
 const openSession=session=>{setDay(session.sessionDate);setView('day');setOpenId(session.id);};
 const packOptions=snapshot.packs.filter(p=>payments.find(pay=>pay.id===p.payment_id)?.status!=='cancelled');
 const repeatedNames=repeatedFirstNames(students.map(s=>s.name));
 const eventNames=session=>session.members.map(a=>students.find(st=>st.id===a.student_id)?.name||'Aluno').join(' + ');
 const eventKind=session=>sessionKinds[session.kind]||'Sessão';
 // "2 de 10": em que aula do pack vai o aluno. Com packs diferentes na mesma sessão, leva o primeiro nome.
 const packText=session=>{const labels=sessionPackLabels(session.members,snapshot.packs,packNumbers);return labels.map(l=>(labels.length>1?(students.find(st=>st.id===l.student_id)?.name||'Aluno').split(' ')[0]+' ':'')+l.text).join(', ');};
 if(access==='none')return <section className="ufPayments"><h1>Agenda</h1><p>Esta funcionalidade ainda não está disponível para esta conta.</p></section>;
 if(!ready) return <PageLoader/>;
 return <section className={'ufPayments ufAgenda'+(manager&&view==='week'?' isWeekGrid':'')}>
  <div className="ufAgHead2">
   <h1>{manager?'Agenda':tab==='packs'?'Packs':'A minha agenda'}</h1>
   <div className="ufAgIcons">
    {!manager&&tab==='packs'&&<button type="button" className="ufAgIcon on" aria-label="Voltar às sessões" title="Sessões" onClick={()=>{setNotice('');setTab('agenda');}}><CalendarDays size={21}/></button>}
    {manager&&<button type="button" className="ufAgAdd" disabled={loading} aria-label="Nova sessão" title="Nova sessão" onClick={()=>setDialog({type:'session'})}><Plus size={24}/></button>}
   </div>
  </div>
  {notice&&<p role="status" className="ufPaymentNotice">{notice}</p>}{error&&<div role="alert" className="ufPaymentError">{error}<button onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></div>}
  {!ready?null:!error&&<>
   {manager||tab==='agenda'?<>
    <div className="ufAgBar">
     <b className="ufAgMonth">{new Date(day+'T12:00:00Z').toLocaleDateString('pt-PT',{month:'long',timeZone:'UTC'}).replace(/^./,c=>c.toUpperCase())}</b>
     {(view==='week'?week!==monday(todayValue):day!==todayValue)&&<button type="button" className="ufAgToday" onClick={()=>setDay(todayValue)}>Hoje</button>}
     {missingSessions.length>0&&<button type="button" className="ufAgMissing" title="Abrir o primeiro treino por registar" onClick={()=>openSession(missingSessions[0])}>{missingSessions.length} por registar</button>}
     <span className="ufAgArrows"><button type="button" aria-label="Anterior" onClick={()=>setDay(addDays(day,view==='week'?-7:-1))}>‹</button><button type="button" aria-label="Seguinte" onClick={()=>setDay(addDays(day,view==='week'?7:1))}>›</button></span>
     <span className="ufAgSeg" role="group" aria-label="Vista da agenda"><button type="button" aria-pressed={view==='week'} onClick={()=>{if(monday(day)===monday(todayValue))setDay(todayValue);setView('week');}}>Semana</button><button type="button" aria-pressed={view==='day'} onClick={()=>setView('day')}>Dia</button></span>
    </div>
    {view==='week'&&manager?<div className="ufAgendaCalendar" ref={calendarRef} aria-label="Agenda semanal">
     <div className="ufAgendaWeekHeader"><span className="ufAgendaWeekCorner" aria-hidden="true"/>{weekDays.map((date,i)=><button type="button" key={date} className={'ufAgendaWeekDay'+(date===day?' isSelected':'')+(date===todayValue?' isToday':'')} aria-label={fullDays[i]+' '+shortDate(date)} onClick={()=>{setDay(date);setView('day');}}><small>{fullDays[i]}</small><strong>{Number(date.slice(8,10))}</strong></button>)}</div>
     <div className="ufAgendaTimeline" style={{'--agenda-hour-height':hourHeight+'px','--agenda-hour-count':hourCount}}>
      <div className="ufAgendaTimeLabels" aria-hidden="true">{hours.map((hour,i)=><span key={hour} style={{top:(i*hourHeight)+'px'}}>{String(hour).padStart(2,'0')}:00</span>)}</div>
      {weekDays.map(date=><div key={date} className={'ufAgendaTimelineDay'+(date===day?' isSelected':'')+(date===todayValue?' isToday':'')} style={{height:(hourCount*hourHeight)+'px'}} role="group" aria-label={shortDate(date)}>
       {hours.map((hour,i)=><span key={hour} className="ufAgendaHourRule" style={{top:(i*hourHeight)+'px'}} aria-hidden="true"/>)}
       {weekEvents.filter(session=>session.sessionDate===date).map(session=>{const top=((session.startMinutes-startHour*60)/60)*hourHeight;const height=Math.max(20,(session.duration/60)*hourHeight);const names=eventNames(session);const time=localDateTime(session.starts_at).slice(11);const laneWidth=100/session.laneCount;const pack=packText(session);const roomy=height>=38&&session.laneCount===1;const single=session.laneCount===1;const state=sessionRegisterState(session,session.members,now);const marks=state==='done'?registerMarks(session.members):[];const word=height>=40&&(single||(!pack&&dayWidth*laneWidth/100>=70))?state==='missing'?'Registar':state==='cancelled'?'Cancelada':'':'';const marksRoom=marks.length&&single&&height<33?marks.length*(marks.some(m=>m.count>1)?24:16)+6:0;const stateLabel=' · '+(state==='missing'?'por registar':state==='upcoming'?'ainda não aconteceu':session.members.map(a=>(students.find(st=>st.id===a.student_id)?.name||'Aluno').split(' ')[0]+': '+(attendanceLabels[a.status]||'')).join(', '));const nameSize=single?wide?10.5:10:wide?8.5:8;const room=dayWidth*laneWidth/100-8-(wide?10:12)-(single?textWidth(time+' ',nameSize,800)+(pack&&!roomy?textWidth(pack+' ',nameSize):0):0)-marksRoom-1.5;const shownNames=fitName(eventNameOptions(session.members.map(a=>students.find(st=>st.id===a.student_id)?.name||'Aluno'),repeatedNames),room,text=>textWidth(text,nameSize));return <button key={session.id} type="button" className={'ufAgendaEvent'+(session.kind==='group'||session.kind==='duo'?' isGroup':'')+(session.kind==='online'?' isOnline':'')+(session.laneCount>1?' isOverlap':'')+' is-'+state} style={{top:top+'px',height:height+'px',left:'calc('+session.laneIndex*laneWidth+'% + 4px)',width:'calc('+laneWidth+'% - 8px)',right:'auto'}} aria-label={time+' · '+names+' · '+eventKind(session)+(pack?' · '+pack:'')+stateLabel} title={time+' · '+names+' · '+eventKind(session)+(pack?' · '+pack:'')+stateLabel} onClick={()=>{if(state==='missing')openSession(session);else{setDay(date);setView('day');}}}><strong><time>{time}</time>{pack&&session.laneCount===1&&!roomy&&<em className="ufAgPackNo"> {pack}</em>}{session.laneCount>1?<><span className="ufAgendaEventNames">{shownNames}</span>{pack&&<em className="ufAgPackNo">{pack}</em>}</>:<> {shownNames}</>}</strong>{roomy&&<small className={pack?'hasPack':undefined}><span>{eventKind(session)}</span>{pack&&<em className="ufAgPackNo">· {pack}</em>}</small>}{word&&<span className="ufAgEvWord">{word}</span>}{marks.length>0&&<span className="ufAgEvMarks" aria-hidden="true">{marks.map((m,i)=><i key={i} className={m.status==='absent'?'isAbsent':undefined}>{m.status==='absent'?<X size={10} strokeWidth={3.5}/>:<Check size={10} strokeWidth={3.5}/>}{m.count>1&&<b>{m.count}</b>}</i>)}</span>}</button>;})}
      </div>)}
     </div>
    </div>:<>
    <div className="ufAgendaDays ufAgDays">{weekDays.map((date,i)=>{const has=weekEvents.some(s=>s.sessionDate===date);return <button key={date} aria-pressed={view==='day'?day===date:date===todayValue} className={date===todayValue?'isToday':''} aria-label={fullDays[i]+' '+shortDate(date)} onClick={()=>{setDay(date);setView('day');}}><small>{shortDays[i].replace('.','').charAt(0).toUpperCase()}</small><strong>{Number(date.slice(8,10))}</strong><span aria-hidden="true">{has?'•':' '}</span></button>;})}</div>
    <div className="ufAgList">
     {(view==='week'?weekDays:[day]).map(date=>{const list=weekEvents.filter(x=>x.sessionDate===date).sort((x,y)=>x.startMinutes-y.startMinutes||x.id.localeCompare(y.id));if(view==='week'&&!list.length)return null;const label=new Date(date+'T12:00:00Z').toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',timeZone:'UTC'}).replace('-feira','');return <section key={date} className="ufAgDay"><h3>{date===todayValue?'Hoje · ':''}{label}{manager&&list.length?` · ${list.length} ${list.length===1?'sessão':'sessões'}`:''}</h3>
      {list.length?list.map(s=>{const members=s.members;const open=openId===s.id;const active=members.filter(m=>m.status!=='cancelled');const present=active.filter(m=>m.status==='present').length;const started=new Date(s.starts_at).getTime()<Date.now();
       const mine=members[0];
       const chip=manager?(!active.length?['Cancelada','']:present===active.length?[active.length>1?'Presentes':'Presente','ok']:present>0||active.some(m=>m.status==='absent')?[`${present}/${active.length}`,'y']:started?['Registar','']:['Marcada','soft'])
        :(mine?.status==='present'?['Feita','ok']:mine?.status==='absent'?['Faltou','']:mine?.status==='cancelled'?['Cancelada','']:['Marcada','y']);
       const end=localDateTime(new Date(new Date(s.starts_at).getTime()+s.duration*60000)).slice(11);
       return <article key={s.id} className={'ufAgRow'+(open?' open':'')+(s.kind==='duo'||s.kind==='group'?' isGroup':'')}>
        <button type="button" className="ufAgRowMain" onClick={()=>manager&&setOpenId(open?null:s.id)} aria-expanded={manager?open:undefined}>
         <span className="ufAgTime"><b>{s.local.slice(11)}</b><small>{end}</small></span>
         <span className="ufAgWho"><b>{manager?eventNames(s).replace(/ \+ /g,' & '):eventKind(s)}</b><small>{manager?eventKind(s):`${s.duration} min`}{packText(s)&&<> · <em className="ufAgPackNo">{packText(s)}</em></>}{s.location?' · '+s.location:''}</small></span>
         <em className={'ufAgChip '+chip[1]}>{chip[0]}</em>
        </button>
        {manager&&open&&<div className="ufAgDetail">
         {members.map(a=>{const pack=snapshot.packs.find(p=>p.id===a.pack_id);return <div key={a.student_id} className="ufAgendaPerson"><div><b>{students.find(st=>st.id===a.student_id)?.name||'Aluno'}</b><small>{attendanceLabels[a.status]}{pack?(' · '+(a.deduct?'1 sessão utilizada':'Nenhuma sessão utilizada')+' · '+pack.title):' · Sem pack'}</small></div><AttendanceActions row={a} name={students.find(st=>st.id===a.student_id)?.name||'Aluno'} onMore={()=>setDialog({type:'attendance',row:a})} onSaved={markedPresent}/></div>;})}
         <div className="ufAgDetailActions"><button type="button" disabled={members.some(a=>a.status!=='booked')} title="Para editar, as presenças têm de estar Por registar" onClick={()=>setDialog({type:'session',session:s})}>Editar</button><button type="button" className="ufAgendaDeleteSession" aria-label={`Eliminar sessão das ${s.local.slice(11,16)} com ${eventNames(s)}`} onClick={()=>setDialog({type:'delete-session',session:s,members})}>Eliminar</button></div>
        </div>}
       </article>;}):<p className="ufAgEmpty">Sem sessões neste dia.</p>}
     </section>;})}
     {view==='week'&&!weekEvents.length&&<p className="ufAgEmpty">Sem sessões nesta semana.</p>}
    </div>
    </>}
    {!manager&&(()=>{const pk=snapshot.packs.filter(p=>p.total>p.used);if(!pk.length)return null;const p=pk[0];return <button type="button" className="ufAgPack" onClick={()=>setTab('packs')}><span><small>{pk.length===1?'O meu pack':'Os meus packs ('+pk.length+')'}</small><b>{p.used}/{p.total} aulas feitas</b></span><em>›</em></button>;})()}
    {manager&&<button type="button" className="ufAgCopy" onClick={()=>setDialog({type:'copy'})}>Copiar esta semana</button>}
   </>:<>
    <PacksStudent snapshot={snapshot} students={students} payments={payments}/>
   </>}
  </>}
  {toast&&createPortal(<div className="ufAgendaToastLayer" onClick={()=>setToast(null)}><div className="ufAgendaToast" role="status" aria-live="polite"><span className="ufAgendaToastIcon" aria-hidden="true">✓</span><strong>{toast.split('. ')[0].replace(/\.$/,'')}</strong>{toast.includes('. ')&&<small>{toast.split('. ').slice(1).join('. ')}</small>}</div></div>,document.body)}
  {dialog?.type==='session'&&<SessionForm session={dialog.session} attendance={snapshot.attendance} students={students} packs={packOptions} sessions={snapshot.sessions} date={day} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='delete-session'&&<DeleteSessionDialog session={dialog.session} members={dialog.members} participants={dialog.members.map(a=>students.find(st=>st.id===a.student_id)?.name||'Aluno')} kindLabel={sessionKinds[dialog.session.kind]||'Sessão'} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='attendance'&&<AttendanceForm row={dialog.row} name={students.find(s=>s.id===dialog.row.student_id)?.name||'Presença'} packs={snapshot.packs} duration={snapshot.sessions.find(s=>s.id===dialog.row.session_id)?.duration||60} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='copy'&&<CopyWeek week={week} count={snapshot.sessions.length} onClose={()=>setDialog(null)} onSaved={saved}/>}
 </section>;
}
function CopyWeek({week,count,onClose,onSaved}){const [target,setTarget]=useState(addDays(week,7));return <FormDialog title="Copiar planeamento semanal" onClose={onClose} button="Copiar semana" onSave={async()=>{const n=await agendaRpc('pt_copy_week',{p_source:week,p_target:monday(target)});onSaved(n?`${n} sessão(ões) copiada(s), sem presenças nem descontos.`:'Nenhuma sessão nova: a semana está vazia, cancelada ou já foi copiada.');}}><p>Origem: {shortDate(week)} — {shortDate(addDays(week,6))} · {count} sessão(ões).</p><label>Uma data da semana de destino<input type="date" required value={target} onChange={e=>setTarget(e.target.value)}/></label>{target&&<p>Destino: {shortDate(monday(target))} — {shortDate(addDays(monday(target),6))}.</p>}<p>Mantém os dias, horários e participantes. Sessões canceladas são excluídas. Sessões no mesmo horário permanecem separadas, e a cópia não duplica uma sessão já copiada.</p></FormDialog>;}
