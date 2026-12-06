import React,{useEffect,useState} from 'react';
import {ChevronRight,Plus,Trophy} from 'lucide-react';
import {agendaRpc,addDays,monday,sessionKinds,todayLisbonDate} from '../lib/agenda';
import {fetchChallenges,fetchChallengeLeaderboard,fetchChallengeRecords} from '../lib/challenges';
import {paymentRpc} from '../lib/payments';
import {readViewCache,writeViewCache} from '../lib/viewCache';
import '../styles/student-home-strip.css';

const num=v=>Number(v||0).toLocaleString('pt-PT',{maximumFractionDigits:1});
const weekdayShort=['D','S','T','Q','Q','S','S'];

function sessionLabel(iso){
 const date=new Date(iso);
 const day=new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',weekday:'short'}).format(date).replace('.','');
 const time=new Intl.DateTimeFormat('pt-PT',{timeZone:'Europe/Lisbon',hour:'2-digit',minute:'2-digit'}).format(date);
 const today=todayLisbonDate();
 const local=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Lisbon'}).format(date);
 return {day:local===today?'Hoje':local===addDays(today,1)?'Amanhã':day.charAt(0).toUpperCase()+day.slice(1),time};
}

async function loadNextSession(studentId){
 const mode=await paymentRpc('student_module_access',{p_module:'agenda'});
 if(mode==='none')return null;
 const week=monday(todayLisbonDate());
 const [a,b]=await Promise.all([agendaRpc('pt_snapshot',{p_week:week}),agendaRpc('pt_snapshot',{p_week:addDays(week,7)})]);
 const now=Date.now();
 const attendance=[...(a.attendance||[]),...(b.attendance||[])].filter(x=>x.student_id===studentId&&x.status!=='cancelled');
 const sessions=[...(a.sessions||[]),...(b.sessions||[])].filter(s=>new Date(s.starts_at).getTime()>now&&attendance.some(x=>x.session_id===s.id));
 const next=sessions.sort((x,y)=>x.starts_at.localeCompare(y.starts_at))[0];
 if(!next)return null;
 const att=attendance.find(x=>x.session_id===next.id);
 const pack=att?.pack_id?[...(a.packs||[]),...(b.packs||[])].find(p=>p.id===att.pack_id):null;
 return {starts_at:next.starts_at,kind:next.kind,pack:pack?{used:Number(pack.used||0),total:Number(pack.total||0)}:null};
}

async function loadChallenge(studentId){
 const list=await fetchChallenges();
 const today=todayLisbonDate();
 const active=list.filter(c=>c.status==='active'&&c.start_date<=today&&c.end_date>=today);
 const joined=active.find(c=>(c.challenge_participants||[]).some(p=>p.student_id===studentId&&p.status==='active'));
 if(!joined){const open=active[0];return open?{open:{id:open.id,title:open.title,target:Number(open.target_total)}}:null;}
 const participant=joined.challenge_participants.find(p=>p.student_id===studentId);
 const [records,board]=await Promise.all([fetchChallengeRecords(participant.id),fetchChallengeLeaderboard(joined.id).catch(()=>[])]);
 const rankIndex=board.findIndex(r=>r.student_id===studentId);
 const total=rankIndex>=0?Number(board[rankIndex].total_value||0):records.reduce((s,r)=>s+Number(r.value||0),0);
 const byDay=new Map(records.map(r=>[r.record_date,Number(r.value||0)]));
 const days=Array.from({length:7},(_,i)=>{const d=addDays(today,i-6);return {date:d,value:byDay.get(d)||0,label:weekdayShort[new Date(d+'T12:00:00Z').getUTCDay()]};});
 return {joined:{id:joined.id,title:joined.title,target:Number(joined.target_total),daily:joined.daily_target!=null?Number(joined.daily_target):null,total,rank:rankIndex>=0?rankIndex+1:null,days,today:byDay.get(today)||0}};
}

function Ring({value,max,label,sub}){
 const r=42,c=2*Math.PI*r,p=Math.max(0,Math.min(1,max?value/max:0));
 return <svg className="shsRing" viewBox="0 0 100 100" aria-hidden="true">
  <circle cx="50" cy="50" r={r} stroke="#262626" strokeWidth="10" fill="none"/>
  <circle cx="50" cy="50" r={r} stroke="var(--y)" strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c*(1-p)} transform="rotate(-90 50 50)"/>
  <text x="50" y="50" textAnchor="middle" fill="#fff" fontSize="17" fontWeight="800">{label}</text>
  <text x="50" y="65" textAnchor="middle" fill="#9ca3af" fontSize="9">{sub}</text>
 </svg>;
}

// Faixa do topo do Início do aluno: próxima sessão e desafio em curso, com números grandes e gráficos.
export default function StudentHomeStrip({student,onNavigate}){
 const key='student-home:'+student.id;
 const [state,setState]=useState(()=>readViewCache(key)||{next:null,challenge:null});
 useEffect(()=>{
  let alive=true;
  Promise.all([loadNextSession(student.id).catch(()=>null),loadChallenge(student.id).catch(()=>null)]).then(([next,challenge])=>{
   if(!alive)return;const value={next,challenge};setState(value);writeViewCache(key,value);
  });
  return()=>{alive=false;};
 },[student.id]);
 const {next,challenge}=state;
 if(!next&&!challenge)return null;
 const max=challenge?.joined?Math.max(...challenge.joined.days.map(d=>d.value),challenge.joined.daily||0,1):1;
 return <section className="shs">
  {next&&(()=>{const l=sessionLabel(next.starts_at);return <button type="button" className="shsNext" onClick={()=>onNavigate?.('agenda')}>
   <strong>{l.day}</strong>
   <span><b>{sessionKinds[next.kind]||'Sessão'} · {l.time}</b>{next.pack&&<small>Pack: {next.pack.used} de {next.pack.total} usadas</small>}</span>
   <i><ChevronRight size={18}/></i>
  </button>;})()}
  {challenge?.joined&&<article className="shsChallenge">
   <div className="shsChallengeTop">
    <Ring value={challenge.joined.total} max={challenge.joined.target} label={num(challenge.joined.total)} sub={'de '+num(challenge.joined.target)}/>
    <div><small>Desafio em curso</small><b>{challenge.joined.title}</b>{challenge.joined.rank&&<span className="shsChip">{challenge.joined.rank}.º lugar</span>}</div>
   </div>
   <div className="shsBars" aria-label="Registos dos últimos 7 dias">{challenge.joined.days.map(d=><div key={d.date} title={d.date+': '+num(d.value)}>
    <i className={d.value?'on':''} style={{height:Math.max(6,d.value/max*100)+'%'}}/><small>{d.label}</small>
   </div>)}</div>
   <div className="shsActions">
    <button type="button" className="primary" onClick={()=>onNavigate?.('challenges')}><Plus size={16}/> {challenge.joined.today?'Hoje: '+num(challenge.joined.today):'Registar hoje'}</button>
    <button type="button" className="secondary" onClick={()=>onNavigate?.('challenges')}><Trophy size={16}/> Ranking</button>
   </div>
  </article>}
  {challenge?.open&&<button type="button" className="shsOpen" onClick={()=>onNavigate?.('challenges')}>
   <span><small>Novo desafio</small><b>{challenge.open.title}</b></span><em>Aceitar</em>
  </button>}
 </section>;
}
