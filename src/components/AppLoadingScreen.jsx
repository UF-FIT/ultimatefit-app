import React from 'react';
import '../styles/app-loading.css';

const SPIN_MS = 1100;

export default function AppLoadingScreen({ as: Tag = 'div' }) {
  // mesma fase do ecrã de arranque (index.html): o anel continua em vez de recomeçar
  const delay = typeof performance !== 'undefined' ? `-${Math.round(performance.now() % SPIN_MS)}ms` : '0ms';
  return (
    <Tag className="ufLoad" role="status" aria-label="A preparar a aplicação">
      <div className="ufRing" aria-hidden="true">
        <svg className="ufRingArc" viewBox="0 0 132 132" style={{ animationDelay: delay }}>
          <circle cx="66" cy="66" r="62" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="4" />
          <circle cx="66" cy="66" r="62" fill="none" stroke="#facc15" strokeWidth="4" strokeLinecap="round" strokeDasharray="110 400" />
        </svg>
        <svg className="ufRingMark" viewBox="0 0 128 148">
          <path fill="#fff" d="M0 37V111L64 148L128 111V37L104 23V95L64 119L24 95V23L0 37Z" />
          <path fill="#fff" d="M64 0L52 7V82L64 89L76 82V7L64 0Z" />
        </svg>
      </div>
    </Tag>
  );
}
