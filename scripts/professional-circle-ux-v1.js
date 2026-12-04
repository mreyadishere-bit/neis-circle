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
    let value = getComputedStyle(root).getPropertyValue('--accent').trim();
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
    root.style.setProperty('--avatar-contrast', whiteContrast >= darkContrast ? '#ffffff' : '#10202b');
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
    const path = String(location.hash || '').replace(/^#\/?/, '').split(/[/?]/)[0];
    return path === 'study';
  }

  function protectStudyRoute() {
    if (authUser && !mayUseStudy() && routeIsStudy()) {
      state.view = 'home';
      history.replaceState(null, '', '#/home');
      return true;
    }
    return false;
  }

  if (typeof window.applyRoute === 'function') {
    const originalApplyRoute = window.applyRoute;
    window.applyRoute = function () {
      protectStudyRoute();
      const result = originalApplyRoute.apply(this, arguments);
      syncStudyNavigation();
      return result;
    };
  }

  if (typeof window.routeTo === 'function') {
    const originalRouteTo = window.routeTo;
    window.routeTo = function (path, replace) {
      if (String(path || '').replace(/^\/+/, '').split(/[/?]/)[0] === 'study' && authUser && !mayUseStudy()) {
        exitFullscreen();
        return originalRouteTo.call(this, 'home', true);
      }
      if (!String(path || '').startsWith('circles/')) exitFullscreen();
      return originalRouteTo.apply(this, arguments);
    };
  }

  if (typeof window.render === 'function') {
    const originalRender = window.render;
    window.render = function () {
      protectStudyRoute();
      const result = originalRender.apply(this, arguments);
      syncStudyNavigation();
      updateAvatarContrast();
      return result;
    };
  }

  const mobileNavRoot = document.getElementById('mobileNavRoot');
  if (mobileNavRoot && 'MutationObserver' in window) {
    new MutationObserver(syncStudyNavigation).observe(mobileNavRoot, { childList: true, subtree: true });
  }
  syncStudyNavigation();
  updateAvatarContrast();

  if (typeof window.applyPrefs === 'function') {
    const originalApplyPrefs = window.applyPrefs;
    window.applyPrefs = function () {
      const result = originalApplyPrefs.apply(this, arguments);
      updateAvatarContrast();
      syncStudyNavigation();
      return result;
    };
  }

  /* Keep every initials-based avatar on the active theme accent. Photos remain untouched. */
  document.addEventListener('DOMContentLoaded', updateAvatarContrast);
  if ('MutationObserver' in window) {
    const avatarObserver = new MutationObserver(function (records) {
      if (records.some(function (record) { return record.type === 'attributes' && record.attributeName === 'data-theme' || record.attributeName === 'data-style-theme'; })) {
        updateAvatarContrast();
      }
    });
    avatarObserver.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-style-theme'] });
  }

  const isGeneralCircle = function (circle) {
    const name = String(circle && circle.name || '').trim().toLocaleLowerCase();
    return name === 'general circle' || name === 'general';
  };

  if (typeof window.circleCard === 'function') {
    const originalCircleCard = window.circleCard;
    window.circleCard = function (circle) {
      let markup = originalCircleCard.apply(this, arguments);
      if (!isGeneralCircle(circle)) return markup;
      markup = markup.replace('class="module-card profile-card circle-discovery-card"', 'class="module-card profile-card circle-discovery-card general-circle-card"');
      markup = markup.replace('<div class="circle-card-content"><h3>', '<div class="circle-card-content"><span class="circle-official-badge">' + text('Official', 'رسمي') + '</span><h3>');
      return markup;
    };
  }

  if (typeof window.circles === 'function') {
    const originalCircles = window.circles;
    window.circles = function () {
      if (Array.isArray(state.circleRows)) {
        state.circleRows.sort(function (a, b) {
          return Number(isGeneralCircle(b)) - Number(isGeneralCircle(a));
        });
      }
      return originalCircles.apply(this, arguments);
    };
  }

  if (typeof window.circleTabContent === 'function') {
    const originalCircleTabContent = window.circleTabContent;
    window.circleTabContent = function (circle, mine, members) {
      let markup = originalCircleTabContent.apply(this, arguments);
      if (state.circleTab === 'members') {
        markup = markup.replace(
          /<div class="identity-line"><span class="role-pill [^"]+">[^<]*<\/span>(<select data-member-role=)/g,
          '<div class="circle-member-controls">$1'
        );
      }
      if (state.circleTab === 'chat') {
        const label = text('Toggle fullscreen', 'تبديل ملء الشاشة');
        const button = '<button type="button" class="round-btn circle-chat-fullscreen-toggle" data-circle-chat-fullscreen aria-label="' + label + '" title="' + label + '" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4"/></svg></button>';
        markup = markup.replace('</div></div><div class="circle-pinned-panel', '</div>' + button + '</div><div class="circle-pinned-panel');
      }
      return markup;
    };
  }

  function fullscreenIcon(expanded) {
    return expanded
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v5H3M16 3v5h5M3 16h5v5M21 16h-5v5"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4"/></svg>';
  }

  function exitFullscreen() {
    const expanded = root.classList.contains('circle-chat-fullscreen-active');
    if (!expanded) return;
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
    new MutationObserver(function () {
      if (root.classList.contains('circle-chat-fullscreen-active') && !view.querySelector('.dm-like-circle-chat')) exitFullscreen();
    }).observe(view, { childList: true, subtree: true });
  }

  window.NEISProfessionalCircleUX = {
    version: '1.0.0',
    isNeisSchool: isNeisSchool,
    mayUseStudy: mayUseStudy,
    syncStudyNavigation: syncStudyNavigation,
    exitFullscreen: exitFullscreen
  };
})();