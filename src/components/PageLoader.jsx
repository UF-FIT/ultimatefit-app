import React, { useRef } from 'react';
import '../styles/page-loading.css';

// Carregamento único para todas as secções: barra amarela fina ao centro.
// Só aparece se o carregamento demorar mais de ~150 ms (evita piscar).
export default function PageLoader({ label = 'A carregar…' }) {
  return <div className="ufPageLoader" role="status" aria-label={label}><span className="ufPageLoaderBar" aria-hidden="true" /></div>;
}

// true depois do primeiro carregamento terminado. Recargas seguintes mantêm o
// conteúdo visível em vez de voltar ao ecrã de carregamento.
export function useReady(loading) {
  const ready = useRef(!loading);
  if (!loading) ready.current = true;
  return ready.current;
}
