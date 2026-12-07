import React, { useEffect, useRef } from 'react';
import '../styles/page-loading.css';

// Carregamento único para todas as secções: barra amarela fina ao centro.
// Só aparece se o carregamento demorar mais de ~150 ms (evita piscar).
// Quando um carregamento passa para outro (ex.: ficheiro da secção → dados da secção),
// o segundo aparece logo, sem voltar a esconder a barra.
let lastLoaderAt = 0;
export default function PageLoader({ label = 'A carregar…' }) {
  const instant = useRef(Date.now() - lastLoaderAt < 450).current;
  useEffect(() => { lastLoaderAt = Date.now(); return () => { lastLoaderAt = Date.now(); }; }, []);
  return <div className={instant ? 'ufPageLoader instant' : 'ufPageLoader'} role="status" aria-label={label}><span className="ufPageLoaderBar" aria-hidden="true" /></div>;
}

// true depois do primeiro carregamento terminado. Recargas seguintes mantêm o
// conteúdo visível em vez de voltar ao ecrã de carregamento.
export function useReady(loading) {
  const ready = useRef(!loading);
  if (!loading) ready.current = true;
  return ready.current;
}
