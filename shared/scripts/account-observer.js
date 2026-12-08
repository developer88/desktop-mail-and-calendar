/**
 * account-observer.js
 * Detects the signed-in Google account's email, display name, and avatar URL
 * from the Mail / Calendar DOM and reports changes to the Rust host via document.title.
 */
(function initAccountObserver() {
  try {
    if (window.self !== window.top || window.parent !== window || window.frameElement) return;
  } catch (_) {
    return;
  }

  let lastSignature = '';

  function toHex(str) {
    const bytes = new TextEncoder().encode(str);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  function cleanText(str) {
    return String(str || '')
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function extractNameFromAria(aria, email) {
    const normalized = cleanText(aria);
    const emailIdx = normalized.indexOf(email);
    if (emailIdx <= 0) {
      return '';
    }
    let beforeEmail = normalized.slice(0, emailIdx);
    beforeEmail = beforeEmail
      .replace(/^(Google Account|Google-Konto|Compte Google|Cuenta de Google|Account Google)\s*:\s*/i, '')
      .replace(/,?\s*Google\s+(membership|One|Workspace)\b.*/i, '')
      .replace(/[(\[\s,\-|]+$/g, '')
      .replace(/^[(\[\s,\-|]+/g, '')
      .trim();
    return beforeEmail;
  }

  function upgradeAvatarUrl(url) {
    if (!url || typeof url !== 'string') return url;
    if (!url.includes('googleusercontent.com') && !url.includes('ggpht.com')) return url;
    if (/=s\d+(?:-[^/?#]*)?(?:[?#].*)?$/.test(url)) {
      return url.replace(/=s\d+([^/?#]*)/, '=s128$1');
    }
    if (/\/s\d+(-c)?\//.test(url)) {
      return url.replace(/\/s\d+(-c)?\//, '/s128$1/');
    }
    return url;
  }

  function extractProfile() {
    let email = '';
    let name = '';
    let avatarUrl = '';

    try {
      // 1. Look for Google Account switcher button strictly in header / banner / SignOutOptions
      const candidates = document.querySelectorAll(
        'a[aria-label*="Google Account"], a[aria-label*="Google-Konto"], a[href*="SignOutOptions"], [data-ogsr-up] a, header a[aria-label*="@"], [role="banner"] a[aria-label*="@"]'
      );
      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        const aria = cleanText(el.getAttribute('aria-label') || el.getAttribute('title') || '');
        if (aria) {
          const emailMatch = aria.match(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/);
          if (emailMatch) {
            email = emailMatch[1];
            const extracted = extractNameFromAria(aria, email);
            if (extracted) {
              name = extracted;
            }
          }
        }
        const img = el.querySelector('img');
        if (img && img.src && (img.src.includes('googleusercontent.com') || img.src.includes('ggpht.com'))) {
          avatarUrl = img.src;
        }
        if (email && avatarUrl) break;
      }

      // 2. Fallback avatar search in header/banner
      if (!avatarUrl) {
        const imgs = document.querySelectorAll('header img, [role="banner"] img, img.gb_q, img.gb_Q, img.gb_n');
        for (let i = 0; i < imgs.length; i++) {
          const src = imgs[i].src || '';
          if (src.includes('googleusercontent.com') || src.includes('ggpht.com')) {
            avatarUrl = src;
            break;
          }
        }
      }

      // 3. Fallback email from document.title (e.g. "Inbox (3) - user@gmail.com - Gmail")
      if (!email && document.title && !document.title.startsWith('__desktop_cmd__:')) {
        const titleMatch = document.title.match(/([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/);
        if (titleMatch) {
          email = titleMatch[1];
        }
      }
    } catch (_) {}

    const upgradedAvatar = avatarUrl ? upgradeAvatarUrl(avatarUrl) : null;
    return { email: email || null, name: name || null, avatar_url: upgradedAvatar };
  }

  function reportIfChanged() {
    const profile = extractProfile();
    if (!profile.email && !profile.name && !profile.avatar_url) return;
    const sig = JSON.stringify(profile);
    if (sig === lastSignature) return;
    lastSignature = sig;

    try {
      const hex = toHex(sig);
      if (typeof window !== 'undefined' && typeof window.__desktop_enqueue_cmd === 'function') {
        window.__desktop_enqueue_cmd('profile:' + hex, 40);
      } else {
        const prevTitle = document.title.startsWith('__desktop_cmd__:') ? '' : document.title;
        document.title = '__desktop_cmd__:profile:' + hex;
        setTimeout(() => {
          if (prevTitle && document.title.startsWith('__desktop_cmd__:')) {
            document.title = prevTitle;
          }
        }, 40);
      }
    } catch (_) {}
  }

  let debounceTimer = null;
  function scheduleReport() {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
    }
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      reportIfChanged();
    }, 300);
  }

  let headerObserver = null;
  let observedTarget = null;
  let titleObserver = null;

  function attachObservers() {
    try {
      const headerEl = document.querySelector('header, [role="banner"]');
      const nextTarget = headerEl || document.body;

      if (nextTarget && nextTarget !== observedTarget) {
        if (headerObserver) {
          headerObserver.disconnect();
        }
        observedTarget = nextTarget;
        headerObserver = new MutationObserver(() => {
          // If we were temporarily observing document.body until header/banner appeared, narrow down now
          if (observedTarget === document.body) {
            const appeared = document.querySelector('header, [role="banner"]');
            if (appeared) {
              attachObservers();
            }
          }
          scheduleReport();
        });
        headerObserver.observe(nextTarget, headerEl
          ? { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label', 'title', 'src', 'href'] }
          : { childList: true, subtree: true });
      }

      const titleEl = document.querySelector('title');
      if (titleEl && !titleObserver) {
        titleObserver = new MutationObserver(() => {
          if (!document.title.startsWith('__desktop_cmd__:')) {
            scheduleReport();
          }
        });
        titleObserver.observe(titleEl, { childList: true, characterData: true, subtree: true });
      }
    } catch (_) {}
  }

  function init() {
    attachObservers();
    setTimeout(reportIfChanged, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.addEventListener('focus', scheduleReport);
  document.addEventListener('visibilitychange', scheduleReport);
})();
