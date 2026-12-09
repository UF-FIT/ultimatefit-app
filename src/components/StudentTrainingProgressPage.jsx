import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, Dumbbell, Search, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import '../styles/student-training-progress-page.css';

const aliases = {
  core:'Abdominais', abdominal:'Abdominais', abdominais:'Abdominais',
  peito:'Peito', peitoral:'Peito',
  posterior:'Isquiotibiais', posteriores:'Isquiotibiais', 'posterior da coxa':'Isquiotibiais', 'posteriores da coxa':'Isquiotibiais', isquiotibiais:'Isquiotibiais',
  quadriceps:'Quadríceps', gluteo:'Glúteos', gluteos:'Glúteos',
  adutor:'Adutores', adutores:'Adutores', abdutor:'Abdutores', abdutores:'Abdutores',
  ombro:'Ombros', ombros:'Ombros', bicep:'Bíceps', biceps:'Bíceps', tricep:'Tríceps', triceps:'Tríceps',
  trapezio:'Trapézio', trapezios:'Trapézio', costas:'Costas', dorsal:'Costas', dorsais:'Costas',
  antebraco:'Antebraço', lombar:'Lombar', perna:'Pernas', pernas:'Pernas',
  gemeo:'Gémeos', gemeos:'Gémeos', panturrilha:'Gémeos', panturrilhas:'Gémeos',
};

// Boneco frente/costas: cada músculo acende a amarelo conforme o volume do mês (mais vivo = mais volume).
const SILHOUETTE="M60 34 C55 34 53 37 53 41 L52 44 C44 45 37 47 33 51 C29 55 27 61 27 69 L25 92 C24 104 22 116 20 128 L17 148 C16 153 17 157 20 158 C23 159 24 156 25 151 L29 130 C31 118 33 108 35 98 L37 86 L38 100 C38 112 37 124 36 134 C35 146 35 158 37 172 L39 202 C40 216 39 230 39 242 C39 248 41 251 45 251 L49 251 C52 251 52 247 51 242 C51 228 51 214 53 202 C55 186 56 170 57 156 L58 146 L60 146 Z";
const FRONT={"trapezio": "M53 42 C51 46 46 48 42 49 L52 49 C55 47 56 44 56 42 Z", "ombros": "M41 50 C34 50 29 55 28 62 C27 68 29 73 31 75 C33 67 37 61 43 57 C44 54 43 51 41 50 Z", "peito": "M59 52 C53 50 47 51 44 55 C40 59 39 64 40 69 C46 73 53 74 59 71 Z", "biceps": "M31 77 C29 84 28 91 29 97 C31 99 34 98 35 95 C37 88 38 80 37 72 C35 72 32 74 31 77 Z", "antebraco": "M28 101 C26 112 24 122 22 131 C24 134 27 133 28 130 C30 121 32 111 34 101 C32 98 29 98 28 101 Z", "abdominais": "M59 76 L51 76 C50 76 49 77 49 78 L49 86 C49 87 50 88 51 88 L59 88 Z M59 90 L51 90 C50 90 49 91 49 92 L49 100 C49 101 50 102 51 102 L59 102 Z M59 104 L51 104 C50 104 49 105 49 106 L50 115 C51 120 55 126 59 128 Z M47 78 C44 82 43 90 43 98 C43 108 45 116 48 121 L47 104 L47 80 Z", "pernas": "M38 142 C36 154 36 168 38 182 C40 190 43 195 46 194 C46 180 46 164 47 148 C45 144 42 141 38 142 Z M49 146 C48 162 48 178 49 194 C53 194 55 186 56 174 C57 162 57 152 56 145 C54 142 51 143 49 146 Z", "gemeos": "M41 206 C40 216 40 226 42 236 C44 238 47 238 48 235 C50 226 50 214 49 205 C46 202 43 202 41 206 Z"};
const BACK={"trapezio": "M60 38 L55 41 C52 45 47 48 42 50 C48 53 53 58 56 64 C58 68 59 72 60 74 Z", "ombros": "M41 50 C34 50 29 55 28 62 C27 68 29 73 31 75 C33 67 37 61 43 57 C44 54 43 51 41 50 Z", "costas": "M58 76 C54 70 49 63 44 58 C40 64 39 72 40 82 C42 94 47 104 53 110 L58 112 Z", "costas2": "M58 114 L52 113 C50 118 50 123 51 127 L58 127 Z", "triceps": "M31 77 C29 84 28 91 29 97 C31 99 34 98 35 95 C37 88 38 80 37 72 C35 72 32 74 31 77 Z", "antebraco": "M28 101 C26 112 24 122 22 131 C24 134 27 133 28 130 C30 121 32 111 34 101 C32 98 29 98 28 101 Z", "gluteos": "M59 130 C52 128 45 129 41 134 C37 140 37 148 41 153 C47 157 54 157 59 153 Z", "pernas": "M40 158 C38 168 38 178 40 188 C42 194 46 197 50 195 C53 190 55 180 56 170 C56 164 56 160 56 157 C51 159 45 159 40 158 Z", "gemeos": "M41 204 C38 212 38 222 41 230 C44 234 48 233 49 229 C51 221 51 211 49 204 C46 200 43 200 41 204 Z"};
const muscleLabels={costas:'Costas',peito:'Peito',triceps:'Tríceps',biceps:'Bíceps',abdominais:'Abdómen',gluteos:'Glúteos',trapezio:'Trapézio',ombros:'Ombros',antebraco:'Antebraço',pernas:'Pernas',gemeos:'Gémeos',outros:'Outros'};
const MIRROR='matrix(-1 0 0 1 120 0)';

function normalize(value='') {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
    .replace(/&/g,' ').replace(/[^a-z0-9]+/g,' ').replace(/\s+/g,' ').trim();
}
function groupName(value='') { const key=normalize(value); return aliases[key] || String(value||'Outro').trim() || 'Outro'; }
function bucket(value='') {
  const key=normalize(groupName(value));
  if(['costas','dorsal','dorsais','lombar'].includes(key)) return 'costas';
  if(['peito','peitoral'].includes(key)) return 'peito';
  if(['triceps','tricep'].includes(key)) return 'triceps';
  if(['biceps','bicep'].includes(key)) return 'biceps';
  if(['abdominais','abdominal','core'].includes(key)) return 'abdominais';
  if(['gluteos','gluteo'].includes(key)) return 'gluteos';
  if(['trapezio','trapezios'].includes(key)) return 'trapezio';
  if(['ombros','ombro'].includes(key)) return 'ombros';
  if(['antebraco'].includes(key)) return 'antebraco';
  if(['quadriceps','isquiotibiais','posterior','posteriores','adutores','adutor','abdutores','abdutor','pernas','perna'].includes(key)) return 'pernas';
  if(['gemeos','gemeo','panturrilha','panturrilhas'].includes(key)) return 'gemeos';
  return 'outros';
}
function iso(date){return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;}
function monthWindow(offset=0){
  const now=new Date();
  const start=new Date(now.getFullYear(),now.getMonth()+offset,1,12);
  const end=new Date(start.getFullYear(),start.getMonth()+1,1,12);
  return {startIso:iso(start),endIso:iso(end),label:new Intl.DateTimeFormat('pt-PT',{month:'long',year:'numeric'}).format(start).replace(/^./,c=>c.toUpperCase())};
}
function kg(value){return new Intl.NumberFormat('pt-PT',{maximumFractionDigits:0}).format(Math.round(Number(value)||0));}
function aggregate(records, mode){
  const map=new Map();
  records.forEach(record=>{
    const name=mode==='exercise' ? (record.exercise_name||'Exercício') : groupName(record.muscle_group);
    if(!map.has(name)) map.set(name,{name,total:0,latestWeight:null,latestDate:''});
    const row=map.get(name);
    row.total+=Number(record.volume_kg||0);
    if(record.weight_kg!=null && (!row.latestDate || record.completed_on>=row.latestDate)){
      row.latestDate=record.completed_on; row.latestWeight=Number(record.weight_kg);
    }
  });
  return [...map.values()].sort((a,b)=>b.total-a.total || a.name.localeCompare(b.name,'pt'));
}
function distribution(records){
  const totals={};
  records.forEach(record=>{const key=bucket(record.muscle_group);totals[key]=(totals[key]||0)+Math.max(0,Number(record.volume_kg||0));});
  return totals;
}

function Figure({regions,totals,max,label}){
  const fill=key=>{const v=totals[key.replace(/2$/,'')]||0;return v?{fill:'#facc15',fillOpacity:(.16+.84*v/max).toFixed(2)}:{fill:'#2a2a2f'};};
  const half=flip=><g transform={flip?MIRROR:undefined} key={flip?'r':'l'}>{Object.entries(regions).map(([key,d])=><path key={key} d={d} className="m" style={fill(key)}/>)}</g>;
  return <figure className="ufPgFig">
    <svg viewBox="0 0 120 256" aria-hidden="true">
      <ellipse cx="60" cy="18" rx="10.5" ry="13" className="sil"/>
      <path d={SILHOUETTE} className="sil"/><path d={SILHOUETTE} className="sil" transform={MIRROR}/>
      <path d={SILHOUETTE} className="silf"/><path d={SILHOUETTE} className="silf" transform={MIRROR}/>
      {half(false)}{half(true)}
    </svg>
    <figcaption>{label}</figcaption>
  </figure>;
}

function BodyHeat({records}){
  const totals=useMemo(()=>distribution(records),[records]);
  const ranked=Object.entries(totals).filter(([,v])=>v>0).sort((a,b)=>b[1]-a[1]);
  const max=Math.max(1,...ranked.map(([,v])=>v));
  return <div className="ufPgCard ufPgBody">
    <div className="ufPgFigs"><Figure regions={FRONT} totals={totals} max={max} label="Frente"/><Figure regions={BACK} totals={totals} max={max} label="Costas"/></div>
    <div className="ufPgScale"><span>menos</span><i/><span>mais volume</span></div>
    {ranked.length ? <div className="ufPgLegend">{ranked.map(([key,v])=><div key={key}><i style={{opacity:(.2+.8*v/max).toFixed(2)}}/><span>{muscleLabels[key]||key}</span><b>{kg(v)} kg</b></div>)}</div>
      : <p className="ufPgEmptyLine">Ainda sem treinos registados neste mês.</p>}
  </div>;
}

function MuscleBars({rows}){
  const max=Math.max(1,...rows.map(row=>row.total));
  if(!rows.length)return <Empty text="Ainda sem registos neste mês"/>;
  return <div className="ufPgCard">{rows.map(row=><div className="ufPgBar" key={row.name}><span title={row.name}>{row.name}</span><i><em style={{width:`${row.total?Math.max(3,row.total/max*100):0}%`}}/></i><b>{kg(row.total)} kg</b></div>)}</div>;
}

function Exercises({rows,history,query}){
  const filtered=rows.filter(row=>!query||normalize(row.name).includes(normalize(query)));
  if(!filtered.length)return <Empty text={query?'Nenhum exercício com esse nome':'Ainda sem exercícios registados neste mês'}/>;
  return <div className="ufPgCard">{filtered.map(row=>{
    const h=history.get(row.name)||{};
    const diff=h.last!=null&&h.prev!=null?Math.round(h.last-h.prev):null;
    return <div className="ufPgEx" key={row.name}>
      <span><b>{row.name}</b><small>{row.latestWeight!=null?`Última carga ${kg(row.latestWeight)} kg · `:''}{kg(row.total)} kg no mês</small></span>
      {diff!=null&&<em className={diff>0?'up':diff<0?'down':''}>{diff>0?`+${diff} kg`:diff<0?`${diff} kg`:'igual'}</em>}
    </div>;
  })}</div>;
}

function Empty({text}){return <div className="ufPgCard ufPgEmpty"><Dumbbell size={26}/><b>{text}</b></div>;}

// Carga da última sessão vs. sessão anterior, por exercício (todo o histórico).
function loadHistory(records){
  const byName=new Map();
  records.forEach(r=>{if(r.weight_kg==null)return;const name=r.exercise_name||'Exercício';if(!byName.has(name))byName.set(name,new Map());const days=byName.get(name);days.set(r.completed_on,Math.max(days.get(r.completed_on)||0,Number(r.weight_kg)));});
  const out=new Map();
  byName.forEach((days,name)=>{const sorted=[...days.entries()].sort((a,b)=>a[0].localeCompare(b[0]));out.set(name,{last:sorted.at(-1)?.[1]??null,prev:sorted.length>1?sorted.at(-2)[1]:null});});
  return out;
}

const tabs=[['body','Corpo'],['muscles','Músculos'],['exercises','Exercícios']];

export default function StudentTrainingProgressPage({studentId,onBack,week}) {
  const [tab,setTab]=useState('body');
  const [offset,setOffset]=useState(0);
  const [records,setRecords]=useState([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [searchOpen,setSearchOpen]=useState(false);
  const [query,setQuery]=useState('');

  useEffect(()=>{
    let cancelled=false; setLoading(true); setError('');
    supabase.from('workout_run_set_results').select('exercise_name,muscle_group,weight_kg,volume_kg,completed_on,created_at,run_id,completion_id,workout_item_id,set_index').eq('student_id',studentId).order('completed_on',{ascending:true}).then(result=>{
      if(cancelled)return;
      if(result.error){setError(result.error.message||'Não foi possível carregar o teu progresso.');setRecords([]);return;}
      setRecords(result.data||[]);
    }).finally(()=>{if(!cancelled)setLoading(false);});
    return ()=>{cancelled=true;};
  },[studentId]);

  const view=useMemo(()=>{
    const window=monthWindow(offset);
    const monthRecords=records.filter(record=>record.completed_on>=window.startIso&&record.completed_on<window.endIso);
    const sessions=new Set(monthRecords.map(r=>r.completion_id||r.run_id||r.completed_on)).size;
    const volume=monthRecords.reduce((sum,r)=>sum+Math.max(0,Number(r.volume_kg||0)),0);
    return {window,monthRecords,sessions,volume,sets:monthRecords.length,muscleRows:aggregate(monthRecords,'muscle'),exerciseRows:aggregate(monthRecords,'exercise')};
  },[records,offset]);
  const history=useMemo(()=>loadHistory(records),[records]);

  return <section className="ufPgPage">
    <header className="ufPgHead">
      <button type="button" onClick={onBack} aria-label="Voltar"><ArrowLeft size={20}/></button>
      <h1>Meu progresso</h1>
      <button type="button" className={searchOpen?'on':''} onClick={()=>{setSearchOpen(v=>!v);setTab('exercises');}} aria-label="Pesquisar exercício"><Search size={18}/></button>
    </header>

    {searchOpen && <div className="ufPgSearch"><Search size={16}/><input autoFocus value={query} onChange={event=>setQuery(event.target.value)} placeholder="Pesquisar exercício"/>{query&&<button type="button" onClick={()=>setQuery('')} aria-label="Limpar"><X size={16}/></button>}</div>}

    <div className="ufPgMonth">
      <button type="button" onClick={()=>setOffset(value=>value-1)} aria-label="Mês anterior"><ChevronLeft size={18}/></button>
      <b>{view.window.label}</b>
      <button type="button" disabled={offset>=0} onClick={()=>setOffset(value=>Math.min(0,value+1))} aria-label="Mês seguinte"><ChevronRight size={18}/></button>
    </div>

    {week && <div className="ufPgWeek">{week}</div>}

    <div className="ufPgStats">
      <div><b>{view.sessions}</b><small>{view.sessions===1?'treino':'treinos'}</small></div>
      <div><b>{kg(view.volume)}<i>kg</i></b><small>volume</small></div>
      <div><b>{view.sets}</b><small>séries</small></div>
    </div>

    <div className="ufPgTabs" role="tablist">{tabs.map(([key,label])=><button type="button" role="tab" key={key} aria-selected={tab===key} className={tab===key?'on':''} onClick={()=>setTab(key)}>{label}</button>)}</div>

    {loading ? <div className="ufPgState">A carregar o teu progresso…</div>
      : error ? <div className="ufPgState error">{error}</div>
      : tab==='body' ? <BodyHeat records={view.monthRecords}/>
      : tab==='muscles' ? <MuscleBars rows={view.muscleRows}/>
      : <Exercises rows={view.exerciseRows} history={history} query={query}/>}
  </section>;
}
