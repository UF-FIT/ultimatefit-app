import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import PageLoader,{useReady} from './PageLoader';
import {createPortal} from 'react-dom';
import {CalendarDays,Package,Plus} from 'lucide-react';
import {useApp} from '../contexts/AppContext';
import {cents,fetchPayments,money,paymentRpc,today} from '../lib/payments';
import {addDays,agendaRpc,attendanceLabels,attendanceView,pastDateWarning,savedSessionMessage,localDateTime,monday,sessionKinds,shortDate} from '../lib/agenda';
import '../styles/payments.css';
import '../styles/agenda.css';
import {supabase} from '../lib/supabase';

function Dialog({title,onClose,children}){const ref=useRef(null);useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close();},[]);return createPortal(<dialog ref={ref} className="ufPaymentDialog ufAgendaDialog" aria-labelledby="agenda-dialog-title" onCancel={e=>{e.preventDefault();onClose();}}><header><h2 id="agenda-dialog-title">{title}</h2><button aria-label="Fechar" type="button" onClick={onClose}>×</button></header>{children}</dialog>,document.body);}
function FormDialog({title,onClose,onSave,children,button='Guardar'}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await onSave();}catch(err){setError(err.message);}finally{setBusy(false);}}
 return <Dialog title={title} onClose={()=>!busy&&onClose()}><form onSubmit={submit}><div className="ufPaymentFields">{children}</div>{error&&<p role="alert" className="ufPaymentError">{error}</p>}<footer><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary" disabled={busy}>{busy?'A guardar…':button}</button></footer></form></Dialog>;
}
function packsFor(packs,studentId,duration,value){return packs.filter(p=>p.id===value||((p.student_id===studentId||p.partner_student_id===studentId)&&(!p.duration_minutes||!duration||Number(p.duration_minutes)===Number(duration))));}
// O aluno tem mensalidade definida (Pagamentos › Mensalidades definidas)?
function useMonthly(studentId){const [monthly,setMonthly]=useState(null);useEffect(()=>{let on=true;setMonthly(null);if(!studentId)return;supabase.from('student_billing').select('id').eq('student_id',studentId).eq('enabled',true).limit(1).then(({data})=>{if(on)setMonthly(!!data?.length);},()=>{if(on)setMonthly(false);});return()=>{on=false;};},[studentId]);return monthly;}
function PackSelect({packs,studentId,value,onChange,duration,monthly}){const available=packsFor(packs,studentId,duration,value);return <select aria-label="Pack associado" value={value||''} onChange={e=>onChange(e.target.value)}><option value="">{monthly===true?'Mensalidade':'Sem pack · mensalidade / sessão avulsa'}</option>{available.map(p=>{const left=p.total-p.used,full=left<=0&&p.id!==value;return <option key={p.id} value={p.id} disabled={full}>{p.title}{p.partner_name?' · Duo com '+p.partner_name:''} · {full?'esgotado ('+p.used+' de '+p.total+' usadas)':left+' de '+p.total+' disponíveis'}</option>;})}</select>;}
const minHourHeight=44;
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

function PackForm({students,packs,payments,template,onClose,onSaved}){
 const [form,setForm]=useState(()=>({request_id:crypto.randomUUID(),student_id:template?.student_id||students[0]?.id||'',title:template?.title||'Pack de 10 sessões',total:template?.total||10,duration_minutes:template?.duration_minutes||60,payment_id:'',amount:template?String((payments.find(p=>p.id===template.payment_id)?.amount_cents||0)/100):'',status:'pending',paid_on:'',due_on:today(),method:'mbway',shared:!!(template?.partner_name||template?.partner_student_id),partner_student_id:template?.partner_student_id||'',partner_name:template?.partner_name||'',partner_phone:template?.partner_phone||''}));
 const set=(key,value)=>setForm(f=>({...f,[key]:value}));
 const available=payments.filter(p=>p.student_id===form.student_id&&p.kind==='package'&&p.status!=='cancelled'&&!packs.some(pack=>pack.payment_id===p.id));
 const partnerOptions=students.filter(s=>s.id!==form.student_id);
 async function save(){
  const partnerName=form.shared?form.partner_name.trim():'';
  if(form.shared&&!partnerName&&!form.partner_student_id)throw new Error('Indica o nome do parceiro do duo.');
  await agendaRpc('pt_create_pack',{p_data:{request_id:form.request_id,student_id:form.student_id,title:form.title.trim(),total:Number(form.total),duration_minutes:Number(form.duration_minutes),payment_id:form.payment_id||null,amount_cents:form.payment_id?null:cents(form.amount),status:form.payment_id?undefined:form.status,paid_on:form.payment_id?undefined:(form.status==='paid'?form.paid_on:null),method:form.payment_id?undefined:(form.status==='paid'?form.method:null),due_on:form.payment_id?undefined:(form.status==='paid'?form.paid_on:form.due_on),partner_student_id:form.shared?(form.partner_student_id||null):null,partner_name:partnerName,partner_phone:form.shared?form.partner_phone.trim():''}});
  onSaved('Pack criado. O pagamento fica associado uma única vez ao aluno principal.');
 }
 return <FormDialog title={template?'Renovar pack':'Novo pack'} onClose={onClose} onSave={save} button="Guardar pack">
  <label>Aluno responsável pelo pagamento<select aria-label="Aluno do pack" required value={form.student_id} onChange={e=>setForm(f=>({...f,student_id:e.target.value,payment_id:''}))}>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
  <label>Nome do pack<input required maxLength={120} value={form.title} onChange={e=>set('title',e.target.value)}/></label>
  <div className="ufAgendaTwo"><label>Número de sessões<input required type="number" min="1" max="1000" value={form.total} onChange={e=>set('total',Number(e.target.value))}/></label><label>Duração (minutos)<input required type="number" min="5" max="480" value={form.duration_minutes} onChange={e=>set('duration_minutes',Number(e.target.value))}/></label></div>
  <label>Pagamento<select aria-label="Pagamento do pack" value={form.payment_id} onChange={e=>set('payment_id',e.target.value)}><option value="">Criar novo pagamento</option>{available.map(p=><option key={p.id} value={p.id}>{p.description||'Pack registado'} · {money(p.amount_cents)} · {p.status==='paid'?'Pago':'Pendente'}</option>)}</select></label>
  {!form.payment_id&&<><label>Valor (€)<input required inputMode="decimal" value={form.amount} onChange={e=>set('amount',e.target.value)}/><small>O valor é registado uma única vez, mesmo num pack duo.</small></label>
   <label className="ufPaymentCheck"><input type="checkbox" checked={form.status==='paid'} onChange={e=>setForm(f=>({...f,status:e.target.checked?'paid':'pending',paid_on:e.target.checked?f.paid_on:''}))}/> Recebimento confirmado</label>
   {form.status==='paid'?<><label>Método<select required value={form.method} onChange={e=>set('method',e.target.value)}><option value="mbway">MB WAY</option><option value="cash">Dinheiro</option><option value="transfer">Transferência</option></select></label><label>Pago em<input required type="date" max={today()} value={form.paid_on} onChange={e=>set('paid_on',e.target.value)}/></label></>:<label>Data limite<input required type="date" value={form.due_on} onChange={e=>set('due_on',e.target.value)}/></label>}
  </>}
  <label className="ufPaymentCheck"><input type="checkbox" checked={form.shared} onChange={e=>setForm(f=>({...f,shared:e.target.checked,partner_student_id:e.target.checked?f.partner_student_id:'',partner_name:e.target.checked?f.partner_name:'',partner_phone:e.target.checked?f.partner_phone:''}))}/> Pack partilhado por duo</label>
  {form.shared&&<>
   <label>Parceiro com perfil na app (opcional)<select value={form.partner_student_id} onChange={e=>{const student=partnerOptions.find(s=>s.id===e.target.value);setForm(f=>({...f,partner_student_id:e.target.value,partner_name:e.target.value?(student?.name||f.partner_name):f.partner_name}));}}><option value="">Ainda sem perfil na app</option>{partnerOptions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <label>Nome do parceiro<input required maxLength="160" value={form.partner_name} onChange={e=>set('partner_name',e.target.value)}/></label>
   <label>WhatsApp do parceiro (opcional)<input type="tel" maxLength="40" value={form.partner_phone} onChange={e=>set('partner_phone',e.target.value)}/></label>
   {!form.partner_student_id&&<p>Fica apenas identificado neste pack; não é criada uma conta nem enviado convite.</p>}
  </>}
  {form.payment_id&&<p>O pagamento selecionado mantém o valor, estado e data registados. Se estiver pendente, atualiza-o em Pagamentos.</p>}
  <p>Um novo pack tem o seu próprio saldo. Ao partilhar um pack, ambos os participantes descontam do mesmo total.</p>
 </FormDialog>;
}
function PackPartnerForm({pack,students,onClose,onSaved}){
 const [form,setForm]=useState({partner_student_id:pack.partner_student_id||'',partner_name:pack.partner_name||'',partner_phone:pack.partner_phone||''});
 const partnerOptions=students.filter(s=>s.id!==pack.student_id);
 function set(key,value){setForm(f=>({...f,[key]:value}));}
 async function save(){
  if(!form.partner_name.trim()&&!form.partner_student_id&&form.partner_phone.trim())throw new Error('Indica também o nome do parceiro.');
  await agendaRpc('pt_update_pack_partner',{p_id:pack.id,p_partner_student_id:form.partner_student_id||null,p_partner_name:form.partner_name.trim(),p_partner_phone:form.partner_phone.trim()});
  onSaved('Dados do duo atualizados.');
 }
 return <FormDialog title="Gerir duo do pack" onClose={onClose} onSave={save} button="Guardar duo">
  <p>{pack.title} · {pack.total} sessões</p>
  <label>Associar a aluno da app (opcional)<select value={form.partner_student_id} onChange={e=>{const student=partnerOptions.find(s=>s.id===e.target.value);setForm(f=>({...f,partner_student_id:e.target.value,partner_name:e.target.value?(student?.name||f.partner_name):f.partner_name}));}}><option value="">Sem perfil associado</option>{partnerOptions.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
  <label>Nome do parceiro<input maxLength="160" value={form.partner_name} onChange={e=>set('partner_name',e.target.value)}/></label>
  <label>WhatsApp do parceiro (opcional)<input type="tel" maxLength="40" value={form.partner_phone} onChange={e=>set('partner_phone',e.target.value)}/></label>
  <p>Se ainda não tiver perfil na app, guardamos apenas a identificação e o telefone no pack.</p>
 </FormDialog>;
}
// Packs (redesign opção A): lista compacta agrupada por urgência. Contagem = aulas feitas / total.
const initials=name=>String(name||'?').trim().split(/\s+/).filter(Boolean).map((w,i,a)=>i===0||i===a.length-1?w[0]:'').join('').toUpperCase().slice(0,2)||'?';
const firstName=name=>String(name||'').trim().split(/\s+/)[0]||'';
const payLabel=payment=>!payment?'':payment.status==='paid'?'Pago':payment.status==='cancelled'?'Pagamento anulado':'Por pagar';
const packMeta=p=>`${p.total} ${Number(p.total)===1?'sessão':'sessões'}${p.duration_minutes?' · '+p.duration_minutes+' min':''}`;
function packView(p,{students,payments}){
 const payment=payments.find(pay=>pay.id===p.payment_id);
 const main=students.find(s=>s.id===p.student_id)?.name||'Aluno';
 const partner=p.partner_name||students.find(s=>s.id===p.partner_student_id)?.name||'';
 const done=Math.min(Number(p.used)||0,Number(p.total)||0),left=Math.max(0,(Number(p.total)||0)-done);
 return {...p,payment,main,partner,done,left,cancelled:payment?.status==='cancelled',name:partner?`${firstName(main)} + ${firstName(partner)}`:main};
}
function nextBooked(p,snapshot){
 const now=Date.now();
 return snapshot.attendance.filter(a=>a.pack_id===p.id&&a.status==='booked').map(a=>snapshot.sessions.find(s=>s.id===a.session_id)).filter(s=>s&&new Date(s.starts_at).getTime()>=now).sort((a,b)=>a.starts_at.localeCompare(b.starts_at))[0];
}
function nextLabel(session){if(!session)return '';const local=localDateTime(session.starts_at);return new Date(local.slice(0,10)+'T12:00:00Z').toLocaleDateString('pt-PT',{weekday:'short',day:'2-digit',month:'2-digit',timeZone:'UTC'}).replace('-feira','').replace(',','')+' · '+local.slice(11,16);}
function PackRow({p,state,onOpen}){
 return <button type="button" className={'ufPkRow'+(state?' '+state:'')} onClick={onOpen} aria-label={`${p.name}: ${p.done} de ${p.total} aulas feitas`}>
  <span className="ufPkAv">{p.partner?<><i>{initials(p.main)}</i><i>{initials(p.partner)}</i></>:<i>{initials(p.main)}</i>}</span>
  <span className="ufPkMain"><b>{p.name}{p.partner&&<em>DUO</em>}</b><small>{packMeta(p)}{p.payment?' · '+payLabel(p.payment):''}</small><span className="ufPkBar"><i style={{width:(p.total?p.done/p.total*100:0)+'%'}}/></span></span>
  {state==='end'?<span className="ufPkRenew">Renovar</span>:<span className="ufPkNum">{p.done}<small>/{p.total}</small></span>}
 </button>;
}
function PackSheet({p,onClose,onRenew,onDuo}){
 return <Dialog title={p.partner?`${p.main} + ${p.partner}`:p.main} onClose={onClose}>
  <div className="ufPkSheet">
   <p className="ufPkSheetTitle">{p.title}</p>
   <div className="ufPkSheetNum"><b>{p.done}<small>/{p.total}</small></b><span>aulas feitas</span></div>
   <span className="ufPkBar"><i style={{width:(p.total?p.done/p.total*100:0)+'%'}}/></span>
   <dl><div><dt>Duração</dt><dd>{p.duration_minutes?p.duration_minutes+' min por sessão':'Não indicada'}</dd></div><div><dt>Por fazer</dt><dd>{p.left} {p.left===1?'aula':'aulas'}</dd></div>{p.payment&&<div><dt>Pagamento</dt><dd>{payLabel(p.payment)}</dd></div>}{p.partner&&<div><dt>Duo com</dt><dd>{p.partner}</dd></div>}</dl>
  </div>
  <footer><button type="button" onClick={onDuo}>{p.partner?'Gerir duo':'Tornar duo'}</button><button type="button" className="primary" onClick={onRenew}>Renovar pack</button></footer>
 </Dialog>;
}
export function PacksManager({snapshot,students,payments,setDialog}){
 const [tab,setTab]=useState('active'),[open,setOpen]=useState(null);
 const all=snapshot.packs.map(p=>packView(p,{students,payments}));
 const byName=(a,b)=>a.name.localeCompare(b.name,'pt-PT');
 const newer=p=>all.some(o=>o.id!==p.id&&!o.cancelled&&(o.student_id===p.student_id)&&String(o.created_at||'')>String(p.created_at||''));
 const finished=all.filter(p=>p.cancelled||(p.left<=0&&newer(p)));
 const toRenew=all.filter(p=>!p.cancelled&&p.left<=0&&!newer(p)).sort(byName);
 const ending=all.filter(p=>!p.cancelled&&p.left>0&&p.left<=2).sort((a,b)=>a.left-b.left||byName(a,b));
 const running=all.filter(p=>!p.cancelled&&p.left>2).sort(byName);
 const activeCount=toRenew.length+ending.length+running.length;
 const row=(p,state)=><PackRow key={p.id} p={p} state={state} onOpen={()=>setOpen(p)}/>;
 const group=(label,list,state,accent)=>list.length?<section className="ufPkGroup"><h3><span>{label}</span>{accent&&<em>{list.length}</em>}</h3>{list.map(p=>row(p,state))}</section>:null;
 if(!all.length)return <p className="ufAgEmpty">Ainda não existem packs. Cria um pack no botão +.</p>;
 return <div className="ufPk">
  <div className="ufPkTabs" role="group" aria-label="Filtrar packs"><button type="button" aria-pressed={tab==='active'} onClick={()=>setTab('active')}>Ativos {activeCount}</button><button type="button" aria-pressed={tab==='done'} onClick={()=>setTab('done')}>Terminados {finished.length}</button></div>
  {tab==='active'?<>{group('A terminar',ending,'w',true)}{group('Por renovar',toRenew,'end',true)}{group('Em curso',running,'',false)}{!activeCount&&<p className="ufAgEmpty">Sem packs ativos.</p>}</>
   :<>{finished.length?<section className="ufPkGroup">{[...finished].sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))).map(p=>row(p,'old'))}</section>:<p className="ufAgEmpty">Sem packs terminados.</p>}</>}
  {open&&<PackSheet p={open} onClose={()=>setOpen(null)} onRenew={()=>{setOpen(null);setDialog({type:'pack',template:open});}} onDuo={()=>{setOpen(null);setDialog({type:'pack-partner',pack:open});}}/>}
 </div>;
}
export function PacksStudent({snapshot,students,payments}){
 const [showOld,setShowOld]=useState(false);
 const all=snapshot.packs.map(p=>packView(p,{students,payments})).sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
 const current=all.filter(p=>!p.cancelled&&p.left>0);
 const hero=current.length?current:all.slice(0,1);
 const old=all.filter(p=>!hero.includes(p));
 if(!all.length)return <p className="ufAgEmpty">Ainda não tens packs de sessões.</p>;
 return <div className="ufPk">
  {hero.map(p=>{const next=nextBooked(p,snapshot);return <article key={p.id} className="ufPkHero">
   <small>{packMeta(p)}{p.payment?' · '+payLabel(p.payment):''}{p.partner?' · Duo':''}</small>
   <div className="ufPkHeroNum"><b>{p.done}<small>/{p.total}</small></b><span>aulas feitas</span></div>
   <span className="ufPkBar"><i style={{width:(p.total?p.done/p.total*100:0)+'%'}}/></span>
   <p>{p.left>0?<>Próxima: <b>{p.done+1}.ª aula</b>{next?' · '+nextLabel(next):''}</>:<>Pack terminado. Fala com o teu treinador para renovar.</>}</p>
  </article>;})}
  {old.length>0&&<><button type="button" className="ufPkOldToggle" aria-expanded={showOld} onClick={()=>setShowOld(v=>!v)}><span>Packs anteriores ({old.length})</span><em>{showOld?'⌃':'›'}</em></button>
   {showOld&&<section className="ufPkGroup">{old.map(p=><div key={p.id} className="ufPkRow old"><span className="ufPkMain"><b>{p.title}</b><small>{packMeta(p)}{p.payment?' · '+payLabel(p.payment):''}</small></span><span className="ufPkNum">{p.done}<small>/{p.total}</small></span></div>)}</section>}</>}
 </div>;
}
export default function AgendaModule(){
 const {data,currentUser}=useApp();
 const [day,setDay]=useState(today());
 const [view,setView]=useState(()=>currentUser?.role==='aluno'?'week':typeof window!=='undefined'&&window.matchMedia('(max-width: 760px)').matches?'day':'week');
 const [access,setAccess]=useState(null),[snapshot,setSnapshot]=useState({sessions:[],attendance:[],packs:[]}),[payments,setPayments]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[dialog,setDialog]=useState(null),[tab,setTab]=useState('agenda'),[openId,setOpenId]=useState(null),[revision,setRevision]=useState(0),[toast,setToast]=useState(null);
 const ready=useReady(loading);
 const quietRef=useRef(false),toastTimer=useRef(null);
 const week=monday(day),manager=access==='manage';
 const weekDays=Array.from({length:7},(_,i)=>addDays(week,i));
 const todayValue=today();
 const shortDays=['seg.','ter.','qua.','qui.','sex.','sáb.','dom.'];
 const fullDays=['segunda','terça','quarta','quinta','sexta','sábado','domingo'];
 const students=data.students.filter(s=>manager?s.trainerIds?.includes(currentUser.id)&&!s.deletedAt:s.userId===currentUser.id).sort((a,b)=>a.name.localeCompare(b.name,'pt-PT'));
 useEffect(()=>{let active=true;const quiet=quietRef.current;quietRef.current=false;if(!quiet)setLoading(true);setError('');(async()=>{try{const mode=await paymentRpc('student_module_access',{p_module:'agenda'});if(!active)return;setAccess(mode);if(mode==='none')return;const [result,financial]=await Promise.all([agendaRpc('pt_snapshot',{p_week:week}),fetchPayments()]);if(active){setSnapshot(result);setPayments(financial.payments);}}catch(err){if(active&&!quiet)setError(err.message);}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[week,currentUser.id,revision]);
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
 const startHour=Math.max(0,Math.min(7,firstHour));
 const endHour=Math.min(24,Math.max(22,lastHour));
 const hourCount=Math.max(1,endHour-startHour);
 const [hourHeight,setHourHeight]=useState(minHourHeight);
 const hours=Array.from({length:hourCount},(_,i)=>startHour+i);
 // Aluno: a agenda abre no primeiro treino marcado da semana (a partir de hoje, se a semana for a atual).
 const autoWeekRef=useRef(''),calendarRef=useRef(null);
 const wideWeek=manager&&tab==='agenda'&&view==='week';
 // Computador: a grelha estica até ao fundo do ecrã; se o dia não couber, mantém a altura mínima e a página desliza.
 useLayoutEffect(()=>{
  if(!wideWeek||!ready)return;
  const fit=()=>{
   const box=calendarRef.current;if(!box)return;
   if(!window.matchMedia('(min-width: 1000px)').matches){setHourHeight(minHourHeight);return;}
   const top=box.getBoundingClientRect().top+window.scrollY;
   const header=box.querySelector('.ufAgendaWeekHeader')?.offsetHeight||0;
   const free=window.innerHeight-top-header-20;
   setHourHeight(Math.max(minHourHeight,Math.min(90,Math.floor(free/hourCount))));
  };
  fit();
  window.addEventListener('resize',fit);
  return()=>window.removeEventListener('resize',fit);
 },[wideWeek,ready,hourCount,notice,error]);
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
 const packOptions=snapshot.packs.filter(p=>payments.find(pay=>pay.id===p.payment_id)?.status!=='cancelled');
 const eventNames=session=>session.members.map(a=>students.find(st=>st.id===a.student_id)?.name||'Aluno').join(' + ');
 const eventKind=session=>sessionKinds[session.kind]||'Sessão';
 if(access==='none')return <section className="ufPayments"><h1>Agenda</h1><p>Esta funcionalidade ainda não está disponível para esta conta.</p></section>;
 if(!ready) return <PageLoader/>;
 return <section className={'ufPayments ufAgenda'+(wideWeek?' isWide':'')}>
  <div className="ufAgHead2">
   <h1>{tab==='packs'?'Packs':manager?'Agenda':'A minha agenda'}</h1>
   <div className="ufAgIcons">
    {(manager||tab==='packs')&&<button type="button" className={'ufAgIcon'+(tab==='packs'?' on':'')} aria-label={tab==='packs'?'Voltar às sessões':'Packs de sessões'} title={tab==='packs'?'Sessões':'Packs de sessões'} onClick={()=>{setNotice('');setTab(tab==='packs'?'agenda':'packs');}}>{tab==='packs'?<CalendarDays size={21}/>:<Package size={21}/>}</button>}
    {manager&&<button type="button" className="ufAgAdd" disabled={loading} aria-label={tab==='packs'?'Novo pack':'Nova sessão'} title={tab==='packs'?'Novo pack':'Nova sessão'} onClick={()=>setDialog({type:tab==='packs'?'pack':'session'})}><Plus size={24}/></button>}
   </div>
  </div>
  {notice&&<p role="status" className="ufPaymentNotice">{notice}</p>}{error&&<div role="alert" className="ufPaymentError">{error}<button onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></div>}
  {!ready?null:!error&&<>
   {tab==='agenda'?<>
    <div className="ufAgBar">
     <b className="ufAgMonth">{new Date(day+'T12:00:00Z').toLocaleDateString('pt-PT',{month:'long',timeZone:'UTC'}).replace(/^./,c=>c.toUpperCase())}</b>
     {(view==='week'?week!==monday(todayValue):day!==todayValue)&&<button type="button" className="ufAgToday" onClick={()=>setDay(todayValue)}>Hoje</button>}
     <span className="ufAgArrows"><button type="button" aria-label="Anterior" onClick={()=>setDay(addDays(day,view==='week'?-7:-1))}>‹</button><button type="button" aria-label="Seguinte" onClick={()=>setDay(addDays(day,view==='week'?7:1))}>›</button></span>
     <span className="ufAgSeg" role="group" aria-label="Vista da agenda"><button type="button" aria-pressed={view==='week'} onClick={()=>{if(monday(day)===monday(todayValue))setDay(todayValue);setView('week');}}>Semana</button><button type="button" aria-pressed={view==='day'} onClick={()=>setView('day')}>Dia</button></span>
    </div>
    {view==='week'&&manager?<div className="ufAgendaCalendar" ref={calendarRef} aria-label="Agenda semanal">
     <div className="ufAgendaWeekHeader"><span className="ufAgendaWeekCorner" aria-hidden="true"/>{weekDays.map((date,i)=><button type="button" key={date} className={'ufAgendaWeekDay'+(date===day?' isSelected':'')+(date===todayValue?' isToday':'')} aria-label={fullDays[i]+' '+shortDate(date)} onClick={()=>{setDay(date);setView('day');}}><small>{fullDays[i]}</small><strong>{Number(date.slice(8,10))}</strong></button>)}</div>
     <div className="ufAgendaTimeline" style={{'--agenda-hour-height':hourHeight+'px','--agenda-hour-count':hourCount}}>
      <div className="ufAgendaTimeLabels" aria-hidden="true">{hours.map((hour,i)=><span key={hour} style={{top:(i*hourHeight)+'px'}}>{String(hour).padStart(2,'0')}:00</span>)}</div>
      {weekDays.map(date=><div key={date} className={'ufAgendaTimelineDay'+(date===day?' isSelected':'')+(date===todayValue?' isToday':'')} style={{height:(hourCount*hourHeight)+'px'}} role="group" aria-label={shortDate(date)}>
       {hours.map((hour,i)=><span key={hour} className="ufAgendaHourRule" style={{top:(i*hourHeight)+'px'}} aria-hidden="true"/>)}
       {weekEvents.filter(session=>session.sessionDate===date).map(session=>{const top=((session.startMinutes-startHour*60)/60)*hourHeight;const height=Math.max(20,(session.duration/60)*hourHeight);const names=eventNames(session);const time=localDateTime(session.starts_at).slice(11);const shortNames=session.members.map(a=>(students.find(st=>st.id===a.student_id)?.name||'Aluno').split(' ')[0]).join(' + ');const laneWidth=100/session.laneCount;return <button key={session.id} type="button" className={'ufAgendaEvent'+(session.kind==='group'||session.kind==='duo'?' isGroup':'')+(session.kind==='online'?' isOnline':'')+(session.laneCount>1?' isOverlap':'')+(height<34?' isShort':'')} style={{top:top+'px',height:height+'px',left:'calc('+session.laneIndex*laneWidth+'% + 4px)',width:'calc('+laneWidth+'% - 8px)',right:'auto'}} aria-label={time+' · '+names+' · '+eventKind(session)} title={time+' · '+names+' · '+eventKind(session)} onClick={()=>{setDay(date);setView('day');}}><strong><time>{time}</time>{session.laneCount>1?<span className="ufAgendaEventNames">{shortNames}</span>:<> {names}</>}</strong>{height>=38&&session.laneCount===1&&<small>{eventKind(session)}</small>}</button>;})}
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
         <span className="ufAgWho"><b>{manager?eventNames(s).replace(/ \+ /g,' & '):eventKind(s)}</b><small>{manager?eventKind(s):`${s.duration} min`}{s.location?' · '+s.location:''}</small></span>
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
    {manager?<PacksManager snapshot={snapshot} students={students} payments={payments} setDialog={setDialog}/>:<PacksStudent snapshot={snapshot} students={students} payments={payments}/>}
   </>}
  </>}
  {toast&&createPortal(<div className="ufAgendaToastLayer" onClick={()=>setToast(null)}><div className="ufAgendaToast" role="status" aria-live="polite"><span className="ufAgendaToastIcon" aria-hidden="true">✓</span><strong>{toast.split('. ')[0].replace(/\.$/,'')}</strong>{toast.includes('. ')&&<small>{toast.split('. ').slice(1).join('. ')}</small>}</div></div>,document.body)}
  {dialog?.type==='session'&&<SessionForm session={dialog.session} attendance={snapshot.attendance} students={students} packs={packOptions} sessions={snapshot.sessions} date={day} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='delete-session'&&<DeleteSessionDialog session={dialog.session} members={dialog.members} participants={dialog.members.map(a=>students.find(st=>st.id===a.student_id)?.name||'Aluno')} kindLabel={sessionKinds[dialog.session.kind]||'Sessão'} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='attendance'&&<AttendanceForm row={dialog.row} name={students.find(s=>s.id===dialog.row.student_id)?.name||'Presença'} packs={snapshot.packs} duration={snapshot.sessions.find(s=>s.id===dialog.row.session_id)?.duration||60} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='pack'&&<PackForm students={students} packs={snapshot.packs} payments={payments} template={dialog.template} onClose={()=>setDialog(null)} onSaved={saved}/>}
   {dialog?.type==='pack-partner'&&<PackPartnerForm pack={dialog.pack} students={students} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='copy'&&<CopyWeek week={week} count={snapshot.sessions.length} onClose={()=>setDialog(null)} onSaved={saved}/>}
 </section>;
}
function CopyWeek({week,count,onClose,onSaved}){const [target,setTarget]=useState(addDays(week,7));return <FormDialog title="Copiar planeamento semanal" onClose={onClose} button="Copiar semana" onSave={async()=>{const n=await agendaRpc('pt_copy_week',{p_source:week,p_target:monday(target)});onSaved(n?`${n} sessão(ões) copiada(s), sem presenças nem descontos.`:'Nenhuma sessão nova: a semana está vazia, cancelada ou já foi copiada.');}}><p>Origem: {shortDate(week)} — {shortDate(addDays(week,6))} · {count} sessão(ões).</p><label>Uma data da semana de destino<input type="date" required value={target} onChange={e=>setTarget(e.target.value)}/></label>{target&&<p>Destino: {shortDate(monday(target))} — {shortDate(addDays(monday(target),6))}.</p>}<p>Mantém os dias, horários e participantes. Sessões canceladas são excluídas. Sessões no mesmo horário permanecem separadas, e a cópia não duplica uma sessão já copiada.</p></FormDialog>;}
