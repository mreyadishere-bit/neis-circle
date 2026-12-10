/* NEIS Circle — compact search for Circle member-management lists. */
(function () {
  'use strict';
  if (window.__NEIS_CIRCLE_MEMBER_SEARCH_V1 || typeof circleTabContent !== 'function') return;
  window.__NEIS_CIRCLE_MEMBER_SEARCH_V1 = true;

  const previousCircleTabContent = circleTabContent;
  circleTabContent = function (circle, mine, members) {
    const markup = previousCircleTabContent.apply(this, arguments);
    if (state.circleTab !== 'members' || !circle || typeof canManageCircle !== 'function' || !canManageCircle(circle.id)) return markup;
    const label = state.lang === 'ar' ? 'ابحث بالاسم أو المعرّف…' : 'Search by name or ID…';
    const search = '<div class="circle-member-search-wrap"><input type="search" class="circle-member-search" data-circle-member-search autocomplete="off" placeholder="' + label + '" aria-label="' + label + '"></div>';
    return markup.replace('<div class="result-list">', search + '<div class="result-list">');
  };

  document.addEventListener('input', function (event) {
    const input = event.target && event.target.closest('[data-circle-member-search]');
    if (!input) return;
    const query = String(input.value || '').trim().toLocaleLowerCase();
    const list = input.parentElement && input.parentElement.nextElementSibling;
    if (!list || !list.classList.contains('result-list')) return;
    let visible = 0;
    list.querySelectorAll(':scope > .result-row').forEach(function (row) {
      const role = row.querySelector('[data-member-role]');
      const remove = row.querySelector('[data-remove-member]');
      const searchable = [
        row.textContent,
        role && role.getAttribute('data-member-role'),
        remove && remove.getAttribute('data-remove-member')
      ].filter(Boolean).join(' ').toLocaleLowerCase();
      const matches = !query || searchable.includes(query);
      row.hidden = !matches;
      if (matches) visible++;
    });
    let empty = list.querySelector(':scope > .circle-member-search-empty');
    if (!visible && query) {
      if (!empty) {
        empty = document.createElement('div');
        empty.className = 'empty circle-member-search-empty';
        empty.textContent = state.lang === 'ar' ? 'لا يوجد عضو مطابق.' : 'No matching members.';
        list.appendChild(empty);
      }
    } else if (empty) empty.remove();
  });
})();


/* Anonymous Circle: keep the Members entry out of ordinary members' UI.
   This is presentation-only; database/API privacy is a separate required layer. */
(function () {
  'use strict';
  if (window.__NEIS_ANONYMOUS_MEMBERS_TAB_V1) return;
  window.__NEIS_ANONYMOUS_MEMBERS_TAB_V1 = true;

  function activeCircle() {
    const id = state && state.activeCircleId;
    return (Array.isArray(state && state.circleRows) ? state.circleRows : [])
      .find(circle => String(circle.id) === String(id));
  }
  function isAnonymousCircle(circle) {
    return !!circle && String(circle.name || '').trim().toLocaleLowerCase() === 'anonymous';
  }
  function mayManageAnonymous(circle) {
    return !!(circle && typeof canManageCircle === 'function' && canManageCircle(circle.id));
  }
  const previousTabContent = circleTabContent;
  circleTabContent = function (circle, mine, members) {
    if (isAnonymousCircle(circle) && state.circleTab === 'members' && !mayManageAnonymous(circle)) {
      return '<div class="empty"><b>Members are private</b><span>This Circle does not show its member list.</span></div>';
    }
    return previousTabContent.apply(this, arguments);
  };

  function syncMembersTab() {
    const circle = activeCircle();
    const shouldHide = isAnonymousCircle(circle) && !mayManageAnonymous(circle);
    document.querySelectorAll('#view [data-circle-tab="members"]').forEach(button => {
      button.hidden = shouldHide;
      button.setAttribute('aria-hidden', shouldHide ? 'true' : 'false');
    });
    if (shouldHide && state.circleTab === 'members') {
      state.circleTab = 'home';
      if (typeof render === 'function') render();
    }
  }
  document.addEventListener('click', function (event) {
    const button = event.target && event.target.closest('#view [data-circle-tab="members"]');
    const circle = activeCircle();
    if (button && isAnonymousCircle(circle) && !mayManageAnonymous(circle)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      syncMembersTab();
    }
  }, true);
  const observer = new MutationObserver(syncMembersTab);
  observer.observe(document.getElementById('view') || document.body, {childList:true,subtree:true});
  document.addEventListener('DOMContentLoaded', syncMembersTab, {once:true});
  syncMembersTab();
})();
