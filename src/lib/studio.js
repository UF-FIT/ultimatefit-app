import {supabase} from './supabase';
const monthPattern=/^\d{4}-\d{2}$/;
const periodDate=month=>{if(!monthPattern.test(month))throw new Error('Mês inválido.');return month+'-01';};
const nextMonth=month=>{const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);return d.toISOString().slice(0,10);};
const firstOfYear=year=>String(year)+'-01-01';
const nextYear=year=>String(Number(year)+1)+'-01-01';
const sum=rows=>(rows||[]).reduce((total,row)=>total+(Number(row.amount_cents)||0),0);
const normalizedExpensePayer=value=>value==='unknown'?null:(value||'studio');
function assertStudioWritable(){}

async function readAll(makeQuery){
 const result=[];
 for(let offset=0;;offset+=500){
  const {data,error}=await makeQuery().range(offset,offset+499);
  if(error)throw error;
  result.push(...(data||[]));
  if(!data||data.length<500)return result;
 }
}
async function run(query){
 const {data,error}=await query;
 if(error)throw new Error(error.message||'Não foi possível guardar os dados do estúdio.');
 return data;
}
async function generateMonth(month){

 return run(supabase.rpc('studio_generate_month',{p_month:periodDate(month)}));
}
async function studioWorkspaceId(){
 return run(supabase.rpc('studio_workspace_id'));
}
async function personalTrainingTotals(from,to){
 const rows=await run(supabase.rpc('studio_personal_training_summary',{p_from:from,p_to:to}));
 return rows||[];
}
async function loadProfitSettings(owner,month){
 const start=periodDate(month);
 const {data,error}=await supabase.from('studio_profit_settings').select('*').eq('owner_id',owner).lte('valid_from',start).order('valid_from',{ascending:false}).limit(1).maybeSingle();
 if(error)throw new Error(error.message||'Não foi possível carregar a divisão do resultado.');
 return data||{owner_id:owner,valid_from:start,partner_a_name:'Rui Marques',partner_b_name:'Manuel Gonzalez',partner_a_percent:50};
}
async function loadWithdrawals(owner,from,to){
 return readAll(()=>supabase.from('studio_owner_withdrawals').select('*').eq('owner_id',owner).gte('withdrawn_on',from).lt('withdrawn_on',to).order('withdrawn_on',{ascending:false}));
}
async function paidTotals(owner,month){
 const start=periodDate(month),end=nextMonth(month);
 const [pilates,paidIncome,paidExpenses,pendingCharges,pendingIncome,pendingExpenses]=await Promise.all([
  readAll(()=>supabase.from('studio_group_charges').select('amount_cents,paid_on').eq('owner_id',owner).eq('status','paid').gte('paid_on',start).lt('paid_on',end)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,paid_on').eq('owner_id',owner).eq('direction','income').eq('status','paid').gte('paid_on',start).lt('paid_on',end)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,period').eq('owner_id',owner).eq('direction','expense').eq('status','paid').eq('period',start)),
  readAll(()=>supabase.from('studio_group_charges').select('amount_cents,due_on').eq('owner_id',owner).eq('status','pending').eq('period',start)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,due_on').eq('owner_id',owner).eq('direction','income').eq('status','pending').eq('period',start)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,due_on').eq('owner_id',owner).eq('direction','expense').eq('status','pending').eq('period',start)),
 ]);
 return {
  pilatesReceived:sum(pilates),
  otherIncomeReceived:sum(paidIncome),
  expensesPaid:sum(paidExpenses),
  pendingIncome:sum(pendingCharges)+sum(pendingIncome),
  pendingExpenses:sum(pendingExpenses),
 };
}
export async function loadStudioDashboardSummary(_profileId,month){
 await generateMonth(month);
 const [owner,personalRows]=await Promise.all([studioWorkspaceId(),personalTrainingTotals(periodDate(month),nextMonth(month))]);
 return {...await paidTotals(owner,month),personalReceived:sum(personalRows)};
}
export async function loadStudioMonth(profileId,month){
 const period=periodDate(month);
 await generateMonth(month);
 const owner=await studioWorkspaceId();
 const [members,charges,records,recurringItems,summary,personalRows,profitSettings,withdrawals]=await Promise.all([
  readAll(()=>supabase.from('studio_group_members').select('*').eq('owner_id',owner).order('first_name').order('last_name')),
  readAll(()=>supabase.from('studio_group_charges').select('*').eq('owner_id',owner).eq('period',period).order('due_on')),
  readAll(()=>supabase.from('studio_financial_records').select('*').eq('owner_id',owner).eq('period',period).order('due_on')),
  readAll(()=>supabase.from('studio_recurring_items').select('*').eq('owner_id',owner).order('active',{ascending:false}).order('description')),
  paidTotals(owner,month),personalTrainingTotals(period,nextMonth(month)),loadProfitSettings(owner,month),loadWithdrawals(owner,period,nextMonth(month)),
 ]);
 const [paidCharges,paidIncome]=await Promise.all([
  readAll(()=>supabase.from('studio_group_charges').select('id,member_id,period,amount_cents,paid_on,method,received_by').eq('owner_id',owner).eq('status','paid').gte('paid_on',period).lt('paid_on',nextMonth(month))),
  readAll(()=>supabase.from('studio_financial_records').select('id,description,amount_cents,paid_on,method,received_by').eq('owner_id',owner).eq('direction','income').eq('status','paid').gte('paid_on',period).lt('paid_on',nextMonth(month))),
 ]);
 const settlement=partnerSettlement({charges:paidCharges,incomeRecords:paidIncome,expenseRecords:records.filter(row=>row.direction==='expense'&&row.status==='paid'),partnerAPercent:Number(profitSettings.partner_a_percent??50)});
 const personalReceived=sum(personalRows);
 return {members,charges,records,recurringItems,summary,personalReceived,profitSettings,withdrawals,settlement,paidCharges};
}
export async function loadStudioHistory(_profileId,throughMonth,count=12){
 const monthsToLoad=Math.max(1,Math.min(12,Number(count)||12));
 const end=nextMonth(throughMonth);
 const cursor=new Date(throughMonth+'-01T12:00:00Z');
 cursor.setUTCMonth(cursor.getUTCMonth()-(monthsToLoad-1));
 const start=cursor.toISOString().slice(0,10);
 const owner=await studioWorkspaceId();
 const [charges,incomeRecords,expenseRecords,pendingCharges,pendingIncomeRecords,personalRows]=await Promise.all([
  readAll(()=>supabase.from('studio_group_charges').select('amount_cents,paid_on').eq('owner_id',owner).eq('status','paid').gte('paid_on',start).lt('paid_on',end)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,paid_on,category').eq('owner_id',owner).eq('direction','income').eq('status','paid').gte('paid_on',start).lt('paid_on',end)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,period,status,category').eq('owner_id',owner).eq('direction','expense').in('status',['paid','pending']).gte('period',start).lt('period',end)),
  readAll(()=>supabase.from('studio_group_charges').select('amount_cents,period,due_on').eq('owner_id',owner).eq('status','pending').gte('period',start).lt('period',end)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,period,due_on').eq('owner_id',owner).eq('direction','income').eq('status','pending').gte('period',start).lt('period',end)),
  personalTrainingTotals(start,end),
 ]);
 const personalByMonth=new Map(personalRows.map(row=>[String(row.month).slice(0,7),Number(row.amount_cents)||0]));
 return Array.from({length:monthsToLoad},(_,index)=>{
  const date=new Date(start+'T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+index);
  const key=date.toISOString().slice(0,7);
  const inMonth=row=>row.paid_on?.slice(0,7)===key;
  const inPeriod=row=>row.period?.slice(0,7)===key;
  const pilates=sum(charges.filter(inMonth));
  const otherIncome=sum(incomeRecords.filter(inMonth));
  const expensesPaid=sum(expenseRecords.filter(row=>row.status==='paid'&&inPeriod(row)));
  const pendingExpenses=sum(expenseRecords.filter(row=>row.status==='pending'&&inPeriod(row)));
  const monthPendingCharges=pendingCharges.filter(inPeriod);
  const monthPendingIncomeRecords=pendingIncomeRecords.filter(inPeriod);
  const monthPendingExpenses=expenseRecords.filter(row=>row.status==='pending'&&inPeriod(row));
  const pendingIncome=sum(monthPendingCharges)+sum(monthPendingIncomeRecords);
  const pendingIncomeCount=monthPendingCharges.length+monthPendingIncomeRecords.length;
  const pendingExpensesCount=monthPendingExpenses.length;
  const expenses=expensesPaid+pendingExpenses;
  return {key,label:new Date(key+'-01T12:00:00').toLocaleDateString('pt-PT',{month:'short'}),personal:personalByMonth.get(key)||0,pilates,otherIncome,expensesPaid,pendingExpenses,pendingIncome,pendingIncomeCount,pendingExpensesCount,expenses,studioResult:pilates+otherIncome-expenses};
 });
}

export async function loadStudioYearSummary(profileId,year){
 const current=new Date();
 const lastMonth=Number(year)===current.getFullYear()?current.getMonth()+1:(Number(year)<current.getFullYear()?12:0);
 for(let month=1;month<=lastMonth;month++){
  await generateMonth(String(year)+'-'+String(month).padStart(2,'0'));
 }
 const start=firstOfYear(year),end=nextYear(year);
 const owner=await studioWorkspaceId();
 const [charges,paidIncomeRecords,expenseRecords,pendingCharges,pendingIncomeRecords,personalRows,settings,withdrawals]=await Promise.all([
  readAll(()=>supabase.from('studio_group_charges').select('amount_cents,paid_on,period,status').eq('owner_id',owner).eq('status','paid').gte('paid_on',start).lt('paid_on',end)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,paid_on').eq('owner_id',owner).eq('direction','income').eq('status','paid').gte('paid_on',start).lt('paid_on',end)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,period,status').eq('owner_id',owner).eq('direction','expense').in('status',['paid','pending']).gte('period',start).lt('period',end)),
  readAll(()=>supabase.from('studio_group_charges').select('amount_cents,period,due_on').eq('owner_id',owner).eq('status','pending').gte('period',start).lt('period',end)),
  readAll(()=>supabase.from('studio_financial_records').select('amount_cents,period,due_on').eq('owner_id',owner).eq('direction','income').eq('status','pending').gte('period',start).lt('period',end)),
  personalTrainingTotals(start,end),
  readAll(()=>supabase.from('studio_profit_settings').select('*').eq('owner_id',owner).lt('valid_from',end).order('valid_from')),
  readAll(()=>supabase.from('studio_owner_withdrawals').select('*').eq('owner_id',owner).gte('withdrawn_on',start).lt('withdrawn_on',end)),
 ]);
 const personalByMonth=new Map(personalRows.map(row=>[String(row.month).slice(0,7),Number(row.amount_cents)||0]));
 const monthSettings=key=>{
  const matches=settings.filter(item=>String(item.valid_from).slice(0,7)<=key);
  return matches.length?matches[matches.length-1]:settings.length?settings[0]:{partner_a_name:'Rui Marques',partner_b_name:'Manuel Gonzalez',partner_a_percent:50};
 };
 const months=Array.from({length:12},(_,index)=>{
  const key=String(year)+'-'+String(index+1).padStart(2,'0');
  const inMonth=row=>row.paid_on?.slice(0,7)===key;
  const inPeriod=row=>row.period?.slice(0,7)===key;
  const pt=personalByMonth.get(key)||0;
  const pilates=sum(charges.filter(inMonth));
  const other=sum(paidIncomeRecords.filter(inMonth));
  const expensesPaid=sum(expenseRecords.filter(row=>row.status==='paid'&&inPeriod(row)));
  const pendingExpenses=sum(expenseRecords.filter(row=>row.status==='pending'&&inPeriod(row)));
  const monthPendingCharges=pendingCharges.filter(inPeriod);
  const monthPendingIncomeRecords=pendingIncomeRecords.filter(inPeriod);
  const pendingIncome=sum(monthPendingCharges)+sum(monthPendingIncomeRecords);
  const pendingIncomeCount=monthPendingCharges.length+monthPendingIncomeRecords.length;
  const pendingExpensesCount=expenseRecords.filter(row=>row.status==='pending'&&inPeriod(row)).length;
  const expenses=expensesPaid+pendingExpenses;
  const studioResult=pilates+other-expenses;
  const setting=monthSettings(key);
  const partnerAShare=Math.round(studioResult*Number(setting.partner_a_percent||0)/100);
  const partnerBShare=studioResult-partnerAShare;
  const monthWithdrawals=withdrawals.filter(row=>row.withdrawn_on?.slice(0,7)===key);
  const partnerAWithdrawn=sum(monthWithdrawals.filter(row=>row.partner_key==='partner_a'));
  const partnerBWithdrawn=sum(monthWithdrawals.filter(row=>row.partner_key==='partner_b'));
  return {key,label:new Date(Number(year),index,1).toLocaleDateString('pt-PT',{month:'short'}),personal:pt,pilates,otherIncome:other,pendingIncome,pendingIncomeCount,pendingExpensesCount,expensesPaid,pendingExpenses,expenses,studioResult,partnerAName:setting.partner_a_name,partnerBName:setting.partner_b_name,partnerAPercent:Number(setting.partner_a_percent||0),partnerBPercent:100-Number(setting.partner_a_percent||0),partnerAShare,partnerBShare,partnerAWithdrawn,partnerBWithdrawn,partnerARemaining:partnerAShare-partnerAWithdrawn,partnerBRemaining:partnerBShare-partnerBWithdrawn};
 });
 const totals=months.reduce((result,row)=>({
  personal:result.personal+row.personal,pilates:result.pilates+row.pilates,otherIncome:result.otherIncome+row.otherIncome,pendingIncome:result.pendingIncome+row.pendingIncome,pendingIncomeCount:result.pendingIncomeCount+row.pendingIncomeCount,pendingExpensesCount:result.pendingExpensesCount+row.pendingExpensesCount,expensesPaid:result.expensesPaid+row.expensesPaid,pendingExpenses:result.pendingExpenses+row.pendingExpenses,expenses:result.expenses+row.expenses,
  studioResult:result.studioResult+row.studioResult,partnerAShare:result.partnerAShare+row.partnerAShare,partnerBShare:result.partnerBShare+row.partnerBShare,
  partnerAWithdrawn:result.partnerAWithdrawn+row.partnerAWithdrawn,partnerBWithdrawn:result.partnerBWithdrawn+row.partnerBWithdrawn,
  partnerARemaining:result.partnerARemaining+row.partnerARemaining,partnerBRemaining:result.partnerBRemaining+row.partnerBRemaining,
 }),{personal:0,pilates:0,otherIncome:0,pendingIncome:0,pendingIncomeCount:0,pendingExpensesCount:0,expensesPaid:0,pendingExpenses:0,expenses:0,studioResult:0,partnerAShare:0,partnerBShare:0,partnerAWithdrawn:0,partnerBWithdrawn:0,partnerARemaining:0,partnerBRemaining:0});
 return {year:Number(year),months,totals,profitSettings:monthSettings(String(year)+'-'+String(lastMonth||1).padStart(2,'0'))};
}
export async function saveStudioProfitSettings(_profileId,row){
 assertStudioWritable();
 const owner=await studioWorkspaceId();
 const valid_from=periodDate(row.valid_from.slice(0,7));
 return run(supabase.from('studio_profit_settings').upsert({
  owner_id:owner,valid_from,partner_a_name:row.partner_a_name.trim(),partner_b_name:row.partner_b_name.trim(),
  partner_a_percent:Number(row.partner_a_percent),updated_at:new Date().toISOString(),
 },{onConflict:'owner_id,valid_from'}).select('*').single());
}
export async function saveStudioWithdrawal(_profileId,row){
 assertStudioWritable();
 const owner=await studioWorkspaceId();
 const values={
  partner_key:row.partner_key,amount_cents:row.amount_cents,withdrawn_on:row.withdrawn_on,
  description:(row.description||'').trim(),updated_at:new Date().toISOString(),
 };
 if(row.id)return run(supabase.from('studio_owner_withdrawals').update(values).eq('owner_id',owner).eq('id',row.id).select('*').single());
 return run(supabase.from('studio_owner_withdrawals').insert({...values,owner_id:owner,request_id:row.request_id}).select('*').single());
}
export async function saveStudioMember(_profileId,row){
 assertStudioWritable();
 const owner=await studioWorkspaceId();
 const values={
  first_name:row.first_name.trim(),last_name:row.last_name.trim(),whatsapp_phone:row.whatsapp_phone.trim(),
  monthly_fee_cents:row.monthly_fee_cents,due_day:row.due_day,starts_on:row.starts_on,
  active:row.active,ends_on:row.active?null:row.ends_on,
  invoice_enabled:!!row.invoice_enabled,email:String(row.email||'').trim(),nif:String(row.nif||'').trim(),
  address:String(row.address||'').trim(),postal_code:String(row.postal_code||'').trim(),city:String(row.city||'').trim(),
 };
 if(row.id)return run(supabase.from('studio_group_members').update({...values,updated_at:new Date().toISOString()}).eq('owner_id',owner).eq('id',row.id).select('*').single());
 return run(supabase.from('studio_group_members').insert({...values,owner_id:owner,request_id:row.request_id}).select('*').single());
}
// paid=true aceita {method,received_by,paid_on}: como pagou (mbway/cash/transfer) e quem recebeu (partner_a/partner_b/studio).
export async function setStudioChargePaid(_profileId,id,paid,details={}){
 assertStudioWritable();
 const owner=await studioWorkspaceId();
 return run(supabase.from('studio_group_charges').update({
  status:paid?'paid':'pending',paid_on:paid?(details.paid_on||rowToday()):null,
  method:paid?(details.method||null):null,received_by:paid?(details.received_by||null):null,
  updated_at:new Date().toISOString(),
 }).eq('owner_id',owner).eq('id',id).select('*').single());
}
export async function saveStudioFinancialRecord(_profileId,row){
 assertStudioWritable();
 const owner=await studioWorkspaceId();
 const values={
  direction:row.direction,category:row.category,description:row.description.trim(),amount_cents:row.amount_cents,
  period:row.period,due_on:row.due_on,status:row.status,paid_on:row.status==='paid'?row.paid_on:null,
  method:row.status==='paid'?(row.method||'other'):null,
  received_by:row.direction==='income'&&row.status==='paid'?(row.received_by||null):null,
  expense_paid_by:row.direction==='expense'?normalizedExpensePayer(row.expense_paid_by):'studio',updated_at:new Date().toISOString(),
 };
 if(row.id)return run(supabase.from('studio_financial_records').update(values).eq('owner_id',owner).eq('id',row.id).select('*').single());
 return run(supabase.from('studio_financial_records').insert({...values,owner_id:owner,request_id:row.request_id}).select('*').single());
}
export async function saveStudioRecurringItem(_profileId,row){
 assertStudioWritable();
 const owner=await studioWorkspaceId();
 const values={
  direction:row.direction,category:row.category,description:row.description.trim(),amount_cents:row.amount_cents,
  due_day:row.due_day,starts_on:row.starts_on,active:row.active,ends_on:row.active?null:row.ends_on,
  expense_paid_by:row.direction==='expense'?(row.expense_paid_by||'studio'):'studio',updated_at:new Date().toISOString(),
 };
 if(row.id)return run(supabase.from('studio_recurring_items').update(values).eq('owner_id',owner).eq('id',row.id).select('*').single());
 return run(supabase.from('studio_recurring_items').insert({...values,owner_id:owner,request_id:row.request_id}).select('*').single());
}
export async function setStudioRecurringActive(_profileId,id,active){
 assertStudioWritable();
 const owner=await studioWorkspaceId();
 const values={active,ends_on:active?null:rowToday(),updated_at:new Date().toISOString()};
 if(active)values.starts_on=rowToday();
 return run(supabase.from('studio_recurring_items').update(values).eq('owner_id',owner).eq('id',id).select('*').single());
}
export async function setStudioFinancialRecordPaid(_profileId,id,paid){
 assertStudioWritable();
 const owner=await studioWorkspaceId();
 return run(supabase.from('studio_financial_records').update({
  status:paid?'paid':'pending',paid_on:paid?rowToday():null,method:null,...(paid?{}:{received_by:null}),updated_at:new Date().toISOString(),
 }).eq('owner_id',owner).eq('id',id).select('*').single());
}
function rowToday(){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}

// ---------- Pilates ----------
export async function loadPilatesMonth(month){
 const period=periodDate(month);
 await generateMonth(month);
 await run(supabase.rpc('studio_pilates_plan_month',{p_month:period}));
 await run(supabase.rpc('studio_pilates_sync_payouts',{p_month:period}));
 const owner=await studioWorkspaceId();
 const last=new Date(nextMonth(month)+'T12:00:00Z');last.setUTCDate(last.getUTCDate()-1);
 const [settings,classes,members,charges,payouts]=await Promise.all([
  run(supabase.from('studio_pilates_settings').select('*').eq('owner_id',owner).maybeSingle()),
  readAll(()=>supabase.from('studio_pilates_classes').select('*').eq('owner_id',owner).gte('class_date',period).lte('class_date',last.toISOString().slice(0,10)).order('class_date').order('start_time')),
  readAll(()=>supabase.from('studio_group_members').select('*').eq('owner_id',owner).order('first_name').order('last_name')),
  readAll(()=>supabase.from('studio_group_charges').select('*').eq('owner_id',owner).eq('period',period).order('due_on')),
  readAll(()=>supabase.from('studio_financial_records').select('*').eq('owner_id',owner).eq('source','pilates_teacher').eq('period',period).neq('status','cancelled')),
 ]);
 const profitSettings=await loadProfitSettings(owner,month).catch(()=>null);
 const paidIds=charges.filter(c=>c.status==='paid').map(c=>c.id);
 let invoices=[];
 if(paidIds.length){const res=await supabase.from('payment_invoices').select('payment_id,invoice_number,sent_to,sent_at').eq('source','pilates').in('payment_id',paidIds);if(!res.error)invoices=res.data||[];}
 return {settings,classes,members,charges,payouts,invoices,profitSettings};
}
export async function savePilatesClass(month,row){
 const owner=await studioWorkspaceId();
 const values={class_date:row.class_date,start_time:row.start_time,teacher_name:String(row.teacher_name||'').trim(),rate_cents:Number(row.rate_cents)||0,status:row.status||'planned',attendees:row.attendees===''||row.attendees==null?null:Number(row.attendees),notes:String(row.notes||'').trim()||null,updated_at:new Date().toISOString()};
 if(!values.class_date||!values.start_time||!values.teacher_name)throw new Error('Indica a data, a hora e o professor.');
 const query=row.id?supabase.from('studio_pilates_classes').update(values).eq('owner_id',owner).eq('id',row.id):supabase.from('studio_pilates_classes').insert({...values,owner_id:owner});
 await run(query.select('*').single());
 await run(supabase.rpc('studio_pilates_sync_payouts',{p_month:periodDate(month)}));
}
export async function setPilatesClassStatus(month,id,status){
 const owner=await studioWorkspaceId();
 await run(supabase.from('studio_pilates_classes').update({status,updated_at:new Date().toISOString()}).eq('owner_id',owner).eq('id',id).select('id').single());
 await run(supabase.rpc('studio_pilates_sync_payouts',{p_month:periodDate(month)}));
}
export async function deletePilatesClass(month,id){
 const owner=await studioWorkspaceId();
 const {error}=await supabase.from('studio_pilates_classes').delete().eq('owner_id',owner).eq('id',id);
 if(error)throw error;
 await run(supabase.rpc('studio_pilates_sync_payouts',{p_month:periodDate(month)}));
}
export async function savePilatesSettings(row){
 const owner=await studioWorkspaceId();
 return run(supabase.from('studio_pilates_settings').upsert({owner_id:owner,weekday:Number(row.weekday),start_time:row.start_time,teacher_name:String(row.teacher_name||'').trim()||'Diana',rate_cents:Number(row.rate_cents)||0,updated_at:new Date().toISOString()}).select('*').single());
}
// Resumo por professor: aulas dadas, valor devido e estado do pagamento.
export function pilatesTeacherSummary(classes,payouts){
 const map=new Map();
 for(const c of classes||[]){
  if(!map.has(c.teacher_name))map.set(c.teacher_name,{teacher:c.teacher_name,given:0,planned:0,due:0,payout:null});
  const t=map.get(c.teacher_name);
  if(c.status==='given'){t.given+=1;t.due+=Number(c.rate_cents)||0;}
  if(c.status==='planned')t.planned+=1;
 }
 for(const p of payouts||[]){
  if(!map.has(p.source_ref))map.set(p.source_ref,{teacher:p.source_ref,given:0,planned:0,due:0,payout:null});
  map.get(p.source_ref).payout=p;
 }
 return [...map.values()].sort((a,b)=>b.due-a.due||a.teacher.localeCompare(b.teacher,'pt-PT'));
}

// Anula uma mensalidade de Pilates pendente (ex.: aluno que desistiu).
export async function cancelStudioCharge(id){
 const owner=await studioWorkspaceId();
 return run(supabase.from('studio_group_charges').update({status:'cancelled',paid_on:null,updated_at:new Date().toISOString()}).eq('owner_id',owner).eq('id',id).eq('status','pending').select('id'));
}
// Elimina um aluno de Pilates só se nunca tiver pago nada; com pagamentos fica inativo para manter as contas.
export async function deleteStudioMember(id){
 const owner=await studioWorkspaceId();
 const {count,error}=await supabase.from('studio_group_charges').select('id',{count:'exact',head:true}).eq('owner_id',owner).eq('member_id',id).eq('status','paid');
 if(error)throw new Error(error.message);
 if(count>0)throw new Error('Este aluno tem mensalidades pagas, que contam nas contas do estúdio. Marca a inscrição como inativa em vez de eliminar.');
 const del=await supabase.from('studio_group_charges').delete().eq('owner_id',owner).eq('member_id',id);
 if(del.error)throw new Error(del.error.message);
 const res=await supabase.from('studio_group_members').delete().eq('owner_id',owner).eq('id',id);
 if(res.error)throw new Error(res.error.message);
}

// Acerto de contas entre sócios: o dinheiro que entrou ou saiu do bolso de cada um (MB WAY/dinheiro pessoal)
// é dividido segundo as percentagens. O que fica na conta/caixa do estúdio não entra no acerto.
// transfer>0: o sócio A dá esse valor ao B; transfer<0: o B dá ao A.
export function partnerSettlement({charges=[],incomeRecords=[],expenseRecords=[],partnerAPercent=50}){
 const value=row=>Number(row.amount_cents)||0;
 const income=[...charges,...incomeRecords];
 const receivedA=income.filter(row=>row.received_by==='partner_a').reduce((t,row)=>t+value(row),0);
 const receivedB=income.filter(row=>row.received_by==='partner_b').reduce((t,row)=>t+value(row),0);
 const receivedStudio=income.filter(row=>row.received_by==='studio').reduce((t,row)=>t+value(row),0);
 const unassigned=income.filter(row=>!row.received_by);
 const paidA=expenseRecords.filter(row=>row.expense_paid_by==='partner_a').reduce((t,row)=>t+value(row),0);
 const paidB=expenseRecords.filter(row=>row.expense_paid_by==='partner_b').reduce((t,row)=>t+value(row),0);
 const netA=receivedA-paidA,netB=receivedB-paidB;
 const fairA=Math.round((netA+netB)*Number(partnerAPercent)/100);
 return {receivedA,receivedB,receivedStudio,paidA,paidB,netA,netB,transfer:netA-fairA,unassignedCount:unassigned.length,unassignedCents:unassigned.reduce((t,row)=>t+value(row),0)};
}
