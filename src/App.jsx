import React,{Fragment,lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react';
import {useLocation,useNavigate} from 'react-router-dom';
import {AppProvider,useApp} from './contexts/AppContext';
import AppLoadingScreen from './components/AppLoadingScreen';
import PageLoader from './components/PageLoader';
import BackofficeHome from './components/BackofficeHome';
import DetailBar from './components/DetailBar';
import JoinScreen,{JoinPendingScreen,StudioJoinScreen,isStudioJoinPath,joinCodeFromPath} from './components/JoinScreen';
import {AuthProvider,useAuth} from './contexts/AuthContext';
import LoginScreen from './components/LoginScreen';
const loadTeacherDashboard=()=>import('./components/TeacherDashboard');
const TeacherDashboard=lazy(loadTeacherDashboard);
// Se o último acesso neste dispositivo foi da equipa, o código do Dashboard começa a
// descarregar já, em paralelo com a sessão, em vez de esperar pelo perfil.
try{const last=JSON.parse(localStorage.getItem('uf-view:auth-profile')||'null');if(last?.role&&last.role!=='student')loadTeacherDashboard().catch(()=>{});}catch{/* sem armazenamento */}
import PasswordSetupScreen from './components/PasswordSetupScreen';
import StudentDirectory,{StudentSelfHome} from './components/StudentDirectory';
import ProfessionalProfile from './components/ProfessionalProfile';
import BrandLogo from './components/BrandLogo';
import ChallengesModule from './components/ChallengesModule';
import AssessmentsModule from './components/AssessmentsModule';
import ParqOnboarding from './components/ParqOnboarding';
import TrainingPlansModule from './components/TrainingPlansModule';
import ExerciseLibraryModule from './components/ExerciseLibraryModule';
import NutritionModule from './components/NutritionModule';
import {whatsappUrl} from './lib/students';
import {paymentRpc} from './lib/payments';
import {readViewCache,writeViewCache} from './lib/viewCache';
import {fetchRuntimeSettings,saveRuntimeSettings} from './lib/runtime';
import {defaultTrainerPermissions,fetchTeamMembers,invokeTeamAction,trainerPermissionOptions,updateTrainerWhatsApp} from './lib/team';
import {Activity,AlertTriangle,Bell,Apple,BarChart3,BookOpen,Building2,ChevronRight,CalendarDays,CheckCircle2,ClipboardList,Dumbbell,FileText,Flag,Home,LogOut,Mail,ExternalLink,MessageSquare,Plus,Power,RefreshCw,Search,Settings,ShieldCheck,SlidersHorizontal,Target,Trash2,User,UserCog,Users,X} from 'lucide-react';
import LazyLineChart from './components/charts/LazyLineChart';

const PaymentsModule=lazy(()=>import('./components/PaymentsModule'));
const AgendaModule=lazy(()=>import('./components/AgendaModule'));
const StudioManagement=lazy(()=>import('./components/StudioManagement'));
const ScreensModule=lazy(()=>import('./components/ScreensModule'));
const EmailCommunicationsModule=lazy(()=>import('./components/EmailCommunicationsModule'));
import {StudentHome} from './components/StudentHomeStrip';
import TrainingActivityCalendar from './components/TrainingActivityCalendar';
const PilatesModule=lazy(()=>import('./components/PilatesModule'));
// Menu do avatar (canto superior direito): email, perfil, notificações e terminar sessão.
function UserMenu({user,onNavigate,onSignOut}){
 const [open,setOpen]=useState(false);
 const ref=useRef(null);
 useEffect(()=>{
  if(!open)return;
  const close=event=>{if(ref.current&&!ref.current.contains(event.target))setOpen(false);};
  const esc=event=>{if(event.key==='Escape')setOpen(false);};
  document.addEventListener('pointerdown',close);document.addEventListener('keydown',esc);
  return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',esc);};
 },[open]);
 const go=(page,after)=>{setOpen(false);onNavigate(page);if(after)setTimeout(after,350);};
 const initials=(user.name||'?').split(' ').filter(Boolean).map(x=>x[0]).slice(0,2).join('');
 const isStudent=user.role==='aluno';
 return <div className="userMenu" ref={ref}>
  <button type="button" className="profileShortcut" aria-haspopup="menu" aria-expanded={open} onClick={()=>setOpen(v=>!v)} title="Conta">
   <div className="userIdentity"><b>{user.name}</b><small>{user.roleLabel}</small></div>
   <div className="avatar">{user.avatarThumbUrl||user.avatarUrl?<img src={user.avatarThumbUrl||user.avatarUrl} alt={user.name}/>:initials}</div>
  </button>
  {open&&<div className="userMenuPanel" role="menu">
   {user.email&&<small className="userMenuEmail">{user.email}</small>}
   <button type="button" role="menuitem" onClick={()=>go('profile')}><User size={19}/>Perfil e privacidade</button>
   {isStudent&&<button type="button" role="menuitem" onClick={()=>go('dashboard',()=>document.querySelector('.studentNoticeBoard')?.scrollIntoView({behavior:'smooth',block:'start'}))}><Bell size={19}/>Notificações</button>}
   <hr/>
   <button type="button" role="menuitem" className="danger" onClick={()=>{setOpen(false);onSignOut();}}><LogOut size={19}/>Terminar sessão</button>
  </div>}
 </div>;
}

// Faixa do modo "ver como aluno": lembra que é só consulta e permite sair.
function ViewAsBanner({name,onExit}){return <div className="viewAsBanner" role="status"><span><b>A ver como {name}</b> · só consulta</span><button type="button" onClick={onExit}>Sair</button></div>;}
// Página vazia enquanto o código do ecrã chega (evita textos "A carregar…" a piscar).
function PageFallback(){return <PageLoader/>;}
// Depois de entrar, descarrega em segundo plano o código dos ecrãs da equipa,
// para que abrir cada secção do menu seja imediato.
function prefetchStaffPages(){
 const load=()=>{[()=>import('./components/TeacherDashboard'),()=>import('./components/AgendaModule'),()=>import('./components/PaymentsModule'),()=>import('./components/StudioManagement'),()=>import('./components/PilatesModule')].forEach(fn=>fn().catch(()=>{}));};
 if(typeof window==='undefined')return;
 if('requestIdleCallback' in window)window.requestIdleCallback(load,{timeout:3000});else setTimeout(load,1500);
}

const adminNav=[['dashboard','Dashboard',Home],['profile','O meu perfil',User],['students','Alunos',Users],['plans','Planos de treino',Dumbbell],['nutrition','Nutrição',Apple],['challenges','Desafios',Flag],['exercises','Biblioteca',BookOpen],['settings','Backoffice',Settings]];
const ownerNav=[...adminNav.slice(0,3),['pilates','Pilates',Activity],['studio','Gestão',Building2],...adminNav.slice(3)];
const trainerNav=adminNav.filter(x=>x[0]!=='settings');
const studentNav=[['dashboard','Hoje',Home],['plans','Treino',Dumbbell],['nutrition','Nutrição',Apple],['assessments','Avaliações',ClipboardList],['challenges','Desafios',Flag],['profile','Perfil',User]];
// Secções do menu lateral para a equipa (o aluno mantém a lista simples).
const staffNavSections=[
 ['Geral',['dashboard','profile']],
 ['Alunos e treino',['students','agenda','plans','nutrition','challenges','exercises']],
 ['Estúdio',['pilates','studio','payments','settings']],
];
function groupNav(nav,role){
 if(role==='aluno')return [{title:'',items:nav}];
 const used=new Set();
 const groups=staffNavSections.map(([title,keys])=>{const items=keys.map(k=>nav.find(([key])=>key===k)).filter(Boolean);items.forEach(([key])=>used.add(key));return {title,items};}).filter(g=>g.items.length);
 const rest=nav.filter(([key])=>!used.has(key));
 if(rest.length)groups.push({title:'Outros',items:rest});
 return groups;
}

const cx=(...a)=>a.filter(Boolean).join(' ');
function Card({children,className=''}){return <div className={cx('card',className)}>{children}</div>}
function Badge({children,tone='gray'}){return <span className={`badge ${tone}`}>{children}</span>}
function Logo(){return <div className="logo"><BrandLogo/></div>}
function UnifiedAppLoading(){return <AppLoadingScreen/>}

function AppDataGate({children}){
 const {currentUser,studentsLoading,assessmentsLoading,trainingLoading,communityLoading}=useApp();
 const [initialReady,setInitialReady]=useState(false);
 useEffect(()=>{
  if(!studentsLoading&&!assessmentsLoading&&!trainingLoading&&!communityLoading) setInitialReady(true);
 },[studentsLoading,assessmentsLoading,trainingLoading,communityLoading]);
 if(currentUser.role==='aluno'&&!initialReady) return <UnifiedAppLoading/>;
 return children;
}

const pagePaths={
 dashboard:{aluno:'/inicio',default:'/dashboard'},
 profile:{aluno:'/perfil',default:'/perfil'},
 students:{default:'/alunos'},
 studio:{default:'/estudio'},
 pilates:{default:'/pilates'},
 payments:{default:'/pagamentos'},
 agenda:{default:'/agenda'},
 assessments:{default:'/avaliacoes'},
 plans:{aluno:'/treino',default:'/planos'},
 nutrition:{default:'/nutricao'},
 challenges:{default:'/desafios'},
 exercises:{default:'/biblioteca'},
 settings:{default:'/backoffice'},
};

function routeFromPath(pathname,role){
 const rawPath=pathname||'/';
 const path=rawPath.toLowerCase().replace(/\/+$/,'')||'/';
 const activityMatch=rawPath.match(/^\/atividades\/([^/?#]+)/i);
 if(activityMatch) return {page:'dashboard',context:{}}; // secção Atividades retirada da app
 const challengeMatch=rawPath.match(/^\/desafios\/([^/?#]+)/i);
 if(challengeMatch) return {page:'challenges',context:{challengeId:decodeURIComponent(challengeMatch[1])}};
 const assessmentDetailMatch=rawPath.match(/^\/avaliacoes\/aluno\/([^/?#]+)\/avaliacao\/([^/?#]+)/i);
 if(assessmentDetailMatch) return {page:'assessments',context:{studentId:decodeURIComponent(assessmentDetailMatch[1]),assessmentId:decodeURIComponent(assessmentDetailMatch[2])}};
 const assessmentStudentMatch=rawPath.match(/^\/avaliacoes\/aluno\/([^/?#]+)/i);
 if(assessmentStudentMatch) return {page:'assessments',context:{studentId:decodeURIComponent(assessmentStudentMatch[1])}};
 const backofficeMatch=rawPath.match(/^\/backoffice\/(definicoes|professores|comunicacoes|manutencao|ecras)/i);
 if(backofficeMatch){
  const tabBySlug={definicoes:'settings',professores:'trainers',comunicacoes:'emails',manutencao:'maintenance',ecras:'screens'};
  return {page:'settings',context:{tab:tabBySlug[backofficeMatch[1].toLowerCase()]||'settings'}};
 }
 if(path.startsWith('/estudio')) return {page:'studio',context:{}};
 if(path.startsWith('/pilates')) return {page:'pilates',context:{}};
 if(path==='/inicio'||path==='/dashboard'||path==='/') return {page:'dashboard',context:{}};
 if(path.startsWith('/perfil')) return {page:'profile',context:{}};
 if(path.startsWith('/agenda')) return {page:'agenda',context:{}};
 if(path.startsWith('/pagamentos')) return {page:'payments',context:{}};
 if(path.startsWith('/alunos')) return {page:'students',context:{}};
 if(path==='/avaliacoes'&&role!=='aluno') return {page:'students',context:{}};
 if(path.startsWith('/avaliacoes')) return {page:'assessments',context:{}};
 if(path.startsWith('/treino')||path.startsWith('/planos')) return {page:'plans',context:{}};
 if(path.startsWith('/nutricao')) return {page:'nutrition',context:{}};
 if(path.startsWith('/desafios')) return {page:'challenges',context:{}};
 if(path.startsWith('/atividades')) return {page:'dashboard',context:{}};
 if(path.startsWith('/biblioteca')) return {page:'exercises',context:{}};
 if(path.startsWith('/backoffice')) return {page:'settings',context:{tab:'settings'}};
 return {page:'dashboard',context:{}};
}

function pathForPage(key,role,context={}){
 if(key==='challenges'&&context?.challengeId) return `/desafios/${encodeURIComponent(context.challengeId)}`;
 if(key==='assessments'&&context?.studentId&&context?.assessmentId) return `/avaliacoes/aluno/${encodeURIComponent(context.studentId)}/avaliacao/${encodeURIComponent(context.assessmentId)}`;
 if(key==='assessments'&&context?.studentId) return `/avaliacoes/aluno/${encodeURIComponent(context.studentId)}`;
 if(key==='settings'&&context?.tab){
  const slugByTab={settings:'definicoes',trainers:'professores',emails:'comunicacoes',maintenance:'manutencao',screens:'ecras'};
  return `/backoffice/${slugByTab[context.tab]||'definicoes'}`;
 }
 const item=pagePaths[key]||pagePaths.dashboard;
 return (role==='aluno'&&item.aluno)||item.default||'/';
}

function Shell(){
 const {currentUser,data}=useApp();
 const ownStudent=data.students.find(student=>student.userId===currentUser.id);
 const assessmentPreference=ownStudent?.assessmentPreference||'planned';
 const accessKey='nav-access:'+currentUser.id;
 const [paymentAccess,setPaymentAccess]=useState(()=>readViewCache(accessKey)?.payments||'none');
 const [agendaAccess,setAgendaAccess]=useState(()=>readViewCache(accessKey)?.agenda||'none');

 const {signOut}=useAuth();
 const {stopViewAs}=useApp();
 const location=useLocation();
 useEffect(()=>{let active=true;const refresh=()=>{if(document.visibilityState==='hidden')return;Promise.all([paymentRpc('payment_access'),paymentRpc('student_module_access',{p_module:'agenda'})]).then(([payments,agenda])=>{if(active){setPaymentAccess(payments);setAgendaAccess(agenda);writeViewCache(accessKey,{payments,agenda});}}).catch(()=>{});};refresh();window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);return()=>{active=false;window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};},[currentUser.id]);
 useEffect(()=>{if(currentUser.role!=='aluno')prefetchStaffPages();},[currentUser.role]);
 const routeNavigate=useNavigate();
 const challengeHost=typeof window!=='undefined'&&window.location.hostname.toLowerCase().startsWith('desafios.');
 useEffect(()=>{
  if(challengeHost||currentUser.role!=='aluno')return;
  const path=(location.pathname||'/').toLowerCase().replace(/\/+$/,'')||'/';
  if(path==='/'||path==='/dashboard'||path.startsWith('/alunos')||path.startsWith('/backoffice')||path.startsWith('/biblioteca')) routeNavigate('/inicio',{replace:true});
 },[challengeHost,currentUser.role,location.pathname,routeNavigate]);
 const pathResolved=routeFromPath(location.pathname,currentUser.role);
 const studentRestrictedPages=new Set(['students','trainers','exercises','settings']);
 const studentBlocked=currentUser.role==='aluno'&&studentRestrictedPages.has(pathResolved.page);
 const resolved=challengeHost?(pathResolved.page==='challenges'?pathResolved:{page:'challenges',context:{}}):(studentBlocked?{page:'dashboard',context:{}}:pathResolved);
 const page=resolved.page;
 const pageContext=location.state?.pageContext||resolved.context||{};
 const navigate=(key,context={})=>{
  const nextContext=context||{};
  routeNavigate(pathForPage(key,currentUser.role,nextContext),{state:{pageContext:nextContext}});
 };
 const baseNav=currentUser.role==='admin'?ownerNav:currentUser.role==='professor'?trainerNav:studentNav;
 const nav=[...baseNav.filter(([key])=>currentUser.role!=='aluno'||((key!=='assessments'||assessmentPreference==='planned')&&(key!=='nutrition'||ownStudent?.nutritionEnabled))),...(['manage','read'].includes(agendaAccess)?[['agenda','Agenda',CalendarDays]]:[]),...(['manage','read'].includes(paymentAccess)?[['payments','Pagamentos',FileText]]:[])];
 return <div className="appShell" data-role={currentUser.role} data-assessment-preference={currentUser.role==='aluno'?assessmentPreference:undefined}>
  <aside className="sidebar"><Logo/><div className="navList">{groupNav(nav,currentUser.role).map(({title,items})=><Fragment key={title||'main'}>{title&&<div className="navSection" role="presentation">{title}</div>}{items.map(([key,label,Icon])=><button key={key} className={(page===key||(page==='assessments'&&key==='students'))?'active':''} onClick={()=>navigate(key)}><Icon size={18}/>{label}</button>)}</Fragment>)}</div></aside>
  <main className="main">{currentUser.viewAs&&<ViewAsBanner name={currentUser.name} onExit={stopViewAs}/>}<header className="topbar"><div className="mobileLogo"><Logo/></div><div className="userTools"><UserMenu user={currentUser} onNavigate={navigate} onSignOut={signOut}/></div></header>
  <div className="content"><PageRouter page={page} context={pageContext} onNavigate={navigate}/></div>
  <footer className="appCopyrightFooter">© {new Date().getFullYear()} Ultimate Fit. Todos os direitos reservados.</footer>
  <nav className="bottomNav">{nav.slice(0,5).map(([key,label,Icon])=><button key={key} className={(page===key||(page==='assessments'&&key==='students'))?'active':''} onClick={()=>navigate(key)}><Icon size={20}/><small>{label}</small></button>)}</nav>
  </main>
 </div>
}

function PageRouter({page,context,onNavigate}){
 const {currentUser,data}=useApp();
 const ownStudent=data.students.find(student=>student.userId===currentUser.id);
 if(currentUser.role==='aluno'&&page==='assessments'){
  if(ownStudent?.assessmentPreference==='not_applicable') return <Dashboard onNavigate={onNavigate}/>;
  if(ownStudent?.assessmentPreference==='declined') return <DeclinedAssessment student={ownStudent}/>;
 }
 if(currentUser.role==='aluno'&&['students','trainers','exercises','settings'].includes(page)) return <Dashboard onNavigate={onNavigate}/>;
 if(currentUser.role==='aluno'&&page==='nutrition'&&!ownStudent?.nutritionEnabled) return <Dashboard onNavigate={onNavigate}/>;
 if((page==='studio'||page==='pilates')&&currentUser.role!=='admin'&&currentUser.systemRole!=='owner') return <Dashboard onNavigate={onNavigate}/>;
 const map={studio:<Suspense fallback={<PageFallback/>}><StudioManagement onNavigate={onNavigate}/></Suspense>,pilates:<Suspense fallback={<PageFallback/>}><PilatesModule onNavigate={onNavigate}/></Suspense>,agenda:<Suspense fallback={<PageFallback/>}><AgendaModule/></Suspense>,payments:<Suspense fallback={<PageFallback/>}><PaymentsModule/></Suspense>,dashboard:<Dashboard onNavigate={onNavigate}/>,students:<Students onNavigate={onNavigate}/>,trainers:<Trainers/>,assessments:<AssessmentsModule context={context} onNavigate={onNavigate}/>,plans:<TrainingPlansModule context={context} onNavigate={onNavigate}/>,nutrition:<NutritionModule context={context}/>,challenges:<ChallengesModule context={context} onNavigate={onNavigate}/>,exercises:<ExerciseLibraryModule/>,settings:<SettingsPage context={context} onNavigate={onNavigate}/>,profile:<Profile onNavigate={onNavigate}/>};
 return map[page]||<Dashboard onNavigate={onNavigate}/>;
}
function DeclinedAssessment({student}){
 const trainer=student.primaryTrainer;
 const contactUrl=whatsappUrl(trainer?.whatsappPhone,`Olá ${trainer?.name||'Professor'}, sou ${student.name}. Gostaria de começar a fazer avaliações físicas e marcar uma avaliação.`);
 return <section className="card pad"><h1>Avaliação física</h1><p>Uma vez que a opção tomada no início do acompanhamento foi de não realizar avaliações físicas, esta secção não está ativa.</p><p>Para começar a fazer avaliações físicas, entre em contacto com o seu professor responsável e peça a marcação de uma avaliação física.</p><button className="primary" disabled={!contactUrl} onClick={()=>contactUrl&&window.open(contactUrl,'_blank','noopener,noreferrer')}><MessageSquare size={18}/>Contactar o professor responsável</button>{!contactUrl&&<p>O contacto do professor ainda não está disponível na app. Contacte o estúdio para solicitar a marcação.</p>}</section>;
}
function Heading({title,sub,action}){return <div className="heading"><div><h1>{title}</h1>{sub&&<p>{sub}</p>}</div>{action}</div>}
function Kpi({icon:Icon,label,value}){return <Card className="kpi"><div className="iconBox"><Icon/></div><div><small>{label}</small><strong>{value}</strong></div></Card>}

function Dashboard({onNavigate}){
 const {data,currentUser}=useApp();
 const student=data.students.find(s=>s.userId===currentUser.id)||data.students[0];
 if(currentUser.role==='aluno') return <StudentDashboard student={student} onNavigate={onNavigate}/>;
 return <Suspense fallback={<PageFallback/>}><TeacherDashboard onNavigate={onNavigate}/></Suspense>;
}
function StudentDashboard({student,onNavigate}){const {data}=useApp();if(!student)return <StudentSelfHome student={student} onNavigate={onNavigate}/>;return <StudentHome student={student} plans={data.plans||[]} assessments={data.assessments.filter(a=>a.studentId===student.id)} completions={(data.workoutCompletions||[]).filter(item=>item.studentId===student.id)} onNavigate={onNavigate}>
 <TrainingActivityCalendar home completions={(data.workoutCompletions||[]).filter(item=>item.studentId===student.id)}/>
</StudentHome>;}

function Students({onNavigate}){return <StudentDirectory onNavigate={onNavigate}/>;}
function Trainers(){
 const {currentUser}=useApp();
 const [members,setMembers]=useState([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [open,setOpen]=useState(false);
 const [editing,setEditing]=useState(null);
 const [confirming,setConfirming]=useState(null);
 const [whatsappEditing,setWhatsappEditing]=useState(null);
 const [viewing,setViewing]=useState(null);
 const [submitting,setSubmitting]=useState(false);
 const [newRole,setNewRole]=useState('trainer');
 const [permissions,setPermissions]=useState(defaultTrainerPermissions);

 const isOwner=currentUser.systemRole==='owner';

 async function reload(){
  setLoading(true);setError('');
  try{setMembers(await fetchTeamMembers())}catch(err){setError(err.message||'Não foi possível carregar a equipa. Verifica se a Migração 003 e a Edge Function já foram instaladas.')}
  finally{setLoading(false)}
 }
 useEffect(()=>{reload()},[]);

 function togglePermission(key,setter= setPermissions){setter(list=>list.includes(key)?list.filter(item=>item!==key):[...list,key])}
 function canManage(member){
  if(member.id===currentUser.id||member.role==='owner') return false;
  if(isOwner) return ['admin','trainer'].includes(member.role);
  return currentUser.systemRole==='admin'&&member.role==='trainer';
 }

 async function add(event){
  event.preventDefault();setSubmitting(true);setError('');setNotice('');
  const form=new FormData(event.currentTarget);
  try{
   const result=await invokeTeamAction({
    action:'invite',
    firstName:form.get('firstName'),
    lastName:form.get('lastName'),
    email:form.get('email'),
    role:newRole,
    professionalTitle:form.get('professionalTitle'),
    whatsappPhone:form.get('whatsappPhone'),
    permissions:newRole==='trainer'?permissions:[],
   });
   setNotice(result.message||'Convite enviado.');
   setOpen(false);setNewRole('trainer');setPermissions(defaultTrainerPermissions);
   await reload();
  }catch(err){setError(err.message)}finally{setSubmitting(false)}
 }

 function openPermissions(member){setEditing({...member,draftPermissions:[...member.permissions]})}
 async function savePermissions(){
  setSubmitting(true);setError('');setNotice('');
  try{
   const result=await invokeTeamAction({action:'set_permissions',profileId:editing.id,permissions:editing.draftPermissions});
   setNotice(result.message);setEditing(null);await reload();
  }catch(err){setError(err.message)}finally{setSubmitting(false)}
 }

 async function runAction(){
  if(!confirming)return;
  setSubmitting(true);setError('');setNotice('');
  try{
   const result=await invokeTeamAction({action:confirming.action,profileId:confirming.member.id});
   setNotice(result.message);setConfirming(null);await reload();
  }catch(err){setError(err.message)}finally{setSubmitting(false)}
 }

 const roleName={owner:'Proprietário',admin:'Administrador global',trainer:'Professor'};
 const statusFor=member=>member.invitation?.status==='pending'?'Convite pendente':member.is_active?'Ativa':'Desativada';
 const statusTone=member=>member.invitation?.status==='pending'?'yellow':member.is_active?'green':'gray';

 return <>
  <button className="primary ufBoAdd" onClick={()=>setOpen(true)}><Plus size={17}/>{isOwner?'Adicionar membro':'Adicionar professor'}</button>
  {notice&&<div className="successBanner"><CheckCircle2 size={18}/>{notice}</div>}
  {error&&<div className="errorBanner"><AlertTriangle size={18}/>{error}</div>}
  {loading?<PageLoader/>:<div className="ufTeamList">{members.map(member=><button type="button" className="ufTeamRow" key={member.id} onClick={()=>setViewing(member)}>
   <span className="avatar">{member.thumbUrl||member.photoUrl?<img src={member.thumbUrl||member.photoUrl} alt=""/>:member.full_name.split(' ').map(x=>x[0]).slice(0,2).join('')}</span>
   <span className="ufTeamText"><b>{member.full_name}</b><small>{roleName[member.role]}{statusFor(member)!=='Ativa'?` · ${statusFor(member)}`:''}{!member.trainerProfile?.whatsapp_phone?' · sem WhatsApp':''}</small></span>
   <ChevronRight size={18} className="ufTeamChev"/>
  </button>)}</div>}
  {viewing&&(()=>{const member=members.find(m=>m.id===viewing.id)||viewing;const close=()=>setViewing(null);const then=fn=>()=>{close();fn()};return <Modal title={member.full_name} close={close}><div className="ufTeamSheet">
   <div className="ufTeamSheetHead"><span className="avatar">{member.thumbUrl||member.photoUrl?<img src={member.thumbUrl||member.photoUrl} alt=""/>:member.full_name.split(' ').map(x=>x[0]).slice(0,2).join('')}</span><div><Badge tone={member.role==='owner'||member.role==='admin'?'yellow':'gray'}>{roleName[member.role]}</Badge> <Badge tone={statusTone(member)}>{statusFor(member)}</Badge><small>{member.trainerProfile?.professional_title||'Personal Trainer'}</small></div></div>
   <div className="ufTeamInfo"><div><small>Email</small><b>{member.email}</b></div>
    <div><small>WhatsApp</small><b className={member.trainerProfile?.whatsapp_phone?'':'missing'}>{member.trainerProfile?.whatsapp_phone||'Em falta'}</b>{(member.id===currentUser.id||canManage(member))&&<button className="textButton" onClick={then(()=>setWhatsappEditing(member))}>Editar</button>}</div>
    {member.trainerProfile?.social_url&&<div><small>Instagram</small><a href={member.trainerProfile.social_url} target="_blank" rel="noreferrer">{member.trainerProfile.social_url.replace(/^https?:\/\/(www\.)?/,'')}<ExternalLink size={13}/></a></div>}
   </div>
   {member.role==='owner'&&<div className="protectedNote"><ShieldCheck size={16}/>Conta principal protegida</div>}
   {member.role==='trainer'&&canManage(member)&&<button className="secondary full" onClick={then(()=>openPermissions(member))}><SlidersHorizontal size={16}/>Permissões · {member.permissions.length}/{trainerPermissionOptions.length}</button>}
   {canManage(member)&&<div className="teamActions">
    <button className="secondary" onClick={then(()=>setConfirming({action:member.is_active?'deactivate':'reactivate',member}))}>{member.is_active?<><Power size={16}/>Desativar</>:<><RefreshCw size={16}/>Reativar</>}</button>
    <button className="dangerButton" onClick={then(()=>setConfirming({action:'delete',member}))}><Trash2 size={16}/>Eliminar acesso</button>
   </div>}
  </div></Modal>})()}

  {open&&<Modal title={isOwner?'Adicionar membro da equipa':'Adicionar professor'} close={()=>setOpen(false)}><form onSubmit={add} className="formGrid">
   <Input name="firstName" label="Nome" required/>
   <Input name="lastName" label="Apelido" required/>
   <Input name="email" label="Email" type="email" required/>
   <Select name="role" label="Tipo de acesso" value={newRole} onChange={e=>setNewRole(e.target.value)} options={isOwner?[{value:'trainer',label:'Professor'},{value:'admin',label:'Administrador global'}]:[{value:'trainer',label:'Professor'}]}/>
   <Input name="professionalTitle" label="Função profissional" defaultValue="Personal Trainer"/>
   <Input name="whatsappPhone" label="WhatsApp profissional *" required/>
   <div className="wide inviteExplanation"><Mail size={20}/><div><b>O utilizador receberá um convite por email</b><p>Ao abrir o link, define a sua própria palavra-passe. Tu nunca precisas de conhecer ou enviar a password.</p></div></div>
   {newRole==='trainer'&&<PermissionEditor selected={permissions} onToggle={key=>togglePermission(key)} />}
   <button className="primary full wide" disabled={submitting}>{submitting?'A enviar convite…':'Criar conta e enviar convite'}</button>
  </form></Modal>}

  {editing&&<Modal title={`Permissões · ${editing.full_name}`} close={()=>setEditing(null)}><PermissionEditor selected={editing.draftPermissions} customSetter={fn=>setEditing(item=>({...item,draftPermissions:fn(item.draftPermissions)}))}/><div className="modalActions"><button className="secondary" onClick={()=>setEditing(null)}>Cancelar</button><button className="primary" disabled={submitting} onClick={savePermissions}>Guardar permissões</button></div></Modal>}

  {confirming&&<Modal title={confirming.action==='delete'?'Eliminar acesso':'Alterar estado da conta'} close={()=>setConfirming(null)}><div className="confirmBox"><AlertTriangle size={34}/><h3>{confirming.member.full_name}</h3><p>{confirming.action==='delete'?'Esta ação remove permanentemente o acesso e retira o membro da equipa ativa. Os planos, avaliações e autoria histórica são preservados.':confirming.action==='deactivate'?'A conta deixa imediatamente de conseguir entrar. Pode ser reativada mais tarde.':'A conta volta a poder iniciar sessão.'}</p><div className="modalActions"><button className="secondary" onClick={()=>setConfirming(null)}>Cancelar</button><button className={confirming.action==='delete'?'dangerButton':'primary'} disabled={submitting} onClick={runAction}>{submitting?'A processar…':'Confirmar'}</button></div></div></Modal>}

  {whatsappEditing&&<Modal title={`WhatsApp profissional · ${whatsappEditing.full_name}`} close={()=>setWhatsappEditing(null)}><form className="formGrid" onSubmit={async event=>{event.preventDefault();setSubmitting(true);setError('');try{const form=new FormData(event.currentTarget);await updateTrainerWhatsApp(whatsappEditing.trainerProfile.id,form.get('whatsappPhone'));setNotice('WhatsApp profissional atualizado.');setWhatsappEditing(null);await reload()}catch(err){setError(err.message)}finally{setSubmitting(false)}}}><Input name="whatsappPhone" label="Número com indicativo do país" defaultValue={whatsappEditing.trainerProfile?.whatsapp_phone||'+351'} required/><div className="wide roleCreationNote"><MessageSquare size={18}/><p>Este número será usado pelo botão “Falar com o professor” na área dos alunos atribuídos.</p></div><button className="primary full wide" disabled={submitting}>{submitting?'A guardar…':'Guardar WhatsApp'}</button></form></Modal>}
 </>
}

function PermissionEditor({selected,onToggle,customSetter}){
 const toggle=key=>customSetter?customSetter(list=>list.includes(key)?list.filter(item=>item!==key):[...list,key]):onToggle(key);
 return <div className="permissionEditor wide"><div className="permissionHeader"><div><h3>Permissões do professor</h3><p>Aplicam-se apenas aos alunos atribuídos e nunca dão acesso aos planos privados de outros professores.</p></div><Badge tone="yellow">{selected.length}/{trainerPermissionOptions.length}</Badge></div><div className="permissionGrid">{trainerPermissionOptions.map(item=><label className={selected.includes(item.key)?'permissionOption selected':'permissionOption'} key={item.key}><input type="checkbox" checked={selected.includes(item.key)} onChange={()=>toggle(item.key)}/><div><b>{item.label}</b><small>{item.description}</small></div></label>)}</div></div>
}

function Evolution({compact=false,studentId}){const {data,currentUser}=useApp();const sid=studentId||data.students.find(s=>s.userId===currentUser.id)?.id||data.students[0]?.id;const rows=data.assessments.filter(a=>a.studentId===sid).sort((a,b)=>a.date.localeCompare(b.date));const first=rows[0],last=rows.at(-1);const metrics=[['Peso','weight','kg'],['Massa gorda','fat','%'],['Massa muscular','muscle','kg'],['Cintura','waist','cm']];return <div className={compact?'section':''}>{!compact&&<Heading title="Evolução" sub="Comparação automática entre avaliações."/>}<div className="grid four">{metrics.map(([label,key,unit])=><Card className="metric" key={key}><small>{label}</small><strong>{last?.[key]??'—'} {unit}</strong><span>{first&&last?`${(last[key]-first[key]).toFixed(1)} ${unit} desde o início`:'Sem comparação'}</span></Card>)}</div><Card className="pad section"><h2>Evolução corporal</h2><div className="chart"><LazyLineChart data={rows} grid={{stroke:'rgba(255,255,255,.08)',vertical:false}} xAxis={{dataKey:'date',tick:{fill:'#888'}}} yAxis={{tick:{fill:'#888'}}} tooltip={{contentStyle:{background:'#111',border:'1px solid #333'}}} lines={[{dataKey:'weight',stroke:'#facc15',strokeWidth:3},{dataKey:'waist',stroke:'#aaa',strokeWidth:3}]}/></div></Card>{!compact&&<Card className="pad section"><h2>Comparação fotográfica</h2><div className="grid two"><div className="photoBox">Avaliação inicial</div><div className="photoBox">Avaliação atual</div></div></Card>}</div>}

function Plans({context={}}){const {data,currentUser}=useApp();const ownStudent=data.students.find(s=>s.userId===currentUser.id);const targetStudent=context.studentId?data.students.find(s=>s.id===context.studentId):ownStudent;const plans=currentUser.role==='aluno'?data.plans.filter(p=>p.studentId===ownStudent?.id):context.studentId?data.plans.filter(p=>p.studentId===context.studentId):data.plans;return <><Heading title={targetStudent&&currentUser.role!=='aluno'?`Planos de treino · ${targetStudent.name}`:'Planos de treino'} sub="Prescrição estruturada com exercícios, séries, repetições e notas." action={currentUser.role!=='aluno'?<button className="primary"><Plus size={17}/>Novo plano</button>:null}/>{plans.map(p=><Card className="pad section" key={p.id}><div className="titleLine"><div><Badge tone="green">{p.status}</Badge><h2>{p.title}</h2><small>{p.weeks} semanas</small></div><Dumbbell size={38}/></div>{p.sessions.map(s=><div className="session" key={s.name}><h3>{s.name}</h3>{s.items.map((it,i)=>{const ex=data.exercises.find(e=>e.id===it.exerciseId);return <div className="exerciseRow" key={i}><div className="media">GIF</div><div className="grow"><b>{ex?.name}</b><small>{ex?.group} · {ex?.equipment}</small><p>{it.sets} séries · {it.reps} repetições · {it.rest}</p></div></div>})}</div>)}</Card>)}</>}
function Nutrition({context={}}){const {data,currentUser}=useApp();const ownStudent=data.students.find(s=>s.userId===currentUser.id);const targetStudent=context.studentId?data.students.find(s=>s.id===context.studentId):ownStudent;const items=currentUser.role==='aluno'?data.nutrition.filter(n=>n.studentId===ownStudent?.id):context.studentId?data.nutrition.filter(n=>n.studentId===context.studentId):data.nutrition;return <><Heading title={targetStudent&&currentUser.role!=='aluno'?`Nutrição · ${targetStudent.name}`:'Nutrição'} sub="Planos alimentares e documentos associados." action={currentUser.role!=='aluno'?<button className="primary"><Plus size={17}/>Adicionar PDF</button>:null}/><div className="grid three section">{items.map(n=><Card className="pad" key={n.id}><Apple className="yellow" size={34}/><h2>{n.title}</h2><p>{n.notes}</p><button className="secondary full">Abrir {n.fileName}</button></Card>)}</div></>}
function Goals(){const {data,currentUser}=useApp();const student=data.students.find(s=>s.userId===currentUser.id);const items=currentUser.role==='aluno'?data.goals.filter(g=>g.studentId===student?.id):data.goals;return <><Heading title="Objetivos" sub="Metas mensuráveis e acompanhamento do progresso."/><div className="grid three section">{items.map(g=><Card className="pad" key={g.id}><Target className="yellow"/><h2>{g.title}</h2><p>Meta: <b>{g.target}</b></p><div className="progress"><span style={{width:`${g.progress}%`}}/></div><small>{g.progress}% concluído · até {g.deadline}</small></Card>)}</div></>}

function Exercises(){const {data}=useApp();const [q,setQ]=useState('');const [group,setGroup]=useState('Todos');const groups=['Todos',...new Set(data.exercises.map(e=>e.group))];const list=data.exercises.filter(e=>(group==='Todos'||e.group===group)&&e.name.toLowerCase().includes(q.toLowerCase()));return <><Heading title="Biblioteca de exercícios" sub={`${data.exercises.length} exercícios iniciais, preparados para GIFs/vídeos próprios.`}/><div className="filters"><div className="search"><Search size={18}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Pesquisar exercício..."/></div><select value={group} onChange={e=>setGroup(e.target.value)}>{groups.map(g=><option key={g}>{g}</option>)}</select></div><div className="grid three">{list.map(e=><Card className="exerciseCard" key={e.id}><div className="exerciseMedia">GIF / VÍDEO</div><div className="pad"><Badge tone="yellow">{e.group}</Badge><h3>{e.name}</h3><small>{e.equipment} · {e.type} · {e.level}</small><p>{e.description}</p></div></Card>)}</div></>}
function Reports(){const {data}=useApp();return <><Heading title="Relatórios PDF" sub="Geração automática a partir das avaliações físicas."/><Card className="pad section"><h2>Relatório de avaliação</h2><p>Seleciona um aluno e duas avaliações para criar um documento com dados, diferenças, gráficos, observações e identidade ULTIMATE FIT.</p><div className="formGrid"><Select label="Aluno" options={data.students.map(s=>s.name)}/><Select label="Avaliação inicial" options={data.assessments.map(a=>a.date)}/><Select label="Avaliação atual" options={data.assessments.map(a=>a.date)}/><button className="primary full"><FileText size={17}/>Gerar relatório demonstrativo</button></div></Card></>}
function SettingsPage({context={},onNavigate}){
 const [section,setSection]=useState(context?.tab||'settings');
 useEffect(()=>{setSection(context?.tab||'settings')},[context?.tab]);
 const changeSection=next=>{setSection(next);onNavigate?.('settings',{tab:next})};
 const [runtime,setRuntime]=useState({maintenanceMode:false,maintenanceMessage:'Estamos a realizar uma atualização. Voltamos dentro de momentos.'});
 const [runtimeLoading,setRuntimeLoading]=useState(true),[runtimeSaving,setRuntimeSaving]=useState(false),[runtimeMessage,setRuntimeMessage]=useState(''),[runtimeError,setRuntimeError]=useState('');
 useEffect(()=>{let live=true;fetchRuntimeSettings().then(value=>live&&setRuntime(value)).catch(err=>live&&setRuntimeError(err.message)).finally(()=>live&&setRuntimeLoading(false));return()=>{live=false}},[]);
 async function persistRuntime(){setRuntimeSaving(true);setRuntimeMessage('');setRuntimeError('');try{const saved=await saveRuntimeSettings(runtime);setRuntime(saved);setRuntimeMessage(saved.maintenanceMode?'Modo manutenção ativado. Alunos e professores verão o ecrã de manutenção.':'Modo manutenção desativado. A app voltou ao funcionamento normal.')}catch(err){setRuntimeError(err.message||'Não foi possível guardar a definição.')}finally{setRuntimeSaving(false)}}
 const {currentUser}=useApp();
 async function setMaintenance(value){const next={...runtime,maintenanceMode:value};setRuntime(next);setRuntimeSaving(true);setRuntimeError('');try{setRuntime(await saveRuntimeSettings(next))}catch(err){setRuntime(v=>({...v,maintenanceMode:!value}));setRuntimeError(err.message||'Não foi possível guardar a definição.')}finally{setRuntimeSaving(false)}}
 const back=()=>changeSection('settings');
 if(section==='trainers') return <div className="backofficePage ufBoDetail"><DetailBar title="Professores" onBack={back}/><Trainers/></div>;
 if(section==='emails') return <div className="backofficePage ufBoDetail"><DetailBar title="Comunicações" onBack={back}/><Suspense fallback={<PageFallback/>}><EmailCommunicationsModule/></Suspense></div>;
 if(section==='screens') return <div className="backofficePage ufBoDetail"><Suspense fallback={<PageFallback/>}><ScreensModule onBack={back}/></Suspense></div>;
 if(section==='maintenance') return <div className="backofficePage ufBoDetail"><DetailBar title="Manutenção" onBack={back}/>
  <Card className="pad maintenanceSettings"><div className="maintenanceSettingsHead"><div><h2>Modo manutenção</h2><p>Alunos e professores veem um ecrã de manutenção. A administração mantém acesso.</p></div><button disabled={runtimeLoading} className={runtime.maintenanceMode?'toggle on':'toggle'} aria-pressed={!!runtime.maintenanceMode} onClick={()=>setRuntime(v=>({...v,maintenanceMode:!v.maintenanceMode}))}><span/></button></div><label>Mensagem apresentada na app<textarea rows="3" value={runtime.maintenanceMessage||''} onChange={e=>setRuntime(v=>({...v,maintenanceMessage:e.target.value}))} placeholder="Ex.: Estamos a atualizar a ULTIMATE FIT APP. Voltamos às 22h."/></label>{runtimeError&&<div className="errorBanner">{runtimeError}</div>}{runtimeMessage&&<div className="successBanner"><CheckCircle2 size={17}/>{runtimeMessage}</div>}<button className="primary" disabled={runtimeLoading||runtimeSaving} onClick={persistRuntime}>{runtimeSaving?'A guardar…':'Guardar'}</button></Card>
 </div>;
 return <div className="backofficePage"><Heading title="Backoffice"/>
  {runtimeError&&<div className="errorBanner">{runtimeError}</div>}
  <BackofficeHome runtime={runtime} runtimeLoading={runtimeLoading} runtimeSaving={runtimeSaving} onMaintenance={setMaintenance} onOpen={changeSection}/>
 </div>
}
function Profile({onNavigate}){const {currentUser,data,refreshStudents}=useApp();if(currentUser.role==='aluno'){const student=data.students.find(item=>item.userId===currentUser.id);return <StudentSelfHome student={student} assessments={data.assessments.filter(item=>item.studentId===student?.id)} onNavigate={onNavigate} onRefresh={refreshStudents}/>;}return <ProfessionalProfile/>;}

function Modal({title,close,children}){return <div className="overlay"><div className="modal"><div className="title"><h2>{title}</h2><button className="iconButton" onClick={close}><X/></button></div>{children}</div></div>}
function Input({label,...props}){return <label>{label}<input {...props}/></label>}
function Select({label,options=[],...props}){return <label>{label}<select {...props}>{options.map((o,i)=>typeof o==='string'?<option key={i}>{o}</option>:<option key={o.value} value={o.value}>{o.label}</option>)}</select></label>}
function Info({l,v}){return <div className="info"><small>{l}</small><b>{v||'—'}</b></div>}

function MaintenanceScreen({message,onAdminAccess}){return <div className="maintenanceScreen"><div className="maintenanceBrand"><BrandLogo/><strong>APP</strong></div><p>{message||'Estamos a realizar uma atualização. Voltamos dentro de momentos.'}</p><button className="maintenanceAdminAccess" onClick={onAdminAccess}>Acesso à gestão</button></div>}

function AppGate(){
 const {configured,loading,session,profile,signOut}=useAuth();
 // Modo manutenção: usa o último valor guardado para não atrasar o arranque; confirma-se logo a seguir.
 const [runtime,setRuntime]=useState(()=>readViewCache('runtime')),[runtimeLoading,setRuntimeLoading]=useState(()=>!readViewCache('runtime')),[maintenanceBypass,setMaintenanceBypass]=useState(false);
 const path=window.location.pathname.replace(/\/$/,'')||'/';
 useEffect(()=>{if(!configured){setRuntimeLoading(false);return;}let live=true;const loadRuntime=()=>fetchRuntimeSettings().then(value=>{if(!live)return;setRuntime(value);writeViewCache('runtime',value);}).catch(()=>live&&setRuntime({maintenanceMode:false,maintenanceMessage:''})).finally(()=>live&&setRuntimeLoading(false));loadRuntime();const timer=setInterval(loadRuntime,30000);window.addEventListener('focus',loadRuntime);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',loadRuntime)}},[configured,profile?.id]);
 if(!configured) return <div className="appState"><Logo/><h1>Configuração em falta</h1><p>As variáveis VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY ainda não estão disponíveis neste deployment.</p></div>;
 if(loading||runtimeLoading) return <UnifiedAppLoading/>;
 if(path==='/repor-palavra-passe') return <PasswordSetupScreen mode="recovery"/>;
 if(path==='/definir-palavra-passe') return <PasswordSetupScreen mode="invite"/>;
 const adminRole=profile?.role==='owner'||profile?.role==='admin';
 if(runtime?.maintenanceMode&&!adminRole&&!maintenanceBypass) return <MaintenanceScreen message={runtime.maintenanceMessage} onAdminAccess={()=>setMaintenanceBypass(true)}/>;
 const joinCode=joinCodeFromPath(path);
 if(!session&&joinCode) return <JoinScreen code={joinCode}/>;
 if(!session&&isStudioJoinPath(path)) return <StudioJoinScreen/>;
 if(!session) return <LoginScreen/>;
 if(!profile) return <div className="appState"><Logo/><h1>Perfil indisponível</h1><p>Não foi possível carregar o perfil associado a esta conta.</p></div>;
 if(runtime?.maintenanceMode&&!adminRole) return <MaintenanceScreen message={runtime.maintenanceMessage} onAdminAccess={async()=>{await signOut();setMaintenanceBypass(true)}}/>;
 if(profile.deleted_at) return <div className="appState"><Logo/><h1>Acesso eliminado</h1><p>Esta conta já não faz parte da equipa ULTIMATE FIT.</p></div>;
 const disabledScreen=()=><div className="appState"><Logo/><h1>Conta desativada</h1><p>Contacta a administração do ULTIMATE FIT.</p></div>;
 if(!profile.is_active) return profile.role==='student'?<JoinPendingScreen onFallback={disabledScreen}/>:disabledScreen();
 if(profile.role==='student') return <ParqOnboarding profile={profile}><AppProvider><AppDataGate><Shell/></AppDataGate></AppProvider></ParqOnboarding>;
 return <AppProvider><Shell/></AppProvider>;
}

export default function App(){return <AuthProvider><AppGate/></AuthProvider>}
