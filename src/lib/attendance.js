import {supabase} from './supabase';
import {todayLisbonDate} from './agenda';

// Assiduidade por aluno a partir das marcações da Agenda (RPC pt_attendance_summary).
// Previstas = aulas marcadas no mês (presenças + faltas + por registar + por vir; canceladas não contam).
export const monthKey=date=>String(date).slice(0,7);
export function shiftMonth(key,n){const [y,m]=key.split('-').map(Number);const d=new Date(Date.UTC(y,m-1+n,1));return d.toISOString().slice(0,7);}
export const monthLabel=key=>new Date(key+'-01T12:00:00Z').toLocaleDateString('pt-PT',{month:'short',timeZone:'UTC'}).replace('.','');

export async function fetchAttendanceSummary(months=1,today=todayLisbonDate()){
 const current=monthKey(today);
 const {data,error}=await supabase.rpc('pt_attendance_summary',{p_from:shiftMonth(current,-(months-1))+'-01',p_to:shiftMonth(current,1)+'-01'});
 if(error)throw new Error(error.message||'Não foi possível carregar a assiduidade.');
 return {current,months:data?.months||[],packs:data?.packs||[]};
}

export function monthStats(row){
 const present=Number(row?.present||0),absent=Number(row?.absent||0),unregistered=Number(row?.unregistered||0),upcoming=Number(row?.upcoming||0);
 const expected=present+absent+unregistered+upcoming;
 const past=present+absent;
 return {present,absent,unregistered,upcoming,expected,rate:past?present/past:null};
}

// A cor só conta as aulas já passadas, para ninguém ficar vermelho a meio do mês por ter aulas por dar.
export function attendanceTone(stats){
 if(!stats||stats.rate==null)return 'none';
 return stats.rate>=0.9?'good':stats.rate>=0.7?'warn':'bad';
}

// Resumo do mês corrente para a lista de alunos. Sem marcações, usa o pack em curso.
export function studentMonthSummary(summary,studentId){
 if(!summary)return null;
 const row=summary.months.find(r=>r.student_id===studentId&&r.month===summary.current);
 const stats=monthStats(row);
 if(stats.expected)return {kind:'month',...stats,tone:attendanceTone(stats)};
 const pack=summary.packs.find(p=>p.student_id===studentId);
 if(pack)return {kind:'pack',total:Number(pack.total),used:Number(pack.used),tone:'none'};
 return null;
}

export function studentHistory(summary,studentId,months=6){
 if(!summary)return [];
 return Array.from({length:months},(_,i)=>{const key=shiftMonth(summary.current,i-(months-1));const stats=monthStats(summary.months.find(r=>r.student_id===studentId&&r.month===key));return {key,label:monthLabel(key),...stats,tone:attendanceTone(stats)};});
}
