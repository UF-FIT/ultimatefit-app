import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, MoreHorizontal } from 'lucide-react';
import '../styles/detail-bar.css';

/* Barra de topo das páginas de detalhe: botão ‹ redondo, título e menu ⋯ opcional.
   Fica dentro da barra superior da app (substitui o logótipo enquanto a página está aberta). */
export default function DetailBar({ title, backLabel = 'Voltar', onBack, actions = [], disabled = false }) {
  const [host, setHost] = useState(null);
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  useLayoutEffect(() => {
    const el = document.querySelector('.main > .topbar');
    if (!el) return undefined;
    el.classList.add('ufHasDetailBar');
    setHost(el);
    return () => el.classList.remove('ufHasDetailBar');
  }, []);
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (!menuRef.current?.contains(event.target)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  const items = actions.filter(Boolean);
  const bar = <div className="ufDetailBar">
    <button type="button" className="ufDetailBarBack" aria-label={backLabel} title={backLabel} onClick={onBack} disabled={disabled}><ChevronLeft size={22}/></button>
    <b className="ufDetailBarTitle">{title}</b>
    {items.length ? <div className="ufDetailBarMenu" ref={menuRef}>
      <button type="button" className="ufDetailBarMore" aria-label="Mais opções" aria-expanded={open} onClick={() => setOpen(value => !value)}><MoreHorizontal size={20}/></button>
      {open && <div className="ufDetailBarPop" role="menu">{items.map(item => <button key={item.label} type="button" role="menuitem" className={item.danger ? 'danger' : ''} onClick={() => { setOpen(false); item.onClick(); }}>{item.label}</button>)}</div>}
    </div> : <span className="ufDetailBarSpacer"/>}
  </div>;
  if (!host) return <div className="ufDetailBarInline">{bar}</div>;
  return createPortal(bar, host);
}
