import React,{useEffect,useState} from 'react';
import {createPortal} from 'react-dom';
import PageLoader,{useReady} from './PageLoader';
import {useNavigate} from 'react-router-dom';
import {CalendarDays,Users,Plus,Check,X,MessageCircle,Cake,TrendingUp,AlertCircle,ChevronRight,ClipboardCheck,UserPlus} from 'lucide-react';
import {useApp} from '../contexts/AppContext';
import {AttendanceForm,SessionForm} from './AgendaModule';
import {localDateTime,sessionKinds,attendanceLabels} from '../lib/agenda';
import {today,money,ensureMonthlyPayments} from '../lib/payments';
import {readViewCache,writeViewCache} from '../lib/viewCache';
import {loadTeacherDashboard,dashboardSummary,studentHighlights} from '../lib/teacherDashboard';
import {loadStudioDashboardSummary} from '../lib/studio';
import {pendingJoinRequests} from '../lib/joinCodes';
import '../styles/teacher-dashboard.css';
import '../styles/studio-management.css';
import '../styles/teacher-dashboard-v2.css';

const empty={enabled:false,sessions:[],attendance:[],packs:[],payments:[]};
const plural=(n,one,many)=>n===1?one:many;
const attentionGroups=[
 {key:'payment',link:{label:'Ver pagamentos',page:'payments'},label:'Pagamentos em atraso',tone:'red',sort:x=>[...x].sort((a,b)=>(b.amount||0)-(a.amount||0)),detail:x=>money(x.reduce((n,i)=>n+(i.amount||0),0))+' por receber'},
 {key:'assessment',link:{label:'Ver avaliações',page:'assessments'},label:'Avaliações a fazer',tone:'amber',sort:x=>[...x].sort((a,b)=>(b.days||0)-(a.days||0)),detail:x=>{const late=x.filter(i=>i.days>=90).length;return late?late+' em atraso':'em breve ou recomendadas';}},
 {key:'initial',link:{label:'Ver avaliações',page:'assessments'},label:'Sem avaliação inicial',tone:'amber',sort:x=>[...x].sort((a,b)=>(b.days||0)-(a.days||0)),detail:()=>'preparar avaliação física'},
 {key:'inactive',link:{label:'Ver alunos',page:'students'},label:'Sem treino recente',tone:'muted',sort:x=>x,detail:()=>'há 14 dias ou mais'},
 {key:'pack',link:{label:'Ver packs',page:'payments',href:'/pagamentos?ver=packs'},label:'Packs a terminar',tone:'amber',sort:x=>x,detail:()=>'2 sessões ou menos'},
 {key:'celebration',link:{label:'Ver alunos',page:'students'},label:'Conquistas e aniversários',tone:'green',sort:x=>x,detail:()=>'para dar os parabéns'},
];
function Avatar({student}){return <span className="tdAvatar">{student?.thumbUrl?<img src={student.thumbUrl} alt=""/>:(student?.name||'Aluno').split(' ').map(n=>n[0]).slice(0,2).join('')}</span>;}
function Contact({student}){let phone=(student.phone||'').replace(/\D/g,'');if(phone.length===9)phone='351'+phone;return phone.length>=10?<a className="tdContact" href={'https://wa.me/'+phone} target="_blank" rel="noopener noreferrer" aria-label={'Contactar '+student.name+' por WhatsApp'}><MessageCircle size={19}/></a>:null;}
// Janela que sobe do fundo do ecrã com a lista de um tipo de alerta (fica por cima de tudo).
// Janela ao centro com a lista de um tipo de alerta (opção 2: faixa com a cor do tipo + atalho para a secção).
function AttentionSheet({group,onClose,onOpenSection,renderRow}){
 useEffect(()=>{const key=e=>{if(e.key==='Escape')onClose();};const prev=document.body.style.overflow;document.body.style.overflow='hidden';window.addEventListener('keydown',key);return()=>{document.body.style.overflow=prev;window.removeEventListener('keydown',key);};},[onClose]);
 return createPortal(<div className="tdxSheetBackdrop" onClick={onClose}>
  <section className={'tdxSheet '+group.tone} role="dialog" aria-modal="true" aria-label={group.label} onClick={e=>e.stopPropagation()}>
   <header className="tdxSheetBand"><b>{group.items.length}</b><strong>{group.label}</strong><small>{group.detail(group.items)}</small><button type="button" onClick={onClose} aria-label="Fechar"><X size={18}/></button></header>
   <div className="tdxSheetList">{group.items.map(renderRow)}</div>
   <footer className="tdxSheetFoot"><button type="button" onClick={()=>{onClose();onOpenSection(group.link);}}>{group.link.label}<ChevronRight size={16}/></button></footer>
  </section>
 </div>,document.body);
}
export default function TeacherDashboard({onNavigate}){
 const {data,currentUser}=useApp(),navigate=useNavigate();
 const cacheKey='dashboard:'+currentUser.id;
 const [model,setModel]=useState(()=>readViewCache(cacheKey)||empty),[loading,setLoading]=useState(()=>!readViewCache(cacheKey)),[error,setError]=useState(''),[revision,setRevision]=useState(0),[dialog,setDialog]=useState(null),[notice,setNotice]=useState(''),[day,setDay]=useState(today());
 const ready=useReady(loading);
 const [group,setGroup]=useState(null),[showDone,setShowDone]=useState(false);
 const [studioSummary,setStudioSummary]=useState(()=>readViewCache('studio-summary:'+currentUser.id)),[studioError,setStudioError]=useState('');
 useEffect(()=>{const refresh=()=>{setDay(today());setRevision(n=>n+1);};window.addEventListener('focus',refresh);const timer=setInterval(()=>setDay(today()),60000);return()=>{window.removeEventListener('focus',refresh);clearInterval(timer);};},[]);
 useEffect(()=>{let alive=true;setError('');
  // Gera as mensalidades do mês em paralelo; só recarrega se tiver criado alguma.
  ensureMonthlyPayments(currentUser.id,day.slice(0,7)).then(created=>{if(alive&&created>0)setRevision(n=>n+1);});
  loadTeacherDashboard(currentUser.id,day).then(result=>{if(alive){setModel(result);writeViewCache(cacheKey,result);}})
   .catch(err=>{if(alive&&!readViewCache(cacheKey)){setModel(empty);setError(err.message||'Não foi possível carregar o Dashboard.');}})
   .finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[currentUser.id,day,revision]);
 useEffect(()=>{if(currentUser.role!=='admin'&&currentUser.systemRole!=='owner'){setStudioSummary(null);setStudioError('');return;}let alive=true;setStudioError('');loadStudioDashboardSummary(currentUser.id,day.slice(0,7)).then(value=>{if(alive){setStudioSummary(value);writeViewCache('studio-summary:'+currentUser.id,value);}}).catch(err=>{if(alive){setStudioSummary(null);setStudioError(err.message||'Não foi possível carregar os valores do estúdio.');}});return()=>{alive=false;};},[currentUser.id,currentUser.role,currentUser.systemRole,day,revision]);
 const students=data.students.filter(s=>s.trainerIds?.includes(currentUser.id)&&!s.deletedAt);
 const active=students.filter(s=>s.active&&!s.archivedAt&&s.status!=='archived');
 const summary=dashboardSummary(model,day),highlights=studentHighlights(active,data.assessments,model,day);
 const studentById=new Map(students.map(s=>[s.id,s]));
 const next=summary.today.find(s=>new Date(s.starts_at)>new Date());
 const hour=Number(new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'Europe/Lisbon'}).format(new Date()));
 const greeting=hour<12?'Bom dia':hour<19?'Boa tarde':'Boa noite';
 const saved=message=>{setDialog(null);setNotice(message);setRevision(n=>n+1);};
 const open=(page,student)=>page==='students'&&student?navigate('/alunos?aluno='+encodeURIComponent(student.id)):onNavigate(page,student&&page==='assessments'?{studentId:student.id}:{});
 const packs=model.packs.filter(p=>!model.payments.some(pay=>pay.id===p.payment_id&&pay.status==='cancelled'));
 const metric=value=>loading?'…':error?'—':value;
 const studioResult=(studioSummary?.pilatesReceived||0)+(studioSummary?.otherIncomeReceived||0)-(studioSummary?.expensesPaid||0)-(studioSummary?.pendingExpenses||0);
 const combinedResult=(studioSummary?.personalReceived||0)+studioResult;
 const now=new Date();
 const started=session=>new Date(session.starts_at)<=now;
 const todayRows=summary.today.flatMap(session=>(summary.members.get(session.id)||[]).filter(row=>row.status!=='cancelled'||started(session)).map(row=>({session,row,student:studentById.get(row.student_id)})));
 const todaySlots=summary.today.map(session=>({session,rows:todayRows.filter(x=>x.session.id===session.id)})).filter(x=>x.rows.length);
 // Sessões já dadas e com presenças registadas ficam recolhidas; mostram-se só as que faltam (ou por registar).
 const isDone=({session,rows})=>started(session)&&!rows.some(x=>x.row.status==='booked');
 const doneSlots=todaySlots.filter(isDone),openSlots=todaySlots.filter(x=>!isDone(x));
 // Mostra só as próximas 3 por fazer; o resto (feitas e mais tarde) fica atrás de "ver todas".
 const shownSlots=showDone?todaySlots:openSlots.slice(0,3);
 const laterCount=Math.max(0,openSlots.length-3);
 const pending=todayRows.filter(x=>started(x.session)&&x.row.status==='booked');
 const firstName=(currentUser.name||'Professor').split(' ')[0];
 const [joinPending,setJoinPending]=useState([]);
 useEffect(()=>{let live=true;pendingJoinRequests().then(r=>live&&setJoinPending(r)).catch(()=>{});return()=>{live=false};},[revision]);
 const attention=[
  ...(joinPending.length?[{id:'join-requests',icon:UserPlus,tone:'yellow',title:joinPending.length===1?'1 pedido de novo aluno':joinPending.length+' pedidos de novos alunos',detail:joinPending.map(r=>r.full_name).join(', '),page:'students',href:'/alunos?separador=pedidos'}]:[]),
  ...(pending.length?[{id:'pending-attendance',icon:ClipboardCheck,tone:'red',title:pending.length===1?'1 presença por registar':pending.length+' presenças por registar',detail:'Sessões de hoje: '+[...new Set(pending.map(x=>localDateTime(x.session.starts_at).slice(11)))].join(', '),page:'agenda'}]:[]),
  ...highlights.alerts.map(item=>({...item,icon:AlertCircle,title:item.title+(item.amount!=null?' · '+money(item.amount)+' em atraso':'')})),
  ...highlights.celebrations.map(item=>({...item,icon:item.id.startsWith('birthday')?Cake:TrendingUp})),
 ];
 // Alertas urgentes (pedidos de adesão, presenças) ficam em linha; os restantes agrupam-se em mosaicos por tipo.
 const urgent=attention.filter(item=>!item.kind);
 const groups=attentionGroups.map(g=>({...g,items:g.sort(attention.filter(item=>item.kind===g.key))})).filter(g=>g.items.length);
 const openGroup=groups.find(g=>g.key===group);
 const time=s=>localDateTime(s.starts_at).slice(11);
 const monthName=new Date(day+'T12:00:00Z').toLocaleDateString('pt-PT',{month:'long',timeZone:'UTC'});
 const alertRow=item=>{const Icon=item.icon;return <article key={item.id} className="tdxAlert">
  <span className={'tdxIcon '+item.tone}><Icon size={16}/></span>
  <button type="button" onClick={()=>item.href?navigate(item.href):open(item.page,item.student)}><b>{item.title}</b><small>{item.detail}</small></button>
  {item.student?<Contact student={item.student}/>:<ChevronRight size={16} className="tdxGo"/>}
 </article>;};
 const hoursLabel=min=>{const h=Math.floor(min/60),m=min%60;return m?h+'h'+String(m).padStart(2,'0'):h+'h';};
 function rowAction({session,row}){
  if(started(session)){
   if(row.status==='booked')return <div className="tdxQuick"><button type="button" className="isYes" aria-label="Marcar presente" onClick={()=>setDialog({type:'attendance',row,initialStatus:'present'})}><Check size={15}/></button><button type="button" aria-label="Marcar falta" onClick={()=>setDialog({type:'attendance',row,initialStatus:'absent'})}><X size={15}/></button></div>;
   return <button type="button" className={'tdxChip '+row.status} title="Corrigir presença" onClick={()=>setDialog({type:'attendance',row})}>{attendanceLabels[row.status]}</button>;
  }
  return <span className={'tdxChip '+(next&&session.id===next.id?'next':'booked')}>{next&&session.id===next.id?'Próxima':'Marcada'}</span>;
 }
 if(!ready) return <PageLoader/>;
 return <main className="teacherDashboard tdx">
  <header className="tdxHead">
   <div><small>O TEU DIA NA ULTIMATE FIT</small><h1>{greeting}, {firstName}</h1><p>{new Date(day+'T12:00:00Z').toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'})}</p></div>
   <div className="tdxActions"><button type="button" className="secondary" onClick={()=>setDialog({type:'session'})}><CalendarDays size={15}/>Nova sessão</button><button type="button" className="primary" onClick={()=>open('students')}><Plus size={15}/>Novo aluno</button></div>
  </header>
  {error&&<div className="tdError" role="alert">{error}<button onClick={()=>setRevision(n=>n+1)}>Tentar novamente</button></div>}
  {notice&&<p className="tdNotice" role="status">{notice}</p>}
  {/* Indicadores em frases curtas (opção 2, sem ícones, 17 dez 2026): cada número diz o que conta e de que período. */}
  <div className="tdxKpis tdxKpiPhrases">
   <button type="button" onClick={()=>open('agenda')}><p><b>{metric(model.enabled?summary.today.length:'—')}</b> {summary.today.length===1?'sessão hoje':'sessões hoje'}</p><em className={pending.length?'isWarn':''}>{!model.enabled?'Em testes':pending.length?(pending.length===1?'1 presença por registar':pending.length+' presenças por registar'):next?'Próxima às '+time(next):'Sem mais sessões hoje'}</em></button>
   <button type="button" onClick={()=>open('agenda')}><p><b>{metric(model.enabled?summary.week:'—')}</b> {summary.week===1?'sessão esta semana':'sessões esta semana'}</p><em>{model.enabled?hoursLabel(summary.weekMinutes).replace(/h$/,'')+(summary.weekMinutes%60?'':(summary.weekMinutes===60?' hora':' horas'))+' de treino':'Em testes'}</em></button>
   <button type="button" onClick={()=>open('payments')}><p>{!model.enabled||!summary.monthTotal?<><b>{metric(model.enabled?'0':'—')}</b> mensalidades</>:<><b>{summary.monthPaid} de {summary.monthTotal}</b> pagaram</>}</p><em className={summary.monthTotal&&summary.monthPaid<summary.monthTotal?'isWarn':''}>{!model.enabled?'Em testes':summary.monthTotal?(summary.monthPaid===summary.monthTotal?'Todas pagas em ':'Mensalidades de ')+monthName:'Sem mensalidades este mês'}</em></button>
   <button type="button" onClick={()=>open('students')}><p><b>{active.length}</b> {active.length===1?'aluno ativo':'alunos ativos'}</p><em>Os teus alunos</em></button>
  </div>
  <div className="tdxGrid"><div className="tdxCol">
  {!ready?null:!error&&<>
   <section className="tdxSection">
    <header><h2>Hoje{model.enabled&&summary.today.length?' · '+summary.today.length+(summary.today.length===1?' sessão':' sessões'):''}</h2>{model.enabled&&<button type="button" onClick={()=>open('agenda')}>Abrir agenda <ChevronRight size={14}/></button>}</header>
    {!model.enabled?<p className="tdxEmpty">A agenda está em testes e ainda não está disponível para esta conta.</p>
     :!todayRows.length?<div className="tdxEmpty">Sem sessões marcadas para hoje.<button type="button" className="primary" onClick={()=>setDialog({type:'session'})}><Plus size={15}/>Marcar sessão</button></div>
     :<><div className="tdxList">{shownSlots.map(({session,rows})=>{
       const duo=rows.length>1,live=started(session);
       const who=x=><button type="button" className="tdxWho" onClick={()=>x.student&&open('students',x.student)}><Avatar student={x.student}/><span><b>{x.student?.name||'Aluno'}</b><small>{live?attendanceLabels[x.row.status]:session.location||sessionKinds[session.kind]}</small></span></button>;
       const first=x=>(x.student?.name||'Aluno').trim().split(/\s+/)[0];
       const initial=x=>first(x).charAt(0).toUpperCase();
       const statuses=[...new Set(rows.map(x=>x.row.status))];
       const duoSub=!live?(session.location||'PT Duo'):statuses.length===1?attendanceLabels[statuses[0]]:rows.map(x=>first(x)+' '+String(attendanceLabels[x.row.status]||'').toLowerCase()).join(' · ');
       const pendingRow=rows.find(x=>x.row.status==='booked');
       return <div key={session.id} className={'tdxSlot'+(duo?' isDuo':'')+(live&&rows.some(x=>x.row.status==='booked')?' isPending':'')}>
        <div className="tdxTime"><b>{time(session)}</b><small>{session.duration?session.duration+' min':''}</small></div>
        {!duo?<>{who(rows[0])}{rowAction(rows[0])}</>
         :<><button type="button" className="tdxWho" onClick={()=>open('agenda')}><span className="tdAvatar tdxSplitAvatar" aria-hidden="true"><i>{initial(rows[0])}</i><i>{initial(rows[1])}</i></span><span><b>{first(rows[0])} &amp; {first(rows[1])}</b><small>{duoSub}</small></span></button>{rowAction(live&&pendingRow?pendingRow:rows[0])}</>}
       </div>;})}</div>
     {(doneSlots.length>0||laterCount>0)&&<button type="button" className="tdxDoneToggle" onClick={()=>setShowDone(v=>!v)}>{showDone?'Mostrar menos':<>{doneSlots.length>0&&<><Check size={14}/>{doneSlots.length+(doneSlots.length===1?' já feita':' já feitas')}</>}{doneSlots.length>0&&laterCount>0?' · ':''}{laterCount>0?'+'+laterCount+' mais tarde':''}{' · ver todas'}</>}</button>}</>}
   </section>
  </>}
  </div><div className="tdxCol">
   <section className="tdxSection">
    <header><h2>Precisa de atenção</h2>{!loading&&attention.length>0&&<span className="tdxTotal">{attention.length} no total</span>}</header>
    {!loading&&attention.length?<>
     {urgent.length>0&&<div className="tdxAlerts">{urgent.map(alertRow)}</div>}
     {groups.length>0&&<div className="tdxTiles">{groups.map(g=><button type="button" key={g.key} className={'tdxTile '+g.tone+(group===g.key?' isOpen':'')} aria-expanded={group===g.key} onClick={()=>setGroup(v=>v===g.key?null:g.key)}>
      <b>{g.items.length}</b><span>{g.label}</span><small>{g.detail(g.items)}</small>
     </button>)}</div>}
     {openGroup&&<AttentionSheet group={openGroup} onClose={()=>setGroup(null)} onOpenSection={link=>link.href?navigate(link.href):open(link.page)} renderRow={alertRow}/>}
    </>
    :<p className="tdxEmpty">{loading?'A verificar assuntos pendentes…':error?'Os alertas não puderam ser atualizados.':'Tudo em dia. Sem assuntos pendentes neste momento.'}</p>}
   </section>
   {currentUser.systemRole==='owner'&&<section className="tdxSection">
    <header><h2>Estúdio · {new Date(day+'T12:00:00Z').toLocaleDateString('pt-PT',{month:'long',timeZone:'UTC'})}</h2><button type="button" onClick={()=>onNavigate('studio')}>Abrir gestão <ChevronRight size={14}/></button></header>
    {studioSummary?<div className="tdxStudio">
     <div className="tdxStudioTotal"><span>Resultado do estúdio</span><b>{money(studioResult)}</b></div>
     <div><span>Treino pessoal · recebido</span><b>{money(studioSummary.personalReceived||0)}</b></div>
     <div><span>Pilates · recebido</span><b>{money(studioSummary.pilatesReceived)}</b></div>
     <div><span>Outros rendimentos</span><b>{money(studioSummary.otherIncomeReceived)}</b></div>
     <div><span>Despesas (pagas + pendentes)</span><b>−{money((studioSummary.expensesPaid||0)+(studioSummary.pendingExpenses||0))}</b></div>
     <div className="isTotal"><span>Total com treino pessoal</span><b>{money(combinedResult)}</b></div>
     <small>Antes de impostos.</small>
    </div>:<p className="tdxEmpty">{studioError||'A carregar os valores do estúdio…'}</p>}
   </section>}
  </div></div>
  {dialog?.type==='attendance'&&<AttendanceForm row={dialog.row} initialStatus={dialog.initialStatus} name={studentById.get(dialog.row.student_id)?.name||'Presença'} packs={packs} duration={model.sessions.find(x=>x.id===dialog.row.session_id)?.duration} onClose={()=>setDialog(null)} onSaved={saved}/>}
  {dialog?.type==='session'&&<SessionForm attendance={model.attendance} students={active} packs={packs} sessions={model.sessions} date={day} onClose={()=>setDialog(null)} onSaved={saved}/>}
 </main>;
}

