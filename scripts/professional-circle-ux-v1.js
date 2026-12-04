/* NEIS Circle — professional theme, NEIS Study access, and Circle UX layer. */
(function () {
  'use strict';
  if (window.__NEIS_PROFESSIONAL_CIRCLE_UX_V1) return;
  window.__NEIS_PROFESSIONAL_CIRCLE_UX_V1 = true;

  const root = document.documentElement;
  const isNeisSchool = function (value) {
    const normalized = String(value || 'NEIS').trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return normalized === 'neis' || normalized.startsWith('neis ') || normalized.startsWith('nile egyptian international school');
  };
  const activeSchool = function () {
    return state && state.profile ? (state.profile.school_name || state.profile.schoolName || 'NEIS') : 'NEIS';
  };
  const mayUseStudy = function () {
    return isNeisSchool(activeSchool());
  };
  const text = function (en, ar) {
    return state && state.lang === 'ar' ? ar : en;
  };

  function updateAvatarContrast() {
    const value = getComputedStyle(root).getPropertyValue('--accent').trim();
    let rgb = null;
    const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
    const functional = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (hex) {
      let h = hex[1];
      if (h.length === 3) h = h.split('').map(function (part) { return part + part; }).join('');
      rgb = [0, 2, 4].map(function (index) { return parseInt(h.slice(index, index + 2), 16); });
    } else if (functional) {
      rgb = [Number(functional[1]), Number(functional[2]), Number(functional[3])];
    }
    if (!rgb) return;
    const channels = rgb.map(function (channel) {
      const normalized = channel / 255;
      return normalized <= 0.04045 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
    });
    const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    const whiteContrast = 1.05 / (luminance + 0.05);
    const darkContrast = (luminance + 0.05) / 0.05;
    const foreground = whiteContrast >= darkContrast ? '#ffffff' : '#10202b';
    root.style.setProperty('--avatar-contrast', foreground);
    root.style.setProperty('--on-accent', foreground);
  }

  function syncStudyNavigation() {
    const visible = mayUseStudy();
    root.classList.toggle('neis-study-unavailable', !visible);
    document.querySelectorAll('[data-nav="study"], [data-view="study"], [href="#/study"]').forEach(function (item) {
      item.classList.toggle('study-restricted-hidden', !visible);
      if (!visible) {
        item.setAttribute('aria-hidden', 'true');
        item.setAttribute('tabindex', '-1');
      } else {
        item.removeAttribute('aria-hidden');
        if (item.getAttribute('tabindex') === '-1') item.removeAttribute('tabindex');
      }
    });
  }

  function routeIsStudy() {
    return String(location.hash || '').replace(/^#\/?/, '').split(/[/?]/)[0] === 'study';
  }

  function protectStudyRoute() {
    if (!authUser || mayUseStudy() || (!routeIsStudy() && state.view !== 'study')) return false;
    exitFullscreen();
    if (routeIsStudy()) history.replaceState(null, '', '#/home');
    state.view = 'home';
    if (typeof window.nav === 'function') window.nav('home');
    return true;
  }

  if (typeof window.nav === 'function') {
    const originalNav = window.nav;
    window.nav = function (destination) {
      if (String(destination || '').split(/[/?]/)[0] === 'study' && authUser && !mayUseStudy()) {
        exitFullscreen();
        return originalNav.call(this, 'home');
      }
      if (!String(destination || '').startsWith('circles/')) exitFullscreen();
      const result = originalNav.apply(this, arguments);
      syncStudyNavigation();
      return result;
    };
  }

  window.addEventListener('hashchange', function (event) {
    if (protectStudyRoute()) {
      event.stopImmediatePropagation();
      return;
    }
    syncStudyNavigation();
    if (!String(location.hash || '').includes('/chat')) exitFullscreen();
  }, true);

  const mobileNavRoot = document.getElementById('mobileNavRoot');
  if (mobileNavRoot && 'MutationObserver' in window) {
    new MutationObserver(syncStudyNavigation).observe(mobileNavRoot, { childList: true, subtree: true });
  }

  if (typeof window.applyPrefs === 'function') {
    const originalApplyPrefs = window.applyPrefs;
    window.applyPrefs = function () {
      const result = originalApplyPrefs.apply(this, arguments);
      updateAvatarContrast();
      syncStudyNavigation();
      return result;
    };
  }
  updateAvatarContrast();
  syncStudyNavigation();

  const isGeneralCircle = function (name) {
    return /^general(?: circle)?$/i.test(String(name || '').trim());
  };

  function decorateCircleUi() {
    syncStudyNavigation();
    protectStudyRoute();

    if (state.view === 'circles') {
      const cards = Array.from(document.querySelectorAll('#view .circle-discovery-card'));
      let generalCard = null;
      cards.forEach(function (card) {
        const heading = card.querySelector('.circle-card-content h3, h3');
        if (!heading || !isGeneralCircle(heading.textContent)) return;
        generalCard = card;
        card.classList.add('general-circle-card');
        const content = card.querySelector('.circle-card-content');
        if (content && !content.querySelector('.circle-official-badge')) {
          const badge = document.createElement('span');
          badge.className = 'circle-official-badge';
          badge.textContent = text('Official', 'رسمي');
          content.insertBefore(badge, content.firstChild);
        }
      });
      const grid = document.querySelector('#view .circle-discovery-grid');
      if (grid && generalCard && grid.firstElementChild !== generalCard) grid.prepend(generalCard);
    }

    if (state.view === 'circle-detail' && state.circleTab === 'members') {
      document.querySelectorAll('#view select[data-member-role]').forEach(function (select) {
        const controls = select.parentElement;
        if (!controls) return;
        controls.classList.add('circle-member-controls');
        const redundantRole = controls.querySelector('.role-pill');
        if (redundantRole) redundantRole.remove();
      });
    }

    if (state.view === 'circle-detail' && state.circleTab === 'chat') {
      const chat = document.querySelector('#view .dm-like-circle-chat');
      const header = chat && chat.querySelector('.circle-chat-head');
      if (header && !header.querySelector('[data-circle-chat-fullscreen]')) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'round-btn circle-chat-fullscreen-toggle';
        button.setAttribute('data-circle-chat-fullscreen', '');
        button.setAttribute('aria-pressed', 'false');
        button.setAttribute('aria-label', text('Toggle fullscreen', 'تبديل ملء الشاشة'));
        button.title = text('Toggle fullscreen', 'تبديل ملء الشاشة');
        button.innerHTML = fullscreenIcon(false);
        header.appendChild(button);
      }
    }

    if (root.classList.contains('circle-chat-fullscreen-active') && !document.querySelector('#view .dm-like-circle-chat')) {
      exitFullscreen();
    }
  }
  function fullscreenIcon(expanded) {
    return expanded
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v5H3M16 3v5h5M3 16h5v5M21 16h-5v5"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4"/></svg>';
  }

  function exitFullscreen() {
    if (!root.classList.contains('circle-chat-fullscreen-active')) return;
    root.classList.remove('circle-chat-fullscreen-active');
    document.body.classList.remove('circle-chat-fullscreen-active');
    const chat = document.querySelector('.dm-like-circle-chat');
    if (chat) chat.classList.remove('circle-chat-fullscreen');
    const button = document.querySelector('[data-circle-chat-fullscreen]');
    if (button) {
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', text('Toggle fullscreen', 'تبديل ملء الشاشة'));
      button.title = text('Toggle fullscreen', 'تبديل ملء الشاشة');
      button.innerHTML = fullscreenIcon(false);
    }
  }

  function toggleFullscreen() {
    const chat = document.querySelector('.dm-like-circle-chat');
    if (!chat) return;
    const expanded = !root.classList.contains('circle-chat-fullscreen-active');
    root.classList.toggle('circle-chat-fullscreen-active', expanded);
    document.body.classList.toggle('circle-chat-fullscreen-active', expanded);
    chat.classList.toggle('circle-chat-fullscreen', expanded);
    const button = chat.querySelector('[data-circle-chat-fullscreen]');
    if (button) {
      button.setAttribute('aria-pressed', String(expanded));
      button.setAttribute('aria-label', expanded ? text('Exit fullscreen', 'الخروج من ملء الشاشة') : text('Toggle fullscreen', 'تبديل ملء الشاشة'));
      button.title = expanded ? text('Exit fullscreen', 'الخروج من ملء الشاشة') : text('Toggle fullscreen', 'تبديل ملء الشاشة');
      button.innerHTML = fullscreenIcon(expanded);
    }
  }

  document.addEventListener('click', function (event) {
    const button = event.target && event.target.closest && event.target.closest('[data-circle-chat-fullscreen]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    toggleFullscreen();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && root.classList.contains('circle-chat-fullscreen-active')) {
      event.preventDefault();
      exitFullscreen();
    }
  });

  const view = document.getElementById('view');
  if (view && 'MutationObserver' in window) {
    new MutationObserver(decorateCircleUi).observe(view, { childList: true, subtree: true });
  }
  decorateCircleUi();

  window.NEISProfessionalCircleUX = {
    version: '1.0.1',
    isNeisSchool: isNeisSchool,
    mayUseStudy: mayUseStudy,
    syncStudyNavigation: syncStudyNavigation,
    exitFullscreen: exitFullscreen
  };
})();