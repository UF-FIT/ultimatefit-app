import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronRight, Copy, Film, Image as ImageIcon, Images, Minus, Plus, Trash2, Tv, Upload, X } from 'lucide-react';
import DetailBar from './DetailBar';
import PageLoader from './PageLoader';
import { QUOTA_BYTES, TV_BASE_URL, createScreen, deleteMedia, deleteScreen, fetchScreens, formatMb, mediaUrl, moveItem, saveItems, screenStatus, updateScreen, uploadMedia } from '../lib/screens';
import '../styles/screens.css';

const ORIENTATIONS = [[0, 'Horizontal'], [90, 'Vertical'], [270, 'Vertical invertido']];

function Thumb({ media, tall }) {
  const Icon = media?.kind === 'video' ? Film : media ? ImageIcon : Tv;
  return <span className={`ufTvThumb${tall ? ' tall' : ''}`}>
    {media?.thumb_path ? <img src={mediaUrl(media.thumb_path)} alt="" loading="lazy" /> : <Icon size={18} />}
  </span>;
}
function Orientation({ value, onChange }) {
  return <div className="ufTvSeg" role="group" aria-label="Posição da televisão">{ORIENTATIONS.map(([key, label]) =>
    <button type="button" key={key} className={value === key ? 'on' : ''} aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>)}</div>;
}
function Sheet({ title, onClose, children }) {
  return <div className="ufTvOverlay" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="ufTvSheet" role="dialog" aria-modal="true" aria-label={title}>
      <div className="ufTvSheetHead"><h2>{title}</h2><button type="button" className="ufTvIcon" aria-label="Fechar" onClick={onClose}><X size={18} /></button></div>
      {children}
    </div>
  </div>;
}

export default function ScreensModule({ onBack }) {
  const [state, setState] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState({ name: '', rotation: 0 });
  const [now, setNow] = useState(() => Date.now());
  const fileRef = useRef(null);
  const working = useRef(false);

  const load = useCallback(async () => {
    const value = await fetchScreens();
    if (!working.current) { setState(value); setNow(Date.now()); }
  }, []);
  useEffect(() => {
    let live = true;
    const run = () => load().catch(err => live && setError(err.message));
    run();
    // atualiza o "Ligada / Sem sinal" enquanto a página está aberta
    const timer = setInterval(() => { if (document.visibilityState === 'visible' && !working.current) run(); }, 30000);
    return () => { live = false; clearInterval(timer); };
  }, [load]);

  async function run(label, task) {
    if (working.current) return;
    working.current = true; setBusy(label); setError(''); setWarning('');
    try { await task(); } catch (err) { setError(err.message || 'Não foi possível concluir.'); }
    working.current = false;
    try { await load(); } catch (err) { setError(value => value || err.message); }
    setBusy('');
  }

  if (!state) return <><DetailBar title="Ecrãs" onBack={onBack} />{error ? <div className="errorBanner">{error}</div> : <PageLoader />}</>;

  const { screens, media, items } = state;
  const byId = Object.fromEntries(media.map(item => [item.id, item]));
  const listOf = id => items.filter(item => item.screen_id === id);
  const screen = screens.find(item => item.id === openId);
  const list = screen ? listOf(screen.id) : [];
  const used = media.reduce((sum, item) => sum + Number(item.size_bytes), 0);
  const banners = <>
    {error && <div className="errorBanner" role="alert">{error}</div>}
    {warning && <div className="ufTvWarn" role="status">{warning}</div>}
  </>;

  const save = next => {
    setState(value => ({ ...value, items: [...value.items.filter(item => item.screen_id !== screen.id), ...next] }));
    return run('A guardar…', () => saveItems(screen.id, next));
  };
  const entry = mediaId => ({ id: crypto.randomUUID(), screen_id: screen.id, media_id: mediaId, seconds: 10 });

  function onFiles(event) {
    const files = [...event.target.files];
    event.target.value = '';
    if (!files.length) return;
    run('A carregar…', async () => {
      let next = list; const notes = [];
      for (let index = 0; index < files.length; index += 1) {
        setBusy(files.length > 1 ? `A carregar ${index + 1} de ${files.length}…` : 'A carregar…');
        const result = await uploadMedia(files[index]);
        next = [...next, entry(result.media.id)];
        await saveItems(screen.id, next);
        if (result.warning) notes.push(result.warning);
      }
      setWarning(notes.join(' '));
    });
  }
  async function copyLink() {
    const link = `${TV_BASE_URL}/${screen.code}`;
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); }
    catch { window.prompt('Copia o link:', link); }
  }

  if (screen) {
    const status = screenStatus(screen, now);
    return <div className="ufTv">
      <DetailBar title={screen.name} onBack={() => { setOpenId(null); setError(''); setWarning(''); }} actions={[
        { label: 'Mudar o nome', onClick: () => { setDraft({ name: screen.name, rotation: screen.rotation }); setSheet('rename'); } },
        { label: 'Eliminar ecrã', danger: true, onClick: () => setSheet('delete-screen') },
      ]} />
      {banners}
      {screen.problem && status.tone === 'warn' && <div className="ufTvWarn">{screen.problem}</div>}
      <div className="ufTvStatus"><i className={status.tone} />{busy || status.text}</div>
      <input ref={fileRef} type="file" accept="video/*,image/*" multiple hidden onChange={onFiles} />
      <div className="ufTvAdd">
        <button type="button" className="ufTvYellow" disabled={!!busy} onClick={() => fileRef.current.click()}><Upload size={17} />Carregar</button>
        <button type="button" disabled={!!busy || !media.length} onClick={() => setSheet('library')}><Images size={17} />Biblioteca</button>
      </div>
      {list.length ? <ol className="ufTvList">{list.map((item, index) => {
        const file = byId[item.media_id];
        const setSeconds = value => save(list.map(other => (other === item ? { ...item, seconds: Math.min(300, Math.max(5, value)) } : other)));
        return <li key={item.id}>
          <Thumb media={file} />
          <div className="ufTvText"><b>{file?.title}</b>
            {file?.kind === 'image' ? <div className="ufTvSecs">
              <button type="button" aria-label="Menos 5 segundos" disabled={!!busy || item.seconds <= 5} onClick={() => setSeconds(item.seconds - 5)}><Minus size={14} /></button>
              <span>{item.seconds} s</span>
              <button type="button" aria-label="Mais 5 segundos" disabled={!!busy || item.seconds >= 300} onClick={() => setSeconds(item.seconds + 5)}><Plus size={14} /></button>
            </div> : <small>Vídeo completo</small>}</div>
          <div className="ufTvMove">
            <button type="button" className="ufTvIcon" aria-label="Subir" disabled={!!busy || index === 0} onClick={() => save(moveItem(list, index, -1))}><ArrowUp size={16} /></button>
            <button type="button" className="ufTvIcon" aria-label="Descer" disabled={!!busy || index === list.length - 1} onClick={() => save(moveItem(list, index, 1))}><ArrowDown size={16} /></button>
            <button type="button" className="ufTvIcon" aria-label="Tirar deste ecrã" disabled={!!busy} onClick={() => save(list.filter(other => other !== item))}><X size={16} /></button>
          </div>
        </li>;
      })}</ol> : <p className="ufTvEmpty">Ainda não há nada neste ecrã. Carrega um vídeo ou uma imagem.</p>}

      <h3>Posição da televisão</h3>
      <Orientation value={screen.rotation} onChange={rotation => { if (!busy) run('A guardar…', () => updateScreen(screen.id, { rotation })); }} />
      <h3>Link para a box</h3>
      <button type="button" className="ufTvLink" onClick={copyLink}><span>{TV_BASE_URL.replace('https://', '')}/<b>{screen.code}</b></span>{copied ? <Check size={17} /> : <Copy size={17} />}</button>

      {sheet === 'library' && <Sheet title="Biblioteca" onClose={() => setSheet(null)}>
        <p className="ufTvQuota">{formatMb(used)} de {formatMb(QUOTA_BYTES)} usados</p>
        <ul className="ufTvList">{media.map(file => {
          const inList = list.some(item => item.media_id === file.id);
          return <li key={file.id}><Thumb media={file} />
            <div className="ufTvText"><b>{file.title}</b><small>{formatMb(file.size_bytes)}</small></div>
            <div className="ufTvMove">
              <button type="button" className="ufTvIcon" aria-label={`Eliminar ${file.title}`} disabled={!!busy} onClick={() => setSheet({ remove: file })}><Trash2 size={16} /></button>
              <button type="button" className="ufTvIcon y" aria-label={inList ? 'Já está neste ecrã' : `Adicionar ${file.title}`} disabled={!!busy || inList} onClick={() => save([...list, entry(file.id)])}>{inList ? <Check size={16} /> : <Plus size={16} />}</button>
            </div></li>;
        })}</ul>
      </Sheet>}
      {sheet?.remove && <Sheet title="Eliminar ficheiro?" onClose={() => setSheet('library')}>
        <p>“{sheet.remove.title}” sai de todos os ecrãs e é apagado de vez.</p>
        <button type="button" className="ufTvDanger" onClick={() => { const file = sheet.remove; setSheet(null); run('A eliminar…', () => deleteMedia(file)); }}>Eliminar</button>
      </Sheet>}
      {sheet === 'rename' && <Sheet title="Mudar o nome" onClose={() => setSheet(null)}>
        <form onSubmit={event => { event.preventDefault(); setSheet(null); run('A guardar…', () => updateScreen(screen.id, { name: draft.name.trim() })); }}>
          <input autoFocus maxLength={40} aria-label="Nome do ecrã" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
          <button className="ufTvYellow" disabled={!draft.name.trim()}>Guardar</button>
        </form>
      </Sheet>}
      {sheet === 'delete-screen' && <Sheet title="Eliminar ecrã?" onClose={() => setSheet(null)}>
        <p>A televisão “{screen.name}” deixa de mostrar conteúdos. Os ficheiros ficam na biblioteca.</p>
        <button type="button" className="ufTvDanger" onClick={() => { setSheet(null); setOpenId(null); run('A eliminar…', () => deleteScreen(screen.id)); }}>Eliminar ecrã</button>
      </Sheet>}
    </div>;
  }

  return <div className="ufTv">
    <DetailBar title="Ecrãs" onBack={onBack} />
    {banners}
    {screens.length ? <div className="ufTvScreens">{screens.map(item => {
      const own = listOf(item.id); const status = screenStatus(item, now);
      return <button type="button" key={item.id} onClick={() => { setOpenId(item.id); setError(''); setWarning(''); }}>
        <Thumb media={byId[own[0]?.media_id]} tall={item.rotation !== 0} />
        <span className="ufTvText"><b>{item.name}</b><small>{own.length === 1 ? '1 conteúdo' : `${own.length} conteúdos`}</small><small className="ufTvStatus"><i className={status.tone} />{status.text}</small></span>
        <ChevronRight size={18} />
      </button>;
    })}</div> : <p className="ufTvEmpty">Cria um ecrã para cada televisão do estúdio.</p>}
    <button type="button" className="ufTvYellow full" disabled={!!busy} onClick={() => { setDraft({ name: '', rotation: 0 }); setSheet('new'); }}><Plus size={17} />Novo ecrã</button>
    {sheet === 'new' && <Sheet title="Novo ecrã" onClose={() => setSheet(null)}>
      <form onSubmit={event => { event.preventDefault(); setSheet(null); run('A criar…', async () => { const created = await createScreen(draft); setOpenId(created.id); }); }}>
        <input autoFocus maxLength={40} aria-label="Nome do ecrã" placeholder="Ex.: Parede verde" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
        <Orientation value={draft.rotation} onChange={rotation => setDraft({ ...draft, rotation })} />
        <button className="ufTvYellow" disabled={!draft.name.trim()}>Criar</button>
      </form>
    </Sheet>}
  </div>;
}
