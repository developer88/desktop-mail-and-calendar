/**
 * Injected script that ensures:
 * 1. Links with target="_blank" that belong to the current service or auth flow open in the same window.
 * 2. mailto: links route to the mail compose window.
 * 3. F5 and Ctrl+R keyboard shortcuts reload the current page.
 */
(function initNavigationInterceptor() {
  try {
    if (window.top !== window.self) return;
  } catch (_) {
    return;
  }

  function isGoogleHost(host) {
    if (!host) return false;
    host = host.toLowerCase();
    const googleBases = [
      'google.com',
      'googleapis.com',
      'gstatic.com',
      'googleusercontent.com',
      'googlevideo.com',
      'googlecode.com',
      'googleblog.com',
      'googletagmanager.com',
      'googletagservices.com',
      'google-analytics.com',
      'googleadservices.com',
      'appspot.com',
      '1e100.net',
      'ggpht.com',
      'gvt1.com',
      'gvt2.com',
      'youtube.com',
      'youtu.be',
      'ytimg.com',
      'g.co',
      'goo.gl',
    ];
    for (let i = 0; i < googleBases.length; i++) {
      const base = googleBases[i];
      if (host === base || host.endsWith('.' + base)) {
        return true;
      }
    }
    if (host === 'google' || host.endsWith('.google')) {
      return true;
    }
    const parts = host.split('.');
    const n = parts.length;
    if (n >= 2) {
      if (parts[n - 2] === 'google') {
        return true;
      }
      if (
        n >= 3 &&
        parts[n - 3] === 'google' &&
        (parts[n - 2] === 'co' ||
          parts[n - 2] === 'com' ||
          parts[n - 2] === 'net' ||
          parts[n - 2] === 'org' ||
          parts[n - 2] === 'edu' ||
          parts[n - 2] === 'ac')
      ) {
        return true;
      }
    }
    return false;
  }

  function isStandaloneSubviewUrl(url) {
    try {
      const path = (url.pathname || '').toLowerCase();
      if (url.searchParams) {
        const view = (url.searchParams.get('view') || '').toLowerCase();
        if (view === 'lg' || view === 'pt' || view === 'cm' || view === 'om') {
          return true;
        }
      }
      if (
        path.includes('/r/eventedit') ||
        path.includes('/r/settings/addcalendar') ||
        path.includes('/r/settings/export')
      ) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function isExternalGoogleWebApp(host, path) {
    const extHosts = [
      'meet.google.com',
      'docs.google.com',
      'sheets.google.com',
      'slides.google.com',
      'forms.google.com',
      'drive.google.com',
      'sites.google.com',
      'chat.google.com',
      'workspace.google.com',
      'blog.google',
      'youtube.com',
      'youtu.be',
      'g.co',
      'goo.gl',
      'calendar.app.google',
      'maps.google.com',
      'photos.google.com',
      'gemini.google.com',
      'one.google.com',
      'support.google.com',
      'policies.google.com',
      'myactivity.google.com',
      'takeout.google.com',
      'store.google.com',
      'news.google.com',
      'translate.google.com',
      'groups.google.com',
      'classroom.google.com',
      'admin.google.com',
      'cloud.google.com',
      'developers.google.com',
      'script.google.com',
      'colab.research.google.com',
      'scholar.google.com',
      'books.google.com',
    ];
    for (let i = 0; i < extHosts.length; i++) {
      if (host === extHosts[i] || host.endsWith('.' + extHosts[i])) {
        return true;
      }
    }
    if (typeof APP_KIND !== 'undefined') {
      if (APP_KIND === 'mail' && (host === 'calendar.google.com' || host.startsWith('calendar.google.'))) {
        return true;
      }
      if (APP_KIND === 'calendar' && (host === 'mail.google.com' || host.startsWith('mail.google.'))) {
        return true;
      }
    }
    return false;
  }

  function isExternalBrowserUrl(url) {
    if (!url) return false;
    const proto = (url.protocol || '').toLowerCase();
    if (proto !== 'http:' && proto !== 'https:') return false;
    const host = (url.hostname || '').toLowerCase();
    const path = url.pathname || '';
    if (path === '/url' && isGoogleHost(host)) {
      try {
        const target = url.searchParams.get('q') || url.searchParams.get('url');
        if (target) {
          const targetUrl = new URL(target, window.location.href);
          if (targetUrl.href !== url.href) {
            return isExternalBrowserUrl(targetUrl);
          }
        }
      } catch (_) {}
    }
    if (host === 'accounts.google.com' || host.startsWith('accounts.google.') || host === 'myaccount.google.com') {
      return false;
    }
    if (!isGoogleHost(host)) {
      return true;
    }
    return isExternalGoogleWebApp(host, path);
  }

  function toHex(str) {
    try {
      const bytes = new TextEncoder().encode(str);
      let hex = '';
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return hex;
    } catch (_) {
      return '';
    }
  }

  function openExternalUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    const hex = toHex(rawUrl);
    if (!hex) return;
    if (typeof window.__desktop_enqueue_cmd === 'function') {
      window.__desktop_enqueue_cmd('open_external:' + hex, 120);
    } else {
      const prev = document.title;
      document.title = '__desktop_cmd__:open_external:' + hex;
      setTimeout(() => {
        if (document.title.startsWith('__desktop_cmd__:')) {
          document.title = prev;
        }
      }, 120);
    }
  }

  function isInternalUrl(url) {
    if (!url) return false;
    const proto = (url.protocol || '').toLowerCase();
    if (proto === 'blob:' || proto === 'data:' || proto === 'about:' || proto === 'javascript:') {
      return true;
    }
    const host = (url.hostname || '').toLowerCase();
    const path = url.pathname || '';
    if (path === '/url') {
      try {
        const target = url.searchParams.get('q') || url.searchParams.get('url');
        if (target) {
          const targetUrl = new URL(target, window.location.href);
          return isInternalUrl(targetUrl);
        }
      } catch (_) {}
    }
    if (host === 'accounts.google.com' || host.startsWith('accounts.google.') || host === 'myaccount.google.com') {
      return true;
    }
    if (typeof PRIMARY_HOST !== 'undefined' && PRIMARY_HOST) {
      return host === PRIMARY_HOST;
    }
    return isGoogleHost(host);
  }

  // Keyboard reload shortcut: F5 or Ctrl+R / Cmd+R, and Back shortcut: Alt+ArrowLeft
  window.addEventListener('keydown', function(e) {
    if (e.key === 'F5' || ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R'))) {
      window.location.reload();
    } else if (e.altKey && e.key === 'ArrowLeft') {
      if (window.history.length > 1) {
        e.preventDefault();
        window.history.back();
      }
    }
  }, true);

  function navigateInApp(targetUrl) {
    if (typeof window.__DESKTOP_NAVIGATE__ === 'function') {
      window.__DESKTOP_NAVIGATE__(targetUrl);
    } else {
      window.location.href = targetUrl;
    }
  }

  // Intercept clicks on links
  document.addEventListener('click', function(event) {
    let target = event.target;
    while (target && target.tagName !== 'A') {
      target = target.parentElement;
    }
    if (!target || !target.href) return;

    const href = target.href;

    // In-app mailto: links route directly to compose
    if (href.startsWith('mailto:')) {
      if (typeof APP_KIND !== 'undefined' && APP_KIND === 'mail') {
        event.preventDefault();
        event.stopPropagation();
        const raw = href.slice(7);
        const qIdx = raw.indexOf('?');
        const toPart = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
        const queryPart = qIdx >= 0 ? raw.slice(qIdx + 1) : '';
        const params = new URLSearchParams({ view: 'cm', fs: '1', tf: '1' });
        let toVal = '';
        try {
          toVal = decodeURIComponent(toPart);
        } catch (_) {
          toVal = toPart;
        }
        if (toVal) params.set('to', toVal);
        if (queryPart) {
          const parsedQuery = new URLSearchParams(queryPart);
          for (const [k, v] of parsedQuery.entries()) {
            const lk = k.toLowerCase();
            if (lk === 'subject') params.set('su', v);
            else if (lk === 'body' || lk === 'cc' || lk === 'bcc') params.set(lk, v);
            else if (lk === 'to') params.set('to', toVal ? toVal + ', ' + v : v);
          }
        }
        navigateInApp('https://mail.google.com/mail/?' + params.toString());
        return;
      }
    }

    // In-app webcal: and webcals: links route to add calendar subscription
    if (href.startsWith('webcal:') || href.startsWith('webcals:')) {
      if (typeof APP_KIND !== 'undefined' && APP_KIND === 'calendar') {
        event.preventDefault();
        event.stopPropagation();
        let httpUrl = href;
        if (href.startsWith('webcal://')) {
          httpUrl = 'http://' + href.slice(9);
        } else if (href.startsWith('webcal:')) {
          httpUrl = 'http://' + href.slice(7);
        } else if (href.startsWith('webcals://')) {
          httpUrl = 'https://' + href.slice(10);
        } else if (href.startsWith('webcals:')) {
          httpUrl = 'https://' + href.slice(8);
        }
        const webcalUrl = 'https://calendar.google.com/calendar/u/0/r/settings/addcalendar?cid=' + encodeURIComponent(httpUrl);
        navigateInApp(webcalUrl);
        return;
      }
    }

    // In-app .ics links route to calendar subscription
    if (typeof APP_KIND !== 'undefined' && APP_KIND === 'calendar') {
      try {
        const parsedLink = new URL(href, window.location.href);
        if (parsedLink.pathname && parsedLink.pathname.toLowerCase().endsWith('.ics')) {
          event.preventDefault();
          event.stopPropagation();
          const calUrl = 'https://calendar.google.com/calendar/u/0/r/settings/addcalendar?cid=' + encodeURIComponent(href);
          navigateInApp(calUrl);
          return;
        }
      } catch (_) {}
    }

    try {
      const url = new URL(href, window.location.href);
      if (isExternalBrowserUrl(url)) {
        event.preventDefault();
        event.stopPropagation();
        openExternalUrl(url.href);
        return;
      }
      if (isInternalUrl(url) && !isStandaloneSubviewUrl(url)) {
        // If an internal link requested a new window/tab, redirect in current window so it doesn't get blocked
        if (target.target === '_blank' || target.getAttribute('target') === '_blank') {
          target.target = '_self';
        }
      }
    } catch (_) {}
  }, true);

  // Also intercept programmatic window.open() calls to external URLs (e.g. target=_blank JS handlers)
  try {
    const origWindowOpen = window.open;
    if (typeof origWindowOpen === 'function') {
      window.open = function(urlArg) {
        if (typeof urlArg === 'string' && urlArg.trim()) {
          try {
            const parsed = new URL(urlArg, window.location.href);
            if (isExternalBrowserUrl(parsed)) {
              openExternalUrl(parsed.href);
              return null;
            }
          } catch (_) {}
        }
        return origWindowOpen.apply(this, arguments);
      };
    }
  } catch (_) {}
})();
