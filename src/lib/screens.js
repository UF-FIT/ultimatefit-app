import { supabase } from './supabase';

const BUCKET = 'signage-media';
export const MAX_BYTES = 50 * 1024 * 1024;
export const QUOTA_BYTES = 1024 * 1024 * 1024;
export const TV_BASE_URL = 'https://app.ultimatefit.pt/tv';

const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789'; // sem i, l, o, 0, 1

export function codeFromBytes(bytes) {
  return Array.from(bytes, value => CODE_CHARS[value % CODE_CHARS.length]).join('');
}
export function formatMb(bytes) {
  const mb = Number(bytes || 0) / 1048576;
  return mb < 10 ? `${mb.toFixed(1).replace('.', ',')} MB` : `${Math.round(mb)} MB`;
}
// A televisão dá sinal a cada minuto; 3 minutos sem sinal = desligada.
export function screenStatus(screen, now) {
  if (!screen.last_seen_at) return { tone: 'off', text: 'Por ligar' };
  const minutes = Math.floor((now - new Date(screen.last_seen_at).getTime()) / 60000);
  if (minutes < 3) return screen.problem ? { tone: 'warn', text: 'Ligada, com um problema' } : { tone: 'on', text: 'Ligada' };
  if (minutes < 60) return { tone: 'off', text: `Sem sinal há ${minutes} min` };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { tone: 'off', text: `Sem sinal há ${hours} h` };
  const days = Math.floor(hours / 24);
  return { tone: 'off', text: `Sem sinal há ${days} ${days === 1 ? 'dia' : 'dias'}` };
}
export function moveItem(list, index, step) {
  const target = index + step;
  if (target < 0 || target >= list.length) return list;
  const next = list.slice();
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
// Procura o formato do vídeo dentro do ficheiro MP4/MOV (caixa "stsd").
export function isHevc(bytes) {
  for (let i = 0; i < bytes.length - 24; i += 1) {
    if (bytes[i] === 115 && bytes[i + 1] === 116 && bytes[i + 2] === 115 && bytes[i + 3] === 100) {
      const format = String.fromCharCode(bytes[i + 16], bytes[i + 17], bytes[i + 18], bytes[i + 19]);
      if (['hvc1', 'hev1', 'dvh1', 'dvhe'].includes(format)) return true;
    }
  }
  return false;
}

function check({ data, error }) {
  if (error) throw new Error(error.message || 'Não foi possível concluir.');
  return data;
}
export function mediaUrl(path) {
  return path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : '';
}
export async function fetchScreens() {
  const [screens, media, items] = await Promise.all([
    supabase.from('signage_screens').select('*').order('created_at'),
    supabase.from('signage_media').select('*').order('created_at', { ascending: false }),
    supabase.from('signage_items').select('*').order('position'),
  ]);
  return { screens: check(screens), media: check(media), items: check(items) };
}
export async function createScreen({ name, rotation }) {
  const code = codeFromBytes(crypto.getRandomValues(new Uint8Array(6)));
  return check(await supabase.from('signage_screens').insert({ name: name.trim(), rotation, code }).select().single());
}
export async function updateScreen(id, patch) {
  return check(await supabase.from('signage_screens').update(patch).eq('id', id).select().single());
}
export async function deleteScreen(id) {
  check(await supabase.from('signage_screens').delete().eq('id', id).select().single());
}
export async function saveItems(screenId, items) {
  check(await supabase.rpc('signage_save_items', {
    p_screen: screenId,
    p_items: items.map(item => ({ media_id: item.media_id, seconds: item.seconds })),
  }));
}
export async function deleteMedia(media) {
  check(await supabase.from('signage_media').delete().eq('id', media.id).select().single());
  await supabase.storage.from(BUCKET).remove([media.path, media.thumb_path].filter(Boolean));
}

function canvasBlob(source, width, height, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d', { alpha: false });
  context.fillStyle = '#000';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => (blob ? resolve(blob) : reject(new Error('Não foi possível preparar a imagem.'))), 'image/jpeg', quality));
}
function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Não foi possível abrir esta imagem.'));
    image.src = url;
  });
}
// Miniatura do vídeo, para as listas não descarregarem o vídeo inteiro.
function videoThumb(url) {
  return new Promise(resolve => {
    const video = document.createElement('video');
    const done = value => { clearTimeout(timer); video.removeAttribute('src'); video.load(); resolve(value); };
    const timer = setTimeout(() => done(null), 8000);
    video.muted = true; video.playsInline = true; video.preload = 'auto';
    video.onloadeddata = () => { video.currentTime = Math.min(1, (video.duration || 0) / 3); };
    video.onseeked = () => canvasBlob(video, video.videoWidth, video.videoHeight, 320, 0.7).then(done, () => done(null));
    video.onerror = () => done(null);
    video.src = url;
    video.load();
  });
}

export async function uploadMedia(file) {
  const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name);
  const isImage = !isVideo && (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic)$/i.test(file.name));
  if (!isVideo && !isImage) throw new Error(`${file.name}: só dá para usar vídeos e imagens.`);
  const url = URL.createObjectURL(file);
  let body; let thumb = null; let warning = ''; let extension = 'jpg';
  try {
    if (isImage) {
      const image = await loadImage(url);
      body = await canvasBlob(image, image.naturalWidth, image.naturalHeight, 1920, 0.88);
      thumb = await canvasBlob(image, image.naturalWidth, image.naturalHeight, 320, 0.7);
    } else {
      if (file.size > MAX_BYTES) throw new Error(`${file.name} tem ${formatMb(file.size)}. O máximo é 50 MB: exporta em 1080p ou mais curto.`);
      const webm = file.type === 'video/webm' || /\.webm$/i.test(file.name);
      if (!webm && isHevc(new Uint8Array(await file.arrayBuffer()))) warning = `${file.name} está em HEVC. Se não abrir na televisão, exporta em H.264.`;
      extension = webm ? 'webm' : 'mp4';
      body = new Blob([file], { type: webm ? 'video/webm' : 'video/mp4' });
      thumb = await videoThumb(url);
    }
  } finally { URL.revokeObjectURL(url); }

  const id = crypto.randomUUID();
  const path = `${id}.${extension}`;
  const thumbPath = thumb ? `${id}-mini.jpg` : null;
  const store = supabase.storage.from(BUCKET);
  check(await store.upload(path, body, { cacheControl: '31536000', contentType: body.type }));
  try {
    if (thumb) check(await store.upload(thumbPath, thumb, { cacheControl: '31536000', contentType: 'image/jpeg' }));
    const title = (file.name.replace(/\.[^.]+$/, '') || 'Sem nome').slice(0, 120);
    const media = check(await supabase.from('signage_media').insert({
      id, title, kind: isVideo ? 'video' : 'image', path, thumb_path: thumbPath, size_bytes: body.size,
    }).select().single());
    return { media, warning };
  } catch (error) {
    await store.remove([path, thumbPath].filter(Boolean));
    throw error;
  }
}
