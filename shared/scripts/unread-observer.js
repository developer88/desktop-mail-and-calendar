/**
 * Observes Gmail page title and inbox badge to extract unread count
 * and reports the count to Rust so native Win32 GDI+ renders the taskbar
 * unread badge and overlay icon directly.
 */
(function initUnreadObserver() {
  try {
    if (window.top !== window.self) return;
  } catch (_) {
    return;
  }

  let lastReportedCount = -1;

  function extractUnreadCount() {
    // If document.title is currently holding an internal desktop command, ignore it so we don't reset count
    if (document.title.startsWith('__desktop_cmd__:')) {
      return lastReportedCount >= 0 ? lastReportedCount : 0;
    }

    // 1. Check document.title: "Inbox (66) - ...", "(255K) Inbox...", "Posteingang (4)..."
    const titleMatch = document.title.match(/\(([\d,]+|\d+[KkMm\+]?)\)/);
    if (titleMatch) {
      const raw = titleMatch[1].replace(/,/g, '');
      if (raw.endsWith('+')) {
        return parseInt(raw.slice(0, -1), 10) || 0;
      }
      if (raw.toLowerCase().endsWith('k')) {
        return Math.round(parseFloat(raw.slice(0, -1)) * 1000) || 0;
      }
      if (raw.toLowerCase().endsWith('m')) {
        return Math.round(parseFloat(raw.slice(0, -1)) * 1000000) || 0;
      }
      const num = parseInt(raw, 10);
      if (!isNaN(num)) return num;
    }

    // 2. Check sidebar inbox badge element
    const sidebarEl = document.querySelector('a[href*="#inbox"] .bsU, .aio .bsU, [data-tooltip*="Inbox"] .bsU, [aria-label*="Inbox"] .bsU, div.bsU');
    if (sidebarEl && sidebarEl.textContent) {
      const clean = sidebarEl.textContent.trim().replace(/,/g, '');
      const parsed = parseInt(clean, 10);
      if (!isNaN(parsed) && parsed >= 0) {
        return parsed;
      }
    }

    return 0;
  }

  function inspectAndReport() {
    const count = extractUnreadCount();
    if (count === lastReportedCount) return;
    const prevCount = lastReportedCount;
    lastReportedCount = count;

    // Fallback notification: if new email arrived and no web notification was dispatched recently
    if (prevCount >= 0 && count > prevCount) {
      const diff = count - prevCount;
      setTimeout(() => {
        if (Date.now() - (window.__desktop_last_notif_time || 0) > 1800) {
          try {
            const NotifClass = (typeof window !== 'undefined' && window.Notification) ? window.Notification : (typeof Notification !== 'undefined' ? Notification : null);
            if (NotifClass) {
              new NotifClass('Desktop Mail', {
                body: diff === 1 ? 'You have 1 new unread message.' : 'You have ' + diff + ' new unread messages.',
                tag: 'unread_inbox_' + count
              });
            }
          } catch (_) {}
        }
      }, 400);
    }

    // Fast, CSP-proof title command trigger for Rust backend
    try {
      if (typeof window !== 'undefined' && typeof window.__desktop_enqueue_cmd === 'function') {
        window.__desktop_enqueue_cmd('unread:' + count, 40);
      } else {
        const prevTitle = document.title;
        if (!prevTitle.startsWith('__desktop_cmd__:')) {
          document.title = '__desktop_cmd__:unread:' + count;
          setTimeout(() => {
            if (document.title.startsWith('__desktop_cmd__:')) {
              document.title = prevTitle;
            }
          }, 40);
        }
      }
    } catch (_) {}

    if (window.__TAURI__ && window.__TAURI__.core) {
      window.__TAURI__.core.invoke('update_unread_badge', {
        count: count
      }).catch(() => {});
    }
  }

  const observer = new MutationObserver(function() {
    inspectAndReport();
  });

  function attachObservers() {
    const titleEl = document.querySelector('title');
    if (titleEl) {
      try {
        observer.observe(titleEl, { childList: true, characterData: true, subtree: true });
      } catch (_) {}
    }
    if (document.body) {
      try {
        observer.observe(document.body, { childList: true, subtree: true });
      } catch (_) {}
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      attachObservers();
      inspectAndReport();
    });
  } else {
    attachObservers();
  }
  inspectAndReport();

  window.addEventListener('focus', inspectAndReport);
  document.addEventListener('visibilitychange', inspectAndReport);

  // Fallback periodic poll
  setInterval(inspectAndReport, 1000);
})();
