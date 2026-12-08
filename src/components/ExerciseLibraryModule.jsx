import React, { useEffect, useMemo, useRef, useState } from 'react';
import DetailBar from './DetailBar';
import PageLoader from './PageLoader';
import {
  Activity, Archive, BookOpen, CheckCircle2, Dumbbell, Edit3, Eye, Footprints,
  HeartPulse, Layers3, Move, PersonStanding, Plus, RefreshCw, Save, Search,
  Settings2, Sparkles, Upload, Video, X, ChevronRight, MoreHorizontal, Play
} from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import ExerciseMedia, { hasExerciseMedia } from './ExerciseMedia';
import {
  archiveExercise, archiveMuscleGroup, archiveWorkoutBlockType, canManageExerciseLibrary,
  createExercise, createMuscleGroup, createWorkoutBlockType, updateExercise,
  updateMuscleGroup, updateWorkoutBlockType, uploadExerciseMedia
} from '../lib/training';
import {
  automaticStretchingCatalog,
  applyAutomaticStretchingCatalog,
} from '../lib/stretching';
import {
  automaticStretchToExercise,
  fetchAutomaticStretchingCatalog,
  saveAutomaticStretchingCatalog,
} from '../lib/automaticStretchingSettings';
import '../styles/exercise-library-v2.css';
import '../styles/exercise-library-groups.css';

const categories = ['Força','Hipertrofia','Funcional','Cross Training','Mobilidade','Alongamento','Cardio','Pliometria','Estabilidade','Condicionamento','Prevenção'];
const difficulties = ['Iniciante','Intermédio','Avançado'];
const PAGE_SIZE = 36;
const iconOptions = [
  ['default','Genérico'],['abdominals','Abdominais'],['cardio','Cardio'],['biceps','Braços'],
  ['back','Tronco/Costas'],['glutes','Glúteos'],['mobility','Mobilidade'],['shoulders','Ombros'],
  ['chest','Peitoral'],['legs','Pernas'],['stretching','Alongamentos'],['functional','Funcional']
];

const iconMap = {
  default:Dumbbell, abdominals:Activity, cardio:HeartPulse, forearm:Dumbbell, biceps:Dumbbell,
  back:PersonStanding, glutes:Footprints, mobility:Move, shoulders:PersonStanding, chest:PersonStanding,
  legs:Footprints, stretching:Move, traps:PersonStanding, triceps:Dumbbell, quads:Footprints,
  hamstrings:Footprints, 'lower-back':Activity, calves:Footprints, functional:Layers3,
  adductors:Footprints, abductors:Footprints,
};

function isStretchingMobilityGroupName(name = '') {
  return /^(mobilidade|alongamentos|stretching\s*&\s*mobility)$/i.test(String(name).trim());
}

function displayGroupName(name = '') {
  return isStretchingMobilityGroupName(name) ? 'Stretching & Mobility' : name;
}

function preferredStretchingMobilityGroup(groups = []) {
  return groups.find(item => /^stretching\s*&\s*mobility$/i.test(item.name?.trim() || ''))
    || groups.find(item => /^mobilidade$/i.test(item.name?.trim() || ''))
    || groups.find(item => /^alongamentos$/i.test(item.name?.trim() || ''))
    || null;
}

function GroupIcon({ iconKey, size = 30 }) {
  const Icon = iconMap[iconKey] || Dumbbell;
  return <Icon size={size}/>;
}

function emptyExercise(groups, preferredGroup = null) {
  const first = preferredGroup || groups.find(item => item.active) || groups[0];
  return { id:'', name:'', description:'', group:first?.name || '', groupId:first?.id || '', secondaryMuscles:[], equipment:'', category:isStretchingMobilityGroupName(first?.name)?'Mobilidade':'Força', difficulty:'', instructions:'', mediaPath:'', mediaKind:'', externalMediaUrl:'', active:true };
}

function ExerciseForm({ initial, groups, onCancel, onSaved }) {
  const { refreshTraining } = useApp();
  const mergeGroups = groups.filter(item => isStretchingMobilityGroupName(item.name));
  const canonicalMobility = preferredStretchingMobilityGroup(mergeGroups);
  const initialIsLegacyMobility = mergeGroups.some(item => item.id === initial.groupId);
  const [draft,setDraft] = useState(()=>({...initial,groupId:initialIsLegacyMobility&&canonicalMobility?.id?canonicalMobility.id:initial.groupId}));
  const [file,setFile] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const activeGroups = groups
    .filter(item => item.active || item.id === draft.groupId)
    .filter(item => !isStretchingMobilityGroupName(item.name) || item.id === canonicalMobility?.id);
  function patch(key,value){setDraft(current=>({...current,[key]:value}))}
  async function submit(event){
    event.preventDefault(); setBusy(true); setError('');
    try{
      let mediaPath=draft.mediaPath; let mediaKind=draft.mediaKind;
      if(file){ const uploaded=await uploadExerciseMedia(file); mediaPath=uploaded.path; mediaKind=uploaded.kind; }
      const selectedGroup = groups.find(item => item.id === draft.groupId);
      if(!selectedGroup) throw new Error('Seleciona um grupo muscular.');
      const payload={...draft, group:selectedGroup.name, mediaPath,mediaKind};
      const saved=draft.id?await updateExercise(draft.id,payload):await createExercise(payload);
      await refreshTraining(); onSaved(saved.id);
    }catch(err){setError(err.message||'Não foi possível guardar o exercício.')}finally{setBusy(false)}
  }
  return <div className="exerciseFormPage">
    <DetailBar title={draft.id ? 'Editar exercício' : 'Novo exercício'} backLabel="Voltar à biblioteca" onBack={onCancel}/>
    <div className="heading"><div><span className="eyebrow">BIBLIOTECA DE EXERCÍCIOS</span><h1>{draft.id?'Editar exercício':'Novo exercício'}</h1><p>Podes usar imagem, GIF, vídeo próprio ou ligação YouTube/Vimeo.</p></div></div>
    {error&&<div className="errorBanner">{error}</div>}
    <form onSubmit={submit} className="card pad exerciseEditorForm">
      <div className="formGrid">
        <label className="wide">Nome*<input required value={draft.name} onChange={event=>patch('name',event.target.value)} placeholder="Ex.: Press de ombros com halteres"/></label>
        <label>Grupo muscular*<select required value={draft.groupId} onChange={event=>patch('groupId',event.target.value)}><option value="">Selecionar</option>{activeGroups.map(item=><option key={item.id} value={item.id}>{displayGroupName(item.name)}</option>)}</select></label>
        <label>Categoria<select value={draft.category} onChange={event=>patch('category',event.target.value)}><option value="">Sem categoria</option>{categories.map(item=><option key={item}>{item}</option>)}</select></label>
        <label>Equipamento<input value={draft.equipment} onChange={event=>patch('equipment',event.target.value)} placeholder="Barra, halteres, TRX…"/></label>
        <label>Dificuldade<select value={draft.difficulty} onChange={event=>patch('difficulty',event.target.value)}><option value="">Por definir</option>{difficulties.map(item=><option key={item}>{item}</option>)}</select></label>
        <label className="wide">Descrição<textarea value={draft.description} onChange={event=>patch('description',event.target.value)} placeholder="Resumo simples do exercício."/></label>
        <label className="wide">Instruções técnicas<textarea value={draft.instructions} onChange={event=>patch('instructions',event.target.value)} placeholder="Pontos de execução, erros a evitar, adaptações…"/></label>
        <div className="wide exerciseMediaUpload"><div><Video/><b>Demonstração</b><small>JPG/PNG/WebP são otimizados. GIF/MP4/WebM até 15 MB. Também podes usar YouTube ou Vimeo.</small></div><label className="secondary"><Upload size={16}/>Escolher ficheiro<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={event=>setFile(event.target.files?.[0]||null)} hidden/></label>{file&&<span>{file.name}</span>}</div>
        <label className="wide">Ou URL externa<input value={draft.externalMediaUrl} onChange={event=>patch('externalMediaUrl',event.target.value)} placeholder="https://youtube.com/… ou https://vimeo.com/…"/></label>
        <label className="exerciseActiveToggle"><input type="checkbox" checked={draft.active} onChange={event=>patch('active',event.target.checked)}/><span>Exercício ativo e disponível para novos planos</span></label>
      </div>
      <div className="modalActions"><button type="button" className="secondary" onClick={onCancel}>Cancelar</button><button className="primary" disabled={busy}><Save size={17}/>{busy?'A guardar…':'Guardar exercício'}</button></div>
    </form>
  </div>;
}

function AutomaticStretchEditor({ stretch, catalog, onCancel, onSaved }) {
  const [draft,setDraft]=useState({...stretch});
  const [file,setFile]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function submit(event){
    event.preventDefault(); setBusy(true); setError('');
    try{
      let mediaPath=draft.mediaPath||'';
      let mediaKind=draft.mediaKind||'';
      let externalMediaUrl=draft.externalMediaUrl||'';
      if(file){
        const uploaded=await uploadExerciseMedia(file);
        mediaPath=uploaded.path;
        mediaKind=uploaded.kind;
        externalMediaUrl='';
      }
      const next=catalog.map(item=>item.key===draft.key?{...item,...draft,mediaPath,mediaKind,externalMediaUrl}:item);
      const saved=await saveAutomaticStretchingCatalog(next);
      applyAutomaticStretchingCatalog(saved);
      onSaved(saved);
    }catch(err){setError(err.message||'Não foi possível guardar o alongamento automático.')}finally{setBusy(false)}
  }

  return <div className="exerciseFormPage">
    <DetailBar title={stretch.title} backLabel="Voltar aos alongamentos automáticos" onBack={onCancel}/>
    <div className="heading"><div><span className="eyebrow">RECUPERAÇÃO AUTOMÁTICA</span><h1>Editar · {stretch.title}</h1><p>Estas alterações serão usadas automaticamente nos planos de treino. Podes substituir a imagem atual por imagem, GIF ou vídeo.</p></div></div>
    {error&&<div className="errorBanner">{error}</div>}
    <form className="card pad exerciseEditorForm" onSubmit={submit}>
      <div className="formGrid">
        <label className="wide">Nome*<input required value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
        <label className="wide">Nome do movimento / subtítulo<input value={draft.subtitle||''} onChange={e=>setDraft({...draft,subtitle:e.target.value})} placeholder="Ex.: Deltoide cruzado"/></label>
        <label className="wide">Instruções<textarea value={draft.description||''} onChange={e=>setDraft({...draft,description:e.target.value})} rows="5"/></label>
        <div className="wide exerciseMediaUpload"><div><Video/><b>Imagem ou vídeo do alongamento</b><small>JPG/PNG/WebP, GIF, MP4 ou WebM. O ficheiro passa a substituir a imagem base atual.</small></div><label className="secondary"><Upload size={16}/>Escolher ficheiro<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm" onChange={e=>setFile(e.target.files?.[0]||null)} hidden/></label>{file&&<span>{file.name}</span>}</div>
        <label className="wide">Ou URL externa<input value={draft.externalMediaUrl||''} onChange={e=>setDraft({...draft,externalMediaUrl:e.target.value})} placeholder="YouTube, Vimeo ou URL direta de imagem/vídeo"/></label>
        <div className="wide autoStretchEditorPreview"><span className="eyebrow">PRÉ-VISUALIZAÇÃO ATUAL</span><div className="exerciseMedia"><ExerciseMedia exercise={automaticStretchToExercise(draft)} compact/></div></div>
      </div>
      <div className="modalActions"><button type="button" className="secondary" onClick={onCancel}>Cancelar</button><button className="primary" disabled={busy}><Save size={17}/>{busy?'A guardar…':'Guardar alterações'}</button></div>
    </form>
  </div>;
}

function MuscleGroupManager({ groups, exercises, onBack }) {
  const { refreshTraining } = useApp();
  const [editing,setEditing] = useState(null);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const mergeGroups = groups.filter(group=>isStretchingMobilityGroupName(group.name));
  const canonicalMobility = preferredStretchingMobilityGroup(mergeGroups);
  const mergeIds = new Set(mergeGroups.map(group=>group.id));
  const visibleGroups = groups.filter(group=>!isStretchingMobilityGroupName(group.name)||group.id===canonicalMobility?.id);
  const counts = Object.fromEntries(visibleGroups.map(group=>[
    group.id,
    exercises.filter(ex=>ex.active&&(group.id===canonicalMobility?.id?mergeIds.has(ex.groupId):ex.groupId===group.id)).length
  ]));
  const draft = editing || null;
  function startNew(){setEditing({id:'',name:'',iconKey:'default',sortOrder:100,active:true,system:false})}
  async function save(){
    if(!draft?.name?.trim()) return setError('Indica o nome do grupo muscular.');
    setError('');
    try{
      if(draft.id) await updateMuscleGroup(draft.id,draft); else await createMuscleGroup(draft);
      await refreshTraining(); setEditing(null); setNotice('Grupo muscular guardado.');
    }catch(err){setError(err.message||'Não foi possível guardar o grupo.')}
  }
  async function toggle(group){
    if(counts[group.id] > 0 && group.active) return setError('Este grupo ainda tem exercícios ativos. Move-os para outro grupo antes de o arquivar.');
    try{await archiveMuscleGroup(group.id,!group.active);await refreshTraining();setNotice(group.active?'Grupo arquivado.':'Grupo reativado.')}catch(err){setError(err.message)}
  }
  return <div className="libraryManagerPage">
    <DetailBar title="Grupos musculares" backLabel="Voltar à biblioteca" onBack={onBack}/>
    <div className="heading"><div><span className="eyebrow">BIBLIOTECA</span><h1>Grupos musculares</h1><p>Cria e organiza grupos para manter a biblioteca preparada para exercícios futuros.</p></div><button className="primary" onClick={startNew}><Plus size={17}/>Criar grupo muscular</button></div>
    {error&&<div className="errorBanner">{error}</div>}{notice&&<div className="successBanner"><CheckCircle2 size={17}/>{notice}</div>}
    {draft&&<div className="card pad libraryInlineEditor"><div className="formGrid"><label>Nome*<input value={draft.name} onChange={e=>setEditing({...draft,name:e.target.value})} placeholder="Ex.: Rotadores da coifa"/></label><label>Ícone<select value={draft.iconKey} onChange={e=>setEditing({...draft,iconKey:e.target.value})}>{iconOptions.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label><label>Ordem<input type="number" min="1" value={draft.sortOrder} onChange={e=>setEditing({...draft,sortOrder:e.target.value})}/></label></div><div className="modalActions"><button className="secondary" onClick={()=>setEditing(null)}>Cancelar</button><button className="primary" onClick={save}><Save size={16}/>Guardar</button></div></div>}
    <div className="muscleGroupManagerGrid">{visibleGroups.map(group=><article className={`card muscleGroupManageCard ${!group.active?'inactive':''}`} key={group.id}><div className="muscleGroupIcon"><GroupIcon iconKey={group.id===canonicalMobility?.id?'mobility':group.iconKey}/></div><div><h3>{displayGroupName(group.name)}</h3><small>{counts[group.id]||0} exercício(s){group.system?' · Base Ultimate Fit':''}</small></div><div className="exerciseCardActions"><button className="secondary" onClick={()=>setEditing({...group,name:displayGroupName(group.name)})}><Edit3 size={15}/>Editar</button><button className="secondary" onClick={()=>toggle(group)}>{group.active?<Archive size={15}/>:<RefreshCw size={15}/>} {group.active?'Arquivar':'Reativar'}</button></div></article>)}</div>
  </div>;
}

function SeriesTypeManager({ types, onBack }) {
  const { refreshTraining } = useApp();
  const [editing,setEditing] = useState(null);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  function startNew(){setEditing({code:'',name:'',description:'',iconKey:'layers',supportsRounds:true,sortOrder:100,active:true,system:false})}
  async function save(){
    if(!editing?.name?.trim()) return setError('Indica o nome da série especial.');
    try{
      if(editing.code) await updateWorkoutBlockType(editing.code,editing); else await createWorkoutBlockType(editing);
      await refreshTraining(); setEditing(null); setNotice('Tipo de série guardado.'); setError('');
    }catch(err){setError(err.message||'Não foi possível guardar a série especial.')}
  }
  async function toggle(type){
    if(type.system) return setError('As três séries base não podem ser arquivadas.');
    try{await archiveWorkoutBlockType(type.code,!type.active);await refreshTraining();setNotice(type.active?'Série especial arquivada.':'Série especial reativada.')}catch(err){setError(err.message)}
  }
  return <div className="libraryManagerPage">
    <DetailBar title="Séries especiais" backLabel="Voltar à biblioteca" onBack={onBack}/>
    <div className="heading"><div><span className="eyebrow">PLANOS DE TREINO</span><h1>Séries especiais</h1><p>Além de série normal, supersérie e circuito, podes criar formatos próprios para a tua equipa.</p></div><button className="primary" onClick={startNew}><Plus size={17}/>Criar série especial</button></div>
    {error&&<div className="errorBanner">{error}</div>}{notice&&<div className="successBanner"><CheckCircle2 size={17}/>{notice}</div>}
    {editing&&<div className="card pad libraryInlineEditor"><div className="formGrid"><label>Nome*<input value={editing.name} onChange={e=>setEditing({...editing,name:e.target.value})} placeholder="Ex.: Tri-set"/></label><label>Ordem<input type="number" min="1" value={editing.sortOrder} onChange={e=>setEditing({...editing,sortOrder:e.target.value})}/></label><label className="wide">Descrição<input value={editing.description} onChange={e=>setEditing({...editing,description:e.target.value})} placeholder="Como deve ser usada esta série?"/></label><label className="exerciseActiveToggle"><input type="checkbox" checked={editing.supportsRounds} onChange={e=>setEditing({...editing,supportsRounds:e.target.checked})}/><span>Permitir definir voltas/rondas e descanso após o bloco</span></label></div><div className="modalActions"><button className="secondary" onClick={()=>setEditing(null)}>Cancelar</button><button className="primary" onClick={save}><Save size={16}/>Guardar</button></div></div>}
    <div className="seriesTypeGrid">{types.map(type=><article className={`card pad seriesTypeCard ${!type.active?'inactive':''}`} key={type.code}><div className="seriesTypeTop"><div className="muscleGroupIcon"><Layers3/></div><div><h3>{type.name}</h3><small>{type.system?'Série base':'Série personalizada'}{type.supportsRounds?' · com voltas':''}</small></div></div><p>{type.description||'Sem descrição.'}</p><div className="exerciseCardActions"><button className="secondary" onClick={()=>setEditing({...type})}><Edit3 size={15}/>Editar</button>{!type.system&&<button className="secondary" onClick={()=>toggle(type)}>{type.active?<Archive size={15}/>:<RefreshCw size={15}/>} {type.active?'Arquivar':'Reativar'}</button>}</div></article>)}</div>
  </div>;
}

export default function ExerciseLibraryModule(){
  const {data,currentUser,refreshTraining,trainingLoading,trainingError}=useApp();
  const [canManage,setCanManage]=useState(currentUser.role==='admin');
  const [section,setSection]=useState('exercises');
  const [q,setQ]=useState('');
  const [group,setGroup]=useState('');
  const [menuOpen,setMenuOpen]=useState(false);
  const menuRef=useRef(null);
  const [status,setStatus]=useState('active');
  const [editing,setEditing]=useState(null);
  const [editingAuto,setEditingAuto]=useState(null);
  const [view,setView]=useState('library');
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [preview,setPreview]=useState(null);
  const [autoCatalog,setAutoCatalog]=useState(()=>automaticStretchingCatalog.map(item=>({...item})));
  const [visibleCount,setVisibleCount]=useState(PAGE_SIZE);

  useEffect(()=>{if(currentUser.role!=='aluno')canManageExerciseLibrary().then(setCanManage)},[currentUser.id,currentUser.role]);
  useEffect(()=>setVisibleCount(PAGE_SIZE),[q,group,status,section]);
  useEffect(()=>{
    let alive=true;
    fetchAutomaticStretchingCatalog().then(items=>{
      if(!alive)return;
      setAutoCatalog(items);
      applyAutomaticStretchingCatalog(items);
    }).catch(()=>{});
    return()=>{alive=false};
  },[]);

  const groups=(data.muscleGroups||[]).filter(item=>item.active).sort((a,b)=>a.sortOrder-b.sortOrder||a.name.localeCompare(b.name));
  const mergeGroups=groups.filter(item=>isStretchingMobilityGroupName(item.name));
  const canonicalMobility=preferredStretchingMobilityGroup(mergeGroups);
  const mergeGroupIds=new Set(mergeGroups.map(item=>item.id));
  const visualGroups=[
    ...groups.filter(item=>!isStretchingMobilityGroupName(item.name)),
    ...(canonicalMobility?[{...canonicalMobility,name:'Stretching & Mobility',iconKey:'mobility'}]:[]),
  ].sort((a,b)=>a.sortOrder-b.sortOrder||a.name.localeCompare(b.name));
  const baseExercises=data.exercises;
  const counts=Object.fromEntries(visualGroups.map(g=>[
    g.id,
    baseExercises.filter(ex=>ex.active&&(g.id===canonicalMobility?.id?(mergeGroupIds.has(ex.groupId)||isStretchingMobilityGroupName(ex.group)):ex.groupId===g.id)).length
  ]));
  const list=baseExercises.filter(exercise=>{
    const query=q.trim().toLowerCase();
    if(status==='active'&&!exercise.active)return false;
    if(status==='inactive'&&exercise.active)return false;
    if(group&&group!=='all'){
      const isMergedSelection=canonicalMobility&&group===canonicalMobility.id;
      if(isMergedSelection){
        if(!mergeGroupIds.has(exercise.groupId)&&!isStretchingMobilityGroupName(exercise.group))return false;
      }else if(exercise.groupId!==group)return false;
    }
    return !query
      ||exercise.name.toLowerCase().includes(query)
      ||(exercise.equipment||'').toLowerCase().includes(query)
      ||(exercise.category||'').toLowerCase().includes(query)
      ||(exercise.aliases||[]).some(alias=>alias.toLowerCase().includes(query));
  });
  const autoList=useMemo(()=>autoCatalog.filter(stretch=>{
    const query=q.trim().toLowerCase();
    return !query||`${stretch.title} ${stretch.subtitle} ${stretch.description}`.toLowerCase().includes(query);
  }),[autoCatalog,q]);

  useEffect(()=>{
    if(!menuOpen)return undefined;
    const close=event=>{if(!menuRef.current?.contains(event.target))setMenuOpen(false);};
    document.addEventListener('pointerdown',close);
    return()=>document.removeEventListener('pointerdown',close);
  },[menuOpen]);

  if(view==='groups')return <MuscleGroupManager groups={data.muscleGroups||[]} exercises={data.exercises} onBack={()=>setView('library')}/>;
  if(view==='series')return <SeriesTypeManager types={data.blockTypes||[]} onBack={()=>setView('library')}/>;
  if(editing)return <ExerciseForm initial={editing} groups={data.muscleGroups||[]} onCancel={()=>setEditing(null)} onSaved={()=>{setEditing(null);setNotice('Exercício guardado.')}}/>;
  if(editingAuto)return <AutomaticStretchEditor stretch={editingAuto} catalog={autoCatalog} onCancel={()=>setEditingAuto(null)} onSaved={items=>{setAutoCatalog(items);setEditingAuto(null);setNotice('Alongamento automático atualizado. A nova versão será usada nos planos de treino.')}}/>;

  async function toggle(exercise){
    setError('');
    try{await archiveExercise(exercise.id,!exercise.active);await refreshTraining();setNotice(exercise.active?'Exercício arquivado.':'Exercício reativado.')}catch(err){setError(err.message)}
  }

  function chooseSection(next){
    setSection(next);setQ('');setGroup('');setStatus('active');setPreview(null);setMenuOpen(false);
  }

  const selectedGroup=!group||group==='all'?null:visualGroups.find(item=>item.id===group);
  const preferredNewGroup=selectedGroup?groups.find(item=>item.id===selectedGroup.id):null;

  const activeTotal=baseExercises.filter(ex=>ex.active).length;
  const searching=q.trim().length>0;
  const showGroups=section==='exercises'&&!group&&!searching;
  const groupTitle=group==='all'?'Todos os exercícios':selectedGroup?displayGroupName(selectedGroup.name):'';
  const banners=<>{(trainingError||error)&&<div className="errorBanner">{trainingError||error}</div>}{notice&&<div className="successBanner"><CheckCircle2 size={17}/>{notice}</div>}</>;
  const row=exercise=><button type="button" key={exercise.id} className="ufLibRow" onClick={()=>setPreview(exercise)}>
    <span className="ufLibThumb"><ExerciseMedia exercise={exercise} compact/>{hasExerciseMedia(exercise)&&<i aria-hidden="true"><Play size={9}/></i>}</span>
    <span className="ufLibText"><b>{exercise.name}</b><small>{[searching||group==='all'?displayGroupName(exercise.group):null,exercise.equipment,exercise.difficulty].filter(Boolean).join(' · ')||'Sem equipamento definido'}</small></span>
    {!exercise.active&&<em className="ufLibArch">Arquivado</em>}
    <ChevronRight size={18} className="ufLibChev"/>
  </button>;
  const exerciseList=trainingLoading?<PageLoader/>:list.length?<>
    <div className="ufLibList">{list.slice(0,visibleCount).map(row)}</div>
    {visibleCount<list.length&&<button type="button" className="ufLibMore" onClick={()=>setVisibleCount(v=>v+PAGE_SIZE)}>Mostrar mais · {list.length-visibleCount} restantes</button>}
  </>:<p className="ufLibEmpty">Não existem exercícios para esta pesquisa.</p>;

  return <div className="exerciseLibraryPage ufLib">
    {section==='automatic'
      ?<DetailBar title="Alongamentos automáticos" backLabel="Voltar à biblioteca" onBack={()=>chooseSection('exercises')}/>
      :group&&<DetailBar title={groupTitle} backLabel="Voltar aos grupos" onBack={()=>{setGroup('');setQ('');setStatus('active');}}/>}
    <div className="ufLibHead">
      <h1>{section==='automatic'?'Alongamentos automáticos':group?groupTitle:'Biblioteca'}</h1>
      {section==='exercises'&&!group&&<div className="ufLibMenu" ref={menuRef}>
        <button type="button" className="ufLibRound" aria-label="Mais opções" aria-expanded={menuOpen} onClick={()=>setMenuOpen(v=>!v)}><MoreHorizontal size={20}/></button>
        {menuOpen&&<div className="ufLibPop" role="menu">
          {canManage&&<button type="button" role="menuitem" onClick={()=>{setMenuOpen(false);setView('groups');}}><Settings2 size={16}/>Grupos musculares</button>}
          {canManage&&<button type="button" role="menuitem" onClick={()=>{setMenuOpen(false);setView('series');}}><Layers3 size={16}/>Séries especiais</button>}
          <button type="button" role="menuitem" onClick={()=>chooseSection('automatic')}><Sparkles size={16}/>Alongamentos automáticos</button>
        </div>}
      </div>}
      {canManage&&section==='exercises'&&<button type="button" className="ufLibRound yellow" aria-label="Novo exercício" onClick={()=>setEditing(emptyExercise(groups,preferredNewGroup))}><Plus size={22}/></button>}
    </div>
    {banners}

    <div className="ufLibSearch"><Search size={17}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder={section==='automatic'?'Pesquisar alongamento…':group&&group!=='all'?`Pesquisar em ${groupTitle}`:`Pesquisar ${activeTotal} exercícios`}/>{q&&<button type="button" aria-label="Limpar pesquisa" onClick={()=>setQ('')}><X size={16}/></button>}</div>

    {section==='automatic'?<>
      <p className="ufLibHint">Escolhidos pela app no fim de cada treino, conforme os grupos trabalhados. Não aparecem na seleção normal de exercícios.</p>
      {autoList.length?<div className="ufLibList">{autoList.map(stretch=>{const mediaExercise=automaticStretchToExercise(stretch);return <button type="button" key={stretch.key} className="ufLibRow" onClick={()=>setPreview({...mediaExercise,_auto:stretch})}>
        <span className="ufLibThumb"><ExerciseMedia exercise={mediaExercise} compact/></span>
        <span className="ufLibText"><b>{stretch.title}</b><small>{stretch.subtitle}</small></span><ChevronRight size={18} className="ufLibChev"/>
      </button>;})}</div>:<p className="ufLibEmpty">Nenhum alongamento corresponde à pesquisa.</p>}
    </>:showGroups?<div className="ufLibList">
      <button type="button" className="ufLibGroup" onClick={()=>setGroup('all')}><span className="ufLibGroupIcon"><BookOpen size={18}/></span><b>Todos</b><small>{activeTotal}</small><ChevronRight size={18} className="ufLibChev"/></button>
      {visualGroups.map(item=><button type="button" key={item.id} className="ufLibGroup" onClick={()=>setGroup(item.id)}><span className="ufLibGroupIcon"><GroupIcon iconKey={item.iconKey} size={18}/></span><b>{displayGroupName(item.name)}</b><small>{counts[item.id]||0}</small><ChevronRight size={18} className="ufLibChev"/></button>)}
    </div>:<>
      {group&&<div className="ufLibSeg" role="tablist">{[['active','Ativos'],['inactive','Arquivados']].map(([key,label])=><button key={key} type="button" role="tab" aria-selected={status===key} className={status===key?'on':''} onClick={()=>setStatus(key)}>{label}</button>)}</div>}
      {exerciseList}
    </>}

    {preview&&<div className="overlay" onClick={()=>setPreview(null)}><div className="modal exerciseDemoModal ufLibSheet" onClick={event=>event.stopPropagation()}>
      <div className="title"><div><span className="eyebrow">{preview._auto?'ALONGAMENTO AUTOMÁTICO':displayGroupName(preview.group)}</span><h2>{preview.name}</h2></div><button className="iconButton" aria-label="Fechar" onClick={()=>setPreview(null)}><X/></button></div>
      {hasExerciseMedia(preview)&&<div className="exerciseDemoMedia"><ExerciseMedia exercise={preview}/></div>}
      <div className="exerciseCardBadges">{preview.category&&<span className="badge gray">{preview.category}</span>}{preview.equipment&&<span className="badge gray">{preview.equipment}</span>}{preview.difficulty&&<span className="badge gray">{preview.difficulty}</span>}{preview.active===false&&<span className="badge gray">Arquivado</span>}</div>
      {preview.description&&<p>{preview.description}</p>}
      {preview.instructions&&<div className="notice">{preview.instructions}</div>}
      {preview._auto?(currentUser.role==='admin'&&<div className="ufLibSheetActions"><button type="button" className="secondary" onClick={()=>{const stretch=preview._auto;setPreview(null);setEditingAuto({...stretch});}}><Edit3 size={16}/>Editar</button></div>)
        :canManage&&<div className="ufLibSheetActions"><button type="button" className="secondary" onClick={()=>{const item=preview;setPreview(null);setEditing({...item});}}><Edit3 size={16}/>Editar</button><button type="button" className="secondary" onClick={()=>{const item=preview;setPreview(null);toggle(item);}}>{preview.active?<Archive size={16}/>:<RefreshCw size={16}/>}{preview.active?'Arquivar':'Reativar'}</button></div>}
    </div></div>}
  </div>;
}
