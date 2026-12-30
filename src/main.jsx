import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import AppErrorBoundary from './components/AppErrorBoundary';
import InstallAppPage from './components/InstallAppPage';
// Estilos que antes eram ficheiros soltos no index.html (pedidos extra a bloquear o arranque).
import './styles/training-plan-empty-actions.css';
import './styles/mobile-training-sticky-actions.css';
import './styles/training-plan-auto-stretch-copy.css';
import './styles/mobile-training-add-block.css';
import './styles/training-plan-viewer-mobile-redesign.css';
import './styles/app.css';
import './styles/student-directory-cards-v2.css';
import './styles/dashboard-attention.css';
import './styles/training-editor-error-feedback.css';
import './styles/training-prescription-cardio.css';
import './styles/dashboard-mobile-kpis.css';
import './styles/mobile-bottom-nav-125.css';
import './styles/mobile-overflow-navigation.css';
import './styles/mobile-login-ios-zoom.css';
import './styles/mobile-student-dashboard-actions.css';
import './styles/student-mobile-dashboard-compact.css';
import './styles/mobile-student-calendar-stats.css';
import './styles/student-profile-actions.css';
import './styles/mobile-student-assessments.css';
import './styles/install-app.css';
import './styles/login-remember-access.css';
import './styles/login-background.css';
import './styles/professional-student-profile-mobile.css';
import './styles/professor-workout-analytics.css';
import './styles/action-buttons-system.css';
import './styles/training-plans-mobile-redesign.css';
import './styles/training-plan-detail-mobile.css';
import './styles/training-plan-detail-symbol-cleanup.css';
import './styles/nutrition-v2-base.css';
import './styles/nutrition-mobile-redesign.css';
import './styles/student-access-resend.css';
import './styles/student-avatar-picker-v2.css';
import './styles/assessment-student-avatar-consistency.css';
import './styles/email-communications.css';
import './styles/backoffice-email-communications.css';
import './styles/mobile-visual-scale.css';
import './styles/mobile-sections-scale.css';
import './styles/brand-site-alignment.css';
import './styles/rounded-style.css';
import './styles/page-loading.css';
import './styles/bottom-nav-capsule.css';
import './styles/underline-tabs.css';
import './lib/studentDirectoryCardEnhancer';
import { startDashboardAttentionEnhancer } from './lib/dashboardAttentionEnhancer';
import { startTrainingVolumeEnhancer } from './lib/trainingVolumeEnhancer';
import { startTrainingEditorErrorEnhancer } from './lib/trainingEditorErrorEnhancer';
import { startTrainingLoadInlineEnhancer } from './lib/trainingLoadInlineEnhancer';
import { startTrainingPrescriptionEnhancer } from './lib/trainingPrescriptionEnhancer';
import { startMobileNavigationLayoutEnhancer } from './lib/mobileNavigationLayoutEnhancer';
import { startMobileStudentDashboardEnhancer } from './lib/mobileStudentDashboardEnhancer';
import { startMobileStudentAssessmentEnhancer } from './lib/mobileStudentAssessmentEnhancer';
import { startStudentProfilePageCleaner } from './lib/studentProfilePageCleaner';
import { startStudentProfileActionsEnhancer } from './lib/studentProfileActionsEnhancer';
import { startMobileWhatsAppNavigationEnhancer } from './lib/mobileWhatsAppNavigationEnhancer';
import { startAssessmentParqEnhancer } from './lib/assessmentParqEnhancer';
import { startProfessionalStudentProfileMobileEnhancer } from './lib/professionalStudentProfileMobileEnhancer';
import { startTrainingPlansMobileRedesignEnhancer } from './lib/trainingPlansMobileRedesignEnhancer';
import { startTrainingPlanDetailMobileEnhancer } from './lib/trainingPlanDetailMobileEnhancer';
import { startStudentAccessResendEnhancer } from './lib/studentAccessResendEnhancer';
import { startStudentAvatarPickerEnhancer } from './lib/studentAvatarPickerEnhancer';
import { startUpdateBanner } from './lib/updateBanner';

const hostname = window.location.hostname.toLowerCase();
const canonicalAppOrigin = 'https://app.ultimatefit.pt';
const publicInstallPath = window.location.pathname.replace(/\/+$/,'').toLowerCase() === '/instalar';

function removeBootSplash() {
  const splash = document.getElementById('uf-boot-splash');
  if (splash) {
    // primeiro some o símbolo, depois o fundo: evita ver o logótipo por cima da página
    splash.classList.add('ufBootOut');
    splash.style.transition = 'opacity .16s ease .06s';
    splash.style.opacity = '0';
    splash.style.pointerEvents = 'none';
    setTimeout(() => splash.remove(), 240);
  }
  try { sessionStorage.removeItem('uf-startup-recovery-attempt'); } catch {}
  window.__UF_APP_READY__ = true;
}

function rootHasReadyView() {
  const root = document.getElementById('root');
  const view = root?.firstElementChild;
  if (!view) return false;
  if (view.classList.contains('appState') && view.querySelector('.loader')) return false;
  return true;
}

// O ecrã de arranque só sai quando a primeira página já está pronta a mostrar:
// sem ecrãs intermédios (preto, loading da app, loading da secção, "a preparar painel").
function firstPageReady() {
  if (!rootHasReadyView()) return false;
  const root = document.getElementById('root');
  if (root.querySelector('.ufLoad')) return false;
  const content = root.querySelector('.main .content');
  if (!root.querySelector('.main')) return true; // login, aderir, páginas públicas
  if (!content || !content.firstElementChild) return false;
  if (content.classList.contains('uf-dashboard-assembling')) return false;
  if (content.querySelector('.ufPageLoader')) return false;
  return true;
}

function finishBootWhenReady() {
  const root = document.getElementById('root');
  let fallback = 0;
  let settle = 0;
  const finish = () => {
    observer?.disconnect();
    clearTimeout(fallback); clearTimeout(settle);
    removeBootSplash();
  };
  const check = () => {
    if (rootHasReadyView()) {
      window.__UF_APP_READY__ = true;
      if (!fallback) fallback = setTimeout(finish, 6000);
    }
    clearTimeout(settle);
    // pequena folga para a página pintar o conteúdo antes de retirar o ecrã de arranque
    if (firstPageReady()) settle = setTimeout(() => { if (firstPageReady()) finish(); }, 120);
  };
  let observer = null;
  if (root) {
    observer = new MutationObserver(check);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  }
  check();
}

function canonicalEntryPath(host, pathname) {
  const cleanPath = pathname && pathname !== '/' ? pathname : '';
  if (host === 'desafios.ultimatefit.pt') {
    if (!cleanPath || cleanPath === '/desafios') return '/desafios';
    return cleanPath.startsWith('/desafios') ? cleanPath : `/desafios${cleanPath}`;
  }
  if (host === 'atividades.ultimatefit.pt') return '/'; // secção Atividades retirada da app
  return null;
}

const entryPath = canonicalEntryPath(hostname, window.location.pathname);

if (entryPath) {
  const target = `${canonicalAppOrigin}${entryPath}${window.location.search}${window.location.hash}`;
  window.location.replace(target);
} else if (publicInstallPath) {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <InstallAppPage />
      </AppErrorBoundary>
    </React.StrictMode>
  );
  finishBootWhenReady();
} else {
  ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </AppErrorBoundary>
    </React.StrictMode>
  );
  finishBootWhenReady();
  startDashboardAttentionEnhancer();
  startTrainingVolumeEnhancer();
  startTrainingEditorErrorEnhancer();
  startTrainingLoadInlineEnhancer();
  startTrainingPrescriptionEnhancer();
  startMobileNavigationLayoutEnhancer();
  startMobileStudentDashboardEnhancer();
  startMobileStudentAssessmentEnhancer();
  startStudentProfilePageCleaner();
  startStudentProfileActionsEnhancer();
  startMobileWhatsAppNavigationEnhancer();
  startAssessmentParqEnhancer();
  startProfessionalStudentProfileMobileEnhancer();
  startTrainingPlansMobileRedesignEnhancer();
  startTrainingPlanDetailMobileEnhancer();
  startStudentAccessResendEnhancer();
  startStudentAvatarPickerEnhancer();
  startUpdateBanner();
}
