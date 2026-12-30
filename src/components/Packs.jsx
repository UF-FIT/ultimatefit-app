// Packs de sessões: criação, renovação e saldo. O professor gere-os em Pagamentos; o aluno vê os seus na Agenda.
import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {cents,money,today} from '../lib/payments';
import {agendaRpc,localDateTime} from '../lib/agenda';
import '../styles/payments.css';
import '../styles/agenda.css';

export function Dialog({title,onClose,children}){const ref=useRef(null);useEffect(()=>{const el=ref.current;el.showModal();return()=>el.close();},[]);return createPortal(<dialog ref={ref} className="ufPaymentDialog ufAgendaDialog" aria-labelledby="agenda-dialog-title" onCancel={e=>{e.preventDefault();onClose();}}><header><h2 id="agenda-dialog-title">{title}</h2><button aria-label="Fechar" type="button" onClick={onClose}>×</button></header>{children}</dialog>,document.body);}
export function FormDialog({title,onClose,onSave,children,button='Guardar'}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e){e.preventDefault();if(busy)return;setBusy(true);setError('');try{await onSave();}catch(err){setError(err.message);}finally{setBusy(false);}}
 return <Dialog title={title} onClose={()=>!busy&&onClose()}><form onSubmit={submit}><div className="ufPaymentFields">{children}</div>{error&&<p role="alert" className="ufPaymentError">{error}</p>}<footer><button type="button" disabled={busy} onClick={onClose}>Cancelar</button><button className="primary" disabled={busy}>{busy?'A guardar…':button}</button></footer></form></Dialog>;
}
export function PackForm({students,packs,payments,template,onClose,onSaved}){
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
  {form.payment_id&&<p>O pagamento selecionado mantém o valor, estado e data registados. Se estiver pendente, regista-o em Por receber.</p>}
  <p>Um novo pack tem o seu próprio saldo. Ao partilhar um pack, ambos os participantes descontam do mesmo total.</p>
 </FormDialog>;
}
export function PackPartnerForm({pack,students,onClose,onSaved}){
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
const euros=value=>money(value).replace(',00','');
// Linha do professor: "10 × 60 min · 150 € · Pago 27/11"
const packMoneyMeta=p=>[p.total+(p.duration_minutes?' × '+p.duration_minutes+' min':' sessões'),p.payment&&euros(p.payment.amount_cents),p.payment&&(p.payment.status==='paid'&&p.payment.paid_on?'Pago '+p.payment.paid_on.slice(5).split('-').reverse().join('/'):payLabel(p.payment))].filter(Boolean).join(' · ');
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
  <span className="ufPkMain"><b>{p.name}{p.partner&&<em>DUO</em>}</b><small>{packMoneyMeta(p)}</small><span className="ufPkBar"><i style={{width:(p.total?p.done/p.total*100:0)+'%'}}/></span></span>
  {state==='end'?<span className="ufPkRenew">Renovar</span>:<span className="ufPkNum">{p.done}<small>/{p.total}</small></span>}
 </button>;
}
function PackSheet({p,onClose,onRenew,onDuo}){
 return <Dialog title={p.partner?`${p.main} + ${p.partner}`:p.main} onClose={onClose}>
  <div className="ufPkSheet">
   <p className="ufPkSheetTitle">{p.title}</p>
   <div className="ufPkSheetNum"><b>{p.done}<small>/{p.total}</small></b><span>aulas feitas</span></div>
   <span className="ufPkBar"><i style={{width:(p.total?p.done/p.total*100:0)+'%'}}/></span>
   <dl><div><dt>Duração</dt><dd>{p.duration_minutes?p.duration_minutes+' min por sessão':'Não indicada'}</dd></div><div><dt>Por fazer</dt><dd>{p.left} {p.left===1?'aula':'aulas'}</dd></div>{p.payment&&<div><dt>Pagamento</dt><dd>{euros(p.payment.amount_cents)} · {payLabel(p.payment)}</dd></div>}{p.partner&&<div><dt>Duo com</dt><dd>{p.partner}</dd></div>}</dl>
  </div>
  <footer><button type="button" onClick={onDuo}>{p.partner?'Gerir duo':'Tornar duo'}</button><button type="button" className="primary" onClick={onRenew}>Renovar pack</button></footer>
 </Dialog>;
}
// Agrupa os packs por urgência. "Por renovar" = esgotado e ainda sem pack novo do mesmo aluno.
export function packGroups(packs,students,payments){
 const all=(packs||[]).map(p=>packView(p,{students,payments}));
 const byName=(a,b)=>a.name.localeCompare(b.name,'pt-PT');
 const newer=p=>all.some(o=>o.id!==p.id&&!o.cancelled&&(o.student_id===p.student_id)&&String(o.created_at||'')>String(p.created_at||''));
 const finished=all.filter(p=>p.cancelled||(p.left<=0&&newer(p)));
 const toRenew=all.filter(p=>!p.cancelled&&p.left<=0&&!newer(p)).sort(byName);
 const ending=all.filter(p=>!p.cancelled&&p.left>0&&p.left<=2).sort((a,b)=>a.left-b.left||byName(a,b));
 const running=all.filter(p=>!p.cancelled&&p.left>2).sort(byName);
 // Um pack a terminar cujo aluno já tem outro pack não precisa de ser cobrado outra vez.
 const renewCents=[...toRenew,...ending.filter(p=>!newer(p))].reduce((sum,p)=>sum+(p.payment?.amount_cents||0),0);
 return {finished,toRenew,ending,running,activeCount:toRenew.length+ending.length+running.length,renewCents};
}
export function PacksManager({groups,search='',received,receivedLabel,setDialog}){
 const [tab,setTab]=useState('active'),[open,setOpen]=useState(null);
 const match=p=>[p.main,p.partner].join(' ').toLocaleLowerCase('pt-PT').includes(search.trim().toLocaleLowerCase('pt-PT'));
 const [finished,toRenew,ending,running]=[groups.finished,groups.toRenew,groups.ending,groups.running].map(list=>list.filter(match));
 const activeCount=toRenew.length+ending.length+running.length;
 const row=(p,state)=><PackRow key={p.id} p={p} state={state} onOpen={()=>setOpen(p)}/>;
 const group=(label,list,state,accent)=>list.length?<section className="ufPkGroup"><h3><span>{label}</span>{accent&&<em>{list.length}</em>}</h3>{list.map(p=>row(p,state))}</section>:null;
 if(!groups.activeCount&&!groups.finished.length)return <p className="ufAgEmpty">Ainda não existem packs. Cria um pack no botão +.</p>;
 return <div className="ufPk">
  <div className="ufPkMoney"><div><small>{receivedLabel}</small><b>{euros(received)}</b></div><div><small>A renovar em breve</small><b className="y">{euros(groups.renewCents)}</b></div></div>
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
