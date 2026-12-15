import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
// biblioteca de QR só descarregada quando é precisa
const QRCode = { toDataURL: (...args) => import('qrcode').then(m => (m.default || m).toDataURL(...args)) };
import { Check, Copy, Download, Info, QrCode, RefreshCw, UserPlus, Users, X } from 'lucide-react';
import { STUDIO_JOIN_URL, decideJoinRequest, joinLink, myJoinCode, pendingJoinRequests, regenerateJoinCode } from '../lib/joinCodes';
import '../styles/join-code.css';

const qrOptions = { width: 520, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#050505', light: '#ffffff' } };

async function imageDataUrl(src) {
  const blob = await fetch(src).then(r => r.blob());
  return new Promise(resolve => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.readAsDataURL(blob); });
}

async function downloadPoster(code, trainerName) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210, H = 297;
  doc.setFillColor(5, 5, 5); doc.rect(0, 0, W, H, 'F');
  try { doc.addImage(await imageDataUrl('/brand/ultimatefit-logo.png'), 'PNG', (W - 120) / 2, 26, 120, 25.2); } catch { /* sem logótipo */ }
  doc.setTextColor(250, 204, 21); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text('PERSONAL TRAINING', W / 2, 72, { align: 'center', charSpace: 1.5 });
  doc.setTextColor(255, 255, 255); doc.setFontSize(40);
  doc.text('TREINA COMIGO', W / 2, 90, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(14); doc.setTextColor(200, 200, 205);
  doc.text(`Lê o QR code e pede para seres cliente de ${trainerName}.`, W / 2, 102, { align: 'center' });
  doc.setFillColor(255, 255, 255); doc.roundedRect((W - 120) / 2, 114, 120, 120, 8, 8, 'F');
  doc.addImage(await QRCode.toDataURL(joinLink(code), qrOptions), 'PNG', (W - 104) / 2, 122, 104, 104);
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(46);
  doc.text(code, W / 2, 260, { align: 'center', charSpace: 2 });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(150, 150, 155);
  doc.text(joinLink(code).replace('https://', ''), W / 2, 272, { align: 'center' });
  doc.setFillColor(250, 204, 21); doc.rect(0, H - 6, W, 6, 'F');
  doc.save(`ULTIMATE-FIT-codigo-${code}.pdf`);
}

// Cartaz do QR do estúdio: quem lê escolhe o professor.
export async function downloadStudioPoster() {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const W = 210, H = 297;
  doc.setFillColor(5, 5, 5); doc.rect(0, 0, W, H, 'F');
  try { doc.addImage(await imageDataUrl('/brand/ultimatefit-logo.png'), 'PNG', (W - 120) / 2, 26, 120, 25.2); } catch { /* sem logótipo */ }
  doc.setTextColor(250, 204, 21); doc.setFont('helvetica', 'bold'); doc.setFontSize(13);
  doc.text('PERSONAL TRAINING', W / 2, 72, { align: 'center', charSpace: 1.5 });
  doc.setTextColor(255, 255, 255); doc.setFontSize(40);
  doc.text('TREINA CONNOSCO', W / 2, 90, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(14); doc.setTextColor(200, 200, 205);
  doc.text('Lê o QR code, escolhe o teu professor e cria a tua conta.', W / 2, 102, { align: 'center' });
  doc.setFillColor(255, 255, 255); doc.roundedRect((W - 120) / 2, 114, 120, 120, 8, 8, 'F');
  doc.addImage(await QRCode.toDataURL(STUDIO_JOIN_URL, qrOptions), 'PNG', (W - 104) / 2, 122, 104, 104);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(13); doc.setTextColor(150, 150, 155);
  doc.text(STUDIO_JOIN_URL.replace('https://', ''), W / 2, 252, { align: 'center' });
  doc.setFillColor(250, 204, 21); doc.rect(0, H - 6, W, 6, 'F');
  doc.save('ULTIMATE-FIT-QR-estudio.pdf');
}

export function StudioJoinCard() {
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { QRCode.toDataURL(STUDIO_JOIN_URL, qrOptions).then(setQr); }, []);
  const say = text => { setFlash(text); setTimeout(() => setFlash(''), 1800); };
  async function copy() {
    try { await navigator.clipboard.writeText(STUDIO_JOIN_URL); say('Link copiado'); }
    catch { window.prompt('Copia o link:', STUDIO_JOIN_URL); }
  }
  async function poster() { setBusy(true); setError(''); try { await downloadStudioPoster(); } catch (e) { setError(e.message || 'Não foi possível gerar o cartaz.'); } setBusy(false); }
  return <section className="card pad ufStudioJoinCard">
    <div className="ufStudioJoinHead"><span><Users size={20} /></span><div><h2>QR do estúdio</h2><p>Para afixar no estúdio. Quem o ler escolhe o professor e cria a conta; o pedido vai para esse professor.</p></div></div>
    <div className="ufStudioJoinBody">
      <div className="ufStudioJoinQr">{qr ? <img src={qr} alt="QR code do estúdio" /> : <span className="loader" />}</div>
      <div className="ufStudioJoinActions">
        <small>{STUDIO_JOIN_URL.replace('https://', '')}</small>
        <button type="button" className="secondary" onClick={copy}><Copy size={17} />Copiar link</button>
        <button type="button" className="primary" onClick={poster} disabled={busy}><Download size={17} />{busy ? 'A gerar…' : 'Cartaz em PDF'}</button>
        {flash && <span className="ufStudioJoinFlash" role="status"><Check size={15} />{flash}</span>}
        {error && <span className="ufJcError" role="alert">{error}</span>}
      </div>
    </div>
  </section>;
}

export function JoinCodeSheet({ trainerName, onClose }) {
  const [code, setCode] = useState('');
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState('');
  const [flash, setFlash] = useState('');
  const [confirmNew, setConfirmNew] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { myJoinCode().then(setCode).catch(err => setError(err.message)); }, []);
  useEffect(() => { if (code) QRCode.toDataURL(joinLink(code), qrOptions).then(setQr); }, [code]);
  useEffect(() => {
    const html = document.documentElement; html.classList.add('ufSheetOpen');
    return () => html.classList.remove('ufSheetOpen');
  }, []);

  const say = text => { setFlash(text); setTimeout(() => setFlash(''), 1800); };
  async function copy() {
    try { await navigator.clipboard.writeText(joinLink(code)); say('Link copiado'); }
    catch { window.prompt('Copia o link:', joinLink(code)); }
  }
  async function poster() { setBusy('pdf'); try { await downloadPoster(code, trainerName); } catch (e) { setError(e.message); } setBusy(''); }
  async function renew() {
    if (!confirmNew) { setConfirmNew(true); return; }
    setBusy('new'); setConfirmNew(false);
    try { setCode(await regenerateJoinCode()); say('Código novo criado'); } catch (e) { setError(e.message); }
    setBusy('');
  }

  return createPortal(
    <div className="ufJcLayer" onClick={onClose}>
      <section className="ufJcSheet" role="dialog" aria-modal="true" aria-label="O teu código de cliente" onClick={e => e.stopPropagation()}>
        <span className="ufJcGrip" aria-hidden="true" />
        <header><h2>O teu código de cliente</h2><button type="button" className="ufJcClose" onClick={onClose} aria-label="Fechar"><X size={22} /></button></header>
        <p className="ufJcLead">Partilha este código ou o QR code (por exemplo, afixado no estúdio). Quem o usar envia-te um pedido para ser teu cliente.</p>
        {error && <p className="ufJcError" role="alert">{error}</p>}
        <div className="ufJcQr">{qr ? <img src={qr} alt={`QR code do código ${code}`} /> : <span className="loader" />}</div>
        <strong className="ufJcCode">{code || '···'}</strong>
        <div className="ufJcActions">
          <button type="button" onClick={copy} disabled={!code}><Copy size={18} />Copiar link</button>
          <button type="button" onClick={poster} disabled={!code || busy === 'pdf'}><Download size={18} />{busy === 'pdf' ? 'A gerar…' : 'Cartaz em PDF'}</button>
        </div>
        <p className="ufJcNote"><Info size={18} />Tu aprovas cada pedido antes de a pessoa ver qualquer coisa.</p>
        <button type="button" className={'ufJcRenew' + (confirmNew ? ' isConfirm' : '')} onClick={renew} disabled={!code || busy === 'new'}>
          <RefreshCw size={17} />{confirmNew ? 'Confirmar: o código atual deixa de funcionar' : 'Gerar código novo'}
        </button>
        {flash && <div className="ufJcFlash" role="status"><Check size={16} />{flash}</div>}
      </section>
    </div>,
    document.body,
  );
}

export function JoinCodeButton({ trainerName }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="ufJcOpen" aria-label="O meu código de cliente" title="O meu código de cliente" onClick={() => setOpen(true)}><QrCode size={23} /></button>
    {open && <JoinCodeSheet trainerName={trainerName} onClose={() => setOpen(false)} />}
  </>;
}

export function useJoinRequests(enabled = true) {
  const [rows, setRows] = useState([]);
  const reload = () => (enabled ? pendingJoinRequests().then(setRows).catch(() => setRows([])) : Promise.resolve());
  useEffect(() => { reload(); }, [enabled]);
  return [rows, reload];
}

export function JoinCodeSheetButton({ trainerName, children, className }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} onClick={() => setOpen(true)}>{children}</button>
    {open && <JoinCodeSheet trainerName={trainerName} onClose={() => setOpen(false)} />}
  </>;
}

export function PendingJoinRequests({ rows, reload, showTrainer, onDecided, emptyAction }) {
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const load = reload;

  async function decide(row, approve) {
    setBusy(row.id + (approve ? 'y' : 'n')); setError('');
    try {
      const res = await decideJoinRequest(row.id, approve);
      setMsg(res.message || ''); await load(); if (approve) onDecided?.();
    } catch (e) { setError(e.message); }
    setBusy('');
  }

  if (!rows.length) return (
    <section className="ufJcEmpty">
      {msg && <p className="ufJcMsg">{msg}</p>}
      <UserPlus size={30} />
      <h2>Sem pedidos pendentes</h2>
      <p>Quando alguém usar o teu código ou QR, o pedido aparece aqui para aprovares.</p>
      {emptyAction}
    </section>
  );
  return (
    <section className="ufJcPending">
      <header><UserPlus size={18} /><h2>Pedidos de novos alunos · {rows.length}</h2></header>
      {msg && <p className="ufJcMsg">{msg}</p>}
      {error && <p className="ufJcError">{error}</p>}
      {rows.map(row => (
        <article key={row.id} className="ufJcReq">
          <div>
            <b>{row.full_name}</b>
            <small>{row.email}{row.phone ? ' · ' + row.phone : ''}</small>
            <small>{new Date(row.created_at).toLocaleDateString('pt-PT', { day: 'numeric', month: 'short' })}{showTrainer ? ' · para ' + row.trainer_name : ''}</small>
          </div>
          <div className="ufJcReqActions">
            <button type="button" className="isNo" onClick={() => decide(row, false)} disabled={!!busy}>{busy === row.id + 'n' ? '…' : 'Recusar'}</button>
            <button type="button" className="isYes" onClick={() => decide(row, true)} disabled={!!busy}>{busy === row.id + 'y' ? '…' : 'Aprovar'}</button>
          </div>
        </article>
      ))}
    </section>
  );
}
