// Small centred confirmation (green tick) that closes by itself.
// DOM-based so it can be used from React components and from the enhancers.
const HUD_ID = 'uf-success-hud';
const STYLE_ID = 'uf-success-hud-style';
const CSS = `
#${HUD_ID}{position:fixed;inset:0;z-index:10050;display:grid;place-items:center;pointer-events:none}
#${HUD_ID} .ufHudBox{pointer-events:auto;width:min(240px,calc(100vw - 48px));background:rgba(24,24,27,.97);border:1px solid #2f2f33;border-radius:26px;padding:26px 18px 20px;text-align:center;display:grid;justify-items:center;gap:10px;box-shadow:0 20px 60px rgba(0,0,0,.6);color:#fff;font-family:Montserrat,system-ui,sans-serif;animation:ufHudIn .22s ease-out both}
#${HUD_ID}.isLeaving .ufHudBox{animation:ufHudOut .2s ease-in both}
#${HUD_ID} .ufHudTick{width:76px;height:76px;border-radius:50%;background:#4ade80;color:#000;display:grid;place-items:center}
#${HUD_ID} b{font-size:17px}
#${HUD_ID} span{color:#aaa;font-size:12px;line-height:1.4}
#${HUD_ID} .ufHudBar{width:100%;height:4px;background:#2a2a2e;border-radius:4px;overflow:hidden;margin-top:6px}
#${HUD_ID} .ufHudBar i{display:block;height:100%;background:#4ade80;transform-origin:left;animation:ufHudBar linear both}
@keyframes ufHudIn{from{opacity:0;transform:scale(.9)}to{opacity:1;transform:none}}
@keyframes ufHudOut{to{opacity:0;transform:scale(.95)}}
@keyframes ufHudBar{from{transform:scaleX(1)}to{transform:scaleX(0)}}
`;

let timer = 0;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function showSuccessHud(title, subtitle = '', durationMs = 3000) {
  if (typeof document === 'undefined') return;
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  document.getElementById(HUD_ID)?.remove();
  window.clearTimeout(timer);

  const hud = document.createElement('div');
  hud.id = HUD_ID;
  hud.setAttribute('role', 'status');
  hud.setAttribute('aria-live', 'polite');
  hud.innerHTML = `
    <div class="ufHudBox">
      <div class="ufHudTick"><svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></div>
      <b>${escapeHtml(title)}</b>
      ${subtitle ? `<span>${escapeHtml(subtitle)}</span>` : ''}
      <div class="ufHudBar"><i style="animation-duration:${durationMs}ms"></i></div>
    </div>`;
  const close = () => {
    hud.classList.add('isLeaving');
    window.setTimeout(() => hud.remove(), 200);
  };
  hud.querySelector('.ufHudBox')?.addEventListener('click', () => { window.clearTimeout(timer); close(); });
  document.body.appendChild(hud);
  timer = window.setTimeout(close, durationMs);
}
