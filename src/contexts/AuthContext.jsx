import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase, supabaseConfigured } from '../lib/supabase';
import { clearViewCache, readViewCache, writeViewCache } from '../lib/viewCache';

const PROFILE_CACHE_KEY = 'auth-profile';

const AuthContext = createContext(null);
const REMEMBER_ACCESS_KEY = 'ultimatefit-remember-access';
const TEMP_SESSION_KEY = 'ultimatefit-temporary-session';

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [recoveryMode, setRecoveryMode] = useState(false);
  const profileRef = useRef(null);

  async function loadProfile(user, { background = false } = {}) {
    if (!user || !supabase) {
      profileRef.current = null;
      setProfile(null);
      return null;
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id,email,full_name,first_name,last_name,phone,avatar_path,avatar_thumb_path,role,is_active,deleted_at')
      .eq('id', user.id)
      .single();

    if (error) {
      // Atualização em segundo plano sem rede: mantém o perfil guardado no dispositivo.
      if (background && profileRef.current?.id === user.id) return profileRef.current;
      profileRef.current = null;
      setProfile(null);
      setAuthError('A conta existe, mas não foi possível carregar o perfil da aplicação.');
      return null;
    }

    // A app abre logo com o perfil; a foto assina-se num só pedido, em segundo plano.
    const previous = profileRef.current;
    const keepAvatar = previous?.id === data.id && Boolean(previous.avatar_url || !data.avatar_path) && previous.avatar_path === data.avatar_path && previous.avatar_thumb_path === data.avatar_thumb_path;
    const hydrated = { ...data, avatar_url: keepAvatar ? previous.avatar_url : '', avatar_thumb_url: keepAvatar ? previous.avatar_thumb_url : '' };
    setAuthError('');
    profileRef.current = hydrated;
    setProfile(hydrated);
    writeViewCache(PROFILE_CACHE_KEY, data);
    if (data.avatar_path && !keepAvatar) {
      const bucket = data.role === 'student' ? 'student-avatars' : 'professional-avatars';
      const thumbPath = data.avatar_thumb_path || data.avatar_path;
      supabase.storage.from(bucket).createSignedUrls([...new Set([data.avatar_path, thumbPath])], 3600)
        .then(({ data: signed }) => {
          const byPath = new Map((signed || []).filter(item => item?.signedUrl).map(item => [item.path, item.signedUrl]));
          const avatarUrl = byPath.get(data.avatar_path) || '';
          const avatarThumbUrl = byPath.get(thumbPath) || avatarUrl;
          if (profileRef.current?.id !== data.id) return;
          const withAvatar = { ...profileRef.current, avatar_url: avatarUrl, avatar_thumb_url: avatarThumbUrl };
          profileRef.current = withAvatar;
          setProfile(withAvatar);
        })
        .catch(() => {});
    }
    return hydrated;
  }

  useEffect(() => {
    if (!supabaseConfigured || !supabase) {
      setLoading(false);
      return undefined;
    }

    let active = true;

    supabase.auth.getSession().then(async ({ data: { session: currentSession } }) => {
      if (!active) return;

      let rememberAccess = true;
      let temporarySession = false;
      try {
        rememberAccess = window.localStorage.getItem(REMEMBER_ACCESS_KEY) !== 'false';
        temporarySession = window.sessionStorage.getItem(TEMP_SESSION_KEY) === '1';
      } catch { /* Storage can be unavailable in private browsing. */ }

      if (currentSession && !rememberAccess && !temporarySession) {
        clearViewCache();
        await supabase.auth.signOut();
        if (!active) return;
        setSession(null);
        await loadProfile(null);
        setLoading(false);
        return;
      }

      setSession(currentSession);
      // Reabrir a app: mostra logo com o perfil guardado e confirma-o em segundo plano.
      const cached = currentSession?.user ? readViewCache(PROFILE_CACHE_KEY) : null;
      if (cached?.id && cached.id === currentSession.user.id) {
        const instant = { ...cached, avatar_url: '', avatar_thumb_url: '' };
        profileRef.current = instant;
        setProfile(instant);
        setLoading(false);
        await loadProfile(currentSession.user, { background: true });
        return;
      }
      await loadProfile(currentSession?.user ?? null);
      if (active) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') setRecoveryMode(true);

      const sameUser = Boolean(nextSession?.user?.id && profileRef.current?.id === nextSession.user.id);
      // INITIAL_SESSION já é tratado por getSession() acima (evita carregar o perfil duas vezes).
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED' || (event === 'SIGNED_IN' && sameUser)) return;

      if (event === 'USER_UPDATED' && sameUser) {
        window.setTimeout(() => loadProfile(nextSession?.user ?? null), 0);
        return;
      }

      if (event === 'SIGNED_OUT' || !nextSession) {
        profileRef.current = null;
        setProfile(null);
        setLoading(false);
        return;
      }

      setLoading(true);
      window.setTimeout(async () => {
        await loadProfile(nextSession?.user ?? null);
        setLoading(false);
      }, 0);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signIn(email, password, rememberAccess = true) {
    if (!supabase) return { error: new Error('Supabase não configurado.') };
    setAuthError('');

    try {
      window.localStorage.setItem(REMEMBER_ACCESS_KEY, rememberAccess ? 'true' : 'false');
      if (rememberAccess) window.sessionStorage.removeItem(TEMP_SESSION_KEY);
      else window.sessionStorage.setItem(TEMP_SESSION_KEY, '1');
    } catch { /* Storage can be unavailable in private browsing. */ }

    setLoading(true);
    const result = await supabase.auth.signInWithPassword({ email, password });
    if (result.error) {
      setAuthError(result.error.message);
      setLoading(false);
    }
    return result;
  }

  async function requestPasswordReset(email) {
    if (!supabase) return { error: new Error('Supabase não configurado.') };
    const redirectTo = `${window.location.origin}/repor-palavra-passe`;
    return supabase.auth.resetPasswordForEmail(email, { redirectTo });
  }

  async function updatePassword(password) {
    if (!supabase) return { error: new Error('Supabase não configurado.') };
    return supabase.auth.updateUser({ password });
  }

  async function changeOwnPassword(currentPassword, newPassword) {
    if (!supabase) return { error: new Error('Supabase não configurado.') };
    if (!profile?.email) return { error: new Error('Email da conta indisponível.') };

    const verification = await supabase.auth.signInWithPassword({
      email: profile.email,
      password: currentPassword,
    });
    if (verification.error) return verification;

    // updateUser is the authoritative password-change operation. Once it succeeds,
    // optional session cleanup must never turn that successful change into a UI error.
    const result = await supabase.auth.updateUser({ password: newPassword });
    if (result.error) return result;

    const authClient = supabase?.auth;
    if (authClient && typeof authClient.signOut === 'function') {
      try {
        await authClient.signOut({ scope: 'others' });
      } catch {
        // Best effort only: the password is already changed successfully.
      }
    }

    return result;
  }

  async function acceptInvitation() {
    if (!supabase) return;
    await Promise.all([
      supabase.rpc('accept_own_team_invitation'),
      supabase.rpc('accept_own_student_invitation'),
    ]);
  }

  async function refreshProfile() {
    return loadProfile(session?.user ?? null);
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    try { window.sessionStorage.removeItem(TEMP_SESSION_KEY); } catch { /* Ignore. */ }
    clearViewCache();
    profileRef.current = null;
    setProfile(null);
    setRecoveryMode(false);
  }

  const value = useMemo(
    () => ({
      session,
      profile,
      loading,
      authError,
      recoveryMode,
      signIn,
      signOut,
      requestPasswordReset,
      updatePassword,
      changeOwnPassword,
      acceptInvitation,
      refreshProfile,
      configured: supabaseConfigured,
    }),
    [session, profile, loading, authError, recoveryMode],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
