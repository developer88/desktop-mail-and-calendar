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
  let sawLoading = document.readyState === 'loading';
  let readyAt = 0;
  const STARTUP_SETTLE_MS = 2000;

  function isGmailReady() {
    if (!document.body) {
      sawLoading = true;
      return false;
    }
    const loadingEl = typeof document.getElementById === 'function'
      ? document.getElementById('loading')
      : document.querySelector('#loading');
    if (loadingEl) {
      try {
        const loadingStyle = window.getComputedStyle(loadingEl);
        if (
          loadingStyle.display !== 'none' &&
          loadingStyle.visibility !== 'hidden' &&
          parseFloat(loadingStyle.opacity || '1') > 0.05
        ) {
          sawLoading = true;
          return false;
        }
      } catch (_) {}
    }
    const hasWorkspace = Boolean(
      document.querySelector('[role="navigation"], [role="main"]')
    );
    if (hasWorkspace) return true;
    // Allow simplified/headless environments that already provide an Inbox title
    const title = document.title || '';
    if (/\(([\d,]+|\d+[KkMm\+]?)\)/.test(title) || /^Inbox\b/i.test(title)) {
      return true;
    }
    if (document.readyState === 'loading') {
      sawLoading = true;
    }
    return false;
  }

  function extractUnreadCount() {
    // If document.title is currently holding an internal desktop command, ignore it so we don't reset count
    if (document.title && document.title.startsWith('__desktop_cmd__:')) {
      return lastReportedCount >= 0 ? lastReportedCount : 0;
    }

    function parseCountText(text) {
      if (!text) return null;
      const raw = String(text).trim().replace(/,/g, '');
      if (!raw) return null;
      if (raw.endsWith('+')) {
        const n = parseInt(raw.slice(0, -1), 10);
        return !isNaN(n) && n >= 0 ? n : null;
      }
      const lower = raw.toLowerCase();
      if (lower.endsWith('k')) {
        const n = Math.round(parseFloat(raw.slice(0, -1)) * 1000);
        return !isNaN(n) && n >= 0 ? n : null;
      }
      if (lower.endsWith('m')) {
        const n = Math.round(parseFloat(raw.slice(0, -1)) * 1000000);
        return !isNaN(n) && n >= 0 ? n : null;
      }
      if (/^\d+$/.test(raw)) {
        const n = parseInt(raw, 10);
        return !isNaN(n) && n >= 0 ? n : null;
      }
      return null;
    }

    // 1. Primary source of truth: Gmail's top-level Inbox link in the left navigation rail.
    // This always reflects the main Inbox unread count regardless of current view (Drafts, Sent, etc.)
    // or other folders/labels that also render .bsU badges.
    const navRoot = document.querySelector('[role="navigation"]');
    const inboxLink = navRoot
      ? navRoot.querySelector('a[href$="#inbox"]')
      : document.querySelector('.aim a[href$="#inbox"], .TN a[href$="#inbox"], a[href$="#inbox"]');
    if (inboxLink) {
      const row =
        (typeof inboxLink.closest === 'function' &&
          (inboxLink.closest('.TN, .TO, [role="listitem"]') ||
            inboxLink.closest('.aio, .aim, [role="treeitem"]'))) ||
        inboxLink.parentElement;
      const badgeEl =
        inboxLink.querySelector('.bsU') ||
        (row ? row.querySelector('.bsU') : null);
      if (badgeEl && badgeEl.textContent) {
        const parsed = parseCountText(badgeEl.textContent);
        if (parsed !== null) {
          return parsed;
        }
      }
      // Top-level Inbox link is present with no unread badge -> main Inbox has 0 unread.
      return 0;
    }

    // 2. Fallback when left-sidebar Inbox link is absent: check document.title
    const titleMatch = (document.title || '').match(/\(([\d,]+|\d+[KkMm\+]?)\)/);
    if (titleMatch) {
      const parsed = parseCountText(titleMatch[1]);
      if (parsed !== null) {
        return parsed;
      }
    }

    return 0;
  }

  function inspectAndReport() {
    if (!isGmailReady()) return;
    if (readyAt === 0) {
      readyAt = Date.now();
    }

    const count = extractUnreadCount();
    if (count === lastReportedCount) return;
    const prevCount = lastReportedCount;
    lastReportedCount = count;

    // Fallback notification: only for upcoming unread increases after startup baseline settles
    const settled = !sawLoading || (Date.now() - readyAt >= STARTUP_SETTLE_MS);
    if (prevCount >= 0 && count > prevCount && settled) {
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
