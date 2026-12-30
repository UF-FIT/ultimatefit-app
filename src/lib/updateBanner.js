// Faixa amarela no topo quando há uma versão nova da app publicada.
// Fica fora do React (antes de #root) para não interferir com os ecrãs nem com os enhancers.
import '../styles/update-banner.css';
import { hasNewVersion } from './appVersion.js';

const BANNER_ID = 'uf-update-banner';
const CHECK_EVERY_MS = 15 * 60 * 1000;
const MIN_GAP_MS = 60 * 1000;
const PREVIEW_PARAM = 'ver-aviso';

function loadedPaths() {
  return Array.from(document.querySelectorAll('script[src],link[rel="stylesheet"][href]'))
    .map(node => new URL(node.src || node.href, window.location.href))
    .filter(url => url.origin === window.location.origin && url.pathname.includes('/assets/'))
    .map(url => url.pathname);
}

// Nos links de teste da Vercel, ?ver-aviso mostra a faixa sem ser preciso publicar nada.
function isPreviewDemo() {
  return window.location.hostname.endsWith('.vercel.app')
    && new URLSearchParams(window.location.search).has(PREVIEW_PARAM);
}

function reloadApp(event) {
  event.currentTarget.disabled = true;
  event.currentTarget.textContent = 'A atualizar…';
  const url = new URL(window.location.href);
  if (url.searchParams.has(PREVIEW_PARAM)) {
    url.searchParams.delete(PREVIEW_PARAM);
    window.location.replace(url.toString());
  } else {
    window.location.reload();
  }
}

function showBanner() {
  if (document.getElementById(BANNER_ID)) return;
  const banner = document.createElement('div');
  banner.id = BANNER_ID;
  banner.setAttribute('role', 'status');
  banner.innerHTML = `
    <span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/></svg><b>Há uma versão nova da app</b></span>
    <button type="button">Atualizar</button>`;
  banner.querySelector('button').addEventListener('click', reloadApp);
  document.body.insertBefore(banner, document.getElementById('root'));
  document.documentElement.classList.add('ufHasUpdateBanner');
  // a Agenda calcula a altura a partir do espaço disponível
  window.dispatchEvent(new Event('resize'));
}

export function startUpdateBanner() {
  if (isPreviewDemo()) { showBanner(); return; }
  if (!loadedPaths().length) return; // modo de desenvolvimento

  let lastCheck = Date.now(); // a página acabou de carregar: já é a versão mais recente
  let timer = 0;

  const check = async () => {
    if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
    if (Date.now() - lastCheck < MIN_GAP_MS) return;
    lastCheck = Date.now();
    try {
      const response = await fetch('/', { cache: 'no-store', headers: { Accept: 'text/html' } });
      if (!response.ok || response.redirected) return;
      if (!hasNewVersion(await response.text(), loadedPaths())) return;
      stop();
      showBanner();
    } catch { /* sem rede: tenta na próxima */ }
  };
  const stop = () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('focus', check);
    window.removeEventListener('pageshow', check);
  };

  timer = setInterval(check, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  window.addEventListener('pageshow', check);
}
