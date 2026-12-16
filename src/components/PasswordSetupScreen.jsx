import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, KeyRound, LockKeyhole, Mail } from 'lucide-react';
import { consumeAuthLink, createAuthLinkClient, readAuthLink, supabase } from '../lib/supabase';
import BrandLogo from './BrandLogo';
import { authEmailCooldownLeft, markAuthEmailSent, rateLimitMessage, rateLimitSeconds } from '../lib/authEmailCooldown';

function initialEmailFromUrl() {
  try { return (new URLSearchParams(window.location.search).get('email') || '').trim().toLowerCase(); }
  catch { return ''; }
}

export default function PasswordSetupScreen({ mode = 'recovery' }) {
  const clientRef = useRef(null);
  const [linkUser, setLinkUser] = useState(null);
  const [linkType, setLinkType] = useState('');
  const [authLink, setAuthLink] = useState(null);
  const [validating, setValidating] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [requestEmail, setRequestEmail] = useState(initialEmailFromUrl);
  const [code, setCode] = useState('');
  const [linkFailed, setLinkFailed] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [requestingLink, setRequestingLink] = useState(false);
  const [linkRequested, setLinkRequested] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const isInvite = mode === 'invite';

  useEffect(() => {
    const client = createAuthLinkClient();
    clientRef.current = client;

    try {
      const link = readAuthLink();
      if (isInvite && link.type && link.type !== 'invite') {
        throw new Error('Este link não é um convite de ativação.');
      }
      if (!isInvite && link.type && link.type !== 'recovery') {
        throw new Error('Este link não é um pedido de recuperação de palavra-passe.');
      }

      setAuthLink(link);
    } catch {
      setError('');
    } finally {
      setValidating(false);
    }
  }, [isInvite]);

  useEffect(() => {
    const tick = () => setCooldown(authEmailCooldownLeft(requestEmail));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [requestEmail]);

  async function completeValidation(client, session, type) {
    const user = session.user;

    if (isInvite && type && type !== 'invite') {
      throw new Error('Este link não é um convite de ativação.');
    }
    if (!isInvite && type && type !== 'recovery') {
      throw new Error('Este link não é um pedido de recuperação de palavra-passe.');
    }

    const { data: profile, error: profileError } = await client
      .from('profiles')
      .select('id,email,full_name,role,is_active,deleted_at')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      throw new Error('Não foi possível validar o perfil associado a este link.');
    }
    if (profile.deleted_at || !profile.is_active) {
      throw new Error('Esta conta não está ativa.');
    }
    if (isInvite && profile.role === 'owner') {
      throw new Error('Este convite não pode ser utilizado na conta do Proprietário.');
    }

    if (isInvite) {
      const [studentInvite, teamInvite] = await Promise.all([
        client
          .from('student_invitations')
          .select('id,status')
          .eq('auth_user_id', user.id)
          .eq('status', 'pending')
          .limit(1),
        client
          .from('team_invitations')
          .select('id,status')
          .eq('auth_user_id', user.id)
          .eq('status', 'pending')
          .limit(1),
      ]);

      if (studentInvite.error && studentInvite.error.code !== '42P01') throw studentInvite.error;
      if (teamInvite.error && teamInvite.error.code !== '42P01') throw teamInvite.error;
      const hasPendingInvite = Boolean(studentInvite.data?.length || teamInvite.data?.length);
      if (!hasPendingInvite) {
        throw new Error('Este convite já foi utilizado, foi cancelado ou ficou incompleto. Solicita um novo convite.');
      }
    }

    setLinkUser({
      id: user.id,
      email: user.email || profile.email,
      name: profile.full_name || user.email,
      role: profile.role,
    });
    setLinkType(type);
  }

  async function validateCode(event) {
    event.preventDefault();
    setError('');
    const email = requestEmail.trim().toLowerCase();
    const token = code.replace(/\D/g, '');
    if (!email) {
      setError('Indica o email associado à tua conta.');
      return;
    }
    if (token.length < 6) {
      setError('O código tem 6 algarismos. Confirma no email mais recente.');
      return;
    }
    const client = clientRef.current;
    if (!client) {
      setError('Não foi possível preparar a validação. Atualiza a página e tenta novamente.');
      return;
    }

    setSubmitting(true);
    try {
      // The email sent from the student's profile is a recovery email, even for
      // students who never finished the invite, so try both types.
      const types = isInvite ? ['invite', 'recovery'] : ['recovery', 'invite'];
      let session = null;
      let usedType = '';
      for (const type of types) {
        const { data, error: verifyError } = await client.auth.verifyOtp({ email, token, type });
        if (!verifyError && data?.session) {
          session = data.session;
          usedType = type;
          break;
        }
      }
      if (!session) {
        throw new Error('Código inválido ou expirado. Usa o código do email mais recente (cada email novo anula os anteriores).');
      }
      await completeValidation(client, session, isInvite ? usedType : 'recovery');
      setLinkFailed(false);
    } catch (codeError) {
      setError(codeError?.message || 'Não foi possível validar o código.');
    } finally {
      setSubmitting(false);
    }
  }

  async function validateAccess() {
    setError('');
    if (!authLink || !clientRef.current) {
      setError('O link não está disponível. Solicita um novo acesso.');
      return;
    }

    setValidating(true);
    const client = clientRef.current;
    try {
      const { session, type } = await consumeAuthLink(client, authLink);
      await completeValidation(client, session, type);
      setAuthLink(null);
      window.history.replaceState({}, '', window.location.pathname);
    } catch (validationError) {
      setAuthLink(null);
      window.history.replaceState({}, '', window.location.pathname);
      setLinkFailed(true);
      const expired = /expired|not found|invalid|inválido|expirado/i.test(validationError?.message || '') || validationError?.code === 'otp_expired';
      setError(expired
        ? 'Este link já não é válido. Normalmente é porque foi enviado um email mais recente: abre esse ou escreve aqui o código dele.'
        : (validationError?.message || 'Não foi possível validar este link.'));
    } finally {
      setValidating(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!linkUser || !clientRef.current) {
      setError('O link não está validado.');
      return;
    }
    if (password.length < 8) {
      setError('A palavra-passe deve ter, pelo menos, 8 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As duas palavras-passe não coincidem.');
      return;
    }

    setSubmitting(true);
    const client = clientRef.current;
    const { error: updateError } = await client.auth.updateUser({ password });
    if (updateError) {
      setError('O link pode ter expirado ou já ter sido utilizado. Solicita um novo acesso.');
      setSubmitting(false);
      return;
    }

    await Promise.allSettled([
      client.rpc('accept_own_team_invitation'),
      client.rpc('accept_own_student_invitation'),
    ]);

    await client.auth.signOut().catch(() => {});
    // If the link was opened in a browser where an administrator was already
    // signed in, end that local session too. This never changes that account's
    // password; it only returns the browser to a clean login screen.
    await supabase?.auth.signOut({ scope: 'local' }).catch(() => {});

    setSuccess(true);
    setSubmitting(false);
  }

  async function requestFreshLink(event) {
    event.preventDefault();
    const email = requestEmail.trim().toLowerCase();
    if (!email) {
      setError('Indica o email associado à tua conta.');
      return;
    }

    const client = clientRef.current;
    if (!client) {
      setError('Não foi possível preparar o pedido. Atualiza a página e tenta novamente.');
      return;
    }

    if (authEmailCooldownLeft(email) > 0) {
      setError(rateLimitMessage(authEmailCooldownLeft(email)));
      return;
    }

    setRequestingLink(true);
    setError('');
    try {
      const { error: requestError } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/repor-palavra-passe`,
      });
      if (requestError) {
        const wait = rateLimitSeconds(requestError);
        if (wait) {
          markAuthEmailSent(email, wait);
          setError(rateLimitMessage(wait));
        } else {
          setError('Não foi possível enviar o email agora. Confirma o endereço e tenta novamente mais tarde.');
        }
        return;
      }
      markAuthEmailSent(email);
      setCode('');
      setLinkRequested(true);
    } catch {
      setError('Não foi possível enviar o email agora. Tenta novamente mais tarde.');
    } finally {
      setRequestingLink(false);
    }
  }

  function goToLogin() {
    window.history.replaceState({}, '', '/');
    window.location.assign('/');
  }

  if (validating) {
    return (
      <main className="passwordPage">
        <section className="passwordCard">
          <div className="loginMarkImage"><BrandLogo compact/></div>
          <small>A VALIDAR LINK</small>
          <h1>A preparar o acesso</h1>
          <div className="loader" />
        </section>
      </main>
    );
  }

  if (authLink) {
    return (
      <main className="passwordPage">
        <section className="passwordCard">
          <div className="loginMarkImage"><BrandLogo compact/></div>
          <small>{isInvite ? 'CONVITE DE ACESSO' : 'RECUPERAÇÃO DE ACESSO'}</small>
          <h1>{isInvite ? 'Confirma o convite' : 'Confirma o pedido'}</h1>
          <p>Carrega no botão para validar o link e continuar. A validação só acontece depois desta confirmação.</p>
          {error && <div className="loginError">{error}</div>}
          <button className="primary full" onClick={validateAccess} disabled={validating}>
            {validating ? 'A validar…' : 'Validar e continuar'}
          </button>
        </section>
      </main>
    );
  }

  if (!linkUser) {
    return (
      <main className="passwordPage">
        <section className="passwordCard">
          <div className="loginMarkImage"><BrandLogo compact/></div>
          <small>{linkFailed ? 'LINK JÁ NÃO É VÁLIDO' : (isInvite ? 'ATIVAR CONTA' : 'RECUPERAR ACESSO')}</small>
          <h1>Entrar com o código do email</h1>
          <p>Escreve o email da conta e o código de 6 algarismos que vem no email <strong>mais recente</strong>. Cada email novo anula os anteriores.</p>
          {linkRequested && (
            <div className="loginSuccess">
              Se a conta estiver registada, enviámos um email novo. Usa o código desse email (verifica também o spam).
            </div>
          )}
          <form onSubmit={validateCode} style={{ display: 'grid', gap: 14 }}>
            <label className="loginField">
              <span>Email associado à conta</span>
              <div><Mail size={18} /><input type="email" autoComplete="email" value={requestEmail} onChange={event => setRequestEmail(event.target.value)} required /></div>
            </label>
            <label className="loginField">
              <span>Código</span>
              <div><KeyRound size={18} /><input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={10} placeholder="000000" value={code} onChange={event => setCode(event.target.value)} style={{ letterSpacing: '.3em', fontWeight: 800 }} /></div>
            </label>
            {error && <div className="loginError">{error}</div>}
            <button className="primary loginButton" disabled={submitting}>
              {submitting ? 'A validar…' : 'Validar código'} <ArrowRight size={18} />
            </button>
          </form>
          <button type="button" className="secondary full" style={{ marginTop: 0 }} onClick={requestFreshLink} disabled={requestingLink || cooldown > 0}>
            {requestingLink ? 'A enviar…' : cooldown > 0 ? `Pedir novo email (${cooldown} s)` : 'Não tenho código: pedir novo email'}
          </button>
          <button type="button" className="textButton" onClick={goToLogin}>Voltar ao login</button>
        </section>
      </main>
    );
  }

  return (
    <main className="passwordPage">
      <form className="passwordCard" onSubmit={handleSubmit}>
        <div className="loginMarkImage"><BrandLogo compact/></div>
        <small>{isInvite ? 'ATIVAR CONTA' : 'RECUPERAR ACESSO'}</small>
        <h1>{isInvite ? 'Define a tua palavra-passe' : 'Cria uma nova palavra-passe'}</h1>
        <p>
          Conta: <strong>{linkUser.email}</strong>
          {linkType ? ` · ${linkType === 'invite' ? 'convite' : 'recuperação'}` : ''}
        </p>

        {!success ? (
          <>
            <label className="loginField">
              <span>Nova palavra-passe</span>
              <div><LockKeyhole size={18} /><input type="password" autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} required /></div>
            </label>
            <label className="loginField">
              <span>Confirmar palavra-passe</span>
              <div><LockKeyhole size={18} /><input type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} required /></div>
            </label>
            {error && <div className="loginError">{error}</div>}
            <button className="primary loginButton" disabled={submitting}>
              {submitting ? 'A guardar…' : 'Guardar palavra-passe'} <ArrowRight size={18} />
            </button>
          </>
        ) : (
          <>
            <div className="loginSuccess">Palavra-passe definida com sucesso para {linkUser.email}.</div>
            <button type="button" className="primary full" onClick={goToLogin}>Ir para o login</button>
          </>
        )}
      </form>
    </main>
  );
}
