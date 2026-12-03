import React,{useState} from 'react';
import {Copy,ExternalLink,X} from 'lucide-react';
import {FIZ_URL,missingInvoiceFields,sendInvoice} from '../lib/invoices';
import '../styles/invoices.css';

const money=cents=>(Number(cents||0)/100).toLocaleString('pt-PT',{style:'currency',currency:'EUR'});
const dateLabel=value=>value?new Date(String(value).slice(0,10)+'T12:00:00').toLocaleDateString('pt-PT'):'';

// customer: {name,nif,address,postalCode,city,email}
export default function InvoiceDialog({source,paymentId,customer,description,amountCents,paidOn,invoice,onClose,onSent}){
 const [number,setNumber]=useState(''),[file,setFile]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[copied,setCopied]=useState('');
 const missing=missingInvoiceFields(customer);
 const lines=[
  ['Cliente',customer.name],['NIF',customer.nif],['Morada',customer.address],
  ['Código postal',customer.postalCode],['Localidade',customer.city],
  ['Descrição',description],['Valor',money(amountCents).replace(/\s?€/,'').trim()+' €'],['Data do pagamento',dateLabel(paidOn)],
 ];
 async function copy(label,value){
  try{await navigator.clipboard.writeText(String(value||''));setCopied(label);setTimeout(()=>setCopied(''),1500);}catch{/* sem acesso à área de transferência */}
 }
 async function submit(event){
  event.preventDefault();setBusy(true);setError('');
  try{const result=await sendInvoice({source,paymentId,invoiceNumber:number,file});onSent?.('Fatura enviada para '+result.sent_to+'.');}
  catch(err){setError(err.message);setBusy(false);}
 }
 return <div className="invModalBackdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
  <section className="invModal" role="dialog" aria-modal="true" aria-label="Fatura eletrónica">
   <header><h2>Fatura eletrónica</h2><button type="button" className="invIcon" aria-label="Fechar" onClick={onClose} disabled={busy}><X size={18}/></button></header>
   {invoice&&<p className="invSent">Já enviada: n.º {invoice.invoice_number} para {invoice.sent_to} em {dateLabel(invoice.sent_at)}. Podes voltar a enviar abaixo.</p>}
   <ol className="invSteps">
    <li><b>Emite o recibo no FIZ</b> com estes dados (carrega num campo para copiar).
     <a className="invFiz" href={FIZ_URL} target="_blank" rel="noopener noreferrer">Abrir FIZ <ExternalLink size={14}/></a></li>
   </ol>
   {missing.length>0&&<p className="invWarn">Falta: {missing.join(', ')}. Completa a ficha do aluno antes de emitir.</p>}
   <dl className="invData">{lines.map(([label,value])=><button type="button" key={label} onClick={()=>copy(label,value)} disabled={!value}>
    <dt>{label}</dt><dd>{value||'—'}</dd><Copy size={14} aria-hidden="true"/>{copied===label&&<em>Copiado</em>}
   </button>)}</dl>
   <ol className="invSteps" start={2}><li><b>Carrega aqui o PDF</b> descarregado do FIZ e envia ao aluno ({customer.email||'sem email'}).</li></ol>
   <form onSubmit={submit}>
    <label>N.º da fatura-recibo<input required maxLength={60} placeholder="Ex.: FR 2026/15" value={number} onChange={e=>setNumber(e.target.value)}/></label>
    <label>PDF da fatura<input required type="file" accept="application/pdf" onChange={e=>setFile(e.target.files?.[0]||null)}/></label>
    <p className="invHint">O PDF segue no email e não fica guardado na app. O original fica no FIZ.</p>
    {error&&<p className="invError" role="alert">{error}</p>}
    <footer><button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancelar</button><button type="submit" className="primary" disabled={busy||missing.includes('email')}>{busy?'A enviar…':'Enviar ao aluno'}</button></footer>
   </form>
  </section>
 </div>;
}
