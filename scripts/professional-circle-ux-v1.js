/* NEIS Circle — professional theme, NEIS Study access, and Circle UX layer. */
(function () {
  'use strict';
  if (window.__NEIS_PROFESSIONAL_CIRCLE_UX_V1) return;
  window.__NEIS_PROFESSIONAL_CIRCLE_UX_V1 = true;

  const root = document.documentElement;

  let fullscreenShell = null;
  let fullscreenPlaceholder = null;
  let fullscreenChat = null;
  let fullscreenRenderDeferred = false;

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]);
    });
  }

  function isApprovedAvatarUrl(value) {
    try {
      const parsed = new URL(String(value || ''), location.href);
      if (parsed.protocol !== 'https:') return false;
      const href = parsed.href;
      if (/^https:\/\/api\.dicebear\.com\/(?:10\.x\/(?:line-face|lorelei|notionists-neutral|patchwork|sprouts|adventurer-neutral|open-peeps|notionists|critters|adventurer|big-ears|blobs|marbles|moods)|11\.x\/cats)\/svg\?seed=neis-[a-z0-9-]{3,40}$/.test(href)) return true;
      if (/^https:\/\/cdn\.jsdelivr\.net\/gh\/twitter\/twemoji@14\.0\.2\/assets\/svg\/[a-f0-9-]+\.svg$/.test(href)) return true;
      return parsed.hostname === 'supabase.neiscircle.site' &&
        /^\/storage\/v1\/object\/public\/community-media\/[0-9a-f-]{36}\/(?:avatar|avatars|profile|profile-avatar|profile-avatars|profile-photo|profile-photos)\/.+$/i.test(parsed.pathname);
    } catch (_) {
      return false;
    }
  }

  // Share the same validator with the Circles creator renderer, which has
  // a dedicated markup path instead of calling window.avatar().
  window.NEISIllustrations = Object.assign(window.NEISIllustrations || {}, {
    isApprovedAvatar: isApprovedAvatarUrl
  });

  function safeAvatarUrl(value) {
    return isApprovedAvatarUrl(value) ? new URL(String(value), location.href).href : '';
  }

  function initialsForName(name) {
    if (typeof initials === 'function') return initials(String(name || 'Student'));
    return String(name || 'Student').trim().split(/\s+/).filter(Boolean).slice(0, 2)
      .map(function (part) { return part.charAt(0); }).join('').toUpperCase() || 'ST';
  }

  function avatarProfileFor(person) {
    const source = person || {};
    let related = null;
    if ((source.author_id || source.sender_id) && Array.isArray(state.members)) {
      related = state.members.find(function (member) {
        return String(member.id) === String(source.author_id || source.sender_id);
      }) || null;
    }
    const own = source.id && authUser && String(source.id) === String(authUser.id);
    const merged = Object.assign({}, related || {}, source);
    if (own) {
      const ownProfile = state.profile || {};
      merged.avatar_url = source.avatar_url || ownProfile.avatar_url || (related && related.avatar_url) || '';
      merged.full_name = source.full_name || ownProfile.full_name || merged.full_name;
    }
    return merged;
  }

  function syncTopAvatar() {
    const own = Array.isArray(state.members) && authUser
      ? state.members.find(function (member) { return String(member.id) === String(authUser.id); })
      : null;
    const profile = Object.assign({}, own || {}, state.profile || {});
    const metadata = authUser && authUser.user_metadata || {};
    const name = profile.full_name || profile.name || profile.username || metadata.full_name || metadata.name || 'Student';
    const photo = authUser ? safeAvatarUrl((own && own.avatar_url) || (state.profile && state.profile.avatar_url)) : '';
    ['topAvatar','railAvatar'].forEach(function (id) {
      const button = document.getElementById(id);
      if (!button) return;
      button.classList.add('mini-avatar', 'user-avatar', 'profile-avatar-circular');
      if (id === 'topAvatar') button.classList.add('top-profile-avatar');
      button.setAttribute('aria-label', name);
      button.setAttribute('title', name);
      if (photo) {
        button.classList.add('has-profile-image');
        button.innerHTML = '<img class="neis-user-avatar-image" src="' + escapeHtml(photo) + '" alt="" decoding="async">';
      } else {
        button.classList.remove('has-profile-image');
        button.textContent = initialsForName(name);
      }
    });
  }

  function installAvatarPhotoBridge() {
    if (typeof window.avatar === 'function' && !window.avatar.__neisPhotoBridge) {
      const previousAvatar = window.avatar;
      const photoAvatar = function (person, large) {
        const profile = avatarProfileFor(person);
        const photo = safeAvatarUrl(profile.avatar_url);
        if (photo) {
          return '<span class="avatar neis-uploaded-avatar ' + (large ? 'large' : '') + '" aria-hidden="true">' +
            '<img class="neis-user-avatar-image" src="' + escapeHtml(photo) + '" alt="" loading="lazy" decoding="async"></span>';
        }
        return previousAvatar.apply(this, arguments);
      };
      photoAvatar.__neisPhotoBridge = true;
      photoAvatar.previousAvatar = previousAvatar;
      window.avatar = photoAvatar;
    }

  }

  function circleChatMembers() {
    const circleId = state.activeCircleId;
    return (Array.isArray(state.circleMembers) ? state.circleMembers : [])
      .filter(function (member) {
        return String(member.circle_id) === String(circleId) && member.status === 'active';
      })
      .map(function (member) {
        const profile = member.profile || (Array.isArray(state.members)
          ? state.members.find(function (row) { return String(row.id) === String(member.user_id); })
          : null) || {};
        return Object.assign({id:member.user_id, full_name:'Student'}, profile);
      });
  }

  function renderFullscreenMembers() {
    if (!fullscreenShell) return;
    const list = fullscreenShell.querySelector('[data-fullscreen-members]');
    const count = fullscreenShell.querySelector('[data-fullscreen-member-count]');
    if (!list) return;
    const members = circleChatMembers();
    if (count) count.textContent = String(members.length);
    const input = fullscreenShell.querySelector('[data-fullscreen-member-search]');
    const query = String(input && input.value || '').trim().toLocaleLowerCase();
    const visible = members.filter(function (member) {
      return !query || String(member.full_name || member.name || '').toLocaleLowerCase().includes(query) ||
        String(member.username || '').toLocaleLowerCase().includes(query);
    });
    list.innerHTML = visible.map(function (member) {
      const name = member.full_name || member.name || 'Student';
      const image = safeAvatarUrl(member.avatar_url);
      const picture = typeof window.avatar === 'function'
        ? window.avatar({name:name, initials:initialsForName(name), avatar_url:image}, true)
        : '<span class="avatar">' + escapeHtml(initialsForName(name)) + '</span>';
      const profileLabel = text('Open profile for ' + name, 'افتح الملف الشخصي لـ ' + name);
      return '<button type="button" class="circle-fullscreen-member" data-member-id="' + escapeHtml(member.id || '') + '" aria-label="' + escapeHtml(profileLabel) + '">' +
        picture + '<span class="circle-fullscreen-member-copy"><b>' + escapeHtml(name) + '</b>' +
        (member.username ? '<small>@' + escapeHtml(member.username) + '</small>' : '') +
        '</span></button>';
    }).join('') || '<div class="circle-fullscreen-members-empty">' +
      escapeHtml(text('No matching members','لا يوجد أعضاء مطابقون')) + '</div>';
  }


  function installRenderStabilityGuard() {
    if (typeof window.render !== 'function' || window.render.__neisFullscreenStable) return;
    const previousRender = window.render;
    const stableRender = function () {
      if (fullscreenShell && (state.view !== 'circle-detail' || state.circleTab !== 'chat')) {
        exitFullscreen();
      }
      if (fullscreenShell && state.view === 'circle-detail' && state.circleTab === 'chat') {
        fullscreenRenderDeferred = true;
        syncTopAvatar();
        renderFullscreenMembers();
        return;
      }
      const result = previousRender.apply(this, arguments);
      syncTopAvatar();
      return result;
    };
    stableRender.__neisFullscreenStable = true;
    window.render = stableRender;
  }

  installAvatarPhotoBridge();
  installRenderStabilityGuard();
  syncTopAvatar();
  const isNeisSchool = function (value) {
    const normalized = String(value || 'NEIS').trim().toLocaleLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return ['neis', 'nile egyptian international schools', 'nile egyptian international school'].includes(normalized);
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
    // Guard only the destination route. Leaving Study must never be blocked
    // merely because the previous view was Study.
    if (!authUser || mayUseStudy() || !routeIsStudy()) return false;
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
        if (!heading) return;
        const headingLabel = heading.cloneNode(true);
        headingLabel.querySelectorAll('.circle-official-badge').forEach(function (badge) { badge.remove(); });
        if (!isGeneralCircle(headingLabel.textContent)) return;
        generalCard = card;
        card.classList.add('general-circle-card');
        if (!heading.querySelector('.circle-official-badge')) {
          const badge = document.createElement('span');
          badge.className = 'circle-official-badge';
          badge.textContent = text('Official', 'رسمي');
          heading.appendChild(badge);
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

    if (root.classList.contains('circle-chat-fullscreen-active') && !fullscreenShell &&
        !document.querySelector('#view .dm-like-circle-chat')) {
      exitFullscreen();
    }
    if (fullscreenShell) {
      renderFullscreenMembers();
    }
  }
  function fullscreenIcon(expanded) {
    return expanded
      ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3v5H3M16 3v5h5M3 16h5v5M21 16h-5v5"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4"/></svg>';
  }

  function updateFullscreenButton(expanded) {
    const button = fullscreenChat && fullscreenChat.querySelector('[data-circle-chat-fullscreen]');
    if (!button) return;
    button.setAttribute('aria-pressed', String(expanded));
    button.setAttribute('aria-label', expanded ? text('Exit fullscreen', 'الخروج من ملء الشاشة') : text('Toggle fullscreen', 'تبديل ملء الشاشة'));
    button.title = expanded ? text('Exit fullscreen', 'الخروج من ملء الشاشة') : text('Toggle fullscreen', 'تبديل ملء الشاشة');
    button.innerHTML = fullscreenIcon(expanded);
  }

  function exitFullscreen() {
    if (!fullscreenShell) {
      root.classList.remove('circle-chat-fullscreen-active');
      document.body.classList.remove('circle-chat-fullscreen-active');
      return;
    }
    const shell = fullscreenShell;
    const chat = fullscreenChat;
    const placeholder = fullscreenPlaceholder;
    updateFullscreenButton(false);
    fullscreenShell = null;
    fullscreenChat = null;
    fullscreenPlaceholder = null;
    if (chat && placeholder && placeholder.parentNode) {
      placeholder.parentNode.insertBefore(chat, placeholder);
    }
    if (placeholder && placeholder.parentNode) placeholder.parentNode.removeChild(placeholder);
    shell.remove();
    root.classList.remove('circle-chat-fullscreen-active');
    document.body.classList.remove('circle-chat-fullscreen-active');
    updateFullscreenButton(false);
    if (fullscreenRenderDeferred && state.view === 'circle-detail' && state.circleTab === 'chat' &&
        document.getElementById('view')) {
      fullscreenRenderDeferred = false;
      if (typeof window.render === 'function') {
        const render = window.render;
        window.render = render.__neisFullscreenStable ? render.previousRender || render : render;
        // The stable wrapper intentionally defers chat rebuilds. A single normal
        // render is safe now that the shell has been detached.
        const stable = window.render;
        try { stable.call(window); } finally { window.render = render; }
      }
    } else {
      fullscreenRenderDeferred = false;
    }
  }

  function toggleFullscreen() {
    if (fullscreenShell) {
      exitFullscreen();
      return;
    }
    const chat = document.querySelector('#view .dm-like-circle-chat');
    if (!chat) return;
    const placeholder = document.createComment('circle-chat-fullscreen-origin');
    chat.parentNode.insertBefore(placeholder, chat);
    const shell = document.createElement('section');
    shell.className = 'circle-chat-fullscreen-shell';
    shell.setAttribute('role', 'dialog');
    shell.setAttribute('aria-modal', 'true');
    shell.setAttribute('aria-label', text('Fullscreen Circle Chat', 'دردشة المجتمع بملء الشاشة'));
    const activeCircle=(state.circleRows||[]).find(function(circle){return String(circle.id)===String(state.activeCircleId)});
    const anonymousCircle=String(activeCircle?.name||'').trim().toLocaleLowerCase()==='anonymous';
    if (anonymousCircle) shell.classList.add('anonymous-circle-chat-fullscreen');
    shell.innerHTML = anonymousCircle
      ? '<div class="circle-chat-fullscreen-main anonymous-fullscreen-chat"></div>'
      : '<aside class="circle-chat-fullscreen-sidebar">' +
        '<div class="circle-fullscreen-sidebar-head">' +
          '<div><b>' + escapeHtml(text('Circle members','أعضاء المجتمع')) + '</b>' +
            '<small><span data-fullscreen-member-count>0</span> ' + escapeHtml(text('members','أعضاء')) + '</small></div>' +
        '</div>' +
        '<label class="circle-fullscreen-member-search-wrap">' +
          '<span aria-hidden="true">⌕</span>' +
          '<input type="search" data-fullscreen-member-search autocomplete="off" placeholder="' +
            escapeHtml(text('Search members','ابحث عن عضو')) + '">' +
        '</label>' +
        '<div class="circle-fullscreen-member-list" data-fullscreen-members></div>' +
      '</aside>' +
      '<div class="circle-chat-fullscreen-main"></div>';
    fullscreenShell = shell;
    fullscreenPlaceholder = placeholder;
    fullscreenChat = chat;
    shell.querySelector('.circle-chat-fullscreen-main').appendChild(chat);
    document.body.appendChild(shell);
    requestAnimationFrame(()=>window.NEISCircleVoiceRecorderV4?.scan?.());
    root.classList.add('circle-chat-fullscreen-active');
    document.body.classList.add('circle-chat-fullscreen-active');
    updateFullscreenButton(true);
    renderFullscreenMembers();
    const search = shell.querySelector('[data-fullscreen-member-search]');
    if (search) search.addEventListener('input', renderFullscreenMembers);
    if (search) search.focus({preventScroll:true});
  }

  document.addEventListener('click', function (event) {
    const button = event.target && event.target.closest && event.target.closest('[data-circle-chat-fullscreen]');
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    toggleFullscreen();
  });
  document.addEventListener('click', function (event) {
    if (!fullscreenShell) return;
    const memberButton = event.target && event.target.closest &&
      event.target.closest('.circle-fullscreen-member[data-member-id]');
    if (!memberButton || !fullscreenShell.contains(memberButton)) return;
    const id = String(memberButton.getAttribute('data-member-id') || '').trim();
    if (!id) return;
    event.preventDefault();
    event.stopPropagation();
    exitFullscreen();
    const destination = 'profile/' + encodeURIComponent(id);
    if (typeof window.routeTo === 'function') window.routeTo(destination);
    else if (typeof window.nav === 'function') window.nav(destination);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && root.classList.contains('circle-chat-fullscreen-active')) {
      event.preventDefault();
      exitFullscreen();
    }
  });

  document.addEventListener('click', function (event) {
    if (!fullscreenShell) return;
    const tab = event.target && event.target.closest && event.target.closest('[data-circle-tab]');
    if (tab && tab.getAttribute('data-circle-tab') !== 'chat') exitFullscreen();
  }, true);

  const view = document.getElementById('view');
  if (view && 'MutationObserver' in window) {
    new MutationObserver(decorateCircleUi).observe(view, { childList: true, subtree: true });
  }
  decorateCircleUi();

  window.NEISProfessionalCircleUX = {
    version: '1.2.0',
    isNeisSchool: isNeisSchool,
    mayUseStudy: mayUseStudy,
    syncStudyNavigation: syncStudyNavigation,
    exitFullscreen: exitFullscreen,
    toggleFullscreen: toggleFullscreen,
    syncTopAvatar: syncTopAvatar,
    renderFullscreenMembers: renderFullscreenMembers
  };
})();