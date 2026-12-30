import {supabase} from './supabase';
import {filterSnapshotForViewAs} from './viewAs';
export const sessionKinds={individual:'Personal Training',duo:'PT Duo',group:'Group Training',assessment:'Avaliação',online:'Treino online'};
export const multiKinds=['duo','group'];
export const attendanceLabels={booked:'Por registar',present:'Presente',absent:'Faltou',cancelled:'Cancelada'};
// O que mostrar na linha de presença: só um aluno por registar tem o botão "Marcar presença".
export function attendanceView(status){
 if(status==='present')return {type:'badge',tone:'present',label:'Presente'};
 if(status==='absent')return {type:'badge',tone:'absent',label:'Faltou'};
 if(status==='cancelled')return {type:'badge',tone:'cancelled',label:'Cancelada'};
 return {type:'markPresent'};
}
export function addDays(value,n){const date=new Date(value+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+n);return date.toISOString().slice(0,10);}
export function monday(value){const date=new Date(value+'T12:00:00Z');return addDays(value,-((date.getUTCDay()+6)%7));}
export function localDateTime(value){const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;}
export const shortDate=value=>new Date(value+'T12:00:00Z').toLocaleDateString('pt-PT',{day:'numeric',month:'short',timeZone:'UTC'});
export async function agendaRpc(name,args){const {data,error}=await supabase.rpc(name,args);if(error)throw new Error(error.code==='23505'?'Este registo já existe. Atualiza a agenda.':error.message||'Não foi possível guardar. Tenta novamente.');return name==='pt_snapshot'?filterSnapshotForViewAs(data):data;}

export function longDate(value){return new Date(value+'T12:00:00Z').toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});}
// Mensagem de confirmação com a data e a hora, para se perceber logo onde ficou a sessão.
export function savedSessionMessage(startsLocal){if(!startsLocal)return 'Sessão guardada.';return 'Sessão guardada para '+longDate(startsLocal.slice(0,10))+' às '+startsLocal.slice(11,16)+'.';}
// Aviso quando a data escolhida ficou mais de 7 dias para trás (ex.: mês trocado sem querer).
export function pastDateWarning(date,reference=todayLisbonDate()){if(!date)return '';const diff=Math.round((new Date(reference+'T12:00:00Z')-new Date(date+'T12:00:00Z'))/86400000);return diff>7?'Atenção: esta data foi há '+diff+' dias ('+longDate(date)+'). Confirma que é mesmo esta.':'';}
export function todayLisbonDate(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}

// Número de cada aula dentro do seu pack ("2 de 10"), por ordem de data.
// Contam as aulas que gastaram o pack (presença ou falta descontada) e as ainda por registar;
// canceladas e faltas sem desconto não têm número. Num pack duo, a sessão conta uma só vez.
export function numberPackSessions(rows){
 const byPack=new Map();
 for(const row of rows||[]){
  if(!row.pack_id||!row.starts_at||!(row.deduct||row.status==='booked'))continue;
  if(!byPack.has(row.pack_id))byPack.set(row.pack_id,new Map());
  byPack.get(row.pack_id).set(row.session_id,row.starts_at);
 }
 const numbers={};
 for(const [pack,sessions] of byPack)[...sessions].sort((a,b)=>new Date(a[1])-new Date(b[1])||a[0].localeCompare(b[0])).forEach(([session],i)=>{numbers[pack+':'+session]=i+1;});
 return numbers;
}
// Só pede as aulas dos packs que aparecem na semana aberta. Se falhar, a agenda abre na mesma, sem números.
export async function fetchPackNumbers(attendance){
 const ids=[...new Set((attendance||[]).map(a=>a.pack_id).filter(Boolean))];
 if(!ids.length)return {};
 const rows=[];
 for(let from=0;;from+=1000){
  const {data,error}=await supabase.from('pt_attendance').select('session_id,student_id,pack_id,status,deduct,pt_sessions(starts_at)').in('pack_id',ids).order('session_id').order('student_id').range(from,from+999);
  if(error)return {};
  rows.push(...data);
  if(data.length<1000)break;
 }
 return numberPackSessions(rows.map(r=>({...r,starts_at:r.pt_sessions?.starts_at})));
}
// Etiquetas de uma sessão: uma só se o pack for o mesmo (duo partilhado); com packs diferentes, uma por aluno.
export function sessionPackLabels(members,packs,numbers){
 const found=new Map();
 for(const m of members||[]){
  const number=numbers?.[m.pack_id+':'+m.session_id],pack=(packs||[]).find(p=>p.id===m.pack_id);
  if(!number||!pack||!(m.deduct||m.status==='booked'))continue;
  if(!found.has(pack.id))found.set(pack.id,{student_id:m.student_id,text:number>pack.total?'pack esgotado':number+' de '+pack.total});
 }
 return [...found.values()];
}
// Nomes na grelha da semana, sempre numa só linha. Devolve opções da mais completa para a mais curta.
const nameWords=name=>String(name||'').trim().split(/\s+/).filter(Boolean);
const firstWord=name=>nameWords(name)[0]||'Aluno';
const lastWord=name=>{const words=nameWords(name);return words.length>1?words[words.length-1]:'';};
const firstLast=name=>[firstWord(name),lastWord(name)].filter(Boolean).join(' ');
// Primeiros nomes que pertencem a mais do que um aluno (ex.: Ana, Filipe).
export function repeatedFirstNames(names){const seen=new Set(),repeated=new Set();for(const name of names||[]){const first=firstWord(name);if(seen.has(first))repeated.add(first);seen.add(first);}return repeated;}
// Um aluno: nome completo se couber. Duo: primeiros nomes, com apelido só em quem tem o primeiro nome repetido
// ("Ana Silva + Daniel"); no segundo é dispensado se o apelido for igual ao do primeiro ("Susana + Filipe").
export function eventNameOptions(names,repeated=new Set()){
 const list=names?.length?names:['Aluno'];
 let options;
 if(list.length===1){
  const words=nameWords(list[0]);
  options=[words.join(' ')||'Aluno',words.length>3?[words[0],words[1],words[words.length-1]].join(' '):'',firstLast(list[0]),repeated.has(firstWord(list[0]))?'':firstWord(list[0])];
 }else if(list.length===2){
  const [a,b]=list;
  const lead=repeated.has(firstWord(a))?firstLast(a):firstWord(a);
  const second=repeated.has(firstWord(b))&&lastWord(b)!==lastWord(a)?firstLast(b):firstWord(b);
  options=[lead+' + '+second,lead+' + '+firstWord(b),firstWord(a)+' + '+firstWord(b)];
 }else options=[list.map(firstWord).join(' + ')];
 return [...new Set(options.filter(Boolean))];
}
export function fitName(options,width,measure){return options.find(option=>measure(option)<=width)||options[options.length-1];}

// Estado do registo de uma sessão na semana do professor:
// missing = já começou e falta registar alguém; done = tudo registado; cancelled = todos cancelados; upcoming = ainda não começou.
export function sessionRegisterState(session,members,now=Date.now()){
 const active=(members||[]).filter(m=>m.status!=='cancelled');
 if(!active.length)return members?.length?'cancelled':'upcoming';
 if(active.every(m=>m.status!=='booked'))return 'done';
 return new Date(session.starts_at).getTime()<now?'missing':'upcoming';
}
// Símbolos de uma sessão registada: um por aluno; a partir de 3 alunos, um por estado com a contagem.
export function registerMarks(members){
 const list=(members||[]).filter(m=>m.status==='present'||m.status==='absent').map(m=>m.status);
 if(list.length<3)return list.map(status=>({status,count:1}));
 return ['present','absent'].map(status=>({status,count:list.filter(s=>s===status).length})).filter(m=>m.count);
}
