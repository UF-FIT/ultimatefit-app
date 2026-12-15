import React,{useEffect,useMemo,useState} from 'react';
import PageLoader,{useReady} from './PageLoader';
import {Check,ChevronLeft,ChevronRight,Plus,Settings2,Trash2,X} from 'lucide-react';
import {useApp} from '../contexts/AppContext';
import {cents,money,today} from '../lib/payments';
import {cancelStudioCharge,deleteStudioMember,deletePilatesClass,loadPilatesMonth,pilatesTeacherSummary,savePilatesClass,savePilatesSettings,saveStudioMember,setPilatesClassStatus,setStudioChargePaid,setStudioFinancialRecordPaid} from '../lib/studio';
import {Card,MemberDialog,Modal,Notice,PaymentDialog,StudioMembersPanel} from './StudioManagement';
import '../styles/studio-management.css';
import '../styles/pilates.css';
import InvoiceDialog from './InvoiceDialog';

const weekdays=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
const monthLabel=value=>new Date(value+'-01T12:00:00').toLocaleDateString('pt-PT',{month:'long',year:'numeric'});
const shortDate=value=>new Date(value+'T12:00:00').toLocaleDateString('pt-PT',{weekday:'short',day:'numeric',month:'short'}).replace('.','');
const hhmm=value=>String(value||'').slice(0,5);
const euroInput=value=>(Number(value||0)/100).toFixed(2).replace('.',',');
const statusLabel={planned:'Prevista',given:'Dada',cancelled:'Cancelada'};

export default function PilatesModule({onNavigate}){
 const {currentUser}=useApp();
 const [month,setMonth]=useState(today().slice(0,7));
 const [tab,setTab]=useState('classes');
 const [data,setData]=useState(null);
 const [loading,setLoading]=useState(true);
 const ready=useReady(loading);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [dialog,setDialog]=useState(null);
 const [busyId,setBusyId]=useState('');
 const [revision,setRevision]=useState(0);
 const [showInactive,setShowInactive]=useState(false);
 const canManage=currentUser.role==='admin'||currentUser.systemRole==='owner';

 useEffect(()=>{
  if(!canManage){setLoading(false);return;}
  let alive=true;setLoading(true);setError('');
  loadPilatesMonth(month).then(next=>{if(alive)setData(next);}).catch(err=>{if(alive){setData(null);setError(err.message||'Não foi possível carregar o Pilates.');}}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[month,revision,canManage]);

 const classes=data?.classes||[];
 const members=data?.members||[];
 const charges=data?.charges||[];
 const settings=data?.settings||{weekday:3,start_time:'18:40',teacher_name:'Diana',rate_cents:2000};
 const invoices=useMemo(()=>new Map((data?.invoices||[]).map(row=>[row.payment_id,row])),[data]);
 const chargeByMember=useMemo(()=>new Map(charges.map(row=>[row.member_id,row])),[charges]);
 const teachers=useMemo(()=>pilatesTeacherSummary(classes,data?.payouts),[classes,data]);
 const liveCharges=charges.filter(row=>row.status!=='cancelled');
 const paidCharges=liveCharges.filter(row=>row.status==='paid');
 const received=paidCharges.reduce((t,row)=>t+(Number(row.amount_cents)||0),0);
 const expected=liveCharges.reduce((t,row)=>t+(Number(row.amount_cents)||0),0);
 const given=classes.filter(row=>row.status==='given').length;
 const scheduled=classes.filter(row=>row.status!=='cancelled').length;
 const teacherDue=teachers.reduce((t,row)=>t+row.due,0);
 const teacherNames=[...new Set([settings.teacher_name,...classes.map(row=>row.teacher_name)].filter(Boolean))];

 function shiftMonth(delta){const d=new Date(month+'-01T12:00:00');d.setMonth(d.getMonth()+delta);setMonth(d.toISOString().slice(0,7));}
 function done(message){setDialog(null);setNotice(message);setRevision(n=>n+1);}
 async function act(id,fn,message){
  setBusyId(id);setError('');
  try{await fn();setNotice(message);setRevision(n=>n+1);}
  catch(err){setError(err.message||'Não foi possível guardar.');}
  finally{setBusyId('');}
 }

 if(!canManage)return <main className="studioManagement"><h1>Pilates</h1><Notice type="error">Esta secção está disponível apenas para administradores do estúdio.</Notice></main>;

 const monthShort=new Date(month+'-01T12:00:00').toLocaleDateString('pt-PT',{month:'short',year:'numeric'}).replace('.','').replace(' de ',' ');
 const mainTeacher=teachers[0];
 const ringPct=scheduled?given/scheduled:0;
 if(!ready) return <PageLoader/>;
 return <main className="studioManagement pilatesModule pilV2">
  <header className="pilTop">
   <div><small>Estúdio</small><h1>Pilates</h1></div>
   <div className="pilMonthPicker"><button type="button" aria-label="Mês anterior" onClick={()=>shiftMonth(-1)}><ChevronLeft size={16}/></button><span>{monthShort}</span><button type="button" aria-label="Mês seguinte" onClick={()=>shiftMonth(1)}><ChevronRight size={16}/></button></div>
  </header>

  <div className="pilSegment" role="tablist" aria-label="Secções do Pilates">
   {[['classes','Aulas'],['members','Alunos']].map(([key,label])=><button key={key} type="button" role="tab" aria-selected={tab===key} className={tab===key?'active':''} onClick={()=>setTab(key)}>{label}</button>)}
  </div>
  {notice&&<Notice>{notice}</Notice>}
  {error&&<Notice type="error">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></Notice>}

  {!ready?null:<>
   <section className="pilHero">
    <svg className="pilRing" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" stroke="#262626" strokeWidth="10" fill="none"/><circle cx="50" cy="50" r="42" stroke="var(--y)" strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={2*Math.PI*42} strokeDashoffset={2*Math.PI*42*(1-ringPct)} transform="rotate(-90 50 50)"/><text x="50" y="56" textAnchor="middle" fill="#fff" fontSize="20" fontWeight="800">{given}/{scheduled}</text></svg>
    <div><small>Aulas dadas</small><b>{money(teacherDue)}</b><em>{teacherDue?'a pagar'+(mainTeacher?' à '+mainTeacher.teacher:''):'nada a pagar'}</em></div>
   </section>
   <div className="pilStats">
    <button type="button" onClick={()=>setTab('members')}><small>Mensalidades</small><strong>{money(received)}</strong><em>{paidCharges.length} de {liveCharges.length} pagas</em></button>
    <button type="button" onClick={()=>setTab('members')}><small>Alunos ativos</small><strong>{members.filter(m=>m.active).length}</strong><em>{weekdays[settings.weekday]?.split('-')[0].toLowerCase()}s · {hhmm(settings.start_time)}</em></button>
   </div>

   {tab==='classes'&&<>
    <div className="pilSectionHead"><h2>Aulas</h2><div><button type="button" className="pilIconBtn" aria-label="Horário e valores habituais" onClick={()=>setDialog({type:'settings'})}><Settings2 size={16}/></button><button type="button" className="pilAddBtn" onClick={()=>setDialog({type:'class'})}><Plus size={15}/> Aula</button></div></div>
    {!classes.length?<div className="studioEmpty">Sem aulas neste mês.</div>:<ul className="pilRows">{classes.map(row=><li key={row.id} className={'pilRow is-'+row.status}>
     <button type="button" className="pilRowMain" onClick={()=>setDialog({type:'class',row})}>
      <span className="pilRowDate"><b>{shortDate(row.class_date).replace(/,.*$/,'')}</b><small>{new Date(row.class_date+'T12:00:00').getDate()}</small></span>
      <span className="pilRowWho"><b>{row.teacher_name}{row.teacher_name!==settings.teacher_name&&<em className="pilTag">subst.</em>}</b><small>{hhmm(row.start_time)} · {money(row.rate_cents)}{row.attendees!=null?' · '+row.attendees+' alunos':''}</small></span>
      <span className={'pilChip is-'+row.status}>{statusLabel[row.status]}</span>
     </button>
     {row.status==='planned'&&<button type="button" className="pilCheck" aria-label="Marcar aula como dada" disabled={busyId===row.id} onClick={()=>act(row.id,()=>setPilatesClassStatus(month,row.id,'given'),'Aula marcada como dada.')}><Check size={18}/></button>}
    </li>)}</ul>}

    <div className="pilSectionHead"><h2>A pagar</h2><button type="button" className="pilLink" onClick={()=>onNavigate?.('studio')}>Encontro de contas ›</button></div>
    {!teachers.length?<div className="studioEmpty">Sem aulas registadas.</div>:<div className="pilPayRows">{teachers.map(t=>{
     const payout=t.payout;const paid=payout?.status==='paid';
     const mismatch=paid&&t.due>0&&Number(payout.amount_cents)!==t.due;
     return <article key={t.teacher} className="pilPayRow">
      <span className="pilAvatar">{t.teacher.slice(0,1)}</span>
      <span className="pilRowWho"><b>{t.teacher}</b><small>{t.given} {t.given===1?'aula':'aulas'}{t.planned?' · '+t.planned+' por confirmar':''}</small></span>
      <strong>{money(t.due)}</strong>
      {payout&&<button type="button" disabled={busyId===payout.id} className={'pilPayBtn'+(paid?' isPaid':'')} onClick={()=>act(payout.id,()=>setStudioFinancialRecordPaid(null,payout.id,!paid),paid?'Pagamento desfeito.':'Pagamento à professora registado.')}>{paid?<><Check size={14}/> Pago</>:'Pagar'}</button>}
      {mismatch&&<p className="pilWarn">Foi pago {money(payout.amount_cents)}, mas as aulas dadas somam {money(t.due)}. Toca em "Pago" e volta a marcar para acertar.</p>}
     </article>;
    })}</div>}
   </>}
   {tab==='members'&&members.some(m=>!m.active)&&<div className="pilInactiveToggle"><button type="button" className="secondary" onClick={()=>setShowInactive(v=>!v)}>{showInactive?'Esconder inativos':'Mostrar inativos ('+members.filter(m=>!m.active).length+')'}</button></div>}
   {tab==='members'&&<StudioMembersPanel month={month} members={showInactive?members:members.filter(m=>m.active)} chargeByMember={chargeByMember} busyId={busyId}
    onEdit={member=>setDialog({type:'member',member})} onAdd={()=>setDialog({type:'member'})}
    invoices={invoices} onInvoice={(member,charge)=>setDialog({type:'invoice',member,charge})}
    settings={data?.profitSettings} onRegisterPayment={(member,charge)=>setDialog({type:'payment',member,charge})}
    onSetPaid={(charge,paid)=>act(charge.id,()=>setStudioChargePaid(null,charge.id,paid),paid?'Mensalidade marcada como paga.':'Estado do pagamento atualizado.')}/>}
  </>}

  {dialog?.type==='member'&&<MemberDialog member={dialog.member} month={month} pendingCharge={dialog.member?chargeByMember.get(dialog.member.id):null} onClose={()=>setDialog(null)}
   onSave={async values=>{await saveStudioMember(null,values);if(values.cancel_charge_id)await cancelStudioCharge(values.cancel_charge_id);done(dialog.member?(values.active?'Inscrição atualizada.':'Inscrição terminada. O histórico fica guardado.'):'Aluno de Pilates adicionado.');}}
   onDelete={dialog.member?async()=>{await deleteStudioMember(dialog.member.id);done('Aluno eliminado.');}:null}/>}
  {dialog?.type==='payment'&&<PaymentDialog title={'Pagamento · '+[dialog.member.first_name,dialog.member.last_name].join(' ')} amountCents={dialog.charge.amount_cents} charge={dialog.charge.status==='paid'?dialog.charge:null} settings={data?.profitSettings} onClose={()=>setDialog(null)}
   onSave={async values=>{await setStudioChargePaid(null,dialog.charge.id,true,values);done('Pagamento registado.');}}/>}
  {dialog?.type==='class'&&<ClassDialog month={month} row={dialog.row} settings={settings} teacherNames={teacherNames} onClose={()=>setDialog(null)}
   onSave={async values=>{await savePilatesClass(month,values);done(dialog.row?'Aula atualizada.':'Aula adicionada.');}}
   onDelete={async()=>{await deletePilatesClass(month,dialog.row.id);done('Aula apagada.');}}/>}
  {dialog?.type==='invoice'&&<InvoiceDialog source="pilates" paymentId={dialog.charge.id} invoice={invoices.get(dialog.charge.id)}
   customer={{name:[dialog.member.first_name,dialog.member.last_name].join(' ').replace(/\s*\(.*?\)\s*/g,' ').trim(),nif:dialog.member.nif,address:dialog.member.address,postalCode:dialog.member.postal_code,city:dialog.member.city,email:dialog.member.email}}
   description={'Aulas de Pilates — '+monthLabel(month)} amountCents={dialog.charge.amount_cents} paidOn={dialog.charge.paid_on}
   onClose={()=>setDialog(null)} onSent={message=>done(message)}/>}
  {dialog?.type==='settings'&&<SettingsDialog settings={settings} onClose={()=>setDialog(null)} onSave={async values=>{await savePilatesSettings(values);done('Horário e valores habituais guardados. Aplicam-se às aulas criadas a partir de agora.');}}/>}
 </main>;
}

function ClassDialog({month,row,settings,teacherNames,onClose,onSave,onDelete}){
 const [form,setForm]=useState(()=>row?{...row,start_time:hhmm(row.start_time),rate:euroInput(row.rate_cents),attendees:row.attendees??''}:{class_date:month+'-01',start_time:hhmm(settings.start_time),teacher_name:settings.teacher_name,rate:euroInput(settings.rate_cents),status:'given',attendees:'',notes:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const update=(key,value)=>setForm(prev=>({...prev,[key]:value}));
 async function submit(event){
  event.preventDefault();setBusy(true);setError('');
  try{await onSave({id:row?.id,class_date:form.class_date,start_time:form.start_time,teacher_name:form.teacher_name,rate_cents:cents(form.rate),status:form.status,attendees:form.attendees,notes:form.notes});}
  catch(err){setError(err.message||'Não foi possível guardar a aula.');setBusy(false);}
 }
 async function remove(){
  if(!window.confirm('Apagar esta aula? Esta ação não pode ser desfeita.'))return;
  setBusy(true);setError('');
  try{await onDelete();}catch(err){setError(err.message||'Não foi possível apagar.');setBusy(false);}
 }
 return <Modal title={row?'Editar aula de Pilates':'Adicionar aula de Pilates'} onClose={onClose}>
  <p className="studioModalIntro">Para uma substituição, escreve o nome do professor e o valor que lhe pagas por esta aula.</p>
  <form onSubmit={submit}>
   <div className="studioFormGrid">
    <label>Data<input type="date" required value={form.class_date} onChange={e=>update('class_date',e.target.value)}/></label>
    <label>Hora<input type="time" required value={form.start_time} onChange={e=>update('start_time',e.target.value)}/></label>
    <label>Professor<input list="pilTeachers" required maxLength={60} value={form.teacher_name} onChange={e=>update('teacher_name',e.target.value)}/><datalist id="pilTeachers">{teacherNames.map(n=><option key={n} value={n}/>)}</datalist></label>
    <label>Valor da aula (€)<input inputMode="decimal" required value={form.rate} onChange={e=>update('rate',e.target.value)}/></label>
    <label>Estado<select value={form.status} onChange={e=>update('status',e.target.value)}><option value="planned">Prevista</option><option value="given">Dada</option><option value="cancelled">Cancelada</option></select></label>
    <label>Alunos presentes (opcional)<input type="number" min="0" value={form.attendees} onChange={e=>update('attendees',e.target.value)}/></label>
   </div>
   <label>Notas (opcional)<input maxLength={200} value={form.notes||''} onChange={e=>update('notes',e.target.value)}/></label>
   {error&&<p className="studioFieldError" role="alert">{error}</p>}
   <footer>{row&&<button type="button" className="secondary pilDelete" disabled={busy} onClick={remove}><Trash2 size={15}/> Apagar</button>}<button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="primary" disabled={busy}>{busy?'A guardar…':'Guardar aula'}</button></footer>
  </form>
 </Modal>;
}

function SettingsDialog({settings,onClose,onSave}){
 const [form,setForm]=useState({weekday:String(settings.weekday),start_time:hhmm(settings.start_time),teacher_name:settings.teacher_name,rate:euroInput(settings.rate_cents)});
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const update=(key,value)=>setForm(prev=>({...prev,[key]:value}));
 async function submit(event){
  event.preventDefault();setBusy(true);setError('');
  try{await onSave({weekday:form.weekday,start_time:form.start_time,teacher_name:form.teacher_name,rate_cents:cents(form.rate)});}
  catch(err){setError(err.message||'Não foi possível guardar.');setBusy(false);}
 }
 return <Modal title="Horário e valores habituais" onClose={onClose}>
  <p className="studioModalIntro">Usados para criar as aulas de cada mês. As aulas já criadas não mudam.</p>
  <form onSubmit={submit}>
   <div className="studioFormGrid">
    <label>Dia da semana<select value={form.weekday} onChange={e=>update('weekday',e.target.value)}>{weekdays.map((d,i)=><option key={d} value={i}>{d}</option>)}</select></label>
    <label>Hora<input type="time" required value={form.start_time} onChange={e=>update('start_time',e.target.value)}/></label>
    <label>Professora habitual<input required maxLength={60} value={form.teacher_name} onChange={e=>update('teacher_name',e.target.value)}/></label>
    <label>Valor por aula (€)<input inputMode="decimal" required value={form.rate} onChange={e=>update('rate',e.target.value)}/></label>
   </div>
   {error&&<p className="studioFieldError" role="alert">{error}</p>}
   <footer><button type="button" className="secondary" disabled={busy} onClick={onClose}>Cancelar</button><button type="submit" className="primary" disabled={busy}>{busy?'A guardar…':'Guardar'}</button></footer>
  </form>
 </Modal>;
}
