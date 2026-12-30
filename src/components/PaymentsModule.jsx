import React,{useEffect,useMemo,useRef,useState} from 'react';
import PageLoader,{useReady} from './PageLoader';
import {createPortal} from 'react-dom';
import {Check,Mail,MoreHorizontal,Plus,Search,X} from 'lucide-react';
import {useApp} from '../contexts/AppContext';
import {cents,fetchPayments,fetchPaymentDuos,fetchCompletedPackSessions,money,paymentKinds,paymentMethods,paymentRpc,paymentState,stateLabels,today,ensureMonthlyPayments} from '../lib/payments';
import '../styles/payments.css';
import '../styles/payments-c.css';
import {agendaRpc,monday} from '../lib/agenda';
import {PackForm,PackPartnerForm,PacksManager,packGroups} from './Packs';
import InvoiceDialog from './InvoiceDialog';
import {invoiceEnabledStudents,loadInvoices} from '../lib/invoices';

const monthLabel=month=>new Date(month+'-01T12:00:00').toLocaleDateString('pt-PT',{month:'long',year:'numeric'});
const dateLabel=value=>value?value.split('-').reverse().join('/'):'—';
function MonthInput({value,onChange}){return <input aria-label="Mês" type="month" required value={value} onChange={e=>onChange(e.target.value)}/>;}

function PaymentDialog({title,onClose,children}){
 const ref=useRef(null);
 useEffect(()=>{const dialog=ref.current;dialog.showModal();return()=>dialog.close();},[]);
 return createPortal(<dialog ref={ref} className="ufPaymentDialog" onCancel={e=>{e.preventDefault();onClose();}} aria-labelledby="payment-dialog-title">
  <header><h2 id="payment-dialog-title">{title}</h2><button type="button" aria-label="Fechar" onClick={onClose}>×</button></header>{children}
 </dialog>,document.body);
}

function PaymentForm({row,students,month,onClose,onSaved,markPaid=false}){
 const [form,setForm]=useState(()=>row?{...row,amount:String(row.amount_cents/100),...(markPaid&&row.status!=='paid'?{status:'paid',paid_on:today(),method:row.method||'mbway'}:{})}:{request_id:crypto.randomUUID(),student_id:students[0]?.id||'',kind:'monthly',amount:'',period:month+'-01',due_on:today(),status:'pending',paid_on:today(),method:'mbway',receipt_reference:'',description:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const set=(name,value)=>setForm(previous=>({...previous,[name]:value}));
 async function save(event,cancel=false){
  event?.preventDefault();if(busy)return;
  setBusy(true);setError('');
  try{
   await paymentRpc('payment_save',{p_data:{...form,amount_cents:cents(form.amount),status:cancel?'cancelled':form.status}});
   const who=students.find(st=>st.id===form.student_id)?.name||'aluno';
   onSaved(cancel?'Registo anulado.':form.status==='paid'?`Pagamento de ${who} registado como pago.`:row?'Alterações guardadas. O pagamento continua por receber.':'Pagamento guardado (por receber).');
  }catch(err){setError(err.message);}finally{setBusy(false);}
 }
 return <PaymentDialog title={markPaid?`Confirmar pagamento · ${students.find(st=>st.id===form.student_id)?.name||''}`:row?'Editar pagamento':'Novo pagamento'} onClose={()=>!busy&&onClose()}><form onSubmit={save}>
  <div className="ufPaymentFields">
   <label>Aluno<select required disabled={!!row} value={form.student_id} onChange={e=>set('student_id',e.target.value)}>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
   <label>Tipo<select value={form.kind} onChange={e=>set('kind',e.target.value)}>{Object.entries(paymentKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label>Valor (€)<input required inputMode="decimal" value={form.amount} onChange={e=>set('amount',e.target.value)}/></label>
   <label>Mês a que se refere<MonthInput value={form.period.slice(0,7)} onChange={value=>set('period',value+'-01')}/></label>
   <label>Data limite<input type="date" required value={form.due_on} onChange={e=>set('due_on',e.target.value)}/></label>
   <label className="ufPaymentCheck"><input type="checkbox" checked={form.status==='paid'} onChange={e=>setForm(previous=>({...previous,status:e.target.checked?'paid':'pending',paid_on:previous.paid_on||today(),method:previous.method||'mbway'}))}/> Recebimento confirmado</label>
   {form.status==='paid'&&<><label>Método<select required value={form.method||'mbway'} onChange={e=>set('method',e.target.value)}>{Object.entries(paymentMethods).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label>Pago em<input type="date" required max={today()} value={form.paid_on||today()} onChange={e=>set('paid_on',e.target.value)}/></label></>}
   <label>Descrição (opcional)<input maxLength={500} value={form.description} onChange={e=>set('description',e.target.value)}/></label>
   <label>Referência do recibo (opcional)<input maxLength={200} value={form.receipt_reference} onChange={e=>set('receipt_reference',e.target.value)}/></label>
  </div>
  {error&&<p role="alert" className="ufPaymentError">{error}</p>}
  <footer>{row&&<button type="button" disabled={busy} onClick={()=>{if(window.confirm('Anular este registo? Ficará no histórico e deixará de contar nos totais.'))save(null,true);}}>Anular</button>}<button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary" disabled={busy||!form.student_id}>{busy?'A guardar…':markPaid&&form.status==='paid'?'Confirmar pagamento':'Guardar'}</button></footer>
 </form></PaymentDialog>;
}

const monthShort=iso=>{if(!iso)return '';const [y,m]=iso.slice(0,7).split('-').map(Number);return new Date(y,m-1,1).toLocaleDateString('pt-PT',{month:'short',year:'numeric'}).replace('.','');};

// Suspensão da mensalidade (ex.: férias): anula os pendentes desses meses e retoma sozinha a seguir.
function BillingSuspension({existing,student,partner,partnerBilled,onSaved}){
 const [open,setOpen]=useState(false),[from,setFrom]=useState(today().slice(0,7)),[until,setUntil]=useState(today().slice(0,7)),[reason,setReason]=useState('Férias'),[both,setBoth]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{setOpen(false);setError('');setFrom(today().slice(0,7));setUntil(today().slice(0,7));setReason('Férias');setBoth(true);},[student?.id]);
 if(!existing)return null;
 const paused=!!existing.paused_from;
 async function suspend(){if(busy)return;if(until<from){setError('O último mês não pode ser anterior ao primeiro.');return;}setBusy(true);setError('');try{
  const ids=[student.id,...(both&&partner&&partnerBilled?[partner.id]:[])];let total=0;
  for(const id of ids)total+=Number(await paymentRpc('payment_suspend_billing',{p_student:id,p_from:from+'-01',p_until:until+'-01',p_reason:reason}))||0;
  const who=ids.length>1?`${student.name.split(' ')[0]} e ${partner.name.split(' ')[0]}`:student.name;
  onSaved(`Mensalidade de ${who} suspensa de ${monthShort(from)} a ${monthShort(until)}.${total?` ${total} pagamento${total>1?'s':''} pendente${total>1?'s':''} anulado${total>1?'s':''}.`:''} Retoma automaticamente a seguir.`);
 }catch(err){setError(err.message);}finally{setBusy(false);}}
 async function resume(){if(busy)return;setBusy(true);setError('');try{await paymentRpc('payment_resume_billing',{p_student:student.id});onSaved(`Suspensão de ${student.name} terminada. As mensalidades voltam a ser geradas a partir do próximo mês.`);}catch(err){setError(err.message);}finally{setBusy(false);}}
 return <div className="ufBillingPause">
  <strong>Suspensão</strong>
  {paused?<><p>Suspensa de <b>{monthShort(existing.paused_from)}</b> a <b>{monthShort(existing.paused_until)}</b>{existing.pause_reason?` · ${existing.pause_reason}`:''}. Retoma sozinha no mês seguinte.</p><button type="button" disabled={busy} onClick={resume}>{busy?'A guardar…':'Terminar suspensão já'}</button></>
  :!open?<><p>Para férias ou pausas: os meses escolhidos não têm mensalidade e a cobrança retoma sozinha.</p><button type="button" onClick={()=>setOpen(true)}>Suspender meses…</button></>
  :<><div className="ufBillingPauseFields"><label>De<MonthInput value={from} onChange={setFrom}/></label><label>Até<MonthInput value={until} onChange={setUntil}/></label></div>
   <label>Motivo<input value={reason} maxLength={80} onChange={e=>setReason(e.target.value)} placeholder="Ex.: Férias"/></label>
   {partner&&partnerBilled&&<label className="ufPaymentCheck"><input type="checkbox" checked={both} onChange={e=>setBoth(e.target.checked)}/> Suspender também {partner.name} (duo)</label>}
   <p>As mensalidades pendentes destes meses ficam anuladas com o motivo indicado.</p>
   <div className="ufBillingPauseActions"><button type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</button><button type="button" className="primary" disabled={busy} onClick={suspend}>{busy?'A suspender…':'Suspender'}</button></div></>}
  {error&&<p role="alert" className="ufPaymentError">{error}</p>}
 </div>;
}

function BillingForm({students,billing,duos=[],onClose,onSaved}){
 const [studentId,setStudentId]=useState(students[0]?.id||'');
 const [form,setForm]=useState({amount:'',day:'1',starts:today().slice(0,7),enabled:true});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{const existing=billing.find(b=>b.student_id===studentId);setForm(existing?{amount:String(existing.amount_cents/100),day:String(existing.due_day),starts:existing.starts_on.slice(0,7),enabled:existing.enabled}:{amount:'',day:'1',starts:today().slice(0,7),enabled:true});setError('');},[studentId,billing]);
 const set=(name,value)=>setForm(previous=>({...previous,[name]:value}));
 async function save(e){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await paymentRpc('payment_save_billing',{p_student:studentId,p_amount:cents(form.amount),p_day:Number(form.day),p_starts:form.starts+'-01',p_enabled:form.enabled});onSaved('Mensalidade definida. Os pagamentos anteriores mantêm o valor original.');}catch(err){setError(err.message);}finally{setBusy(false);}}
 return <PaymentDialog title="Definir mensalidades" onClose={()=>!busy&&onClose()}><form onSubmit={save}><div className="ufPaymentFields">
 <label>Aluno<select value={studentId} onChange={e=>setStudentId(e.target.value)}>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>Mensalidade (€)<input required inputMode="decimal" value={form.amount} onChange={e=>set('amount',e.target.value)}/></label>
 <label>Dia limite<input required type="number" min="1" max="31" value={form.day} onChange={e=>set('day',e.target.value)}/></label>
 <label>Primeiro mês<MonthInput value={form.starts} onChange={value=>set('starts',value)}/></label>
 <label className="ufPaymentCheck"><input type="checkbox" checked={form.enabled} onChange={e=>set('enabled',e.target.checked)}/> Gerar mensalidades para este aluno</label>
 <p>Nos meses mais curtos, é usado o último dia. Esta definição só se aplica a novos registos.</p>
 {(()=>{const existing=billing.find(b=>b.student_id===studentId);const student=students.find(x=>x.id===studentId);const duo=duos.find(d=>d.active&&(d.member_a_id===studentId||d.member_b_id===studentId));const partnerId=duo?(duo.member_a_id===studentId?duo.member_b_id:duo.member_a_id):null;const partner=students.find(x=>x.id===partnerId);return <BillingSuspension existing={existing} student={student} partner={partner} partnerBilled={!!billing.find(b=>b.student_id===partnerId)} onSaved={onSaved}/>;})()}
 </div>
 {error&&<p role="alert" className="ufPaymentError">{error}</p>}<footer><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary" disabled={busy||!studentId}>{busy?'A guardar…':'Guardar'}</button></footer></form></PaymentDialog>;
}


function PaymentDuoManager({duos,students,onClose,onSaved}){
 const [editingId,setEditingId]=useState('');
 const [form,setForm]=useState({student_a:students[0]?.id||'',student_b:students[1]?.id||'',payment_mode:'shared',active:true});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  const item=duos.find(d=>d.id===editingId);
  setForm(item?{student_a:item.member_a_id,student_b:item.member_b_id,payment_mode:item.payment_mode,active:item.active}:{student_a:students[0]?.id||'',student_b:students[1]?.id||'',payment_mode:'shared',active:true});
  setError('');
 },[editingId,duos,students]);
 const set=(name,value)=>setForm(previous=>({...previous,[name]:value}));
 const available=students.filter(s=>s.id===form.student_a||s.id===form.student_b||!duos.some(d=>d.active&&d.id!==editingId&&(d.member_a_id===s.id||d.member_b_id===s.id)));
 async function save(e){
  e.preventDefault();if(busy)return;
  setBusy(true);setError('');
  try{
   await paymentRpc('payment_save_duo',{p_id:editingId||null,p_student_a:form.student_a,p_student_b:form.student_b,p_mode:form.payment_mode,p_active:form.active});
   onSaved(editingId?'Duo de pagamento atualizado.':'Duo de pagamento criado.');
  }catch(err){setError(err.message);}finally{setBusy(false);}
 }
 const studentName=id=>students.find(s=>s.id===id)?.name||'Aluno';
 const ordered=[...duos].sort((a,b)=>Number(b.active)-Number(a.active)||b.created_at.localeCompare(a.created_at));
 return <PaymentDialog title="Duos de pagamento" onClose={()=>!busy&&onClose()}>
  <p>Associa os alunos apenas para gerir pagamentos. Os valores e o histórico continuam separados por aluno.</p>
  <form onSubmit={save}>
   <div className="ufPaymentFields ufPaymentDuoFields">
    <label>Primeiro aluno<select required value={form.student_a} onChange={e=>set('student_a',e.target.value)}><option value="">Selecionar aluno</option>{available.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Segundo aluno<select required value={form.student_b} onChange={e=>set('student_b',e.target.value)}><option value="">Selecionar aluno</option>{available.filter(s=>s.id!==form.student_a).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
    <label>Como pagam?<select value={form.payment_mode} onChange={e=>set('payment_mode',e.target.value)}><option value="shared">Em conjunto · um registo confirma os dois</option><option value="individual">Separadamente · confirmar cada aluno</option></select></label>
    <label className="ufPaymentCheck"><input type="checkbox" checked={form.active} onChange={e=>set('active',e.target.checked)}/> Duo ativo</label>
   </div>
   {error&&<p role="alert" className="ufPaymentError">{error}</p>}
   <footer>{editingId&&<button type="button" disabled={busy} onClick={()=>setEditingId('')}>Novo duo</button>}<button type="button" disabled={busy} onClick={onClose}>Fechar</button><button className="primary" disabled={busy||!form.student_a||!form.student_b||form.student_a===form.student_b}>{busy?'A guardar…':'Guardar duo'}</button></footer>
  </form>
  <div className="ufPaymentDuoList"><h3>Duos configurados</h3>{ordered.length?ordered.map(d=><article key={d.id}><div><strong>{studentName(d.member_a_id)} + {studentName(d.member_b_id)}</strong><small>{d.payment_mode==='shared'?'Pagamento em conjunto':'Pagamentos individuais'} · {d.active?'Ativo':'Inativo'}</small></div><button type="button" onClick={()=>setEditingId(d.id)}>Editar</button></article>):<p>Ainda não configuraste duos de pagamento.</p>}</div>
 </PaymentDialog>;
}

function SharedPaymentForm({duo,members,settlement,students,month,onClose,onSaved}){
 const existing=!!settlement;
 const [form,setForm]=useState(()=>({request_id:crypto.randomUUID(),paid_on:members[0]?.paid_on||today(),method:members[0]?.method||'mbway',receipt_reference:members[0]?.receipt_reference||''}));
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const names=members.map(row=>students.find(s=>s.id===row.student_id)?.name||'Aluno');
 const total=members.reduce((sum,row)=>sum+row.amount_cents,0);
 const set=(name,value)=>setForm(previous=>({...previous,[name]:value}));
 async function save(e){
  e.preventDefault();if(busy)return;
  setBusy(true);setError('');
  try{
   await paymentRpc('payment_save_duo_settlement',{p_id:settlement?.id||null,p_request_id:form.request_id,p_duo_id:duo.id,p_period:month+'-01',p_paid_on:form.paid_on,p_method:form.method,p_receipt_reference:form.receipt_reference});
   onSaved(existing?'Pagamento conjunto atualizado.':'Pagamento conjunto registado nos dois alunos.');
  }catch(err){setError(err.message);}finally{setBusy(false);}
 }
 return <PaymentDialog title={existing?'Editar pagamento conjunto':'Registar pagamento conjunto'} onClose={()=>!busy&&onClose()}>
  <p>{names.join(' + ')} · mensalidade de {monthLabel(month)}</p>
  <div className="ufPaymentDuoAmounts">{members.map((row,i)=><div key={row.id}><span>{names[i]}</span><strong>{money(row.amount_cents)}</strong></div>)}<div className="total"><span>Total recebido</span><strong>{money(total)}</strong></div></div>
  <form onSubmit={save}><div className="ufPaymentFields">
   <label>Método<select required value={form.method} onChange={e=>set('method',e.target.value)}>{Object.entries(paymentMethods).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label>Pago em<input type="date" required max={today()} value={form.paid_on} onChange={e=>set('paid_on',e.target.value)}/></label>
   <label>Referência do recibo (opcional)<input maxLength={200} value={form.receipt_reference} onChange={e=>set('receipt_reference',e.target.value)}/></label>
  </div>
  {error&&<p role="alert" className="ufPaymentError">{error}</p>}
  <footer><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary" disabled={busy||members.length!==2}>{busy?'A guardar…':existing?'Guardar alterações':'Confirmar pagamento conjunto'}</button></footer>
  </form>
 </PaymentDialog>;
}


function normalizeWhatsAppPhone(phone){
 let digits=String(phone||'').replace(/\D/g,'');
 if(digits.startsWith('00'))digits=digits.slice(2);
 if(digits.length===9)digits='351'+digits;
 return digits;
}
const sessionDateTime=value=>new Intl.DateTimeFormat('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Lisbon'}).format(new Date(value));

function PaymentRequestDialog({item,students,onClose}){
 const isDuo=item.type==='duo';
 const rows=useMemo(()=>isDuo?item.members:[item.row],[item,isDuo]);
 const people=useMemo(()=>rows.map(row=>students.find(student=>student.id===row.student_id)).filter(Boolean),[rows,students]);
 const names=useMemo(()=>new Map(students.map(student=>[student.id,student.name])),[students]);
 const [recipientId,setRecipientId]=useState(()=>people[0]?.id||'');
 const row=rows[0];
 const packPayment=!isDuo&&row.kind==='package'?row:null;
 const [packHistory,setPackHistory]=useState(null),[historyError,setHistoryError]=useState(''),[attempt,setAttempt]=useState(0),[draft,setDraft]=useState('');
 useEffect(()=>{
  if(!packPayment)return;
  let active=true;
  setPackHistory(null);setHistoryError('');
  fetchCompletedPackSessions(packPayment.student_id,packPayment.id).then(value=>{if(active)setPackHistory(value);}).catch(error=>{if(active)setHistoryError(error.message||'Não foi possível carregar as sessões do pack.');});
  return()=>{active=false;};
 },[packPayment?.id,packPayment?.student_id,attempt]);
 const recipient=people.find(person=>person.id===recipientId)||people[0];
 const recipientName=recipient?.name||names.get(row?.student_id)||'aluno';
 useEffect(()=>{
  if(packPayment&&!packHistory&&!historyError)return;
  const firstName=recipientName.split(/\s+/)[0]||'Olá';
  let message='';
  if(packPayment){
   const sessions=packHistory?.sessions||[];
   const sessionLines=sessions.map(session=>'• '+sessionDateTime(session.starts_at)).join('\n');
   const packName=packHistory?.pack?.title||packPayment.description;
   message='Olá '+firstName+'!\n\n'+
    'Segue o resumo das sessões concluídas do teu pack'+(packName?' ('+packName+')':'')+':\n'+
    sessions.length+' '+(sessions.length===1?'sessão realizada':'sessões realizadas')+'.'+
    (sessionLines?'\n'+sessionLines:'\nAinda não há sessões concluídas associadas a um pack na app.')+'\n\n'+
    'Para continuares os treinos, peço que regularizes o próximo pack no valor de '+money(packPayment.amount_cents)+'. Obrigado!';
  }else if(isDuo){
   const partner=people.find(person=>person.id!==recipient?.id);
   const breakdown=rows.map(member=>(names.get(member.student_id)||'Aluno')+': '+money(member.amount_cents)).join('\n');
   const total=rows.reduce((sum,member)=>sum+member.amount_cents,0);
   message='Olá '+firstName+'!\n\n'+
    'A mensalidade de '+monthLabel(row.period.slice(0,7))+' do teu treino com '+(partner?.name||'o teu parceiro')+' está por regularizar.\n'+
    breakdown+'\nTotal: '+money(total)+'.\n\n'+
    'Podes regularizar quando tiveres oportunidade? Obrigado!';
  }else{
   message='Olá '+firstName+'!\n\n'+
    'A mensalidade de '+monthLabel(row.period.slice(0,7))+' no valor de '+money(row.amount_cents)+' ainda está por regularizar.\n\n'+
    'Podes fazer o pagamento quando tiveres oportunidade? Obrigado!';
  }
  setDraft(message);
 },[packPayment,packHistory,historyError,isDuo,rows,people,recipient?.id,recipientName,names,row]);
 const loadingHistory=!!packPayment&&!packHistory&&!historyError;
 const phone=normalizeWhatsAppPhone(recipient?.phone);
 const href='https://wa.me/'+phone+'?text='+encodeURIComponent(draft);
 return <PaymentDialog title="Pedido de pagamento" onClose={onClose}>
  <p>Revê e ajusta a mensagem antes de abrir o WhatsApp. A app não envia a mensagem automaticamente.</p>
  {isDuo&&<label className="ufPaymentRequestRecipient">Enviar para WhatsApp<select value={recipient?.id||''} onChange={event=>setRecipientId(event.target.value)}>{people.map(person=><option key={person.id} value={person.id}>{person.name}{person.phone?'':' · sem número registado'}</option>)}</select></label>}
  {loadingHistory?<p role="status">A carregar as sessões concluídas do pack…</p>:null}
  {historyError&&<div role="alert" className="ufPaymentError">Não consegui obter o histórico das sessões. {historyError}<button type="button" onClick={()=>setAttempt(value=>value+1)}>Tentar novamente</button></div>}
  {!phone&&<p className="ufPaymentRequestNote">Este aluno não tem número de WhatsApp registado. O WhatsApp abrirá sem destinatário para escolheres o contacto.</p>}
  <label className="ufPaymentMessagePreview">Mensagem para WhatsApp<textarea value={draft} onChange={event=>setDraft(event.target.value)} rows={10}/></label>
  <footer><button type="button" onClick={onClose}>Cancelar</button><a className="primary" href={href} target="_blank" rel="noreferrer" aria-disabled={loadingHistory||!!historyError||!draft} onClick={event=>{if(loadingHistory||historyError||!draft)event.preventDefault();}}>Abrir WhatsApp</a></footer>
 </PaymentDialog>;
}

function PaymentList({rows,duos,settlements,students,manager,filter,search,month,onEdit,onJoint,onRequest,invoiceEnabled=new Set(),invoices=new Map(),onInvoice=()=>{},compact=false}){
 const matchesFilter=state=>filter==='all'||state===filter||(filter==='open'&&(state==='pending'||state==='overdue'));
 const invoiceButton=row=>manager&&row.status==='paid'&&invoiceEnabled.has(row.student_id)?<button type="button" className={'invButton'+(invoices.has(row.id)?' sent':'')} onClick={()=>onInvoice(row)}>{invoices.has(row.id)?'Fatura enviada':'Fatura'}</button>:null;
 const names=new Map(students.map(s=>[s.id,s.name]));
 const activeDuoByStudent=new Map();
 [...duos].filter(d=>d.active).forEach(d=>{activeDuoByStudent.set(d.member_a_id,d);activeDuoByStudent.set(d.member_b_id,d);});
 const settledByPayment=new Map();
 settlements.forEach(s=>{settledByPayment.set(s.payment_a_id,s);settledByPayment.set(s.payment_b_id,s);});
 const orderedRows=[...rows].sort((a,b)=>a.due_on.localeCompare(b.due_on)||a.id.localeCompare(b.id));
 const consumed=new Set(),items=[];
 for(const row of orderedRows){
  if(consumed.has(row.id))continue;
  const settlement=settledByPayment.get(row.id);
  let duo=null,partner=null;
  if(settlement){
   duo=duos.find(d=>d.id===settlement.duo_id)||null;
   const partnerId=settlement.payment_a_id===row.id?settlement.payment_b_id:settlement.payment_a_id;
   partner=rows.find(r=>r.id===partnerId)||null;
  }else if(row.kind==='monthly'){
   duo=activeDuoByStudent.get(row.student_id)||null;
   if(duo?.payment_mode==='shared'){
    const partnerId=duo.member_a_id===row.student_id?duo.member_b_id:duo.member_a_id;
    partner=rows.find(r=>r.student_id===partnerId&&r.kind==='monthly'&&r.period===row.period&&r.status==='pending')||null;
    if(row.status!=='pending')partner=null;
   }
  }
  const shared=!!(duo&&partner&&partner.id!==row.id&&((settlement&&settledByPayment.get(partner.id)?.id===settlement.id)||(duo.payment_mode==='shared'&&row.status==='pending'&&partner.status==='pending')));
  if(shared){
   consumed.add(row.id);consumed.add(partner.id);
   const state=settlement?'paid':(paymentState(row)==='overdue'||paymentState(partner)==='overdue'?'overdue':'pending');
   const members=[row,partner].sort((a,b)=>(names.get(a.student_id)||'').localeCompare(names.get(b.student_id)||'','pt-PT'));
   const text=(names.get(members[0].student_id)||'')+' '+(members[0].description||'')+' '+(names.get(members[1].student_id)||'')+' '+(members[1].description||'');
   if(matchesFilter(state)&&text.toLocaleLowerCase('pt-PT').includes(search.toLocaleLowerCase('pt-PT'))){
    items.push({type:'duo',duo,members,state,settlement:settlement||null,due_on:members.map(m=>m.due_on).sort()[0],id:row.id});
   }
   continue;
  }
  const state=paymentState(row);
  const text=(names.get(row.student_id)||'')+' '+(row.description||'');
  if(matchesFilter(state)&&text.toLocaleLowerCase('pt-PT').includes(search.toLocaleLowerCase('pt-PT'))){
   items.push({type:'single',row,state,due_on:row.due_on,id:row.id,locked:!!settlement});
  }
 }
 items.sort((a,b)=>a.due_on.localeCompare(b.due_on)||a.id.localeCompare(b.id));
 if(compact){
  if(!items.length)return <p className="ufPayEmpty">{filter==='paid'?'Ainda não há pagamentos registados neste mês.':filter==='open'?'Tudo recebido neste mês.':'Sem registos.'}</p>;
  const first=id=>(names.get(id)||'Aluno').trim().split(/\s+/)[0];
  const initials=id=>(names.get(id)||'Aluno').trim().split(/\s+/).filter(Boolean).map(w=>w[0]).slice(0,2).join('').toUpperCase();
  const dueText=(state,row)=>state==='paid'?'Pago '+dateLabel(row.paid_on).slice(0,5)+(row.method?' · '+paymentMethods[row.method]:''):state==='cancelled'?'Anulado':(state==='overdue'?'Venceu ':'Vence ')+dateLabel(row.due_on).slice(0,5);
  return <div className="ufPayList">{items.map(item=>{
   if(item.type==='duo'){
    const [a,b]=item.members;const total=item.members.reduce((sum,m)=>sum+m.amount_cents,0);
    const canRequest=!item.settlement&&item.members.every(m=>m.status==='pending');
    const sub=item.settlement?'Duo · pago em conjunto':'Duo · '+item.members.map(m=>money(m.amount_cents).replace(',00','')).join(' + ');
    return <article key={'duo-'+item.id} className={'ufPayRow '+item.state}>
     <button type="button" className="ufPayMain" onClick={()=>onJoint(item)}><span className="ufPayAv split" aria-hidden="true"><i>{first(a.student_id)[0]}</i><i>{first(b.student_id)[0]}</i></span><span className="ufPayText"><b>{first(a.student_id)} &amp; {first(b.student_id)}</b><small>{sub}</small></span><strong>{money(total).replace(',00','')}</strong></button>
     {item.state!=='paid'&&<div className="ufPayBtns">{canRequest?<button type="button" className="ufPayIcon" aria-label="Enviar pedido de pagamento" onClick={()=>onRequest(item)}><Mail size={17}/></button>:<span className="ufPayIcon ghost"/>}<button type="button" className="ufPayIcon yes" aria-label="Registar pagamento conjunto" onClick={()=>onJoint(item)}><Check size={18}/></button></div>}
    </article>;
   }
   const row=item.row;
   const canRequest=row.status==='pending'&&(row.kind==='monthly'||row.kind==='package')&&!item.locked;
   const inv=invoiceButton(row);
   return <article key={row.id} className={'ufPayRow '+item.state}>
    <button type="button" className="ufPayMain" onClick={()=>!item.locked&&row.status!=='cancelled'&&onEdit(row)}><span className="ufPayAv" aria-hidden="true">{initials(row.student_id)}</span><span className="ufPayText"><b>{names.get(row.student_id)||'Aluno'}</b><small>{(row.kind!=='monthly'?paymentKinds[row.kind]+' · ':'')+dueText(item.state,row)}</small></span><strong>{money(row.amount_cents).replace(',00','')}</strong></button>
    {item.state==='paid'||item.state==='cancelled'?(inv&&<div className="ufPayBtns">{inv}</div>)
     :!item.locked&&<div className="ufPayBtns">{canRequest?<button type="button" className="ufPayIcon" aria-label="Enviar pedido de pagamento" onClick={()=>onRequest(item)}><Mail size={17}/></button>:<span className="ufPayIcon ghost"/>}<button type="button" className="ufPayIcon yes" aria-label="Registar pagamento" onClick={()=>onEdit(row,{markPaid:true})}><Check size={18}/></button></div>}
   </article>;
  })}</div>;
 }
 if(!items.length)return <div className="ufPaymentList"><p className="ufPaymentEmpty">Não existem pagamentos para esta seleção.{manager&&' Define uma mensalidade ou adiciona um pagamento.'}</p></div>;
 return <div className="ufPaymentList">{items.map(item=>{
  if(item.type==='duo'){
   const namesInDuo=item.members.map(m=>names.get(m.student_id)||'Aluno');
   const total=item.members.reduce((sum,m)=>sum+m.amount_cents,0);
   return <article className="ufPaymentDuoCard" key={'duo-'+item.id}>
    <span className="ufPaymentTrainingType duo">PT Duo</span>
    <div className="ufPaymentCardContent">
     <div className="ufPaymentRow"><div><h3>{namesInDuo.join(' + ')}</h3><p>{paymentKinds.monthly} · {monthLabel(month)}</p></div><strong>{money(total)}</strong></div>
     <div className="ufPaymentDuoAmounts">{item.members.map((m,i)=><div key={m.id}><span>{namesInDuo[i]}</span><strong>{money(m.amount_cents)}</strong>{item.settlement&&invoiceButton(m)}</div>)}</div>
     <div className="ufPaymentRow"><span className={'ufPaymentBadge '+item.state}>{item.settlement?'Pago em conjunto':stateLabels[item.state]}</span>{manager&&<div className="ufPaymentActionStack">{!item.settlement&&item.members.every(member=>member.status==='pending')&&<button type="button" className="ufPaymentRequestButton" onClick={()=>onRequest(item)}>Enviar pedido de pagamento</button>}<button onClick={()=>onJoint(item)}>{item.settlement?'Editar pagamento conjunto':'Registar pagamento conjunto'}</button></div>}</div>
    </div>
   </article>;
  }
  const row=item.row;
  const isDuo=item.locked||activeDuoByStudent.has(row.student_id);
  return <article key={row.id}>
   <span className={'ufPaymentTrainingType '+(isDuo?'duo':'individual')}>{isDuo?'PT Duo':'Personal Training'}</span>
   <div className="ufPaymentCardContent">
    <div className="ufPaymentRow"><div><h3>{manager?(names.get(row.student_id)||'Aluno'):paymentKinds[row.kind]}</h3><p>{manager&&paymentKinds[row.kind]+' · '}{monthLabel(row.period.slice(0,7))}</p>{row.description&&<p>{row.description}</p>}<small>{row.status==='paid'?'Pago em '+dateLabel(row.paid_on)+' · '+paymentMethods[row.method]:'Data limite: '+dateLabel(row.due_on)}</small>{row.receipt_reference&&<small>Recibo: {row.receipt_reference}</small>}</div><strong>{money(row.amount_cents)}</strong></div>
    <div className="ufPaymentRow"><span className={'ufPaymentBadge '+item.state}>{stateLabels[item.state]}</span>{manager&&row.status!=='cancelled'&&!item.locked&&<div className="ufPaymentActionStack">{row.status==='pending'&&(row.kind==='monthly'||row.kind==='package')&&<button type="button" className="ufPaymentRequestButton" onClick={()=>onRequest(item)}>Enviar pedido de pagamento</button>}{invoiceButton(row)}<button onClick={()=>onEdit(row)}>{row.status==='paid'?'Editar':'Registar pagamento'}</button></div>}</div>
   </div>
  </article>;
 })}</div>;
}

const shortDay=value=>value?new Date(value+'T12:00:00').toLocaleDateString('pt-PT',{day:'numeric',month:'short'}).replace('.',''):'';
const monthName=period=>new Date(period.slice(0,7)+'-01T12:00:00').toLocaleDateString('pt-PT',{month:'long'});
const capital=text=>text.charAt(0).toUpperCase()+text.slice(1);
function StudentPayments({payments}){
 const [open,setOpen]=useState(false);
 const now=today().slice(0,7);
 const live=payments.filter(p=>p.status!=='cancelled');
 const current=live.filter(p=>p.period.slice(0,7)===now);
 const late=live.filter(p=>p.period.slice(0,7)<now&&p.status==='pending').sort((a,b)=>a.period.localeCompare(b.period));
 const past=live.filter(p=>p.period.slice(0,7)<now&&p.status==='paid').sort((a,b)=>b.period.localeCompare(a.period)||String(b.paid_on).localeCompare(String(a.paid_on)));
 const next=live.filter(p=>p.period.slice(0,7)>now&&p.status==='pending').sort((a,b)=>a.period.localeCompare(b.period))[0];
 const kind=p=>p.kind==='other'?'Pagamento':(paymentKinds[p.kind]||'Pagamento');
 const pendingNow=current.filter(p=>p.status==='pending');
 const overdueNow=pendingNow.some(p=>paymentState(p)==='overdue');
 // Sem pagamento este mês: o estado vem dos meses anteriores (em atraso ou tudo regularizado).
 const tone=!current.length?(late.length?'bad':'ok'):pendingNow.length?(overdueNow?'bad':'due'):'ok';
 const title=!current.length?(late.length?'Em atraso':'Tudo regularizado'):pendingNow.length?(overdueNow?'Em atraso':'Por pagar'):'Pago';
 return <div className="ufMyPayBody">
  <section className={'ufMyPayCard '+tone}>
   <small>{monthName(now+'-01').toUpperCase()}</small>
   <b>{title}{tone==='ok'&&<Check size={24}/>}</b>
   {!current.length?<p>{late.length?'Tens pagamentos anteriores por regularizar.':'Não tens pagamentos pendentes.'}</p>:current.map(p=><p key={p.id}>{kind(p)} · {money(p.amount_cents)} · {p.status==='paid'?'pago a '+shortDay(p.paid_on):(paymentState(p)==='overdue'?'venceu a ':'até ')+shortDay(p.due_on)}</p>)}
  </section>
  {late.map(p=><div className="ufMyPayRow late" key={p.id}><span><b>{capital(monthName(p.period))} em atraso</b><small>{kind(p)} · {money(p.amount_cents)}</small></span><em>Por pagar</em></div>)}
  {next&&<div className="ufMyPayRow"><span><b>Próximo pagamento</b><small>{kind(next)} de {monthName(next.period)} · {money(next.amount_cents)}</small></span><em className="soft">{shortDay(next.due_on)}</em></div>}
  {past.length>0&&<div className={'ufMyPayPast'+(open?' open':'')}>
   <button type="button" onClick={()=>setOpen(v=>!v)} aria-expanded={open}><b>Pagamentos anteriores</b><span>›</span></button>
   {open&&<div>{past.map(p=><div className="ufMyPayRow flat" key={p.id}><span><b>{kind(p)} {monthName(p.period)}</b><small>Pago a {shortDay(p.paid_on)}{p.method?' · '+paymentMethods[p.method]:''}</small></span><em className="ok"><Check size={14}/>Pago</em></div>)}</div>}
  </div>}
  <p className="ufMyPayHelp">Dúvidas? Fala com o teu professor.</p>
 </div>;
}

// Os packs vêm da agenda (é lá que as presenças os gastam). Se falhar, os pagamentos abrem na mesma.
const fetchPacks=()=>agendaRpc('pt_snapshot',{p_week:monday(today())}).then(result=>({packs:result?.packs||[],packsError:''}),err=>({packs:[],packsError:err.message||'Tenta novamente.'}));
export default function PaymentsModule(){
 const {data,currentUser}=useApp();
 const [access,setAccess]=useState(null),[records,setRecords]=useState({payments:[],billing:[],duos:[],settlements:[],packs:[],packsError:''}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const ready=useReady(loading);
 const [month,setMonth]=useState(today().slice(0,7)),[filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[dialog,setDialog]=useState(null),[busy,setBusy]=useState(false);
 const [tab,setTab]=useState(()=>new URLSearchParams(window.location.search).get('ver')==='packs'?'packs':'open'),[menuOpen,setMenuOpen]=useState(false),[searchOpen,setSearchOpen]=useState(false);
 const manager=access==='manage';
 const [invoiceEnabled,setInvoiceEnabled]=useState(new Set()),[invoices,setInvoices]=useState(new Map()),[invoiceRevision,setInvoiceRevision]=useState(0);
 const students=useMemo(()=>data.students.filter(s=>manager?s.trainerIds?.includes(currentUser.id)&&!s.deletedAt:s.userId===currentUser.id).sort((a,b)=>a.name.localeCompare(b.name,'pt-PT')),[data.students,currentUser.id,manager]);
 async function reload(){
  setLoading(true);setError('');
  try{
   const mode=await paymentRpc('payment_access');
   const payments=mode==='none'?{payments:[],billing:[]}:await fetchPayments();
   const [duoData,packData]=mode==='manage'?await Promise.all([fetchPaymentDuos(),fetchPacks()]):[{duos:[],settlements:[]},{packs:[],packsError:''}];
   setAccess(mode);setRecords({...payments,...duoData,...packData});
  }catch(err){setError('Não foi possível carregar os pagamentos. '+err.message);}finally{setLoading(false);}
 }
 useEffect(()=>{
  let active=true;setLoading(true);
  paymentRpc('payment_access').then(async mode=>{
   const created=mode==='manage'?await ensureMonthlyPayments(currentUser.id):0;
   if(active&&created)setNotice(created===1?'1 mensalidade deste mês foi criada automaticamente.':created+' mensalidades deste mês foram criadas automaticamente.');
   const payments=mode==='none'?{payments:[],billing:[]}:await fetchPayments();
   const [duoData,packData]=mode==='manage'?await Promise.all([fetchPaymentDuos(),fetchPacks()]):[{duos:[],settlements:[]},{packs:[],packsError:''}];
   if(active){setAccess(mode);setRecords({...payments,...duoData,...packData});}
  }).catch(err=>{if(active)setError('Não foi possível carregar os pagamentos. '+err.message);}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[currentUser.id]);
 const rows=records.payments.filter(p=>p.period.slice(0,7)===month);
 useEffect(()=>{
  if(!manager)return;let alive=true;
  const paid=rows.filter(r=>r.status==='paid').map(r=>r.id);
  Promise.all([invoiceEnabledStudents(),loadInvoices('pt',paid)]).then(([enabled,map])=>{if(alive){setInvoiceEnabled(enabled);setInvoices(map);}}).catch(()=>{});
  return()=>{alive=false;};
 },[manager,records.payments,month,invoiceRevision]);
 const sum=list=>list.reduce((total,p)=>total+p.amount_cents,0);
 const history=Array.from({length:6},(_,i)=>{const d=new Date(month+'-01T12:00:00');d.setMonth(d.getMonth()-5+i);const key=String(d.getFullYear())+'-'+String(d.getMonth()+1).padStart(2,'0');return {key,label:d.toLocaleDateString('pt-PT',{month:'short'}),value:sum(records.payments.filter(p=>p.status==='paid'&&p.paid_on?.slice(0,7)===key))};});
 const max=Math.max(...history.map(h=>h.value),1);
 function saved(message){setDialog(null);setNotice(message);reload();}
 async function generate(){if(busy)return;setBusy(true);setError('');try{const count=await paymentRpc('payment_generate_month',{p_month:month+'-01'});setNotice(count?count+' mensalidade(s) criada(s).':'Nenhuma mensalidade nova. Verifica as definições dos alunos; os registos existentes não são duplicados.');setDialog(null);await reload();}catch(err){setError(err.message);}finally{setBusy(false);}}
 function moveMonth(delta){const d=new Date(month+'-01T12:00:00');d.setMonth(d.getMonth()+delta);setMonth(String(d.getFullYear())+'-'+String(d.getMonth()+1).padStart(2,'0'));}
 if(access==='none')return <section className="ufPayments"><h1>Pagamentos</h1><p>Este módulo ainda não está disponível para esta conta.</p></section>;
 if(!ready) return <PageLoader/>;
 const dialogs=<>
  {dialog?.type==='payment'&&<PaymentForm row={dialog.row} markPaid={!!dialog.markPaid} students={students} month={month} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='pack'&&<PackForm students={students} packs={records.packs} payments={records.payments} template={dialog.template} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='pack-partner'&&<PackPartnerForm pack={dialog.pack} students={students} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='billing'&&<BillingForm students={students.filter(s=>s.active)} billing={records.billing} duos={records.duos||[]} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='duos'&&<PaymentDuoManager duos={records.duos} students={students.filter(s=>s.active)} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='joint'&&<SharedPaymentForm duo={dialog.duo} members={dialog.members} settlement={dialog.settlement} students={students} month={month} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='invoice'&&(()=>{const s=students.find(x=>x.id===dialog.row.student_id)||{};const row=dialog.row;return <InvoiceDialog source="pt" paymentId={row.id} invoice={invoices.get(row.id)}
   customer={{name:s.name||'',nif:s.nif,address:s.address,postalCode:s.postalCode,city:s.city,email:s.email}}
   description={(row.kind==='monthly'?'Mensalidade de treino personalizado':row.kind==='package'?'Pack de treino personalizado':(row.description||'Treino personalizado'))+' — '+monthLabel(row.period.slice(0,7))}
   amountCents={row.amount_cents} paidOn={row.paid_on} onClose={()=>setDialog(null)} onSent={message=>{setDialog(null);setNotice(message);setInvoiceRevision(n=>n+1);}}/>;})()}
  {dialog?.type==='request'&&<PaymentRequestDialog item={dialog.item} students={students} onClose={()=>setDialog(null)}/>}
  {dialog?.type==='generate'&&<PaymentDialog title="Gerar mensalidades" onClose={()=>!busy&&setDialog(null)}><p>Criar as mensalidades de {monthLabel(month)} para os alunos ativos com valor definido? Os registos existentes mantêm-se.</p>{error&&<p role="alert">{error}</p>}<footer><button disabled={busy} onClick={()=>setDialog(null)}>Cancelar</button><button className="primary" disabled={busy} onClick={generate}>{busy?'A gerar…':'Gerar'}</button></footer></PaymentDialog>}
 </>;
 const countState=st=>{let n=0;for(const r of rows){const k=paymentState(r);if(st(k))n++;}return n;};
 if(manager){
  const openRows=rows.filter(r=>r.status==='pending'),paidRows=records.payments.filter(p=>p.status==='paid'&&p.paid_on?.slice(0,7)===month),paidMonth=sum(paidRows),overdueAll=sum(records.payments.filter(p=>paymentState(p)==='overdue'));
  const groups=packGroups(records.packs,students,records.payments);
  const euros=value=>money(value).replace(',00','');
  const paidPacks=sum(paidRows.filter(p=>p.kind==='package')),paidMonthly=sum(paidRows.filter(p=>p.kind==='monthly')),paidOther=paidMonth-paidPacks-paidMonthly;
  const menu=[['Novo pagamento',()=>setDialog({type:'payment'})],['Novo pack',()=>setDialog({type:'pack'})],['Definir mensalidades',()=>setDialog({type:'billing'})],['Gerar mensalidades do mês',()=>setDialog({type:'generate'})],['Gerir duos de pagamento',()=>setDialog({type:'duos'})],[tab==='cancelled'?'Voltar aos pagamentos':'Ver anulados',()=>setTab(tab==='cancelled'?'open':'cancelled')]];
  return <section className="ufPayments ufPayC">
   <div className="ufPayHead"><h1>Pagamentos</h1><div className="ufPayHeadBtns"><button type="button" className="ufPayRound" aria-label="Pesquisar aluno" aria-expanded={searchOpen} onClick={()=>setSearchOpen(v=>!v)}><Search size={18}/></button><button type="button" className="ufPayRound" aria-label="Mais opções" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}><MoreHorizontal size={20}/></button>{tab==='packs'&&<button type="button" className="ufPayRound add" aria-label="Novo pack" title="Novo pack" onClick={()=>setDialog({type:'pack'})}><Plus size={22}/></button>}
    {menuOpen&&<><div className="ufPayMenuBackdrop" onClick={()=>setMenuOpen(false)}/><div className="ufPayMenu" role="menu">{menu.map(([label,fn])=><button key={label} type="button" role="menuitem" onClick={()=>{setMenuOpen(false);fn();}}>{label}</button>)}</div></>}</div></div>
   {error&&<div role="alert" className="ufPaymentError">{error}<button onClick={reload}>Tentar novamente</button></div>}
   {notice&&<p className="ufPaymentNotice" role="status">{notice}</p>}
   {tab!=='cancelled'?<div className="ufPaySeg" role="tablist"><button type="button" role="tab" aria-selected={tab==='open'} className={tab==='open'?'on':''} onClick={()=>setTab('open')}>Por receber · {countState(k=>k==='pending'||k==='overdue')}</button><button type="button" role="tab" aria-selected={tab==='paid'} className={tab==='paid'?'on':''} onClick={()=>setTab('paid')}>Pagos · {countState(k=>k==='paid')}</button><button type="button" role="tab" aria-selected={tab==='packs'} className={tab==='packs'?'on':''} onClick={()=>setTab('packs')}>Packs · {groups.activeCount}</button></div>
    :<div className="ufPaySeg"><button type="button" className="on">Anulados · {countState(k=>k==='cancelled')}</button></div>}
   {searchOpen&&<div className="ufPaySearch"><Search size={16}/><input autoFocus type="search" placeholder="Pesquisar aluno" aria-label="Pesquisar aluno" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button type="button" aria-label="Limpar" onClick={()=>setSearch('')}><X size={16}/></button>}</div>}
   <div className="ufPayMonthRow"><div className="ufPayMonth"><button type="button" aria-label="Mês anterior" onClick={()=>moveMonth(-1)}>‹</button><span>{monthLabel(month).replace(' de ',' ')}</span><button type="button" aria-label="Mês seguinte" onClick={()=>moveMonth(1)}>›</button></div>
    <span className="ufPayTotal">{tab==='paid'?money(paidMonth).replace(',00','')+' recebido':tab==='open'?money(sum(openRows)).replace(',00','')+' por receber':''}</span></div>
   {tab==='paid'&&paidMonth>0&&<p className="ufPaySplit"><span>Mensalidades <b>{euros(paidMonthly)}</b></span><span>Packs <b>{euros(paidPacks)}</b></span>{paidOther>0&&<span>Outros <b>{euros(paidOther)}</b></span>}</p>}
   {tab==='open'&&overdueAll>0&&<p className="ufPayOverdue">{money(overdueAll).replace(',00','')} em atraso no total (todos os meses)</p>}
   {tab==='packs'?(records.packsError?<div role="alert" className="ufPaymentError">Não foi possível carregar os packs. {records.packsError}<button type="button" onClick={reload}>Tentar novamente</button></div>
    :<PacksManager groups={groups} search={search} received={paidPacks} receivedLabel={'Recebido em '+monthLabel(month).split(' ')[0]} setDialog={setDialog}/>)
   :<PaymentList compact rows={rows} duos={records.duos} settlements={records.settlements} students={students} manager={manager} filter={tab} search={search} month={month} onEdit={(row,opts={})=>setDialog({type:'payment',row,markPaid:!!opts.markPaid})} onJoint={item=>setDialog({type:'joint',duo:item.duo,members:item.members,settlement:item.settlement})} onRequest={item=>setDialog({type:'request',item})} invoiceEnabled={invoiceEnabled} invoices={invoices} onInvoice={row=>setDialog({type:'invoice',row})}/>}
   {tab==='open'&&<p className="ufPayHint">✉ pedir pagamento por WhatsApp · ✓ registar pago</p>}
   <div className="ufPaymentHistory"><h2>Recebimentos · últimos 6 meses</h2><div>{history.map(h=><figure key={h.key}><span>{money(h.value)}</span><i style={{height:Math.max(2,h.value/max*80)+'px'}}/><figcaption>{h.label}</figcaption></figure>)}</div></div>
   {dialogs}
  </section>;
 }
 return <section className="ufPayments ufMyPay">
  <h1 className="ufMyPayTitle">Pagamentos</h1>
  {error&&<div role="alert" className="ufPaymentError">{error}<button onClick={reload}>Tentar novamente</button></div>}
  {!ready?null:<StudentPayments payments={records.payments}/>}
  {dialogs}
 </section>;
}
