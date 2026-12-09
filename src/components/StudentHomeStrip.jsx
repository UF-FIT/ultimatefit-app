import React,{useEffect,useMemo,useState} from 'react';
import {ChevronRight,Flame,MapPin,MessageCircle,Plus,Trophy} from 'lucide-react';
import {agendaRpc,addDays,monday,sessionKinds,todayLisbonDate} from '../lib/agenda';
import {fetchChallenges,fetchChallengeLeaderboard,fetchChallengeRecords} from '../lib/challenges';
import {fetchPayments,paymentRpc} from '../lib/payments';
import {readViewCache,writeViewCache} from '../lib/viewCache';
import '../styles/student-home-strip.css';

const num=(v,d=0)=>Number(v||0).toLocaleString('pt-PT',{minimumFractionDigits:d,maximumFractionDigits:d});
const euro=c=>(Number(c||0)/100).toLocaleString('pt-PT',{style:'currency',currency:'EUR'}).replace(',00','');
const weekdayShort=['D','S','T','Q','Q','S','S'];
const lisbon=(iso,opts)=>new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',...opts}).format(new Date(iso));
const lisbonDay=iso=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Lisbon'}).format(new Date(iso));

function greeting(){
 const h=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',hour:'2-digit',hour12:false}).format(new Date()));
 return h<6?'Boa noite':h<13?'Bom dia':h<20?'Boa tarde':'Boa noite';
}

// ---------- Dados ----------
async function loadAgenda(studentId){
 const mode=await paymentRpc('student_module_access',{p_module:'agenda'});
 if(mode==='none')return {enabled:false};
 const week=monday(todayLisbonDate());
 const [a,b]=await Promise.all([agendaRpc('pt_snapshot',{p_week:week}),agendaRpc('pt_snapshot',{p_week:addDays(week,7)})]);
 const mine=snap=>(snap.attendance||[]).filter(x=>x.student_id===studentId&&x.status!=='cancelled');
 const attA=mine(a),att=[...attA,...mine(b)];
 const now=Date.now();
 const sessions=[...(a.sessions||[]),...(b.sessions||[])];
 const upcoming=sessions.filter(s=>new Date(s.starts_at).getTime()>now&&att.some(x=>x.session_id===s.id)).sort((x,y)=>x.starts_at.localeCompare(y.starts_at))[0];
 const weekIds=new Set(attA.map(x=>x.session_id));
 const weekBooked=(a.sessions||[]).filter(s=>weekIds.has(s.id)).length;
 const weekDone=attA.filter(x=>x.status==='present').length;
 let next=null;
 if(upcoming){
  const at=att.find(x=>x.session_id===upcoming.id);
  const pack=at?.pack_id?[...(a.packs||[]),...(b.packs||[])].find(p=>p.id===at.pack_id):null;
  next={starts_at:upcoming.starts_at,duration:Number(upcoming.duration||60),kind:upcoming.kind,location:upcoming.location||'',pack:pack?{used:Number(pack.used||0),total:Number(pack.total||0)}:null};
 }
 return {enabled:true,next,weekDone,weekBooked};
}

async function loadChallenge(studentId){
 const list=await fetchChallenges();
 const today=todayLisbonDate();
 const active=list.filter(c=>c.status==='active'&&c.start_date<=today&&c.end_date>=today);
 const joined=active.find(c=>(c.challenge_participants||[]).some(p=>p.student_id===studentId&&p.status==='active'));
 if(!joined){const open=active[0];return open?{open:{id:open.id,title:open.title}}:null;}
 const participant=joined.challenge_participants.find(p=>p.student_id===studentId);
 const [records,board]=await Promise.all([fetchChallengeRecords(participant.id),fetchChallengeLeaderboard(joined.id).catch(()=>[])]);
 const rankIndex=board.findIndex(r=>r.student_id===studentId);
 const total=rankIndex>=0?Number(board[rankIndex].total_value||0):records.reduce((s,r)=>s+Number(r.value||0),0);
 const byDay=new Map(records.map(r=>[r.record_date,Number(r.value||0)]));
 const days=Array.from({length:7},(_,i)=>{const d=addDays(today,i-6);return {date:d,value:byDay.get(d)||0,label:weekdayShort[new Date(d+'T12:00:00Z').getUTCDay()]};});
 return {joined:{id:joined.id,title:joined.title,target:Number(joined.target_total),daily:joined.daily_target!=null?Number(joined.daily_target):null,total,rank:rankIndex>=0?rankIndex+1:null,days,today:byDay.get(today)||0}};
}

async function loadPaymentStatus(){
 const mode=await paymentRpc('payment_access');
 if(!['read','manage'].includes(mode))return null;
 const {payments}=await fetchPayments();
 const today=todayLisbonDate();
 const overdue=(payments||[]).filter(p=>p.status==='pending'&&p.due_on&&p.due_on<today);
 return {overdue:overdue.length,overdueCents:overdue.reduce((t,p)=>t+Number(p.amount_cents||0),0)};
}

// ---------- Avaliações ----------
const metricDefs=[
 {key:'weight',label:'Peso',unit:'kg',get:a=>a?.modules?.bioimpedance?.weight_kg,better:'down'},
 {key:'bmi',label:'IMC',unit:'kg/m²',get:a=>a?.modules?.bioimpedance?.bmi,better:'down'},
 {key:'fat',label:'Gordura corporal',unit:'%',get:a=>a?.modules?.bioimpedance?.body_fat_pct,better:'down'},
 {key:'muscle',label:'Massa muscular',unit:'kg',get:a=>a?.modules?.bioimpedance?.muscle_mass_kg,better:'up'},
 {key:'waist',label:'Cintura',unit:'cm',get:a=>a?.modules?.perimetry?.waist_cm,better:'down'},
];
const toNum=v=>{const x=Number(v);return v!=null&&v!==''&&Number.isFinite(x)?x:null;};

export function assessmentModel(assessments,goalWeight){
 const list=[...(assessments||[])].filter(a=>a.date&&a.status!=='draft').sort((a,b)=>a.date.localeCompare(b.date));
 if(!list.length)return null;
 const last=list.at(-1);
 const firstWith=key=>{const def=metricDefs.find(m=>m.key===key);return list.find(a=>toNum(def.get(a))!=null);};
 const metrics=metricDefs.map(m=>{
  const now=toNum(m.get(last));if(now==null)return null;
  const base=firstWith(m.key);const start=base&&base!==last?toNum(m.get(base)):null;
  const delta=start!=null?Math.round((now-start)*10)/10:null;
  const good=delta==null||delta===0?null:(m.better==='down'?delta<0:delta>0);
  return {key:m.key,label:m.label,unit:m.unit,now,delta,good};
 }).filter(Boolean);
 const wBase=firstWith('weight');
 const startW=wBase?toNum(metricDefs[0].get(wBase)):null;
 const nowW=toNum(metricDefs[0].get(last));
 const goal=toNum(goalWeight);
 const ruler=startW!=null&&nowW!=null&&goal!=null?{start:startW,now:nowW,goal,startDate:wBase.date}:null;
 return {lastDate:last.date,metrics,ruler};
}

// ---------- Componentes ----------
function Ring({value,max,color='var(--y)',children}){
 const r=26,c=2*Math.PI*r,p=Math.max(0,Math.min(1,max?value/max:0));
 return <svg className="shRing" width="60" height="60" viewBox="0 0 64 64" aria-hidden="true">
  <circle cx="32" cy="32" r={r} stroke="#262626" strokeWidth="6" fill="none"/>
  <circle cx="32" cy="32" r={r} stroke={color} strokeWidth="6" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c*(1-p)} transform="rotate(-90 32 32)"/>
  <text x="32" y="37" textAnchor="middle" fill="#fff" fontSize="15" fontWeight="800">{children}</text>
 </svg>;
}

function BigRing({value,max,label,sub}){
 const r=42,c=2*Math.PI*r,p=Math.max(0,Math.min(1,max?value/max:0));
 return <svg className="shsRing" viewBox="0 0 100 100" aria-hidden="true">
  <circle cx="50" cy="50" r={r} stroke="#262626" strokeWidth="10" fill="none"/>
  <circle cx="50" cy="50" r={r} stroke="var(--y)" strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c*(1-p)} transform="rotate(-90 50 50)"/>
  <text x="50" y="50" textAnchor="middle" fill="#fff" fontSize="17" fontWeight="800">{label}</text>
  <text x="50" y="65" textAnchor="middle" fill="#9ca3af" fontSize="9">{sub}</text>
 </svg>;
}

// Régua do peso: início, agora e objetivo; a parte que falta percorrer fica mais escura.
export function WeightRuler({start,now,goal,startDate}){
 const lo=Math.floor(Math.min(start,now,goal)-1.5),hi=Math.ceil(Math.max(start,now,goal)+1.5);
 const span=Math.max(1,hi-lo);
 const pos=v=>((v-lo)/span)*100;
 const ticks=[];for(let v=lo;v<=hi;v++)ticks.push(v);
 const major=span>30?10:5;
 const from=Math.min(pos(now),pos(goal)),to=Math.max(pos(now),pos(goal));
 const fmt=v=>num(v,1);
 const startLabel=startDate?new Date(startDate+'T12:00:00Z').toLocaleDateString('pt-PT',{day:'numeric',month:'2-digit',timeZone:'UTC'}):'';
 const flags=[{v:goal,t:fmt(goal)},{v:now,t:fmt(now)+' kg',cls:'now'},{v:start,t:fmt(start)}];
 return <div className="shRuler">
  <div className="shRulerFlags">{flags.filter((f,i)=>i<2||(Math.abs(pos(start)-pos(now))>14&&Math.abs(pos(start)-pos(goal))>14)).map((f,i)=><span key={i} className={f.cls||''} style={{left:pos(f.v)+'%'}}>{f.t}</span>)}</div>
  <div className="shRulerBar">
   <i className="shRulerDone" style={{left:from+'%',width:(to-from)+'%'}}/>
   {ticks.map(v=><b key={v} className={v%major===0?'major':''} style={{left:pos(v)+'%'}}>{v%major===0&&<small>{v}</small>}</b>)}
   {[start,now,goal].map((v,i)=><em key={i} style={{left:pos(v)+'%'}}/>)}
  </div>
  <div className="shRulerLegend">
   <span>Início{startLabel?' ('+startLabel+')':''}: <b>{fmt(start)} kg</b></span>
   <span>Agora: <b>{fmt(now)} kg</b></span>
   <span>Objetivo: <b>{fmt(goal)} kg</b></span>
  </div>
 </div>;
}

function nextWorkout(plan,completions){
 const sessions=plan?.sessions||[];
 if(!sessions.length)return null;
 const done=[...(completions||[])].filter(c=>c.planId===plan.id&&c.sessionId).sort((a,b)=>String(b.completedOn).localeCompare(String(a.completedOn)))[0];
 const idx=done?sessions.findIndex(s=>s.id===done.sessionId):-1;
 return sessions[(idx+1)%sessions.length];
}
const itemName=item=>item.exercise?.name||item.manualName||'Exercício';
function itemDose(item){
 const sets=item.sets?item.sets+' × ':'';
 if(item.reps)return sets+item.reps;
 if(item.durationSeconds)return sets+item.durationSeconds+' s';
 return item.sets?item.sets+' séries':'';
}

// ---------- Início do aluno ----------
export function StudentHome({student,plans=[],assessments=[],completions=[],onNavigate,children}){
 const key='student-home-v3:'+student.id;
 const cached=readViewCache(key)||{};
 const [agenda,setAgenda]=useState(cached.agenda||null);
 const [challenge,setChallenge]=useState(cached.challenge||null);
 const [pay,setPay]=useState(cached.pay||null);
 useEffect(()=>{
  let alive=true;
  Promise.all([loadAgenda(student.id).catch(()=>null),loadChallenge(student.id).catch(()=>null),loadPaymentStatus().catch(()=>null)]).then(([a,c,p])=>{
   if(!alive)return;setAgenda(a);setChallenge(c);setPay(p);writeViewCache(key,{agenda:a,challenge:c,pay:p});
  });
  return()=>{alive=false;};
 },[student.id]);

 const firstName=(student.name||'').split(' ')[0];
 const today=todayLisbonDate();
 const dateLine=new Date(today+'T12:00:00Z').toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
 const plan=plans.filter(p=>p.studentId===student.id&&p.active&&p.status!=='archived'&&p.status!=='draft').sort((a,b)=>String(b.startDate||b.createdAt).localeCompare(String(a.startDate||a.createdAt)))[0];
 const workout=nextWorkout(plan,completions);
 const items=(workout?.blocks||[]).flatMap(b=>b.items||[]);
 const weekStart=monday(today);
 const weekCompletions=completions.filter(c=>c.completedOn>=weekStart&&c.completedOn<=today).length;
 const weekTarget=Math.max(plan?.sessions?.length||3,1);
 const model=useMemo(()=>assessmentModel(assessments,student.goalWeightKg),[assessments,student.goalWeightKg]);
 const trainerPhone=student.primaryTrainer?.whatsappPhone;
 const trainerUrl=trainerPhone?`https://wa.me/${String(trainerPhone).replace(/\D/g,'').replace(/^(\d{9})$/,'351$1')}?text=${encodeURIComponent('Olá '+(student.primaryTrainer?.name||'')+', sou '+student.name+'.')}`:'';
 const next=agenda?.next;
 const cj=challenge?.joined;
 const barMax=cj?Math.max(...cj.days.map(d=>d.value),cj.daily||0,1):1;
 const endTime=next?lisbon(new Date(new Date(next.starts_at).getTime()+next.duration*60000).toISOString(),{hour:'2-digit',minute:'2-digit'}):'';

 const weekday=lisbon(today+'T12:00:00Z',{weekday:'long'}).split('-')[0];
 const shortDate=new Date(today+'T12:00:00Z').toLocaleDateString('pt-PT',{day:'numeric',month:'short',timeZone:'UTC'}).replace('.','');
 const isToday=next&&lisbonDay(next.starts_at)===today;
 const left=cj&&cj.daily?Math.max(0,cj.daily-cj.today):0;
 const pct=cj?Math.min(100,Math.round(cj.total/Math.max(cj.target,1)*100)):0;

 return <div className="shHome shB">
  <section className="shBHero">
   <div className="shBHi"><small>{greeting()}, {firstName} · {weekday}, {shortDate}</small>{trainerUrl&&<a className="shTalk" href={trainerUrl} target="_blank" rel="noopener noreferrer" aria-label="Falar com o professor"><MessageCircle size={17}/></a>}</div>
   {agenda?.enabled!==false&&(next?<button type="button" className="shBSession" onClick={()=>onNavigate?.('agenda')}>
     <span className="shBDate"><small>{isToday?'HOJE':lisbon(next.starts_at,{weekday:'short'}).replace('.','').toUpperCase()}</small><b>{lisbon(next.starts_at,{hour:'2-digit',minute:'2-digit'})}</b></span>
     <span className="shBInfo"><b>{sessionKinds[next.kind]||'Sessão'}</b><small>{isToday?'':lisbon(next.starts_at,{day:'numeric',month:'short'}).replace('.','')+' · '}{lisbon(next.starts_at,{hour:'2-digit',minute:'2-digit'})} – {endTime}{next.location?' · '+next.location:''}{next.pack?' · pack '+next.pack.used+'/'+next.pack.total:''}</small></span>
     <ChevronRight size={17} className="shBChev"/>
    </button>:<p className="shBNone">Sem sessões marcadas.</p>)}
  </section>

  {pay?.overdue>0&&<button type="button" className="shAlert" onClick={()=>onNavigate?.('payments')}><b>{euro(pay.overdueCents)} em atraso</b><span>Ver pagamentos <ChevronRight size={15}/></span></button>}

  <section className="shBRow">
   <button type="button" className="shBRowMain" onClick={()=>onNavigate?.('plans')}>
    <b>{workout?workout.title:'Treino'}</b>
    <small>{workout?[items.length?items.length+(items.length===1?' exercício':' exercícios'):null,plan.sessions.length>1?(plan.sessions.indexOf(workout)+1)+' de '+plan.sessions.length:null].filter(Boolean).join(' · '):'O teu plano está a ser preparado'}</small>
   </button>
   {workout&&<button type="button" className="shBGo" onClick={()=>onNavigate?.('plans')}>Começar</button>}
  </section>

  {cj&&<button type="button" className="shBChallenge" onClick={()=>onNavigate?.('challenges',{challengeId:cj.id})}>
   <span className="shBChTop"><b>{cj.title}</b>{cj.rank?<em>{cj.rank}.º <ChevronRight size={14}/></em>:<ChevronRight size={14}/>}</span>
   <span className="shBBar"><i style={{width:pct+'%'}}/></span>
   <small>{num(cj.total)} / {num(cj.target)}{cj.daily?(left?` · faltam ${num(left)} hoje`:' · meta de hoje feita ✓'):''}</small>
  </button>}
  {challenge?.open&&<button type="button" className="shsOpen" onClick={()=>onNavigate?.('challenges')}><span><small>Novo desafio</small><b>{challenge.open.title}</b></span><em>Aceitar</em></button>}

  {children}

  {model&&<section className="shCardBlock">
   <div className="shHead"><h2>O teu objetivo</h2><button type="button" onClick={()=>onNavigate?.('assessments')}>Ver progresso ›</button></div>
   {model.ruler&&<><h3 className="shSub">Peso</h3><WeightRuler {...model.ruler}/></>}
   <p className="shMuted">Última avaliação, {new Date(model.lastDate+'T12:00:00Z').toLocaleDateString('pt-PT',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})}</p>
   <div className="shMetrics">{model.metrics.map(m=><div key={m.key}>
    <small>{m.label}</small>
    <strong>{num(m.now,1)}<span> {m.unit}</span></strong>
    {m.delta!=null&&m.delta!==0&&<em className={m.good?'good':'bad'}>{m.delta<0?'↓':'↑'} {num(Math.abs(m.delta),1)} {m.unit}</em>}
   </div>)}</div>
  </section>}
 </div>;
}

export default function StudentHomeStrip(){return null;}
