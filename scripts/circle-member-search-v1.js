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
