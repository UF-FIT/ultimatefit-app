import React, { useEffect, useState } from 'react';
// biblioteca de QR só descarregada quando é precisa
const QRCode = { toDataURL: (...args) => import('qrcode').then(m => (m.default || m).toDataURL(...args)) };
import { AlertTriangle, Check, ChevronRight, Copy, Download, Mail, Tv, UserCog } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { downloadStudioPoster } from './JoinCodePanel';
import { STUDIO_JOIN_URL } from '../lib/joinCodes';
import '../styles/backoffice-home.css';

const dateFmt = new Intl.DateTimeFormat('pt-PT', { day: 'numeric', month: 'short' });

async function loadStats() {
  const [team, last] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }).in('role', ['owner', 'admin', 'trainer']).eq('is_active', true).is('deleted_at', null),
    supabase.from('email_campaigns').select('sent_at').not('sent_at', 'is', null).order('sent_at', { ascending: false }).limit(1),
  ]);
  return { trainers: team.count ?? null, lastSent: last.data?.[0]?.sent_at || null };
}

function Toggle({ on, label, disabled, onChange }) {
  return <button type="button" className={on ? 'toggle on' : 'toggle'} aria-pressed={on} aria-label={label} disabled={disabled}
    onClick={event => { event.stopPropagation(); onChange(!on); }}><span /></button>;
}

function StudioQrRow() {
  const [qr, setQr] = useState('');
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState('');
  useEffect(() => { QRCode.toDataURL(STUDIO_JOIN_URL, { margin: 1, width: 240 }).then(setQr).catch(() => {}); }, []);
  const say = text => { setFlash(text); setTimeout(() => setFlash(''), 1800); };
  async function copy() {
    try { await navigator.clipboard.writeText(STUDIO_JOIN_URL); say('Link copiado'); }
    catch { window.prompt('Copia o link:', STUDIO_JOIN_URL); }
  }
  async function poster() { setBusy(true); try { await downloadStudioPoster(); } catch { say('Não foi possível gerar o PDF'); } setBusy(false); }
  return <div className="ufBoQr">
    <span className="ufBoQrImg">{qr ? <img src={qr} alt="QR code do estúdio" /> : null}</span>
    <div className="ufBoQrText"><b>QR do estúdio</b><small>{flash ? <span className="ufBoFlash"><Check size={12} />{flash}</span> : STUDIO_JOIN_URL.replace('https://', '')}</small></div>
    <button type="button" className="ufBoRound" aria-label="Copiar link" onClick={copy}><Copy size={17} /></button>
    <button type="button" className="ufBoRound y" aria-label="Cartaz em PDF" onClick={poster} disabled={busy}>{busy ? <span className="loader" /> : <Download size={18} />}</button>
  </div>;
}

export default function BackofficeHome({ runtime, runtimeLoading, runtimeSaving, onMaintenance, onOpen }) {
  const [stats, setStats] = useState({ trainers: null, lastSent: null });
  useEffect(() => { let live = true; loadStats().then(value => live && setStats(value)).catch(() => {}); return () => { live = false; }; }, []);
  const on = !!runtime.maintenanceMode;
  return <div className="ufBoHome">
    <div className="ufBoGrid">
      <div className={`ufBoTile tap${on ? ' warn' : ''}`} role="button" tabIndex={0} onClick={() => onOpen('maintenance')} onKeyDown={e => e.key === 'Enter' && onOpen('maintenance')}>
        <span className="ufBoIc"><AlertTriangle size={17} /></span>
        <div><b>Manutenção</b><small>{runtimeLoading ? 'A carregar…' : on ? 'App em manutenção' : 'App a funcionar'}</small></div>
        <Toggle on={on} label="Modo manutenção" disabled={runtimeLoading || runtimeSaving} onChange={onMaintenance} />
      </div>
      <button type="button" className="ufBoTile tap" onClick={() => onOpen('trainers')}>
        <span className="ufBoIc"><UserCog size={17} /></span>
        <div><b>Professores</b><small>{stats.trainers == null ? 'Equipa' : `${stats.trainers} ativos`}</small></div>
        <span className="ufBoLink">Gerir<ChevronRight size={14} /></span>
      </button>
      <button type="button" className="ufBoTile tap" onClick={() => onOpen('emails')}>
        <span className="ufBoIc"><Mail size={17} /></span>
        <div><b>Comunicações</b><small>{stats.lastSent ? `Último: ${dateFmt.format(new Date(stats.lastSent))}` : 'Emails aos alunos'}</small></div>
        <span className="ufBoLink">Nova campanha<ChevronRight size={14} /></span>
      </button>
      <button type="button" className="ufBoTile tap" onClick={() => onOpen('screens')}>
        <span className="ufBoIc"><Tv size={17} /></span>
        <div><b>Ecrãs</b><small>Televisões do estúdio</small></div>
        <span className="ufBoLink">Gerir<ChevronRight size={14} /></span>
      </button>
    </div>
    <StudioQrRow />
  </div>;
}
