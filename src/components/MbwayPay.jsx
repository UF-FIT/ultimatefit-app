import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Smartphone, X } from 'lucide-react';
import { checkMbwayRequest, createMbwayRequest, mbwayOwners, setMbwayKey } from '../lib/mbway';
import { getViewAs } from '../lib/viewAs';
import '../styles/mbway.css';

const euro = cents => (Number(cents || 0) / 100).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });

export function useMbwayOwners() {
  const [owners, setOwners] = useState(null);
  useEffect(() => { let live = true; mbwayOwners().then(set => live && setOwners(set)); return () => { live = false; }; }, []);
  return owners || new Set();
}

function MbwaySheet({ payment, defaultPhone = '', onClose, onPaid, demo = false }) {
  const [phone, setPhone] = useState(defaultPhone || '');
  const [request, setRequest] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(0);
  const timer = useRef(null);

  useEffect(() => () => clearInterval(timer.current), []);
  useEffect(() => {
    if (!request || request.status !== 'pending') return undefined;
    const tick = () => setLeft(Math.max(0, Math.round((Date.parse(request.expiresAt) - Date.now()) / 1000)));
    tick();
    const clock = setInterval(tick, 1000);
    if (demo) { timer.current = setTimeout(() => setRequest(r => ({ ...r, status: 'paid' })), 6000); return () => { clearInterval(clock); clearTimeout(timer.current); }; }
    timer.current = setInterval(async () => {
      try { const next = await checkMbwayRequest(request.id); if (next.status !== 'pending') { setRequest(next); if (next.status === 'paid') onPaid?.(); } } catch { /* tenta de novo */ }
    }, 4000);
    return () => { clearInterval(clock); clearInterval(timer.current); };
  }, [request?.id, request?.status]);

  async function send(event) {
    event.preventDefault();
    setBusy(true); setError('');
    if (demo) {
      await new Promise(r => setTimeout(r, 700));
      const digits = phone.replace(/\D/g, '');
      if (digits.length < 9) { setError('Número de telemóvel inválido. Usa o número associado ao MB WAY.'); setBusy(false); return; }
      setRequest({ id: 'demo', status: 'pending', expiresAt: new Date(Date.now() + 4 * 60000).toISOString(), phone: '••••••' + digits.slice(-3) });
      setBusy(false); return;
    }
    try { const next = await createMbwayRequest(payment.id, phone); setRequest(next); if (next.status === 'paid') onPaid?.(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const mm = String(Math.floor(left / 60)), ss = String(left % 60).padStart(2, '0');
  const status = request?.status;
  return createPortal(<div className="ufMbOverlay" role="presentation" onClick={e => e.target === e.currentTarget && status !== 'pending' && onClose()}>
    <section className="ufMbSheet" role="dialog" aria-modal="true" aria-label="Pagar com MB WAY">
      <header><span className="ufMbLogo">MB WAY</span>{status !== 'pending' && <button type="button" className="ufMbClose" aria-label="Fechar" onClick={onClose}><X size={18}/></button>}</header>
      {demo && <p className="ufMbDemo">Demonstração · nada é enviado nem cobrado</p>}
      <div className="ufMbAmount"><small>{payment.label || 'Pagamento'}</small><strong>{euro(payment.amount_cents)}</strong></div>
      {!request || status === 'rejected' || status === 'expired' || status === 'error' ? <form onSubmit={send}>
        {status === 'rejected' && <p className="ufMbWarn">O pedido foi recusado na app MB WAY.</p>}
        {status === 'expired' && <p className="ufMbWarn">O pedido expirou. Podes enviar um novo.</p>}
        <label>Telemóvel associado ao MB WAY<input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="912 345 678" required/></label>
        {error && <p className="ufMbError" role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>{busy ? 'A enviar…' : request ? 'Enviar novo pedido' : 'Enviar pedido para o MB WAY'}</button>
        <p className="ufMbHint">Vais receber uma notificação na app MB WAY para confirmar.</p>
      </form> : status === 'paid' ? <div className="ufMbDone"><CheckCircle2 size={44}/><b>Pagamento confirmado</b><p>Obrigado! O pagamento ficou registado.</p><button type="button" className="primary" onClick={onClose}>Concluir</button></div>
        : <div className="ufMbWait"><Smartphone size={40}/><b>Confirma na app MB WAY</b><p>Enviámos o pedido para {request.phone}. Abre a app MB WAY e aceita o pagamento.</p><div className="ufMbClock">{mm}:{ss}</div><span className="ufMbSpin" aria-hidden="true"/></div>}
    </section>
  </div>, document.body);
}

export function MbwayPayButton({ payment, phone, owners, onPaid, className = '', children }) {
  const [open, setOpen] = useState(false);
  const demo = !!getViewAs();
  if (payment?.status !== 'pending' || (!demo && !owners?.has(payment.owner_id))) return null;
  return <>
    <button type="button" className={'ufMbButton ' + className} onClick={e => { e.stopPropagation(); setOpen(true); }}>{children || 'Pagar com MB WAY'}</button>
    {open && <MbwaySheet payment={payment} defaultPhone={phone} demo={demo} onClose={() => setOpen(false)} onPaid={demo ? undefined : onPaid}/>}
  </>;
}

export function MbwayKeyField({ profileId }) {
  const owners = useMbwayOwners();
  const [active, setActive] = useState(null);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const on = active ?? owners.has(profileId);
  async function save(key) {
    setBusy(true); setMsg('');
    try { const result = await setMbwayKey(profileId, key); setActive(!!result); setEditing(false); setValue(''); setMsg(result ? 'MB WAY ativo.' : 'MB WAY desligado.'); }
    catch (err) { setMsg(err.message); }
    finally { setBusy(false); }
  }
  return <div className="ufMbKey">
    <div className="ufMbKeyHead"><span><small>MB WAY</small><b className={on ? 'on' : ''}>{on ? 'Ativo' : 'Não configurado'}</b></span>
      {!editing && <button type="button" className="textButton" onClick={() => setEditing(true)}>{on ? 'Alterar' : 'Adicionar chave'}</button>}</div>
    {editing && <div className="ufMbKeyForm"><input value={value} onChange={e => setValue(e.target.value)} placeholder="Chave MB WAY da ifthenpay" autoComplete="off" spellCheck={false}/>
      <div><button type="button" className="secondary" onClick={() => { setEditing(false); setValue(''); }} disabled={busy}>Cancelar</button><button type="button" className="primary" onClick={() => save(value)} disabled={busy || value.trim().length < 4}>{busy ? 'A guardar…' : 'Guardar'}</button></div>
      {on && <button type="button" className="textButton danger" onClick={() => save('')} disabled={busy}>Desligar MB WAY</button>}</div>}
    {msg && <small className="ufMbKeyMsg">{msg}</small>}
  </div>;
}
