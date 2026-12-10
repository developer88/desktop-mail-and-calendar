/**
 * Observes Gmail's loading/loaded state and top background (solid, gradient, or theme image)
 * and syncs loading state + true top edge color to the independent 32px Shell WebView titlebar.
 * Strictly read-only: zero DOM mutation, zero innerHTML, zero auth-flow execution.
 */
(function initMailThemeObserver() {
  try {
    if (window.top !== window.self) return;
  } catch (_) {
    return;
  }

  let lastThemeKey = '';
  let hasLoadedOnce = false;
  let reportedLoading = false;
  let syncGeneration = 0;

  function toHex(str) {
    try {
      const bytes = new TextEncoder().encode(str);
      let hex = '';
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return hex;
    } catch (_) {
      let hex = '';
      for (let i = 0; i < str.length; i++) {
        hex += str.charCodeAt(i).toString(16).padStart(2, '0');
      }
      return hex;
    }
  }

  function parseColorRgba(cssVal) {
    if (!cssVal || cssVal === 'transparent' || cssVal === 'none') return null;
    const s = String(cssVal).trim();

    const rgbMatch = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)/i);
    if (rgbMatch) {
      let alpha = 1;
      if (rgbMatch[4] !== undefined) {
        alpha = rgbMatch[4].endsWith('%')
          ? parseFloat(rgbMatch[4]) / 100
          : parseFloat(rgbMatch[4]);
      }
      if (isNaN(alpha) || alpha <= 0.05) return null;
      const r = Math.min(255, Math.max(0, parseInt(rgbMatch[1], 10)));
      const g = Math.min(255, Math.max(0, parseInt(rgbMatch[2], 10)));
      const b = Math.min(255, Math.max(0, parseInt(rgbMatch[3], 10)));
      return {
        r,
        g,
        b,
        a: Math.min(1, alpha),
        css: `rgb(${r}, ${g}, ${b})`,
        lum: (r * 299 + g * 587 + b * 114) / 1000
      };
    }

    const hexMatch = s.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
    if (hexMatch) {
      const hex = hexMatch[1];
      let r, g, b, a = 255;
      if (hex.length === 3 || hex.length === 4) {
        r = parseInt(hex[0] + hex[0], 16);
        g = parseInt(hex[1] + hex[1], 16);
        b = parseInt(hex[2] + hex[2], 16);
        if (hex.length === 4) a = parseInt(hex[3] + hex[3], 16);
      } else {
        r = parseInt(hex.slice(0, 2), 16);
        g = parseInt(hex.slice(2, 4), 16);
        b = parseInt(hex.slice(4, 6), 16);
        if (hex.length === 8) a = parseInt(hex.slice(6, 8), 16);
      }
      const alpha = a / 255;
      if (alpha <= 0.05) return null;
      return {
        r,
        g,
        b,
        a: alpha,
        css: `rgb(${r}, ${g}, ${b})`,
        lum: (r * 299 + g * 587 + b * 114) / 1000
      };
    }

    return null;
  }

  function blendScrim(bg, scrim) {
    if (!bg) return null;
    if (!scrim || scrim.a >= 0.85) return bg;
    const a = scrim.a;
    const r = Math.round(scrim.r * a + bg.r * (1 - a));
    const g = Math.round(scrim.g * a + bg.g * (1 - a));
    const b = Math.round(scrim.b * a + bg.b * (1 - a));
    return {
      r,
      g,
      b,
      a: 1,
      css: `rgb(${r}, ${g}, ${b})`,
      lum: (r * 299 + g * 587 + b * 114) / 1000
    };
  }

  function extractGradientInfo(bgImage) {
    if (!bgImage || bgImage === 'none' || !bgImage.includes('gradient(')) return { opaque: null, scrim: null };
    const matches = bgImage.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}/gi);
    if (!matches || matches.length === 0) return { opaque: null, scrim: null };
    for (let i = 0; i < matches.length; i++) {
      const parsed = parseColorRgba(matches[i]);
      if (!parsed) continue;
      if (parsed.a >= 0.85) return { opaque: parsed, scrim: null };
      return { opaque: null, scrim: parsed };
    }
    return { opaque: null, scrim: null };
  }

  function extractUrlFromBg(bgImage) {
    if (!bgImage || bgImage === 'none') return null;
    const match = bgImage.match(/url\(\s*(['"]?)(.*?)\1\s*\)/i);
    if (!match || !match[2] || match[2].startsWith('data:image/svg')) return null;
    try {
      return new URL(match[2], window.location.href).href;
    } catch (_) {
      return match[2];
    }
  }

  function isGmailLoaded() {
    if (!document.body) return false;
    const loadingEl = document.getElementById('loading');
    if (loadingEl) {
      try {
        const loadingStyle = window.getComputedStyle(loadingEl);
        if (loadingStyle.display !== 'none' && loadingStyle.visibility !== 'hidden' && parseFloat(loadingStyle.opacity || '1') > 0.05) {
          return false;
        }
      } catch (_) {}
    }
    const hasBanner = Boolean(document.querySelector('header[role="banner"], [role="banner"], #gb'));
    const hasWorkspace = Boolean(document.querySelector('[role="main"], a[href*="#inbox"], .ain, .nH'));
    return hasBanner && hasWorkspace;
  }

  function notifyLoadingState() {
    if (reportedLoading || hasLoadedOnce) return;
    reportedLoading = true;
    try {
      if (typeof window.__desktop_enqueue_cmd === 'function') {
        window.__desktop_enqueue_cmd('theme_loading:1', 40);
      }
    } catch (_) {}
  }

  function detectHeaderIconIsDark() {
    try {
      const headerIcons = document.querySelectorAll('header svg, [role="banner"] svg, .gb_d svg');
      for (let i = 0; i < headerIcons.length; i++) {
        const style = window.getComputedStyle(headerIcons[i]);
        const fill = style.fill || '';
        const color = style.color || '';
        const val = (fill && fill !== 'none' && !fill.startsWith('rgba(0, 0, 0, 0)')) ? fill : color;
        const parsed = parseColorRgba(val);
        if (parsed) {
          return parsed.lum > 130;
        }
      }
    } catch (_) {}

    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return true;
    }
    return false;
  }

  function sampleImageTopColor(url, callback) {
    try {
      const ImgCtor = typeof Image !== 'undefined' ? Image : (typeof window !== 'undefined' ? window.Image : null);
      if (!ImgCtor) {
        callback(null);
        return;
      }
      const img = new ImgCtor();
      img.crossOrigin = 'anonymous';
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        callback(val);
      };

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const w = Math.max(1, Math.min(64, img.naturalWidth || 64));
          const h = Math.max(1, Math.min(8, img.naturalHeight || 8));
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(null);
            return;
          }
          ctx.drawImage(
            img,
            0,
            0,
            img.naturalWidth || w,
            Math.min(img.naturalHeight || h, Math.max(h, Math.round((img.naturalHeight || 64) * 0.15))),
            0,
            0,
            w,
            h
          );
          const data = ctx.getImageData(0, 0, w, h).data;
          let rSum = 0, gSum = 0, bSum = 0, count = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] > 16) {
              rSum += data[i];
              gSum += data[i + 1];
              bSum += data[i + 2];
              count++;
            }
          }
          if (count === 0) {
            finish(null);
            return;
          }
          const r = Math.round(rSum / count);
          const g = Math.round(gSum / count);
          const b = Math.round(bSum / count);
          finish({
            r,
            g,
            b,
            a: 1,
            css: `rgb(${r}, ${g}, ${b})`,
            lum: (r * 299 + g * 587 + b * 114) / 1000
          });
        } catch (_) {
          finish(null);
        }
      };

      img.onerror = () => finish(null);
      img.src = url;
    } catch (_) {
      callback(null);
    }
  }

  function dispatchThemeToHost(isDark, bgColor, bgImageUrl) {
    const key = `${isDark}|${bgColor || ''}|${bgImageUrl || ''}`;
    if (key === lastThemeKey) return;
    lastThemeKey = key;

    try {
      const payload = { is_dark: Boolean(isDark) };
      if (bgColor) payload.bg_color = bgColor;
      if (bgImageUrl) payload.bg_image_url = bgImageUrl;
      if (typeof window.__desktop_enqueue_cmd === 'function') {
        window.__desktop_enqueue_cmd('theme:' + toHex(JSON.stringify(payload)), 60);
      }
    } catch (_) {}

    if (bgColor) {
      try {
        if (window.__TAURI__ && window.__TAURI__.core) {
          window.__TAURI__.core.invoke('sync_shell_theme', { isDark: Boolean(isDark), bgColor }).catch(() => {});
        }
      } catch (_) {}
    }
  }

  function emitTheme(resolved) {
    if (!resolved) return;
    const isDark = resolved.lum < 128;
    dispatchThemeToHost(isDark, resolved.css, null);
  }

  function fallbackResolvedTheme(solidCandidate, scrim) {
    if (solidCandidate) return blendScrim(solidCandidate, scrim);
    const isDark = detectHeaderIconIsDark();
    return isDark
      ? { r: 31, g: 31, b: 31, a: 1, css: '#1f1f1f', lum: 31 }
      : { r: 246, g: 248, b: 252, a: 1, css: '#f6f8fc', lum: 247 };
  }

  function collectTopCandidates() {
    const list = [];
    const seen = new Set();
    const pushEl = (el) => {
      if (el && !seen.has(el)) {
        seen.add(el);
        list.push(el);
      }
    };

    if (typeof document.elementsFromPoint === 'function') {
      const w = window.innerWidth || 1000;
      const xs = [Math.floor(w * 0.5), Math.floor(w * 0.2), Math.floor(w * 0.8)];
      for (let i = 0; i < xs.length; i++) {
        try {
          const hit = document.elementsFromPoint(xs[i], 4);
          for (let j = 0; j < hit.length; j++) {
            pushEl(hit[j]);
          }
        } catch (_) {}
      }
    }

    pushEl(document.querySelector('header[role="banner"]'));
    pushEl(document.querySelector('[role="banner"]'));
    pushEl(document.querySelector('#gb'));
    pushEl(document.querySelector('.wl'));
    pushEl(document.querySelector('#canvas'));
    pushEl(document.body);
    pushEl(document.documentElement);
    return list;
  }

  function syncMailTitlebarTheme() {
    if (!isGmailLoaded()) {
      notifyLoadingState();
      return;
    }
    hasLoadedOnce = true;

    const gen = ++syncGeneration;
    const candidates = collectTopCandidates();

    let bgImageUrl = null;
    let gradientColor = null;
    let solidColor = null;
    let scrim = null;

    for (let i = 0; i < candidates.length; i++) {
      const el = candidates[i];
      if (!el) continue;
      if (el.tagName === 'IMG' && el.src && !bgImageUrl) {
        try {
          bgImageUrl = new URL(el.src, window.location.href).href;
        } catch (_) {
          bgImageUrl = el.src;
        }
        continue;
      }
      let style;
      try {
        style = window.getComputedStyle(el);
      } catch (_) {
        continue;
      }
      if (!bgImageUrl) {
        const url = extractUrlFromBg(style.backgroundImage);
        if (url) bgImageUrl = url;
      }
      if (!gradientColor) {
        const grad = extractGradientInfo(style.backgroundImage);
        if (grad.opaque) gradientColor = grad.opaque;
        else if (grad.scrim && !scrim) scrim = grad.scrim;
      }
      if (!solidColor) {
        const parsed = parseColorRgba(style.backgroundColor);
        if (parsed) {
          if (parsed.a >= 0.85) solidColor = parsed;
          else if (!scrim) scrim = parsed;
        }
      }
    }

    if (bgImageUrl) {
      sampleImageTopColor(bgImageUrl, (sampled) => {
        if (gen !== syncGeneration) return;
        if (sampled) {
          emitTheme(blendScrim(sampled, scrim));
        } else if (gradientColor) {
          emitTheme(blendScrim(gradientColor, scrim));
        } else {
          dispatchThemeToHost(detectHeaderIconIsDark(), null, bgImageUrl);
        }
      });
      return;
    }

    emitTheme(blendScrim(gradientColor, scrim) || fallbackResolvedTheme(solidColor, scrim));
  }

  window.__desktop_sync_theme = function(force) {
    if (force) lastThemeKey = '';
    syncMailTitlebarTheme();
  };

  syncMailTitlebarTheme();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncMailTitlebarTheme);
  }
  window.addEventListener('load', syncMailTitlebarTheme);

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncMailTitlebarTheme);
  }

  if (typeof MutationObserver !== 'undefined') {
    let themeDebounce = null;
    const scheduleSync = () => {
      if (themeDebounce) clearTimeout(themeDebounce);
      themeDebounce = setTimeout(syncMailTitlebarTheme, 150);
    };

    const rootTarget = document.documentElement || document.body;
    if (rootTarget) {
      const observer = new MutationObserver(() => {
        scheduleSync();
        if (hasLoadedOnce) {
          try {
            observer.disconnect();
            observer.observe(rootTarget, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
            if (document.body && document.body !== rootTarget) {
              observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
            }
          } catch (_) {}
        }
      });
      observer.observe(rootTarget, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'data-theme']
      });
    }
  }
})();
