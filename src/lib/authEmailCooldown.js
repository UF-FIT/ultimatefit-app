// Supabase allows one access email per person every 60 seconds and every new
// email cancels the link in the previous one. These helpers keep the buttons
// that send access emails from firing again too soon and translate the
// English rate-limit error.

export const AUTH_EMAIL_COOLDOWN_SECONDS = 60;
const KEY_PREFIX = 'uf-auth-email-sent:';

function storageKey(key) {
  return `${KEY_PREFIX}${String(key || '').trim().toLowerCase()}`;
}

export function markAuthEmailSent(key, waitSeconds = AUTH_EMAIL_COOLDOWN_SECONDS) {
  if (!key) return;
  const until = Date.now() + Math.max(1, waitSeconds) * 1000;
  try { window.localStorage.setItem(storageKey(key), String(until)); } catch { /* ignore */ }
}

export function authEmailCooldownLeft(key) {
  if (!key) return 0;
  try {
    const until = Number(window.localStorage.getItem(storageKey(key)) || 0);
    return Math.max(0, Math.ceil((until - Date.now()) / 1000));
  } catch {
    return 0;
  }
}

export function rateLimitSeconds(errorOrMessage) {
  const message = typeof errorOrMessage === 'string' ? errorOrMessage : errorOrMessage?.message || '';
  const status = typeof errorOrMessage === 'object' ? errorOrMessage?.status : undefined;
  const match = message.match(/after (\d+) seconds?/i);
  if (match) return Number(match[1]);
  if (status === 429 || /rate.?limit|too many|security purposes/i.test(message)) return AUTH_EMAIL_COOLDOWN_SECONDS;
  return 0;
}

export function rateLimitMessage(seconds) {
  return `Já foi enviado um email há menos de 1 minuto. Abre esse email (o mais recente) ou espera ${seconds} s para pedir outro.`;
}
