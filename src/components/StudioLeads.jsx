import React,{useEffect,useMemo,useRef,useState} from 'react';
import PageLoader,{useReady} from './PageLoader';
import {AlertCircle,Check,Edit3,Mail,MessageCircle,Phone,Plus,Search,Trash2,X} from 'lucide-react';
import {deleteLead,leadInterests,leadSources,leadStatuses,loadLeads,saveLead,sourceName,statusName} from '../lib/leads';
import '../styles/studio-leads.css';

const todayIso=()=>{const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,10);};
const fmtDate=value=>value?new Date(value+'T12:00:00').toLocaleDateString('pt-PT'):'';
const normalize=value=>String(value||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const whatsappNumber=value=>{let phone=String(value||'').replace(/[^\d+]/g,'');if(phone.startsWith('+'))phone=phone.slice(1);else if(phone.startsWith('00'))phone=phone.slice(2);phone=phone.replace(/\D/g,'');if(phone.length===9)phone='351'+phone;return phone.length>=10&&phone.length<=15?phone:'';};
const telHref=value=>{const phone=String(value||'').replace(/[^\d+]/g,'');return phone.length>=9?'tel:'+phone:'';};
const openStatuses=new Set(['new','contacted','trial_scheduled','follow_up']);

function Notice({type='info',children}){return <div className={'studioNotice '+type}>{type==='error'?<AlertCircle size={17}/>:<Check size={17}/>}<span>{children}</span></div>;}

export default function StudioLeads({readOnly}){
 const [leads,setLeads]=useState([]);
 const [loading,setLoading]=useState(true);
 const ready=useReady(loading);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [query,setQuery]=useState('');
 const [status,setStatus]=useState('open');
 const [source,setSource]=useState('all');
 const [interest,setInterest]=useState('all');
 const [dialog,setDialog]=useState(null);
 const [revision,setRevision]=useState(0);

 useEffect(()=>{
  let active=true;
  setLoading(true);setError('');
  loadLeads().then(rows=>{if(active)setLeads(rows);}).catch(err=>{if(active)setError(err.message||'Não foi possível carregar as leads.');}).finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[revision]);

 const counts=useMemo(()=>{
  const byStatus=Object.fromEntries(leadStatuses.map(([key])=>[key,0]));
  leads.forEach(lead=>{byStatus[lead.status]=(byStatus[lead.status]||0)+1;});
  const open=leads.filter(lead=>openStatuses.has(lead.status)).length;
  const closed=byStatus.enrolled+byStatus.lost;
  return {byStatus,open,total:leads.length,conversion:closed?Math.round(byStatus.enrolled/closed*100):0};
 },[leads]);

 const filtered=useMemo(()=>{
  const q=normalize(query.trim());
  return leads.filter(lead=>{
   if(status==='open'&&!openStatuses.has(lead.status))return false;
   if(status!=='open'&&status!=='all'&&lead.status!==status)return false;
   if(source!=='all'&&lead.source!==source)return false;
   if(interest!=='all'&&!lead[interest])return false;
   if(q&&!normalize([lead.full_name,lead.email,lead.phone,lead.details,lead.notes,lead.contact_log].join(' ')).includes(q))return false;
   return true;
  });
 },[leads,query,status,source,interest]);

 function saved(message){setDialog(null);setNotice(message);setRevision(n=>n+1);}

 if(!ready) return <PageLoader/>;
 return <div className="studioLeads">
  <div className="studioLeadsKpis">
   <button type="button" className={status==='open'?'active':''} onClick={()=>setStatus('open')}><strong>{counts.open}</strong><span>Em aberto</span></button>
   <button type="button" className={status==='new'?'active':''} onClick={()=>setStatus('new')}><strong>{counts.byStatus.new}</strong><span>Novas</span></button>
   <button type="button" className={status==='follow_up'?'active':''} onClick={()=>setStatus('follow_up')}><strong>{counts.byStatus.follow_up}</strong><span>Voltar a contactar</span></button>
   <button type="button" className={status==='enrolled'?'active':''} onClick={()=>setStatus('enrolled')}><strong>{counts.byStatus.enrolled}</strong><span>Inscritas</span></button>
   <div><strong>{counts.conversion}%</strong><span>Conversão</span></div>
  </div>

  <section className="studioCard studioFullPanel">
   <header className="studioCardHeader"><div><h2>Leads</h2><p>Pedidos de informação do site, redes sociais, WhatsApp e estúdio. Visível apenas para administradores.</p></div>{!readOnly&&<button type="button" onClick={()=>setDialog({lead:null})}><Plus size={16}/> Nova lead</button>}</header>
   <div className="studioLeadsFilters">
    <label className="studioLeadsSearch"><Search size={16}/><input type="search" placeholder="Procurar nome, email, telefone ou notas" value={query} onChange={event=>setQuery(event.target.value)}/></label>
    <select aria-label="Estado" value={status} onChange={event=>setStatus(event.target.value)}><option value="open">Em aberto</option><option value="all">Todos os estados</option>{leadStatuses.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
    <select aria-label="Origem" value={source} onChange={event=>setSource(event.target.value)}><option value="all">Todas as origens</option>{leadSources.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
    <select aria-label="Interesse" value={interest} onChange={event=>setInterest(event.target.value)}><option value="all">Todas as modalidades</option>{leadInterests.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>
   </div>
   {notice&&<Notice>{notice}</Notice>}
   {error&&<Notice type="error">{error} <button type="button" onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></Notice>}
   {!ready?null
   :!filtered.length?<div className="studioEmpty">{leads.length?'Nenhuma lead corresponde aos filtros.':'Ainda não há leads registadas.'}</div>
   :<div className="studioLeadsList">{filtered.map(lead=>{
    const wa=whatsappNumber(lead.phone),tel=telHref(lead.phone);
    const interests=leadInterests.filter(([key])=>lead[key]).map(([,label])=>label);
    return <article className="studioLeadRow" key={lead.id}>
     <button type="button" className="studioLeadMain" onClick={()=>setDialog({lead})}>
      <span className="studioLeadName"><strong>{lead.full_name}</strong><span className={'studioLeadStatus '+lead.status}>{statusName(lead.status)}</span></span>
      <small>{fmtDate(lead.received_on)} · {sourceName(lead.source)}{interests.length?' · '+interests.join(', '):''}{lead.next_action_on?' · próximo passo '+fmtDate(lead.next_action_on):''}</small>
      {(lead.notes||lead.details)&&<p>{lead.notes||lead.details}</p>}
     </button>
     <div className="studioLeadActions">
      {tel&&<a className="studioIconButton" href={tel} aria-label={'Ligar a '+lead.full_name}><Phone size={16}/></a>}
      {wa&&<a className="studioIconButton" href={'https://wa.me/'+wa} target="_blank" rel="noopener noreferrer" aria-label={'WhatsApp de '+lead.full_name}><MessageCircle size={16}/></a>}
      {lead.email&&<a className="studioIconButton" href={'mailto:'+lead.email} aria-label={'Email para '+lead.full_name}><Mail size={16}/></a>}
      <button type="button" className="studioIconButton" aria-label={'Editar '+lead.full_name} onClick={()=>setDialog({lead})}><Edit3 size={16}/></button>
     </div>
    </article>;
   })}</div>}
   <footer className="studioCardFooter"><span>{filtered.length} de {counts.total} leads</span>{!readOnly&&<button type="button" onClick={()=>setDialog({lead:null})}>+ Nova lead</button>}</footer>
  </section>

  {dialog&&<LeadDialog lead={dialog.lead} readOnly={readOnly} onClose={()=>setDialog(null)}
   onSave={async values=>{await saveLead(values);saved(dialog.lead?'Lead atualizada.':'Lead registada.');}}
   onDelete={async id=>{await deleteLead(id);saved('Lead eliminada.');}}/>}
 </div>;
}

function LeadDialog({lead,readOnly,onClose,onSave,onDelete}){
 const [form,setForm]=useState(()=>lead?{...lead}:{received_on:todayIso(),full_name:'',source:'site',phone:'',email:'',interest_pt:false,interest_pilates:false,interest_yoga:false,interest_hiit:false,status:'new',details:'',contact_log:'',notes:'',last_contact_on:'',next_action_on:''});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[confirmDelete,setConfirmDelete]=useState(false);
 const lock=useRef(false);
 const update=(key,value)=>setForm(previous=>({...previous,[key]:value}));
 useEffect(()=>{const handler=event=>{if(event.key==='Escape')onClose();};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[onClose]);
 async function run(action){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{await action();}catch(err){setError(err.message||'Não foi possível guardar.');}finally{lock.current=false;setBusy(false);}
 }
 return <div className="studioModalBackdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
  <section className="studioModal" role="dialog" aria-modal="true" aria-label={lead?lead.full_name:'Nova lead'}>
   <header><h2>{lead?lead.full_name:'Nova lead'}</h2><button type="button" className="studioIconButton" aria-label="Fechar" onClick={onClose}><X size={20}/></button></header>
   <form onSubmit={event=>{event.preventDefault();run(()=>onSave({...form,id:lead?.id}));}}>
    <fieldset disabled={readOnly||busy} className="studioLeadFieldset">
     <div className="studioFormGrid">
      <label className="studioWide">Nome<input required maxLength={120} value={form.full_name} onChange={event=>update('full_name',event.target.value)}/></label>
      <label>Data do pedido<input type="date" required value={form.received_on||''} onChange={event=>update('received_on',event.target.value)}/></label>
      <label>Origem<select value={form.source} onChange={event=>update('source',event.target.value)}>{leadSources.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Telefone<input type="tel" maxLength={60} value={form.phone} onChange={event=>update('phone',event.target.value)}/></label>
      <label>Email<input type="email" maxLength={160} value={form.email} onChange={event=>update('email',event.target.value)}/></label>
      <div className="studioWide studioLeadInterests"><span>Interesse</span>{leadInterests.map(([key,label])=><label key={key} className="studioCheckField"><input type="checkbox" checked={!!form[key]} onChange={event=>update(key,event.target.checked)}/> {label}</label>)}</div>
      <label>Estado<select value={form.status} onChange={event=>update('status',event.target.value)}>{leadStatuses.map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label>Último contacto<input type="date" value={form.last_contact_on||''} onChange={event=>update('last_contact_on',event.target.value)}/></label>
      <label className="studioWide">Próximo passo (data)<input type="date" value={form.next_action_on||''} onChange={event=>update('next_action_on',event.target.value)}/></label>
      <label className="studioWide">Informações do pedido<textarea rows={3} maxLength={4000} value={form.details} onChange={event=>update('details',event.target.value)}/></label>
      <label className="studioWide">Histórico de contactos<textarea rows={3} maxLength={4000} value={form.contact_log} onChange={event=>update('contact_log',event.target.value)}/></label>
      <label className="studioWide">Observações<textarea rows={3} maxLength={4000} value={form.notes} onChange={event=>update('notes',event.target.value)}/></label>
     </div>
    </fieldset>
    {error&&<p className="studioFieldError" role="alert">{error}</p>}
    <footer>
     {lead&&!readOnly&&(confirmDelete
      ?<button type="button" className="studioDangerButton" disabled={busy} onClick={()=>run(()=>onDelete(lead.id))}><Trash2 size={15}/> Confirmar eliminação</button>
      :<button type="button" className="studioDangerButton" disabled={busy} onClick={()=>setConfirmDelete(true)}><Trash2 size={15}/> Eliminar</button>)}
     <button type="button" className="secondary" disabled={busy} onClick={onClose}>{readOnly?'Fechar':'Cancelar'}</button>
     {!readOnly&&<button type="submit" className="primary" disabled={busy}>{busy?'A guardar…':'Guardar lead'}</button>}
    </footer>
   </form>
  </section>
 </div>;
}
