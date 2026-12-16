import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, LockKeyhole, Mail } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import BrandLogo from './BrandLogo';
import { authEmailCooldownLeft, markAuthEmailSent, rateLimitMessage, rateLimitSeconds } from '../lib/authEmailCooldown';
import '../styles/login-v2.css';

const SAVED_EMAIL_KEY = 'ultimatefit-saved-login-email';
const REMEMBER_ACCESS_KEY = 'ultimatefit-remember-access';

export default function LoginScreen() {
  const { signIn, authError, requestPasswordReset } = useAuth();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState(() => {
    try { return window.localStorage.getItem(SAVED_EMAIL_KEY) || ''; }
    catch { return ''; }
  });
  const [password, setPassword] = useState('');
  const [rememberAccess, setRememberAccess] = useState(() => {
    try { return window.localStorage.getItem(REMEMBER_ACCESS_KEY) !== 'false'; }
    catch { return true; }
  });
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');
  const [success, setSuccess] = useState('');

  async function handleLogin(event) {
    event.preventDefault();
    setLocalError('');
    setSuccess('');
    setSubmitting(true);

    const cleanEmail = email.trim();
    try {
      if (rememberAccess) window.localStorage.setItem(SAVED_EMAIL_KEY, cleanEmail);
      else window.localStorage.removeItem(SAVED_EMAIL_KEY);
    } catch { /* Storage can be unavailable in private browsing. */ }

    const { error } = await signIn(cleanEmail, password, rememberAccess);
    if (error) setLocalError('Email ou palavra-passe incorretos.');

    setSubmitting(false);
  }

  async function handleRecovery(event) {
    event.preventDefault();
    setLocalError('');
    setSuccess('');
    const cleanEmail = email.trim().toLowerCase();
    if (authEmailCooldownLeft(cleanEmail) > 0) {
      setLocalError(rateLimitMessage(authEmailCooldownLeft(cleanEmail)));
      return;
    }
    setSubmitting(true);

    const { error } = await requestPasswordReset(cleanEmail);
    if (error) {
      const wait = rateLimitSeconds(error);
      if (wait) {
        markAuthEmailSent(cleanEmail, wait);
        setLocalError(rateLimitMessage(wait));
      } else {
        setLocalError('Não foi possível enviar o email agora. Confirma o endereço e tenta novamente.');
      }
    } else {
      markAuthEmailSent(cleanEmail);
      setSuccess('Se existir uma conta com este email, enviámos um email com um botão e um código de 6 algarismos. Usa só o email mais recente.');
    }

    setSubmitting(false);
  }

  function goToCodeEntry() {
    const cleanEmail = email.trim().toLowerCase();
    window.location.assign(`/repor-palavra-passe${cleanEmail ? `?email=${encodeURIComponent(cleanEmail)}` : ''}`);
  }

  const recovery = mode === 'recovery';
  return (
    <main className="ufLogin">
      <section className="ufLoginHero">
        <img className="ufLoginPhoto" src="/login-bg-desktop.webp" alt="" aria-hidden="true" fetchPriority="high" decoding="async" />
        <div className="ufLoginShade" aria-hidden="true" />
        <div className="ufLoginBrand"><BrandLogo/></div>
        <h1 className="ufLoginClaim">Be strong.<br />Be ultimate.</h1>
      </section>

      <section className="ufLoginSheet">
        <form className="ufLoginForm" onSubmit={recovery ? handleRecovery : handleLogin}>
          {recovery && (
            <button type="button" className="ufLoginBack" onClick={() => { setMode('login'); setLocalError(''); setSuccess(''); }}>
              <ArrowLeft size={17} /> Voltar
            </button>
          )}
          <h2 className="ufLoginTitle">{recovery ? 'Repor palavra-passe' : 'Entrar'}</h2>
          {recovery && <p className="ufLoginHint">Indica o teu email e enviamos-te as instruções.</p>}

          <label className="ufLoginField">
            <Mail size={18} aria-hidden="true" />
            <input type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={e => setEmail(e.target.value)} required />
          </label>

          {!recovery && (
            <label className="ufLoginField">
              <LockKeyhole size={18} aria-hidden="true" />
              <input type="password" autoComplete="current-password" placeholder="Palavra-passe" aria-label="Palavra-passe" value={password} onChange={e => setPassword(e.target.value)} required />
            </label>
          )}

          {!recovery && (
            <div className="ufLoginRow">
              <label className="ufLoginRemember">
                <input type="checkbox" checked={rememberAccess} onChange={e => setRememberAccess(e.target.checked)} />
                <span className="ufLoginSwitch" aria-hidden="true" />
                <span>Lembrar-me</span>
              </label>
              <button type="button" className="ufLoginForgot" onClick={() => { setMode('recovery'); setLocalError(''); }}>Esqueci-me</button>
            </div>
          )}

          {(localError || (!recovery && authError)) && <div className="ufLoginMsg isError" role="alert">{localError || authError}</div>}
          {success && <div className="ufLoginMsg isOk" role="status">{success}</div>}

          <button type="submit" className="ufLoginBtn" disabled={submitting || (recovery && Boolean(success))}>
            {recovery ? (submitting ? 'A enviar…' : 'Enviar instruções') : (submitting ? 'A entrar…' : 'Entrar')} <ArrowRight size={18} />
          </button>
          {recovery && (
            <button type="button" className="ufLoginForgot" style={{ justifySelf: 'center' }} onClick={goToCodeEntry}>Já tenho o código do email</button>
          )}
        </form>
      </section>
    </main>
  );
}
