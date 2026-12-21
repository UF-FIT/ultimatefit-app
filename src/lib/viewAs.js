// "Ver como aluno": o professor/administrador vê a app exatamente como um aluno a vê,
// sem iniciar sessão com a conta dele. A sessão continua a ser a do professor, por isso:
// - os dados lidos são filtrados para esse aluno;
// - todas as gravações ficam bloqueadas (modo só consulta).
import {supabase} from './supabase';

const STORAGE_KEY='uf-view-as';
let state=null; // {studentId,userId,name,agenda:'read'|'none',payments:'read'|'none'}
const listeners=new Set();

export function getViewAs(){return state;}
export function onViewAsChange(fn){listeners.add(fn);return()=>listeners.delete(fn);}
export function readStoredViewAs(){try{const raw=sessionStorage.getItem(STORAGE_KEY);return raw?JSON.parse(raw):null;}catch{return null;}}
// silent: só grava (usado antes de recarregar a página). Avisar o React aqui fazia-o redesenhar
// o ecrã alterado por scripts antigos e dava o erro "The object can not be found here".
export function setViewAs(next,{silent=false}={}){
 state=next||null;
 try{if(state)sessionStorage.setItem(STORAGE_KEY,JSON.stringify(state));else sessionStorage.removeItem(STORAGE_KEY);}catch{/* ignorar */}
 if(silent)return;
 listeners.forEach(fn=>fn(state));
}

export const VIEW_AS_MESSAGE='Estás a ver como aluno: este modo é só de consulta.';
const readOnlyError=()=>new Error(VIEW_AS_MESSAGE);
// No modo "ver como aluno" só passam funções do Supabase de LEITURA conhecidas; tudo o resto é
// bloqueado por defeito. (Antes era ao contrário: uma lista de palavras de escrita deixou passar
// "start_workout_run" e o professor criou um treino verdadeiro ao carregar em "Iniciar treino".)
const READ_RPCS=new Set([
 'can_manage_assessment_student','can_manage_challenges_global','challenge_leaderboard','challenge_participant_counts',
 'current_student_has_required_parq','get_student_module_permissions','invoice_enabled_students','parq_status_for_student',
 'payment_access','payment_can_manage','pt_attendance_summary','pt_snapshot','student_module_access','studio_personal_training_summary',
 'studio_workspace_id','trainer_has_permission',
]);
const READ_RPC=/^(get|can|is|has|list|my)_/i;
export function isWriteRpc(name){const n=String(name||'');return !(READ_RPCS.has(n)||READ_RPC.test(n));}

// Respostas de acesso simuladas para o aluno que está a ser visto.
export function viewAsAccess(name,args){
 if(!state)return undefined;
 if(name==='payment_access')return state.payments||'none';
 if(name==='student_module_access'){const module=args?.p_module;return module==='agenda'?(state.agenda||'none'):module==='payments'?(state.payments||'none'):'none';}
 return undefined;
}

// Filtra os dados da agenda para as sessões e packs do aluno visto.
export function filterSnapshotForViewAs(snapshot){
 if(!state||!snapshot)return snapshot;
 const id=state.studentId;
 const attendance=(snapshot.attendance||[]).filter(a=>a.student_id===id);
 const sessionIds=new Set(attendance.map(a=>a.session_id));
 return {...snapshot,attendance,sessions:(snapshot.sessions||[]).filter(s=>sessionIds.has(s.id)),packs:(snapshot.packs||[]).filter(p=>p.student_id===id||p.partner_student_id===id)};
}
export function filterRowsForViewAs(rows){
 if(!state)return rows;
 return (rows||[]).filter(row=>row.student_id===state.studentId);
}

let guarded=false;
// Bloqueia gravações no cliente Supabase enquanto o modo estiver ativo.
export function installViewAsGuard(){
 if(guarded||!supabase)return;guarded=true;
 const origRpc=supabase.rpc.bind(supabase);
 supabase.rpc=(name,args,options)=>{
  if(state&&isWriteRpc(name))return Promise.resolve({data:null,error:readOnlyError()});
  return origRpc(name,args,options);
 };
 const origFrom=supabase.from.bind(supabase);
 supabase.from=(table)=>{
  const builder=origFrom(table);
  if(!state)return builder;
  for(const method of ['insert','update','upsert','delete']){
   builder[method]=()=>{throw readOnlyError();};
  }
  return builder;
 };
 const origInvoke=supabase.functions.invoke.bind(supabase.functions);
 supabase.functions.invoke=(name,options)=>state?Promise.resolve({data:null,error:readOnlyError()}):origInvoke(name,options);
 // Scripts antigos que perguntam "quem é o utilizador?" passam a ver o aluno (evita que montem o painel da equipa por cima).
 const origGetUser=supabase.auth.getUser.bind(supabase.auth);
 supabase.auth.getUser=async(...args)=>{
  const result=await origGetUser(...args);
  if(!state||!state.userId||!result?.data?.user)return result;
  return {...result,data:{...result.data,user:{...result.data.user,id:state.userId,viewAs:true}}};
 };
 const origStorage=supabase.storage.from.bind(supabase.storage);
 supabase.storage.from=(bucket)=>{
  const api=origStorage(bucket);
  if(!state)return api;
  for(const method of ['upload','update','remove','move','copy']){api[method]=()=>Promise.resolve({data:null,error:readOnlyError()});}
  return api;
 };
}
