import React, {createContext, useContext, useEffect, useMemo, useRef, useState} from 'react';
import {useLocation} from 'react-router-dom';
import {load, save} from '../lib/storage';
import {useAuth} from './AuthContext';
import {seedUsers} from '../data/seed';
import {fetchStudents} from '../lib/students';
import {fetchAssessments} from '../lib/assessments';
import {attachAlternativeExercises,fetchExercises,fetchWorkoutPlans,fetchMuscleGroups,fetchWorkoutBlockTypes,fetchWorkoutCompletions} from '../lib/training';
import {fetchNutritionDocuments,fetchNutritionConsultationRequests} from '../lib/nutrition';
import {installViewAsGuard,onViewAsChange,readStoredViewAs,setViewAs as storeViewAs} from '../lib/viewAs';
import {supabase} from '../lib/supabase';
import {readViewCache,writeViewCache} from '../lib/viewCache';

// Dados da app guardados no dispositivo: ao reabrir, a app mostra logo a última versão
// e atualiza tudo em segundo plano (sem ecrã de carregamento).
const DATA_CACHE_KEYS=['students','assessments','exercises','muscleGroups','blockTypes','plans','workoutCompletions','nutrition','nutritionConsultationRequests'];
const dataCacheKey=id=>`app-data:${id}`;
function stripStudentUrls(students){return (students||[]).map(s=>({...s,photoUrl:'',thumbUrl:'',trainers:(s.trainers||[]).map(t=>({...t,photoUrl:'',thumbUrl:''})),primaryTrainer:s.primaryTrainer?{...s.primaryTrainer,photoUrl:'',thumbUrl:''}:null}));}
function stripAssessmentUrls(assessments){return (assessments||[]).map(a=>({...a,assessor:a.assessor?{...a.assessor,photoUrl:'',thumbUrl:''}:null,photos:(a.photos||[]).map(p=>({...p,imageUrl:'',thumbUrl:''}))}));}
function readDataCache(profileId){
 if(!profileId)return null;
 const cached=readViewCache(dataCacheKey(profileId));
 if(!cached?.data||!cached.at)return null;
 const age=Date.now()-cached.at;
 if(age>7*86400000)return null;
 const data={...cached.data};
 // as fotos são links temporários: descartam-se se já podem ter expirado
 if(age>50*60000)data.assessments=stripAssessmentUrls(data.assessments);
 if(age>20*3600000)data.students=stripStudentUrls(data.students);
 return data;
}

installViewAsGuard();

const AppContext=createContext(null);
const demoInitial={users:seedUsers,exercises:[],settings:{comingSoon:true,studioName:'ULTIMATE FIT'}};
const roleMap={owner:'admin',admin:'admin',trainer:'professor',student:'aluno'};
const roleLabels={owner:'Proprietário',admin:'Administrador',trainer:'Professor',student:'Aluno'};

function buildInitial(){
 const stored=load('ultimatefit-mvp',demoInitial);
 return {
  ...demoInitial,
  ...stored,
  students:[],
  assessments:[],
  exercises:[],
  muscleGroups:[],
  blockTypes:[],
  plans:[],
  workoutCompletions:[],
  nutrition:[],
  nutritionConsultationRequests:[],
  goals:[],
  messages:[],
 };
}

export function AppProvider({children}){
 const {profile}=useAuth();
 const location=useLocation();
 const [cachedAtStart]=useState(()=>readDataCache(profile?.id));
 const hasCache=Boolean(cachedAtStart);
 const [data,setData]=useState(()=>cachedAtStart?{...buildInitial(),...cachedAtStart}:buildInitial());
 const [studentsLoading,setStudentsLoading]=useState(!hasCache);
 const [studentsError,setStudentsError]=useState('');
 const [assessmentsLoading,setAssessmentsLoading]=useState(!hasCache);
 const [assessmentsError,setAssessmentsError]=useState('');
 const [trainingLoading,setTrainingLoading]=useState(!hasCache);
 const [trainingError,setTrainingError]=useState('');
 const communityLoading=false,communityError='';
 const [nutritionLoading,setNutritionLoading]=useState(!hasCache);
 const [nutritionError,setNutritionError]=useState('');

 useEffect(()=>{
  const {students,assessments,exercises,muscleGroups,blockTypes,plans,workoutCompletions,nutrition,nutritionConsultationRequests,goals,messages,notices,...safeToStore}=data;
  save('ultimatefit-mvp',safeToStore);
 },[data]);

 async function refreshStudents(options){
  const silent=options?.silent===true;
  if(!profile){setData(d=>({...d,students:[]}));setStudentsLoading(false);return []}
  if(!silent)setStudentsLoading(true);setStudentsError('');
  try{const students=await fetchStudents();setData(d=>({...d,students}));return students;}
  catch(error){setStudentsError(error.message||'Não foi possível carregar os alunos.');return [];}
  finally{setStudentsLoading(false)}
 }
 async function refreshAssessments(options){
  const silent=options?.silent===true;
  if(!profile){setData(d=>({...d,assessments:[]}));setAssessmentsLoading(false);return []}
  if(!silent)setAssessmentsLoading(true);setAssessmentsError('');
  try{const assessments=await fetchAssessments();setData(d=>({...d,assessments}));return assessments;}
  catch(error){setAssessmentsError(error.message||'Não foi possível carregar as avaliações.');return [];}
  finally{setAssessmentsLoading(false)}
 }
 async function refreshTraining(options){
  const silent=options?.silent===true;
  if(!profile){setData(d=>({...d,exercises:[],muscleGroups:[],blockTypes:[],plans:[],workoutCompletions:[]}));setTrainingLoading(false);return {exercises:[],muscleGroups:[],blockTypes:[],plans:[],workoutCompletions:[]}}
  if(!silent)setTrainingLoading(true);setTrainingError('');
  try{const [exercises,muscleGroups,blockTypes,rawPlans,workoutCompletions]=await Promise.all([fetchExercises(),fetchMuscleGroups(),fetchWorkoutBlockTypes(),fetchWorkoutPlans(),fetchWorkoutCompletions()]);const plans=attachAlternativeExercises(rawPlans,exercises);setData(d=>({...d,exercises,muscleGroups,blockTypes,plans,workoutCompletions}));return {exercises,muscleGroups,blockTypes,plans,workoutCompletions};}
  catch(error){setTrainingError(error.message||'Não foi possível carregar os planos e a biblioteca de exercícios.');return {error,exercises:[],muscleGroups:[],blockTypes:[],plans:[],workoutCompletions:[]};}
  finally{setTrainingLoading(false)}
 }
 async function refreshCommunity(){return {};}

 async function refreshNutrition(options){
  const silent=options?.silent===true;
  if(!profile){setData(d=>({...d,nutrition:[],nutritionConsultationRequests:[]}));setNutritionLoading(false);return {nutrition:[],requests:[]}}
  if(!silent)setNutritionLoading(true);setNutritionError('');
  try{const [nutrition,requests]=await Promise.all([fetchNutritionDocuments(),fetchNutritionConsultationRequests()]);setData(d=>({...d,nutrition,nutritionConsultationRequests:requests}));return {nutrition,requests};}
  catch(error){setNutritionError(error.message||'Não foi possível carregar os dados de nutrição.');return {nutrition:[],requests:[]};}
  finally{setNutritionLoading(false)}
 }

 useEffect(()=>{const opts={silent:hasCache};refreshStudents(opts);refreshAssessments(opts);refreshTraining(opts);refreshNutrition(opts)},[profile?.id]);

 const realUser=profile?{
  id:profile.id,role:roleMap[profile.role]||'aluno',systemRole:profile.role,roleLabel:roleLabels[profile.role]||'Aluno',name:profile.full_name||profile.email,
  firstName:profile.first_name||profile.full_name?.split(' ')[0]||'',lastName:profile.last_name||profile.full_name?.split(' ').slice(1).join(' ')||'',email:profile.email,phone:profile.phone||'',
  avatarPath:profile.avatar_path||'',avatarUrl:profile.avatar_url||'',avatarThumbUrl:profile.avatar_thumb_url||profile.avatar_url||'',active:profile.is_active,deletedAt:profile.deleted_at,
 }:data.users[0];

 const allStudents=useMemo(()=>data.students.filter(student=>!student.deletedAt),[data.students]);
 // "Ver como aluno": a equipa vê a app com a identidade de um aluno, só para consulta.
 const [viewAs,setViewAsState]=useState(()=>{const stored=readStoredViewAs();if(stored)storeViewAs(stored);return stored;});
 useEffect(()=>onViewAsChange(setViewAsState),[]);
 const viewAsStudent=viewAs&&realUser&&realUser.role!=='aluno'?allStudents.find(student=>student.id===viewAs.studentId):null;
 const currentUser=viewAsStudent?{
  id:viewAsStudent.userId||'view-as-'+viewAsStudent.id,role:'aluno',systemRole:'student',roleLabel:'Aluno',name:viewAsStudent.name,
  firstName:(viewAsStudent.name||'').split(' ')[0],lastName:(viewAsStudent.name||'').split(' ').slice(1).join(' '),email:viewAsStudent.email||'',phone:viewAsStudent.phone||'',
  avatarPath:'',avatarUrl:viewAsStudent.avatarUrl||viewAsStudent.photoUrl||'',avatarThumbUrl:viewAsStudent.thumbUrl||viewAsStudent.photoUrl||'',active:true,
  viewAs:true,realUser,
 }:realUser;
 async function startViewAs(student){
  let perms={agenda:true,payments:true};
  try{const {data:result,error}=await supabase.rpc('get_student_module_permissions',{p_student:student.id});if(!error&&result)perms=result;}catch{/* usa valores por omissão */}
  storeViewAs({studentId:student.id,userId:student.userId||null,name:student.name,agenda:perms.agenda===false?'none':'read',payments:perms.payments===false?'none':'read',returnTo:window.location.pathname},{silent:true});
  // Recarregar evita conflitos entre o ecrã da equipa (alterado por scripts antigos) e o ecrã do aluno.
  window.location.assign('/inicio');
 }
 function stopViewAs(){const back=viewAs?.returnTo||'/alunos';storeViewAs(null,{silent:true});window.location.assign(back);}
 const assignedStudents=useMemo(()=>{
  if(!currentUser) return [];
  if(currentUser.role==='aluno') return allStudents.filter(student=>student.userId===currentUser.id);
  // Cada professor (administradores incluídos) vê só os seus alunos.
  // Os administradores veem também os alunos sem professor, para não ficarem perdidos.
  return allStudents.filter(student=>student.trainerIds?.includes(currentUser.id)||(currentUser.role==='admin'&&!student.trainerIds?.length));
 },[allStudents,currentUser?.id,currentUser?.role]);
 const visibleStudents=useMemo(()=>{
  if(!currentUser) return allStudents;
  return assignedStudents;
 },[allStudents,assignedStudents,currentUser]);
 const visibleStudentIds=useMemo(()=>new Set(visibleStudents.map(student=>student.id)),[visibleStudents]);
 const scopedData=useMemo(()=>{
  if(viewAsStudent){
   const own=items=>(items||[]).filter(item=>!item?.studentId||item.studentId===viewAsStudent.id);
   return {...data,students:[viewAsStudent],assessments:own(data.assessments),plans:own(data.plans),workoutCompletions:own(data.workoutCompletions),nutrition:own(data.nutrition),nutritionConsultationRequests:own(data.nutritionConsultationRequests),goals:own(data.goals),messages:own(data.messages)};
  }
  if(!currentUser||currentUser.role==='aluno') return data;
  const filterByStudent=items=>(items||[]).filter(item=>!item?.studentId||visibleStudentIds.has(item.studentId));
  return {...data,students:visibleStudents,assessments:filterByStudent(data.assessments),plans:filterByStudent(data.plans),workoutCompletions:filterByStudent(data.workoutCompletions),nutrition:filterByStudent(data.nutrition),nutritionConsultationRequests:filterByStudent(data.nutritionConsultationRequests),goals:filterByStudent(data.goals),messages:filterByStudent(data.messages)};
 },[data,currentUser?.id,currentUser?.role,visibleStudents,visibleStudentIds]);

 const initialDataLoading=studentsLoading||assessmentsLoading||trainingLoading||communityLoading||nutritionLoading;
 // Depois da primeira vez, as atualizações não voltam a esconder a app.
 const everReady=useRef(false);
 if(!initialDataLoading)everReady.current=true;
 // Guarda os dados no dispositivo (com folga, para não pesar enquanto se usa a app).
 useEffect(()=>{
  if(initialDataLoading||!profile?.id)return undefined;
  const timer=setTimeout(()=>{const snapshot={};DATA_CACHE_KEYS.forEach(key=>{snapshot[key]=data[key];});writeViewCache(dataCacheKey(profile.id),{at:Date.now(),data:snapshot});},1500);
  return()=>clearTimeout(timer);
 },[initialDataLoading,profile?.id,...DATA_CACHE_KEYS.map(key=>data[key])]);

 const update=(key,fn)=>setData(d=>({...d,[key]:typeof fn==='function'?fn(d[key]):fn}));
 const api=useMemo(()=>({data:scopedData,setData,update,currentUser,viewAs:viewAsStudent?viewAs:null,startViewAs,stopViewAs,refreshStudents,studentsLoading,studentsError,refreshAssessments,assessmentsLoading,assessmentsError,refreshTraining,trainingLoading,trainingError,refreshCommunity,communityLoading,communityError,refreshNutrition,nutritionLoading,nutritionError}),[scopedData,currentUser,studentsLoading,studentsError,assessmentsLoading,assessmentsError,trainingLoading,trainingError,communityLoading,communityError,nutritionLoading,nutritionError]);

 return <AppContext.Provider value={api}>
  {(everReady.current||!initialDataLoading)&&children}
 </AppContext.Provider>
}
export const useApp=()=>useContext(AppContext);
