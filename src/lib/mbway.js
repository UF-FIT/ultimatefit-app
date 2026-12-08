import { supabase } from './supabase';

async function invoke(body) {
  const { data, error } = await supabase.functions.invoke('mbway', { body });
  if (error) {
    let message = error.message || 'Não foi possível concluir o pagamento.';
    try { const ctx = await error.context?.json?.(); if (ctx?.error) message = ctx.error; } catch { /* mantém */ }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data.request;
}

export const createMbwayRequest = (paymentId, phone) => invoke({ action: 'create', paymentId, phone });
export const checkMbwayRequest = requestId => invoke({ action: 'status', requestId });

let ownersPromise = null;
export function mbwayOwners(force = false) {
  if (!ownersPromise || force) {
    ownersPromise = supabase.rpc('mbway_enabled_owners').then(({ data, error }) => {
      if (error) return new Set();
      return new Set((data || []).map(row => (typeof row === 'string' ? row : row.mbway_enabled_owners)));
    }).catch(() => new Set());
  }
  return ownersPromise;
}

export async function setMbwayKey(profileId, key) {
  const { data, error } = await supabase.rpc('set_mbway_key', { p_profile: profileId, p_key: key || '' });
  if (error) throw new Error(error.message || 'Não foi possível guardar a chave.');
  mbwayOwners(true);
  return data;
}
