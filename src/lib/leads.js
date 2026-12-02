import {supabase} from './supabase';

// Leads (manifestações de interesse) da Gestão do Estúdio.
// O acesso é garantido na base de dados (RLS em public.studio_leads):
// só a conta proprietária e os administradores ativos leem ou alteram leads.

export const leadSources=[
 ['site','Site'],['instagram','Instagram'],['facebook','Facebook'],['whatsapp','WhatsApp'],
 ['telefone','Telefone'],['email','Email'],['estudio','No estúdio'],['recomendacao','Recomendação'],['outro','Outro'],
];
export const leadStatuses=[
 ['new','Nova'],['contacted','Contactada'],['trial_scheduled','Aula / AF marcada'],
 ['follow_up','Voltar a contactar'],['enrolled','Inscrita'],['lost','Perdida'],
];
export const leadInterests=[['interest_pt','PT'],['interest_pilates','Pilates'],['interest_yoga','Yoga'],['interest_hiit','HIIT']];
export const sourceName=key=>leadSources.find(item=>item[0]===key)?.[1]||'Outro';
export const statusName=key=>leadStatuses.find(item=>item[0]===key)?.[1]||key;

const isVercelPreview=()=>typeof window!=='undefined'&&window.location.hostname.toLowerCase().endsWith('.vercel.app');
function assertWritable(){if(isVercelPreview())throw new Error('A pré-visualização está em modo de consulta e não permite alterar dados.');}

const columns='id,received_on,full_name,source,phone,email,interest_pt,interest_pilates,interest_yoga,interest_hiit,status,details,contact_log,notes,last_contact_on,next_action_on,created_at,updated_at';

export async function loadLeads(){
 const result=[];
 for(let offset=0;;offset+=500){
  const {data,error}=await supabase.from('studio_leads').select(columns)
   .order('received_on',{ascending:false}).order('created_at',{ascending:false})
   .range(offset,offset+499);
  if(error)throw new Error(error.message||'Não foi possível carregar as leads.');
  result.push(...(data||[]));
  if(!data||data.length<500)return result;
 }
}

const text=(value,max)=>String(value??'').trim().slice(0,max);
const dateOrNull=value=>/^\d{4}-\d{2}-\d{2}$/.test(String(value||''))?value:null;

export async function saveLead(values){
 assertWritable();
 const row={
  received_on:dateOrNull(values.received_on)||new Date().toISOString().slice(0,10),
  full_name:text(values.full_name,120),
  source:values.source||'outro',
  phone:text(values.phone,60),
  email:text(values.email,160).toLowerCase(),
  interest_pt:!!values.interest_pt,interest_pilates:!!values.interest_pilates,
  interest_yoga:!!values.interest_yoga,interest_hiit:!!values.interest_hiit,
  status:values.status||'new',
  details:text(values.details,4000),
  contact_log:text(values.contact_log,4000),
  notes:text(values.notes,4000),
  last_contact_on:dateOrNull(values.last_contact_on),
  next_action_on:dateOrNull(values.next_action_on),
 };
 if(!row.full_name)throw new Error('Indica o nome da lead.');
 if(values.id){
  const {error}=await supabase.from('studio_leads').update(row).eq('id',values.id);
  if(error)throw new Error(error.message||'Não foi possível guardar a lead.');
  return values.id;
 }
 const {data:workspace,error:workspaceError}=await supabase.rpc('studio_workspace_id');
 if(workspaceError||!workspace)throw new Error('Sem permissão para registar leads.');
 const {data,error}=await supabase.from('studio_leads').insert({...row,owner_id:workspace}).select('id').single();
 if(error)throw new Error(error.message||'Não foi possível registar a lead.');
 return data.id;
}

export async function deleteLead(id){
 assertWritable();
 const {error}=await supabase.from('studio_leads').delete().eq('id',id);
 if(error)throw new Error(error.message||'Não foi possível eliminar a lead.');
}
