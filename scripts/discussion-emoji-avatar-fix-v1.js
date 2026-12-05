(function () {
  'use strict';

  var PORTAL_CLASS = 'neis-discussion-emoji-popover';

  function getParts() {
    return {
      toggle: document.getElementById('replyEmojiToggle'),
      popover: document.getElementById('replyEmojiPopover'),
      input: document.getElementById('replyInput')
    };
  }

  function isOpen(popover) {
    return !!popover && popover.classList.contains(PORTAL_CLASS) &&
      !popover.classList.contains('hidden');
  }

  function returnPopoverToComposer(popover, form) {
    if (!popover) return;
    popover.classList.add('hidden');
    popover.classList.remove(PORTAL_CLASS);
    popover.removeAttribute('style');
    if (form && popover.parentElement !== form) form.appendChild(popover);
  }

  function positionPopover(toggle, popover) {
    if (!toggle || !popover || !isOpen(popover)) return;

    var rect = toggle.getBoundingClientRect();
    var viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    var viewportHeight = window.innerHeight;
    var width = Math.min(320, Math.max(220, viewportWidth - 24));
    var rtl = document.documentElement.dir === 'rtl';
    var left = rtl ? rect.right - width : rect.left;
    left = Math.max(12, Math.min(left, viewportWidth - width - 12));

    var spaceAbove = Math.max(0, rect.top - 18);
    var spaceBelow = Math.max(0, viewportHeight - rect.bottom - 18);
    var placeAbove = spaceAbove >= Math.min(190, spaceBelow) || spaceAbove >= spaceBelow;
    var available = placeAbove ? spaceAbove : spaceBelow;
    var maxHeight = Math.max(120, Math.min(360, available));

    popover.style.position = 'fixed';
    popover.style.left = Math.round(left) + 'px';
    popover.style.right = 'auto';
    popover.style.top = '0px';
    popover.style.bottom = 'auto';
    popover.style.width = Math.round(width) + 'px';
    popover.style.maxHeight = Math.round(maxHeight) + 'px';

    var actualHeight = popover.getBoundingClientRect().height;
    var top = placeAbove ? rect.top - actualHeight - 9 : rect.bottom + 9;
    top = Math.max(12, Math.min(top, viewportHeight - actualHeight - 12));
    popover.style.top = Math.round(top) + 'px';
  }

  function openPopover(toggle, popover) {
    var form = toggle && toggle.closest('#replyForm');
    if (!toggle || !popover || !form) return;
    document.body.appendChild(popover);
    popover.classList.add(PORTAL_CLASS);
    popover.classList.remove('hidden');
    positionPopover(toggle, popover);
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || !target.closest) return;

    var toggle = target.closest('#replyEmojiToggle');
    if (toggle) {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      var parts = getParts();
      if (!parts.popover) return;
      if (isOpen(parts.popover)) {
        returnPopoverToComposer(parts.popover, toggle.closest('#replyForm'));
      } else {
        openPopover(toggle, parts.popover);
      }
      return;
    }

    var choice = target.closest('#replyEmojiPopover [data-comment-emoji-choice]');
    if (!choice) return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    var input = getParts().input;
    if (!input) return;
    var emoji = choice.getAttribute('data-comment-emoji-choice') || '';
    var start = Number.isInteger(input.selectionStart) ? input.selectionStart : input.value.length;
    var end = Number.isInteger(input.selectionEnd) ? input.selectionEnd : start;
    try {
      input.setRangeText(emoji, start, end, 'end');
    } catch (_) {
      input.value = input.value.slice(0, start) + emoji + input.value.slice(end);
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus({ preventScroll: true });
  }, true);

  document.addEventListener('pointerdown', function (event) {
    var parts = getParts();
    if (!isOpen(parts.popover)) return;
    if (parts.popover.contains(event.target) || parts.toggle?.contains(event.target)) return;
    returnPopoverToComposer(parts.popover, parts.toggle?.closest('#replyForm'));
  }, true);

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var parts = getParts();
    if (isOpen(parts.popover)) {
      returnPopoverToComposer(parts.popover, parts.toggle?.closest('#replyForm'));
    }
  });

  function repositionOpenPicker() {
    var parts = getParts();
    if (isOpen(parts.popover)) positionPopover(parts.toggle, parts.popover);
  }
  window.addEventListener('resize', repositionOpenPicker, { passive: true });
  window.addEventListener('scroll', repositionOpenPicker, { passive: true, capture: true });

  // A portaled picker must never outlive the discussion modal that owns it.
  var cleanupObserver = new MutationObserver(function () {
    var popover = document.getElementById('replyEmojiPopover');
    if (!popover || !popover.classList.contains(PORTAL_CLASS)) return;
    if (!document.getElementById('replyEmojiToggle') || !document.getElementById('replyForm')) {
      popover.remove();
    }
  });
  cleanupObserver.observe(document.documentElement, { childList: true, subtree: true });
})();
