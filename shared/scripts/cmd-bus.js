/**
 * cmd-bus.js
 * Shared serialized document.title IPC command bus for Desktop Google Apps.
 *
 * All injected content and shell scripts route `__desktop_cmd__:*` messages through
 * `window.__desktop_enqueue_cmd(cmd, holdMs)` so concurrent events (notifications,
 * unread counts, account profile updates, titlebar actions) never overwrite
 * `document.title` before WebView2 delivers `on_document_title_changed`.
 */
(function initDesktopCmdBus() {
  'use strict';

  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (typeof window.__desktop_enqueue_cmd === 'function') return;

  const queue = [];
  let isFlushing = false;

  function flushNext() {
    if (queue.length === 0) {
      isFlushing = false;
      return;
    }
    isFlushing = true;
    const item = queue.shift();

    try {
      const hadCmdPrefix = document.title.startsWith('__desktop_cmd__:');
      const prevTitle = hadCmdPrefix ? null : document.title;
      document.title = '__desktop_cmd__:' + item.cmd;

      setTimeout(() => {
        if (prevTitle !== null && document.title.startsWith('__desktop_cmd__:')) {
          document.title = prevTitle;
        }
        setTimeout(flushNext, 20);
      }, item.holdMs);
    } catch (_) {
      setTimeout(flushNext, 20);
    }
  }

  window.__desktop_enqueue_cmd = function (cmd, holdMs) {
    if (typeof cmd !== 'string' || !cmd) return;
    const ms = typeof holdMs === 'number' && holdMs > 0 ? holdMs : 50;
    queue.push({ cmd, holdMs: ms });
    if (!isFlushing) {
      flushNext();
    }
  };
})();
