import React from 'react';
import BrandLogo from './BrandLogo';
import '../styles/app-loading.css';

export default function AppLoadingScreen({ as: Tag = 'div' }) {
  return (
    <Tag className="ufLoad" role="status" aria-label="A preparar a aplicação">
      <span className="ufLoadPhoto" aria-hidden="true" />
      <div className="ufLoadInner">
        <div className="ufLoadLogo"><BrandLogo/></div>
        <div className="ufLoadBar" aria-hidden="true" />
      </div>
    </Tag>
  );
}
