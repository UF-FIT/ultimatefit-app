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
