// Mobile navigation enhancer for compact responsive navigation.
function normalizeLabel(text = '') {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

function getSidebarButtons() {
  return Array.from(document.querySelectorAll('.sidebar .navList button'));
}

function cloneNavButton(sourceButton, className = 'mobilePrimaryNavButton') {
  const clone = sourceButton.cloneNode(true);
  clone.removeAttribute('style');
  clone.classList.add(className);
  clone.addEventListener('click', () => sourceButton.click());
  return clone;
}

function createMenuButton(onToggle) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mobilePrimaryNavButton mobileMoreMenuButton';
  button.setAttribute('aria-label', 'Abrir menu');
  button.setAttribute('aria-expanded', 'false');
  button.innerHTML = `
    <span class="mobileMoreMenuIcon" aria-hidden="true">
      <span></span><span></span><span></span>
    </span>
    <small>Menu</small>
  `;
  button.addEventListener('click', (event) => {
    event.stopPropagation();
    onToggle(button);
  });
  return button;
}

function createOverflowPanel(sourceButtons, closePanel) {
  const panel = document.createElement('div');
  panel.className = 'mobileNavOverflowPanel';
  panel.setAttribute('role', 'menu');

  sourceButtons.forEach((sourceButton) => {
    const item = cloneNavButton(sourceButton, 'mobileNavOverflowItem');
    item.setAttribute('role', 'menuitem');
    item.addEventListener('click', closePanel, { once: true });
    panel.appendChild(item);
  });

  return panel;
}

// Aponta a seta do painel para o botão "Menu", esteja ele onde estiver na barra.
function placeCaret(panel, menuButton) {
  const panelRect = panel.getBoundingClientRect();
  const buttonRect = menuButton.getBoundingClientRect();
  if (!panelRect.width) return;
  const x = buttonRect.left + buttonRect.width / 2 - panelRect.left;
  panel.style.setProperty('--uf-caret-x', `${Math.max(18, Math.min(panelRect.width - 18, x))}px`);
}

function syncActiveState(bottomNav, sourceButtons) {
  const activeLabel = normalizeLabel(sourceButtons.find((button) => button.classList.contains('active'))?.textContent || '');
  bottomNav.querySelectorAll(':scope > .mobilePrimaryNavButton').forEach((button) => {
    if (button.classList.contains('mobileMoreMenuButton')) return;
    button.classList.toggle('active', normalizeLabel(button.textContent) === activeLabel);
  });

  const panel = document.querySelector('.mobileNavOverflowPanel');
  if (panel) {
    panel.querySelectorAll('.mobileNavOverflowItem').forEach((button) => {
      button.classList.toggle('active', normalizeLabel(button.textContent) === activeLabel);
    });
  }
}

function bindOutsideClose() {
  if (document.documentElement.dataset.mobileNavOutsideCloseBound) return;
  document.addEventListener('click', (event) => {
    const openPanel = document.querySelector('.mobileNavOverflowPanel.open');
    if (!openPanel) return;
    if (openPanel.contains(event.target) || event.target.closest('.mobileMoreMenuButton')) return;
    openPanel.classList.remove('open');
    document.querySelector('.mobileMoreMenuButton')?.setAttribute('aria-expanded', 'false');
  });
  document.documentElement.dataset.mobileNavOutsideCloseBound = 'true';
}

function rebuildMobileNavigation() {
  if (typeof window === 'undefined' || window.innerWidth > 760) return;

  const bottomNav = document.querySelector('.bottomNav');
  const mobileLogo = document.querySelector('.mobileLogo');
  const sourceButtons = getSidebarButtons();
  if (!bottomNav || !mobileLogo || !sourceButtons.length) return;

  const dashboardButton = sourceButtons.find((button) => ['dashboard', 'início', 'hoje'].includes(normalizeLabel(button.textContent)));
  const profileButton = sourceButtons.find((button) => ['o meu perfil', 'perfil'].includes(normalizeLabel(button.textContent)));

  const available = sourceButtons.filter((button) => {
    const label = normalizeLabel(button.textContent);
    return !['dashboard', 'início', 'hoje', 'o meu perfil', 'perfil'].includes(label);
  });

  const labels = available.map((button) => normalizeLabel(button.textContent));
  const isProfessional = labels.includes('alunos');
  if (isProfessional && dashboardButton) available.unshift(dashboardButton);
  // Logótipo: atalho para o Dashboard só na vista de professor/administrador.
  // No aluno o "Hoje" está na barra de baixo e o logótipo não é clicável.
  mobileLogo.dataset.ufLogoShortcut = isProfessional ? 'on' : 'off';
  if (isProfessional) {
    mobileLogo.style.setProperty('cursor', 'pointer');
    mobileLogo.setAttribute('role', 'button');
    mobileLogo.setAttribute('tabindex', '0');
    mobileLogo.setAttribute('aria-label', 'Abrir Dashboard');
  } else {
    mobileLogo.style.removeProperty('cursor');
    mobileLogo.removeAttribute('role');
    mobileLogo.removeAttribute('tabindex');
    mobileLogo.removeAttribute('aria-label');
  }
  if (!mobileLogo.dataset.mobileDashboardShortcutBound) {
    const goDashboard = () => { if (mobileLogo.dataset.ufLogoShortcut === 'on') dashboardButton?.click(); };
    mobileLogo.addEventListener('click', goDashboard);
    mobileLogo.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        goDashboard();
      }
    });
    mobileLogo.dataset.mobileDashboardShortcutBound = 'true';
  }

  // O botão do avatar abre agora o menu da conta (React); já não é redirecionado para o perfil.

  const assessmentMenuOnly = !isProfessional && ['declined', 'not_applicable'].includes(document.querySelector('.appShell')?.dataset.assessmentPreference);
  const primaryAvailable = assessmentMenuOnly ? available.filter(button => normalizeLabel(button.textContent) !== 'avaliações') : available;

  if (!isProfessional) {
    // Aluno: Hoje · Treino · [centro] · Avaliações · Desafios (Nutrição entra antes de Desafios quando ligada).
    // O centro fica com o único extra (ex.: Agenda) ou com "Menu" quando há mais de um (Agenda, Pagamentos…).
    const find = (label) => available.find((button) => normalizeLabel(button.textContent) === label);
    const forcedOverflow = assessmentMenuOnly ? [find('avaliações')].filter(Boolean) : [];
    const mainPool = [dashboardButton, find('treino'), find('avaliações'), find('nutrição'), find('desafios')]
      .filter(Boolean).filter((button) => !forcedOverflow.includes(button));
    const known = new Set([dashboardButton, ...mainPool, ...forcedOverflow]);
    const extrasOrdered = ['agenda', 'pagamentos', 'atividades'].map(find).filter(Boolean);
    available.forEach((button) => { if (!known.has(button) && !extrasOrdered.includes(button)) extrasOrdered.push(button); });
    // Até 5 secções: todas na barra. Mais de 5: 4 na barra + "Menu" ao centro com as restantes.
    const extrasVisible = extrasOrdered;
    // Avaliações escondidas quando o aluno não pretende fazer avaliação física.
    const all = [...mainPool, ...extrasVisible];
    const fitsAll = all.length <= 5;
    let slotsPlan;
    let overflow = [];
    if (fitsAll) {
      slotsPlan = [...mainPool.slice(0, 2), ...extrasVisible, ...mainPool.slice(2)];
    } else {
      const visible = [...mainPool, ...extrasVisible].slice(0, 4);
      overflow = all.filter((button) => !visible.includes(button));
      const head = visible.slice(0, 2);
      const tail = visible.slice(2);
      // Extras (Agenda, Pagamentos) antes das secções principais restantes, para Desafios ficar no fim.
      tail.sort((x, y) => Number(mainPool.includes(x)) - Number(mainPool.includes(y)));
      slotsPlan = [...head, 'menu', ...tail];
    }
    const needsMenu = overflow.length > 0;
    const primary = slotsPlan.filter((slot) => slot !== 'menu');
    const centre = null;
    const extras = extrasVisible;
    const layoutKey = `student${fitsAll ? '-all' : ''}::${extras.map((button) => normalizeLabel(button.textContent)).join('|')}::${primary.map((button) => normalizeLabel(button.textContent)).join('|')}::${centre ? normalizeLabel(centre.textContent) : ''}::${overflow.map((button) => normalizeLabel(button.textContent)).join('|')}`;
    if (bottomNav.dataset.mobileNavLayout !== layoutKey) {
      document.querySelector('.mobileNavOverflowPanel')?.remove();
      let panel = null;
      const closePanel = () => { if (!panel) return; panel.classList.remove('open'); bottomNav.querySelector('.mobileMoreMenuButton')?.setAttribute('aria-expanded', 'false'); };
      const togglePanel = (menuButton) => { if (!panel) return; const willOpen = !panel.classList.contains('open'); placeCaret(panel, menuButton); panel.classList.toggle('open', willOpen); menuButton.setAttribute('aria-expanded', willOpen ? 'true' : 'false'); };
      const fragment = document.createDocumentFragment();
      const slots = slotsPlan;
      slots.forEach((slot) => fragment.appendChild(slot === 'menu' ? createMenuButton(togglePanel) : cloneNavButton(slot)));
      bottomNav.replaceChildren(fragment);
      bottomNav.style.gridTemplateColumns = `repeat(${slots.length}, minmax(0, 1fr))`;
      bottomNav.dataset.mobileNavLayout = layoutKey;
      if (needsMenu) {
        panel = createOverflowPanel(overflow, closePanel);
        document.body.appendChild(panel);
        bindOutsideClose();
      }
    }
    syncActiveState(bottomNav, sourceButtons);
    return;
  }

  const preferredPrimary = isProfessional
    ? ['dashboard', 'alunos', 'agenda', 'planos de treino', 'nutrição']
    : assessmentMenuOnly ? ['treino', 'nutrição', 'desafios', 'atividades'] : ['treino', 'avaliações', 'nutrição', 'desafios'];
  const primarySources = preferredPrimary
    .map((label) => primaryAvailable.find((button) => normalizeLabel(button.textContent) === label))
    .filter(Boolean)
    .slice(0, 4);

  primaryAvailable.forEach((button) => {
    if (primarySources.length >= 4) return;
    if (!primarySources.includes(button)) primarySources.push(button);
  });

  const overflowSources = available.filter((button) => !primarySources.includes(button));
  const layoutKey = `${primarySources.map((button) => normalizeLabel(button.textContent)).join('|')}::${overflowSources.map((button) => normalizeLabel(button.textContent)).join('|')}`;

  if (bottomNav.dataset.mobileNavLayout === layoutKey) {
    syncActiveState(bottomNav, sourceButtons);
    return;
  }

  document.querySelector('.mobileNavOverflowPanel')?.remove();

  let panel = null;
  const closePanel = () => {
    if (!panel) return;
    panel.classList.remove('open');
    const menuButton = bottomNav.querySelector('.mobileMoreMenuButton');
    if (menuButton) menuButton.setAttribute('aria-expanded', 'false');
  };

  const togglePanel = (menuButton) => {
    if (!panel) return;
    const willOpen = !panel.classList.contains('open');
    placeCaret(panel, menuButton);
    panel.classList.toggle('open', willOpen);
    menuButton.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  };

  const fragment = document.createDocumentFragment();
  primarySources.slice(0, 2).forEach((sourceButton) => fragment.appendChild(cloneNavButton(sourceButton)));
  fragment.appendChild(createMenuButton(togglePanel));
  primarySources.slice(2, 4).forEach((sourceButton) => fragment.appendChild(cloneNavButton(sourceButton)));
  bottomNav.replaceChildren(fragment);
  bottomNav.style.removeProperty('grid-template-columns');
  bottomNav.dataset.mobileNavLayout = layoutKey;

  panel = createOverflowPanel(overflowSources, closePanel);
  document.body.appendChild(panel);

  bindOutsideClose();

  syncActiveState(bottomNav, sourceButtons);
}

function startKeyboardNavigationGuard() {
  if (document.getElementById('uf-keyboard-navigation-style')) return;
  const style = document.createElement('style');
  style.id = 'uf-keyboard-navigation-style';
  style.textContent = '@media(max-width:760px){html.uf-keyboard-editing .bottomNav,html.uf-keyboard-editing .mobileNavOverflowPanel{display:none!important}}';
  document.head.appendChild(style);
  const viewport = window.visualViewport;
  let restingHeight = viewport?.height || window.innerHeight;
  let keyboardSeen = false;
  let focusPending = false;
  const isEditing = () => {
    const el = document.activeElement;
    return el instanceof HTMLElement && el.matches('textarea:not([readonly]):not([disabled]),input:not([readonly]):not([disabled]):not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=file]):not([type=range]):not([type=color]):not([type=hidden]),[contenteditable="true"]');
  };
  const update = () => {
    const editing = isEditing();
    const height = viewport?.height || window.innerHeight;
    const contracted = restingHeight - height > 120;
    if (contracted && editing) keyboardSeen = true;
    if (!editing) focusPending = false;
    if (keyboardSeen && !contracted) {
      keyboardSeen = false;
      focusPending = false;
    }
    const hidden = window.innerWidth <= 760 && ((contracted && keyboardSeen) || (editing && focusPending));
    document.documentElement.classList.toggle('uf-keyboard-editing', hidden);
    if (hidden) {
      document.querySelector('.mobileNavOverflowPanel.open')?.classList.remove('open');
      document.querySelector('.mobileMoreMenuButton')?.setAttribute('aria-expanded', 'false');
    }
    if (!editing && !keyboardSeen) restingHeight = height;
  };
  document.addEventListener('focusin', () => {
    focusPending = isEditing();
    update();
  });
  document.addEventListener('focusout', () => requestAnimationFrame(update));
  viewport?.addEventListener('resize', update);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', () => {
    restingHeight = viewport?.height || window.innerHeight;
    keyboardSeen = false;
    update();
  });
  window.addEventListener('pageshow', update);
  update();
}
export function startMobileNavigationLayoutEnhancer() {
  if (typeof window === 'undefined') return;

  startKeyboardNavigationGuard();
  const run = () => requestAnimationFrame(rebuildMobileNavigation);
  run();
  window.addEventListener('resize', run);
  window.addEventListener('popstate', run);

  const observer = new MutationObserver(run);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'data-assessment-preference'] });
}
