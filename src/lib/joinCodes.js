import { supabase } from './supabase';

export const JOIN_BASE_URL = 'https://app.ultimatefit.pt/aderir/';
export const joinLink = code => JOIN_BASE_URL + encodeURIComponent(code || '');
export const STUDIO_JOIN_URL = 'https://app.ultimatefit.pt/aderir';

async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message || 'Não foi possível concluir a operação.');
  return data;
}

async function invoke(body) {
  const { data, error } = await supabase.functions.invoke('join-request', { body });
  if (error) {
    let message = error.message || 'Não foi possível concluir a operação.';
    try { const ctx = await error.context?.json?.(); if (ctx?.error) message = ctx.error; } catch { /* keep */ }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export const myJoinCode = () => rpc('my_join_code');
export const regenerateJoinCode = () => rpc('regenerate_join_code');
export async function joinCodeTrainer(code) {
  const rows = await rpc('join_code_trainer', { p_code: code });
  return rows?.[0]?.trainer_name || '';
}
export async function myJoinRequest() {
  const rows = await rpc('my_join_request');
  return rows?.[0] || null;
}
export const pendingJoinRequests = () => rpc('pending_join_requests').then(rows => rows || []);
export const submitJoinRequest = fields => invoke({ action: 'submit', ...fields });
export const decideJoinRequest = (requestId, approve) => invoke({ action: approve ? 'approve' : 'reject', requestId });

export const studioJoinTrainers = () => invoke({ action: 'trainers' }).then(data => data?.trainers || []);
