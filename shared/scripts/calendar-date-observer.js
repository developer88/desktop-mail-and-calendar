/**
 * Automatically calculates the current day of the month (1-31)
 * and reports it to Rust so native Win32 GDI+ renders today's real date
 * onto the Desktop Calendar window icon.
 */
(function initCalendarDateObserver() {
  try {
    if (window.top !== window.self) return;
  } catch (_) {
    return;
  }

  let lastReportedDay = -1;

  function updateCalendarDate() {
    const currentDay = new Date().getDate();
    if (currentDay === lastReportedDay) return;
    lastReportedDay = currentDay;

    try {
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('update_calendar_date_icon', {
          day: currentDay
        }).catch(() => {});
      }
    } catch (_) {}
  }

  updateCalendarDate();

  // Check periodically (every 60s) for date change across midnight
  setInterval(updateCalendarDate, 60000);

  // Sync Calendar's top header / page background color with the 32px shell titlebar
  let lastThemeKey = '';
  let hasLoadedOnce = false;
  let reportedLoading = false;

  function isCalendarLoaded() {
    return Boolean(
      document.body &&
      document.querySelector('header, [role="banner"]') &&
      document.querySelector('[role="main"], [data-view-heading], .t8M5bd')
    );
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
      let hex = '';
      for (let i = 0; i < str.length; i++) {
        hex += str.charCodeAt(i).toString(16).padStart(2, '0');
      }
      return hex;
    }
  }

  function notifyCalendarLoading() {
    if (reportedLoading || hasLoadedOnce) return;
    reportedLoading = true;
    try {
      if (typeof window.__desktop_enqueue_cmd === 'function') {
        window.__desktop_enqueue_cmd('theme_loading:1', 40);
      }
    } catch (_) {}
  }

  function parseOpaqueColor(cssVal) {
    if (!cssVal || cssVal === 'transparent' || cssVal === 'none') return null;
    const m = cssVal.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
    if (alpha <= 0.05) return null;
    const r = parseInt(m[1], 10);
    const g = parseInt(m[2], 10);
    const b = parseInt(m[3], 10);
    return {
      css: `rgb(${r}, ${g}, ${b})`,
      lum: (r * 299 + g * 587 + b * 114) / 1000
    };
  }

  function detectCalendarIsDark() {
    if (
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ||
      (document.documentElement && document.documentElement.getAttribute('data-theme') === 'dark') ||
      (document.body && (document.body.classList.contains('dark-mode') || document.body.classList.contains('dark-theme')))
    ) {
      return true;
    }
    try {
      const headerIcons = document.querySelectorAll('header svg, [role="banner"] svg');
      for (let i = 0; i < headerIcons.length; i++) {
        const style = window.getComputedStyle(headerIcons[i]);
        const fill = style.fill || '';
        const color = style.color || '';
        const val = (fill && fill !== 'none' && !fill.startsWith('rgba(0, 0, 0, 0)')) ? fill : color;
        const parsed = parseOpaqueColor(val);
        if (parsed) {
          return parsed.lum > 130;
        }
      }
    } catch (_) {}
    return false;
  }

  function syncCalendarTitlebarTheme() {
    if (!isCalendarLoaded()) {
      notifyCalendarLoading();
      return;
    }
    hasLoadedOnce = true;

    const isDark = detectCalendarIsDark();
    const bgColor = isDark ? '#131314' : '#f8fafd';
    const key = `${isDark}|${bgColor}`;
    if (key === lastThemeKey) return;
    lastThemeKey = key;

    try {
      if (typeof window.__desktop_enqueue_cmd === 'function') {
        window.__desktop_enqueue_cmd('theme:' + toHex(JSON.stringify({ is_dark: isDark, bg_color: bgColor })), 60);
      }
    } catch (_) {}

    try {
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('sync_shell_theme', { isDark, bgColor }).catch(() => {});
      }
    } catch (_) {}
  }

  syncCalendarTitlebarTheme();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncCalendarTitlebarTheme);
  }
  window.addEventListener('load', syncCalendarTitlebarTheme);
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncCalendarTitlebarTheme);
  }
  if (typeof MutationObserver !== 'undefined') {
    const themeTarget = document.documentElement || document.body;
    if (themeTarget) {
      let themeDebounce = null;
      const observer = new MutationObserver(() => {
        if (themeDebounce) clearTimeout(themeDebounce);
        themeDebounce = setTimeout(syncCalendarTitlebarTheme, 40);
        if (hasLoadedOnce) {
          try {
            observer.disconnect();
            observer.observe(themeTarget, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
            if (document.body && document.body !== themeTarget) {
              observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
            }
          } catch (_) {}
        }
      });
      observer.observe(themeTarget, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'data-theme']
      });
    }
  }
})();
