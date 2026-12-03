import {supabase} from './supabase';

export const FIZ_URL='https://app.fiz.co/dashboard';

// Campos necessários para passar o recibo no FIZ e enviá-lo por email.
export function missingInvoiceFields(customer){
 const missing=[];
 if(!String(customer?.nif||'').trim())missing.push('NIF');
 if(!String(customer?.address||'').trim())missing.push('morada');
 if(!String(customer?.postalCode||'').trim())missing.push('código postal');
 if(!String(customer?.city||'').trim())missing.push('localidade');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(customer?.email||'').trim()))missing.push('email');
 return missing;
}

export async function invoiceEnabledStudents(){
 const {data,error}=await supabase.rpc('invoice_enabled_students');
 if(error)throw new Error(error.message);
 return new Set((data||[]).map(row=>typeof row==='string'?row:row.invoice_enabled_students));
}

export async function loadInvoices(source,paymentIds){
 if(!paymentIds.length)return new Map();
 const {data,error}=await supabase.from('payment_invoices').select('payment_id,invoice_number,sent_to,sent_at').eq('source',source).in('payment_id',paymentIds);
 if(error)throw new Error(error.message);
 return new Map((data||[]).map(row=>[row.payment_id,row]));
}

function fileToBase64(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');
  reader.onerror=()=>reject(new Error('Não foi possível ler o ficheiro.'));
  reader.readAsDataURL(file);
 });
}

export async function sendInvoice({source,paymentId,invoiceNumber,file}){
 if(!file)throw new Error('Escolhe o PDF da fatura.');
 if(file.type&&file.type!=='application/pdf')throw new Error('O ficheiro tem de ser um PDF.');
 if(file.size>5*1024*1024)throw new Error('O PDF tem de ter até 5 MB.');
 const pdf_base64=await fileToBase64(file);
 const {data,error}=await supabase.functions.invoke('send-invoice',{body:{source,payment_id:paymentId,invoice_number:invoiceNumber,pdf_base64}});
 if(error){
  let message=error.message;
  try{const body=await error.context?.json?.();if(body?.error)message=body.error;}catch{/* manter mensagem */}
  throw new Error(message||'Não foi possível enviar a fatura.');
 }
 if(data?.error)throw new Error(data.error);
 return data;
}
