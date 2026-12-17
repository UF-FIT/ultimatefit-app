import React,{useEffect,useState} from 'react';
import {fetchAttendanceSummary,studentHistory,studentMonthSummary} from '../lib/attendance';
import '../styles/attendance.css';

const COLORS={good:'#34c77b',warn:'#F2A93B',bad:'#ef5350',none:'#8e8e93'};
const plural=(n,one,many)=>`${n} ${n===1?one:many}`;

// Carrega a assiduidade uma vez por ecrã (lista: 1 mês; ficha: 6 meses).
export function useAttendanceSummary(enabled,months=1){
 const [summary,setSummary]=useState(null);
 useEffect(()=>{if(!enabled)return;let on=true;fetchAttendanceSummary(months).then(s=>{if(on)setSummary(s);}).catch(()=>{});return()=>{on=false;};},[enabled,months]);
 return summary;
}

function Ring({done,missed,total,tone,label,size=52}){
 const r=size/2-5,L=2*Math.PI*r,c=size/2;
 const a=total?L*done/total:0,b=total?L*missed/total:0;
 return <svg className="ufAttRing" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
  <circle cx={c} cy={c} r={r} fill="none" stroke="#2a2a2e" strokeWidth="5"/>
  {a>0&&<circle cx={c} cy={c} r={r} fill="none" stroke={COLORS[tone]} strokeWidth="5" strokeDasharray={`${a} ${L}`} transform={`rotate(-90 ${c} ${c})`} strokeLinecap="round"/>}
  {b>0&&<circle cx={c} cy={c} r={r} fill="none" stroke={COLORS.bad} strokeWidth="5" strokeDasharray={`0 ${a+3} ${Math.max(b-3,1)} ${L}`} transform={`rotate(-90 ${c} ${c})`}/>}
  <text x={c} y={c+4.5} textAnchor="middle" fontWeight="800" fontSize={label.length>4?12:13.5} fill="#fff">{label}</text>
 </svg>;
}

// Proposta B: anel com presenças / previstas do mês corrente, à direita do cartão do aluno.
export function AttendanceRing({summary,studentId}){
 const s=studentMonthSummary(summary,studentId);
 if(!s)return null;
 if(s.kind==='pack')return <div className="ufAttMini" title="Sem aulas marcadas este mês">
  <span className="ufAttText">sem marcações<br/>pack em curso</span>
  <Ring done={s.used} missed={0} total={s.total} tone="none" label={`${s.used}/${s.total}`}/>
 </div>;
 const firstLine=s.absent?<b className="bad">{plural(s.absent,'falta','faltas')}</b>:s.unregistered?<span>{plural(s.unregistered,'por registar','por registar')}</span>:<span>sem faltas</span>;
 return <div className="ufAttMini" aria-label={`Este mês: ${s.present} de ${s.expected} aulas, ${plural(s.absent,'falta','faltas')}`}>
  <span className="ufAttText">{firstLine}<br/>{s.upcoming?`${s.upcoming} por vir`:'este mês'}</span>
  <Ring done={s.present} missed={s.absent} total={s.expected} tone={s.tone} label={`${s.present}/${s.expected}`}/>
 </div>;
}

// Ficha do aluno › Resumo: mês corrente em anel + últimos 6 meses em barras.
export function AttendanceProfileCard({studentId}){
 const summary=useAttendanceSummary(true,6);
 if(!summary)return null;
 const hist=studentHistory(summary,studentId,6);
 const cur=hist[hist.length-1];
 const totals=hist.reduce((t,m)=>({present:t.present+m.present,absent:t.absent+m.absent}),{present:0,absent:0});
 if(!totals.present&&!totals.absent&&!cur.expected)return null;
 const rate=totals.present+totals.absent?Math.round(100*totals.present/(totals.present+totals.absent)):null;
 const max=Math.max(1,...hist.map(m=>m.expected));
 return <section className="ufAttCard">
  <header><b>Assiduidade</b><small>Conta as aulas marcadas na Agenda</small></header>
  <div className="ufAttTop">
   <Ring done={cur.present} missed={cur.absent} total={cur.expected} tone={cur.tone} label={`${cur.present}/${cur.expected}`} size={64}/>
   <div className="ufAttFacts">
    <span><small>Este mês</small><b>{plural(cur.present,'aula','aulas')} de {cur.expected}</b></span>
    <span><small>Faltas este mês</small><b className={cur.absent?'bad':''}>{cur.absent}</b></span>
    <span><small>Presença (6 meses)</small><b className={rate==null?'':rate>=90?'good':rate>=70?'warn':'bad'}>{rate==null?'—':rate+'%'}</b></span>
   </div>
  </div>
  <div className="ufAttBars" role="img" aria-label="Presenças e faltas nos últimos 6 meses">
   {hist.map(m=><div key={m.key} className="ufAttBar"><div className="ufAttCol" style={{height:56}}>
     {m.upcoming+m.unregistered>0&&<i className="rest" style={{height:`${100*(m.upcoming+m.unregistered)/max}%`}}/>}
     {m.absent>0&&<i className="miss" style={{height:`${100*m.absent/max}%`}}/>}
     {m.present>0&&<i className="ok" style={{height:`${100*m.present/max}%`}}/>}
    </div><small>{m.label}</small><em>{m.expected?`${m.present}/${m.expected}`:'—'}</em></div>)}
  </div>
  <p className="ufAttLegend"><span><i className="ok"/>Presente</span><span><i className="miss"/>Faltou</span><span><i className="rest"/>Por vir / por registar</span></p>
 </section>;
}
