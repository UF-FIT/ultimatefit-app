import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, ChevronRight, Clock, LockKeyhole, Mail, Phone, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { joinCodeTrainer, myJoinRequest, studioJoinTrainers, submitJoinRequest } from '../lib/joinCodes';
import BrandLogo from './BrandLogo';
import '../styles/login-v2.css';
import '../styles/join-code.css';

export function isStudioJoinPath(pathname) {
  return /^\/aderir\/?$/.test(String(pathname || ''));
}

export function joinCodeFromPath(pathname) {
  const match = String(pathname || '').match(/^\/aderir\/([A-Za-z0-9-]{4,12})\/?$/);
  return match ? match[1].toUpperCase() : '';
}

function Hero({ claim }) {
  return (
    <section className="ufLoginHero ufJoinHero">
      <img className="ufLoginPhoto" src="/login-bg-desktop.webp" alt="" aria-hidden="true" decoding="async" />
      <div className="ufLoginShade" aria-hidden="true" />
      <div className="ufLoginBrand"><BrandLogo/></div>
      <h1 className="ufLoginClaim">{claim}</h1>
    </section>
  );
}

export default function JoinScreen({ code }) {
  const { signIn } = useAuth();
  const [trainer, setTrainer] = useState(null);
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', phone: '', birthDate: '', password: '', website: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let live = true;
    joinCodeTrainer(code).then(name => live && setTrainer(name || '')).catch(() => live && setTrainer(''));
    return () => { live = false; };
  }, [code]);

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await submitJoinRequest({ code, ...form });
      await signIn(form.email.trim(), form.password, true);
      window.history.replaceState(null, '', '/');
    } catch (err) {
      setError(err.message || 'Não foi possível enviar o pedido.');
      setSubmitting(false);
    }
  }

  return (
    <main className="ufLogin">
      <Hero claim={<>Be strong.<br />Be ultimate.</>} />
      <section className="ufLoginSheet">
        {trainer === null ? <p className="ufLoginHint">A validar o código…</p>
        : !trainer ? (
          <div className="ufLoginForm">
            <h2 className="ufLoginTitle">Código inválido</h2>
            <p className="ufLoginHint">Este código já não está ativo. Pede um código novo ao teu PT.</p>
            <a className="ufLoginBtn" href="/">Ir para o login <ArrowRight size={18} /></a>
          </div>
        ) : (
          <form className="ufLoginForm" onSubmit={submit}>
            <h2 className="ufLoginTitle">Treinar com {trainer.split(' ')[0]}</h2>
            <p className="ufLoginHint">Cria a tua conta. {trainer} aprova o pedido antes de teres acesso à app.</p>
            <div className="ufJoinRow">
              <label className="ufLoginField"><User size={18} aria-hidden="true" /><input placeholder="Nome" aria-label="Nome" autoComplete="given-name" value={form.firstName} onChange={set('firstName')} required /></label>
              <label className="ufLoginField"><input placeholder="Apelido" aria-label="Apelido" autoComplete="family-name" value={form.lastName} onChange={set('lastName')} required /></label>
            </div>
            <label className="ufLoginField"><Mail size={18} aria-hidden="true" /><input type="email" placeholder="Email" aria-label="Email" autoComplete="email" value={form.email} onChange={set('email')} required /></label>
            <label className="ufLoginField"><Phone size={18} aria-hidden="true" /><input type="tel" placeholder="Telemóvel" aria-label="Telemóvel" autoComplete="tel" value={form.phone} onChange={set('phone')} required /></label>
            <label className="ufLoginField ufJoinDate"><CalendarDays size={18} aria-hidden="true" /><span>Nascimento</span><input type="date" aria-label="Data de nascimento" value={form.birthDate} onChange={set('birthDate')} max={new Date().toISOString().slice(0, 10)} required /></label>
            <label className="ufLoginField"><LockKeyhole size={18} aria-hidden="true" /><input type="password" placeholder="Palavra-passe (mín. 8 caracteres)" aria-label="Palavra-passe" autoComplete="new-password" minLength={8} value={form.password} onChange={set('password')} required /></label>
            <input className="ufJoinHp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={form.website} onChange={set('website')} />
            {error && <div className="ufLoginMsg isError" role="alert">{error}</div>}
            <button type="submit" className="ufLoginBtn" disabled={submitting}>{submitting ? 'A enviar…' : 'Enviar pedido'} <ArrowRight size={18} /></button>
            <a className="ufJoinLogin" href="/">Já tenho conta · Entrar</a>
            <a className="ufJoinLogin" href="/aderir"><ArrowLeft size={14} aria-hidden="true" /> Escolher outro professor</a>
          </form>
        )}
      </section>
    </main>
  );
}

// QR do estúdio: a pessoa escolhe o professor e segue para o registo desse professor.
export function StudioJoinScreen() {
  const [trainers, setTrainers] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { studioJoinTrainers().then(setTrainers).catch(err => { setError(err.message); setTrainers([]); }); }, []);
  return (
    <main className="ufLogin">
      <Hero claim={<>Be strong.<br />Be ultimate.</>} />
      <section className="ufLoginSheet">
        <div className="ufLoginForm">
          <h2 className="ufLoginTitle">Escolhe o teu professor</h2>
          <p className="ufLoginHint">Depois crias a tua conta. O professor aprova o pedido antes de teres acesso à app.</p>
          {trainers === null ? <p className="ufLoginHint">A carregar…</p>
          : !trainers.length ? <div className="ufLoginMsg isError" role="alert">{error || 'De momento não há professores disponíveis.'}</div>
          : <div className="ufStudioTrainers">{trainers.map(item => (
            <a key={item.code} className="ufStudioTrainer" href={'/aderir/' + encodeURIComponent(item.code)}>
              <span className="ufStudioTrainerPhoto">{item.photo ? <img src={item.photo} alt="" /> : <b>{item.name.split(' ').map(part => part[0]).slice(0, 2).join('')}</b>}</span>
              <span className="ufStudioTrainerName">{item.name}</span>
              <ChevronRight size={20} aria-hidden="true" />
            </a>))}</div>}
          <a className="ufJoinLogin" href="/">Já tenho conta · Entrar</a>
        </div>
      </section>
    </main>
  );
}

export function JoinPendingScreen({ onFallback }) {
  const { signOut } = useAuth();
  const [request, setRequest] = useState(undefined);
  useEffect(() => { myJoinRequest().then(setRequest).catch(() => setRequest(null)); }, []);
  if (request === undefined) return null;
  if (!request || request.status !== 'pending') return onFallback();
  return (
    <main className="ufLogin">
      <Hero claim={<>Quase<br />lá.</>} />
      <section className="ufLoginSheet">
        <div className="ufLoginForm ufJoinPending">
          <span className="ufJoinPendingIcon" aria-hidden="true"><Clock size={26} /></span>
          <h2 className="ufLoginTitle">Pedido enviado</h2>
          <p className="ufLoginHint">O teu pedido para treinar com <b>{request.trainer_name}</b> está à espera de aprovação. Vais receber um email assim que a tua conta for ativada.</p>
          <button type="button" className="ufLoginBtn" onClick={() => window.location.reload()}>Atualizar</button>
          <button type="button" className="ufJoinLogin" onClick={signOut}>Terminar sessão</button>
        </div>
      </section>
    </main>
  );
}
