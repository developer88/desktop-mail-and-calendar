/**
 * Injects a modern Windows 11 frameless titlebar overlay.
 * Uses strict DOM methods (no innerHTML) to comply with Trusted Types CSP.
 */
(function initTitlebarOverlay() {
  try {
    if (window.self !== window.top || window.parent !== window || window.frameElement) return;
  } catch (_) {
    return;
  }
  const curHost = (window.location.hostname || '').toLowerCase();
  const curSearch = (window.location.search || '').toLowerCase();
  const curPath = (window.location.pathname || '').toLowerCase();
  if (curSearch.includes('companion') || curSearch.includes('embed') || curPath.includes('/embed') || curPath.includes('/htmlembed')) {
    return;
  }
  if (!window.__DESKTOP_SHELL_ONLY__ && !window.__DESKTOP_DIALOG_MODE__ && typeof PRIMARY_HOST !== 'undefined' && curHost && curHost !== PRIMARY_HOST && !curHost.includes('accounts.google.') && curHost !== 'accounts.google.com') {
    return;
  }

  const svgNS = 'http://www.w3.org/2000/svg';
  const isCalendar = (typeof APP_KIND !== 'undefined')
    ? (APP_KIND === 'calendar')
    : (curHost.includes('calendar.google.com') || window.location.href.includes('calendar'));

  // Prevent root window/body from scrolling vertically or horizontally.
  // Google Calendar and Mail have internal scroll containers;
  // the main application window must never scroll up under the custom titlebar.
  function preventRootScroll() {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0);
    }
    if (document.documentElement && (document.documentElement.scrollTop !== 0 || document.documentElement.scrollLeft !== 0)) {
      document.documentElement.scrollTop = 0;
      document.documentElement.scrollLeft = 0;
    }
    if (document.body && (document.body.scrollTop !== 0 || document.body.scrollLeft !== 0)) {
      document.body.scrollTop = 0;
      document.body.scrollLeft = 0;
    }
  }

  window.addEventListener('scroll', preventRootScroll, { passive: true });

  // Tag calendar root so CSS can cleanly position wrapper shell elements
  function ensureAppRootClasses() {
    if (isCalendar) {
      if (document.documentElement && !document.documentElement.classList.contains('desktop-calendar-app')) {
        document.documentElement.classList.add('desktop-calendar-app');
      }
      if (document.body && !document.body.classList.contains('desktop-calendar-app')) {
        document.body.classList.add('desktop-calendar-app');
      }
    }
  }

  // Dynamic adaptive theme update for Calendar and Gmail titlebars
  function updateAdaptiveTheme() {
    ensureAppRootClasses();
    const titlebar = document.getElementById('desktop-custom-titlebar');
    if (!titlebar) return;

    if (isCalendar) {
      titlebar.classList.add('calendar-titlebar');
      titlebar.classList.remove('mail-titlebar');
      const isDark = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
        || (document.documentElement && document.documentElement.getAttribute('data-theme') === 'dark')
        || (document.body && (document.body.classList.contains('dark-mode') || document.body.classList.contains('dark-theme')));
      titlebar.classList.toggle('dark-mode', isDark);
    } else {
      titlebar.classList.add('mail-titlebar');
      titlebar.classList.remove('calendar-titlebar');

      // Dynamic adaptive brightness & theme detection for Gmail
      let isDarkTheme = false;

      // 1. Check system prefers-color-scheme
      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        isDarkTheme = true;
      }

      // 2. Sample Google's own header icons (e.g. settings gear, support, menu)
      const headerIcons = document.querySelectorAll('header svg, [role="banner"] svg, .gb_d svg');
      for (let i = 0; i < headerIcons.length; i++) {
        const svg = headerIcons[i];
        const style = window.getComputedStyle(svg);
        const fill = style.fill || '';
        const color = style.color || '';
        const val = (fill && fill !== 'none' && !fill.startsWith('rgba(0, 0, 0, 0)')) ? fill : color;
        const rgb = val.match(/\d+/g);
        if (rgb && rgb.length >= 3) {
          const r = parseInt(rgb[0], 10);
          const g = parseInt(rgb[1], 10);
          const b = parseInt(rgb[2], 10);
          const lum = (r * 299 + g * 587 + b * 114) / 1000;
          if (lum > 130) {
            isDarkTheme = true;
            break;
          }
        }
      }

      // 3. Check for custom wallpaper / background image on root containers
      if (!isDarkTheme) {
        const bgTargets = [document.body, document.querySelector('#canvas'), document.querySelector('.wl')];
        for (let i = 0; i < bgTargets.length; i++) {
          const el = bgTargets[i];
          if (el) {
            const bg = window.getComputedStyle(el).backgroundImage;
            if (bg && bg !== 'none' && bg.includes('url')) {
              isDarkTheme = true;
              break;
            }
          }
        }
      }

      titlebar.classList.toggle('mail-light-mode', !isDarkTheme);
      titlebar.classList.toggle('dark-mode', isDarkTheme);
    }
  }

  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', updateAdaptiveTheme);
  }

  window.__desktop_shell_set_theme = function(isDark, bgColor) {
    const titlebar = document.getElementById('desktop-custom-titlebar');
    if (bgColor && typeof bgColor === 'string') {
      if (document.documentElement) {
        document.documentElement.style.setProperty('background', bgColor, 'important');
      }
      if (document.body) {
        document.body.style.setProperty('background', bgColor, 'important');
      }
      if (titlebar) {
        titlebar.style.setProperty('background', bgColor, 'important');
      }
    }
    if (!titlebar) return;
    if (isCalendar) {
      titlebar.classList.toggle('dark-mode', Boolean(isDark));
    } else {
      titlebar.classList.toggle('mail-light-mode', !isDark);
      titlebar.classList.toggle('dark-mode', Boolean(isDark));
    }
  };

  // Fast, CSP-proof native action trigger via Tauri invoke or document.title interceptor
  let lastNonCmdTitle = document.title || (isCalendar ? 'Desktop Calendar' : 'Desktop Mail');
  function triggerAction(action) {
    if ((window.__DESKTOP_SHELL_ONLY__ || window.__DESKTOP_DIALOG_MODE__) && window.__TAURI__ && window.__TAURI__.core) {
      const cmdMap = {
        drag: 'drag_window',
        minimize: 'minimize_window',
        maximize: 'maximize_window',
        close: 'close_window',
        first_run_completed: 'mark_first_run_completed',
        'open:defaultapps': 'open_default_apps',
        'register:protocols': 'register_app_protocols',
        'autostart:on': 'set_autostart_on',
        'autostart:off': 'set_autostart_off'
      };
      const cmd = cmdMap[action];
      if (cmd) {
        window.__TAURI__.core.invoke(cmd).catch(() => {});
        return;
      }
    }
    if (typeof window !== 'undefined' && typeof window.__desktop_enqueue_cmd === 'function') {
      window.__desktop_enqueue_cmd(action, 40);
      return;
    }
    if (!document.title.startsWith('__desktop_cmd__:')) {
      lastNonCmdTitle = document.title;
    }
    document.title = '__desktop_cmd__:' + action;
    setTimeout(() => {
      if (document.title.startsWith('__desktop_cmd__:')) {
        document.title = lastNonCmdTitle;
      }
    }, 40);
  }

  // Zoom management
  let currentZoom = 1.0;
  try {
    const saved = localStorage.getItem('desktop_zoom_level');
    if (saved) {
      const parsed = parseFloat(saved);
      if (!isNaN(parsed) && parsed >= 0.5 && parsed <= 2.5) {
        currentZoom = parsed;
      }
    }
  } catch (_) {}

  function applyZoom(val) {
    currentZoom = Math.min(Math.max(parseFloat(val.toFixed(2)), 0.5), 2.5);
    try {
      localStorage.setItem('desktop_zoom_level', currentZoom.toString());
    } catch (_) {}

    if (document.body) {
      document.body.style.zoom = currentZoom;
    }
  }

  // Restore zoom on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (currentZoom !== 1.0) applyZoom(currentZoom);
    });
  } else {
    if (currentZoom !== 1.0) applyZoom(currentZoom);
  }

  function createSvgIcon(type) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '16');
    svg.setAttribute('height', '16');
    svg.setAttribute('shape-rendering', 'geometricPrecision');
    svg.style.pointerEvents = 'none';

    if (type === 'menu') {
      // 3 clean horizontal lines matching Gemini Desktop app
      [3.5, 8, 12.5].forEach((y) => {
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', '2');
        line.setAttribute('y1', y.toString());
        line.setAttribute('x2', '14');
        line.setAttribute('y2', y.toString());
        line.setAttribute('stroke', 'currentColor');
        line.setAttribute('stroke-width', '1.5');
        line.setAttribute('stroke-linecap', 'round');
        svg.appendChild(line);
      });
    } else if (type === 'min') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 2,8 L 14,8');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.4');
      svg.appendChild(path);
    } else if (type === 'max') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '2.5');
      rect.setAttribute('y', '2.5');
      rect.setAttribute('width', '11');
      rect.setAttribute('height', '11');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.4');
      svg.appendChild(rect);
    } else if (type === 'close') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 3,3 L 13,13 M 13,3 L 3,13');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.4');
      svg.appendChild(path);
    } else if (type === 'back') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 12.5,8 L 3.5,8 M 7.5,4 L 3.5,8 L 7.5,12');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    } else if (type === 'badge') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '2');
      rect.setAttribute('y', '3.5');
      rect.setAttribute('width', '12');
      rect.setAttribute('height', '9');
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.4');
      svg.appendChild(rect);
      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '13');
      circle.setAttribute('cy', '3.5');
      circle.setAttribute('r', '2.5');
      circle.setAttribute('fill', '#eb4034');
      svg.appendChild(circle);
    } else if (type === 'gear') {
      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '8');
      circle.setAttribute('cy', '8');
      circle.setAttribute('r', '3');
      circle.setAttribute('fill', 'none');
      circle.setAttribute('stroke', 'currentColor');
      circle.setAttribute('stroke-width', '1.4');

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M8,1 L8,3 M8,13 L8,15 M1,8 L3,8 M13,8 L15,8 M3,3 L4.5,4.5 M11.5,11.5 L13,13 M3,13 L4.5,11.5 M11.5,4.5 L13,3');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.4');
      svg.appendChild(circle);
      svg.appendChild(path);
    } else if (type === 'shield') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,1.5 L 14,4 C 14,10 8,14.5 8,14.5 C 8,14.5 2,10 2,4 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.4');
      svg.appendChild(path);
    } else if (type === 'info') {
      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '8');
      circle.setAttribute('cy', '8');
      circle.setAttribute('r', '6.5');
      circle.setAttribute('fill', 'none');
      circle.setAttribute('stroke', 'currentColor');
      circle.setAttribute('stroke-width', '1.4');

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,7 L 8,11.5 M 8,4.5 L 8.01,4.5');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(circle);
      svg.appendChild(path);
    } else if (type === 'plus') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,2.5 L 8,13.5 M 2.5,8 L 13.5,8');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    } else if (type === 'users') {
      const head = document.createElementNS(svgNS, 'circle');
      head.setAttribute('cx', '6.5');
      head.setAttribute('cy', '5.5');
      head.setAttribute('r', '2.5');
      head.setAttribute('fill', 'none');
      head.setAttribute('stroke', 'currentColor');
      head.setAttribute('stroke-width', '1.4');
      const body = document.createElementNS(svgNS, 'path');
      body.setAttribute('d', 'M 2,13.5 C 2,10.8 4,9.5 6.5,9.5 C 9,9.5 11,10.8 11,13.5');
      body.setAttribute('fill', 'none');
      body.setAttribute('stroke', 'currentColor');
      body.setAttribute('stroke-width', '1.4');
      body.setAttribute('stroke-linecap', 'round');
      const head2 = document.createElementNS(svgNS, 'circle');
      head2.setAttribute('cx', '11.5');
      head2.setAttribute('cy', '6');
      head2.setAttribute('r', '1.8');
      head2.setAttribute('fill', 'none');
      head2.setAttribute('stroke', 'currentColor');
      head2.setAttribute('stroke-width', '1.3');
      const body2 = document.createElementNS(svgNS, 'path');
      body2.setAttribute('d', 'M 11.5,9.8 C 13.2,9.8 14.5,10.9 14.5,13');
      body2.setAttribute('fill', 'none');
      body2.setAttribute('stroke', 'currentColor');
      body2.setAttribute('stroke-width', '1.3');
      body2.setAttribute('stroke-linecap', 'round');
      svg.appendChild(head);
      svg.appendChild(body);
      svg.appendChild(head2);
      svg.appendChild(body2);
    } else if (type === 'user') {
      const head = document.createElementNS(svgNS, 'circle');
      head.setAttribute('cx', '8');
      head.setAttribute('cy', '5.5');
      head.setAttribute('r', '2.5');
      head.setAttribute('fill', 'none');
      head.setAttribute('stroke', 'currentColor');
      head.setAttribute('stroke-width', '1.4');
      const body = document.createElementNS(svgNS, 'path');
      body.setAttribute('d', 'M 3.2,13.5 C 3.2,10.8 5.2,9.5 8,9.5 C 10.8,9.5 12.8,10.8 12.8,13.5');
      body.setAttribute('fill', 'none');
      body.setAttribute('stroke', 'currentColor');
      body.setAttribute('stroke-width', '1.4');
      body.setAttribute('stroke-linecap', 'round');
      svg.appendChild(head);
      svg.appendChild(body);
    } else if (type === 'bell') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,2 C 5.5,2 4.5,4 4.5,7 C 4.5,9.5 3,11 3,11 L 13,11 C 13,11 11.5,9.5 11.5,7 C 11.5,4 10.5,2 8,2 Z M 6.5,12 C 6.5,12.8 7.2,13.5 8,13.5 C 8.8,13.5 9.5,12.8 9.5,12');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      svg.appendChild(path);
    } else if (type === 'palette') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,1.5 C 4.4,1.5 1.5,4.4 1.5,8 C 1.5,11.6 4.4,14.5 8,14.5 C 8.8,14.5 9.5,13.8 9.5,13 C 9.5,12.6 9.3,12.3 9.1,12 C 8.9,11.7 8.8,11.4 8.8,11 C 8.8,10.2 9.4,9.5 10.2,9.5 L 11.5,9.5 C 13.2,9.5 14.5,8.2 14.5,6.5 C 14.5,3.7 11.6,1.5 8,1.5 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      svg.appendChild(path);
      [[4.5, 6], [7, 4.5], [10, 5], [5.5, 9.5]].forEach(([cx, cy]) => {
        const dot = document.createElementNS(svgNS, 'circle');
        dot.setAttribute('cx', cx.toString());
        dot.setAttribute('cy', cy.toString());
        dot.setAttribute('r', '0.9');
        dot.setAttribute('fill', 'currentColor');
        svg.appendChild(dot);
      });
    } else if (type === 'login') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 6,3 L 3,3 C 2.4,3 2,3.4 2,4 L 2,12 C 2,12.6 2.4,13 3,13 L 6,13 M 9,11 L 12,8 L 9,5 M 5,8 L 12,8');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    } else if (type === 'link') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 6.5,9.5 C 5,11 3.5,11 2.5,10 C 1.5,9 1.5,7.5 3,6 L 5.5,3.5 C 7,2 8.5,2 9.5,3 M 9.5,6.5 C 11,5 12.5,5 13.5,6 C 14.5,7 14.5,8.5 13,10 L 10.5,12.5 C 9,14 7.5,14 6.5,13 M 5.5,10.5 L 10.5,5.5');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    } else if (type === 'mic') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '5.5');
      rect.setAttribute('y', '2');
      rect.setAttribute('width', '5');
      rect.setAttribute('height', '8');
      rect.setAttribute('rx', '2.5');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.3');

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 3,7 C 3,9.8 5.2,12 8,12 C 10.8,12 13,9.8 13,7 M 8,12 L 8,14.5 M 5.5,14.5 L 10.5,14.5');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(rect);
      svg.appendChild(path);
    } else if (type === 'camera') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '2');
      rect.setAttribute('y', '4');
      rect.setAttribute('width', '8.5');
      rect.setAttribute('height', '8');
      rect.setAttribute('rx', '1.5');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.3');

      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 10.5,6.5 L 14,4.5 L 14,11.5 L 10.5,9.5 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');
      svg.appendChild(rect);
      svg.appendChild(path);
    } else if (type === 'location') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 8,1.5 C 5.5,1.5 3.5,3.5 3.5,6 C 3.5,9.5 8,14.5 8,14.5 C 8,14.5 12.5,9.5 12.5,6 C 12.5,3.5 10.5,1.5 8,1.5 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.3');

      const circle = document.createElementNS(svgNS, 'circle');
      circle.setAttribute('cx', '8');
      circle.setAttribute('cy', '6');
      circle.setAttribute('r', '2');
      circle.setAttribute('fill', 'currentColor');
      svg.appendChild(path);
      svg.appendChild(circle);
    } else if (type === 'keyboard') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '1.5');
      rect.setAttribute('y', '3.5');
      rect.setAttribute('width', '13');
      rect.setAttribute('height', '9');
      rect.setAttribute('rx', '1.5');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.3');

      const keysPath = document.createElementNS(svgNS, 'path');
      keysPath.setAttribute('d', 'M 4,6.5 L 5,6.5 M 7,6.5 L 9,6.5 M 11,6.5 L 12,6.5 M 4,9.5 L 12,9.5');
      keysPath.setAttribute('stroke', 'currentColor');
      keysPath.setAttribute('stroke-width', '1.4');
      keysPath.setAttribute('stroke-linecap', 'round');

      svg.appendChild(rect);
      svg.appendChild(keysPath);
    } else if (type === 'bug') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 5,6 L 3,4 M 11,6 L 13,4 M 5,10 L 3,12 M 11,10 L 13,12 M 2,8 L 4,8 M 12,8 L 14,8 M 8,4 C 6.3,4 5,5.3 5,7 L 5,10 C 5,11.7 6.3,13 8,13 C 9.7,13 11,11.7 11,10 L 11,7 C 11,5.3 9.7,4 8,4 Z');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.2');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    } else if (type === 'mail-logo') {
      svg.setAttribute('viewBox', '0 0 512 512');
      const defs = document.createElementNS(svgNS, 'defs');

      const gBack = document.createElementNS(svgNS, 'linearGradient');
      gBack.setAttribute('id', 'dtMailBack');
      gBack.setAttribute('x1', '0%');
      gBack.setAttribute('y1', '0%');
      gBack.setAttribute('x2', '0%');
      gBack.setAttribute('y2', '100%');
      [['0%', '#ea580c'], ['60%', '#c2410c'], ['100%', '#9a3412']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gBack.appendChild(s);
      });

      const gFront = document.createElementNS(svgNS, 'linearGradient');
      gFront.setAttribute('id', 'dtMailFront');
      gFront.setAttribute('x1', '0%');
      gFront.setAttribute('y1', '0%');
      gFront.setAttribute('x2', '0%');
      gFront.setAttribute('y2', '100%');
      [['0%', '#fb923c'], ['20%', '#f97316'], ['85%', '#ea580c'], ['100%', '#c2410c']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gFront.appendChild(s);
      });

      const clip = document.createElementNS(svgNS, 'clipPath');
      clip.setAttribute('id', 'dtMailClip');
      const clipRect = document.createElementNS(svgNS, 'rect');
      clipRect.setAttribute('x', '56');
      clipRect.setAttribute('y', '80');
      clipRect.setAttribute('width', '400');
      clipRect.setAttribute('height', '370');
      clipRect.setAttribute('rx', '68');
      clip.appendChild(clipRect);

      defs.appendChild(gBack);
      defs.appendChild(gFront);
      defs.appendChild(clip);
      svg.appendChild(defs);

      const back = document.createElementNS(svgNS, 'rect');
      back.setAttribute('x', '56');
      back.setAttribute('y', '80');
      back.setAttribute('width', '400');
      back.setAttribute('height', '370');
      back.setAttribute('rx', '68');
      back.setAttribute('fill', 'url(#dtMailBack)');
      back.setAttribute('stroke', '#9a3412');
      back.setAttribute('stroke-width', '2');
      svg.appendChild(back);

      const sheet = document.createElementNS(svgNS, 'rect');
      sheet.setAttribute('x', '84');
      sheet.setAttribute('y', '92');
      sheet.setAttribute('width', '344');
      sheet.setAttribute('height', '320');
      sheet.setAttribute('rx', '36');
      sheet.setAttribute('fill', '#ffffff');
      sheet.setAttribute('stroke', '#e2e8f0');
      sheet.setAttribute('stroke-width', '1.5');
      svg.appendChild(sheet);

      [[132, 136, 144, 18, 9, '#94a3b8', '0.85'],
       [132, 172, 248, 18, 9, '#cbd5e1', '0.9'],
       [132, 208, 192, 18, 9, '#e2e8f0', '0.85']].forEach(([x, y, w, h, rx, col, op]) => {
        const line = document.createElementNS(svgNS, 'rect');
        line.setAttribute('x', String(x));
        line.setAttribute('y', String(y));
        line.setAttribute('width', String(w));
        line.setAttribute('height', String(h));
        line.setAttribute('rx', String(rx));
        line.setAttribute('fill', col);
        line.setAttribute('opacity', op);
        svg.appendChild(line);
      });

      const pocket = document.createElementNS(svgNS, 'g');
      pocket.setAttribute('clip-path', 'url(#dtMailClip)');

      const front = document.createElementNS(svgNS, 'path');
      front.setAttribute('d', 'M 50,200 L 256,316 L 462,200 L 462,460 L 50,460 Z');
      front.setAttribute('fill', 'url(#dtMailFront)');
      pocket.appendChild(front);

      const foldLight = document.createElementNS(svgNS, 'path');
      foldLight.setAttribute('d', 'M 56,200 L 256,316 L 456,200');
      foldLight.setAttribute('fill', 'none');
      foldLight.setAttribute('stroke', 'rgba(255,255,255,0.75)');
      foldLight.setAttribute('stroke-width', '3');
      foldLight.setAttribute('stroke-linecap', 'round');
      foldLight.setAttribute('stroke-linejoin', 'round');
      pocket.appendChild(foldLight);

      const foldDark = document.createElementNS(svgNS, 'path');
      foldDark.setAttribute('d', 'M 56,203 L 256,319 L 456,203');
      foldDark.setAttribute('fill', 'none');
      foldDark.setAttribute('stroke', '#9a3412');
      foldDark.setAttribute('stroke-width', '2.5');
      foldDark.setAttribute('opacity', '0.5');
      foldDark.setAttribute('stroke-linecap', 'round');
      foldDark.setAttribute('stroke-linejoin', 'round');
      pocket.appendChild(foldDark);

      svg.appendChild(pocket);
    } else if (type === 'calendar-logo') {
      svg.setAttribute('viewBox', '0 0 512 512');
      const defs = document.createElementNS(svgNS, 'defs');

      const gBack = document.createElementNS(svgNS, 'linearGradient');
      gBack.setAttribute('id', 'dtCalBack');
      gBack.setAttribute('x1', '0%');
      gBack.setAttribute('y1', '0%');
      gBack.setAttribute('x2', '0%');
      gBack.setAttribute('y2', '100%');
      [['0%', '#16a34a'], ['60%', '#15803d'], ['100%', '#14532d']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gBack.appendChild(s);
      });

      const gHead = document.createElementNS(svgNS, 'linearGradient');
      gHead.setAttribute('id', 'dtCalHead');
      gHead.setAttribute('x1', '0%');
      gHead.setAttribute('y1', '0%');
      gHead.setAttribute('x2', '0%');
      gHead.setAttribute('y2', '100%');
      [['0%', '#4ade80'], ['20%', '#22c55e'], ['80%', '#16a34a'], ['100%', '#15803d']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gHead.appendChild(s);
      });

      const gRing = document.createElementNS(svgNS, 'linearGradient');
      gRing.setAttribute('id', 'dtCalRing');
      gRing.setAttribute('x1', '0%');
      gRing.setAttribute('y1', '0%');
      gRing.setAttribute('x2', '100%');
      gRing.setAttribute('y2', '0%');
      [['0%', '#cbd5e1'], ['30%', '#ffffff'], ['70%', '#94a3b8'], ['100%', '#64748b']].forEach(([off, col]) => {
        const s = document.createElementNS(svgNS, 'stop');
        s.setAttribute('offset', off);
        s.setAttribute('stop-color', col);
        gRing.appendChild(s);
      });

      const clip = document.createElementNS(svgNS, 'clipPath');
      clip.setAttribute('id', 'dtCalClip');
      const clipRect = document.createElementNS(svgNS, 'rect');
      clipRect.setAttribute('x', '66');
      clipRect.setAttribute('y', '96');
      clipRect.setAttribute('width', '380');
      clipRect.setAttribute('height', '352');
      clipRect.setAttribute('rx', '60');
      clip.appendChild(clipRect);

      defs.appendChild(gBack);
      defs.appendChild(gHead);
      defs.appendChild(gRing);
      defs.appendChild(clip);
      svg.appendChild(defs);

      const back = document.createElementNS(svgNS, 'rect');
      back.setAttribute('x', '56');
      back.setAttribute('y', '86');
      back.setAttribute('width', '400');
      back.setAttribute('height', '364');
      back.setAttribute('rx', '66');
      back.setAttribute('fill', 'url(#dtCalBack)');
      back.setAttribute('stroke', '#14532d');
      back.setAttribute('stroke-width', '2');
      svg.appendChild(back);

      const face = document.createElementNS(svgNS, 'rect');
      face.setAttribute('x', '66');
      face.setAttribute('y', '96');
      face.setAttribute('width', '380');
      face.setAttribute('height', '352');
      face.setAttribute('rx', '60');
      face.setAttribute('fill', '#ffffff');
      face.setAttribute('stroke', '#e2e8f0');
      face.setAttribute('stroke-width', '1.5');
      svg.appendChild(face);

      const headG = document.createElementNS(svgNS, 'g');
      headG.setAttribute('clip-path', 'url(#dtCalClip)');
      const headBar = document.createElementNS(svgNS, 'rect');
      headBar.setAttribute('x', '66');
      headBar.setAttribute('y', '96');
      headBar.setAttribute('width', '380');
      headBar.setAttribute('height', '126');
      headBar.setAttribute('fill', 'url(#dtCalHead)');
      headG.appendChild(headBar);

      const rimLine = document.createElementNS(svgNS, 'rect');
      rimLine.setAttribute('x', '76');
      rimLine.setAttribute('y', '97');
      rimLine.setAttribute('width', '360');
      rimLine.setAttribute('height', '3.5');
      rimLine.setAttribute('rx', '1.75');
      rimLine.setAttribute('fill', 'rgba(255,255,255,0.6)');
      headG.appendChild(rimLine);

      const divLine = document.createElementNS(svgNS, 'line');
      divLine.setAttribute('x1', '66');
      divLine.setAttribute('y1', '222');
      divLine.setAttribute('x2', '446');
      divLine.setAttribute('y2', '222');
      divLine.setAttribute('stroke', '#14532d');
      divLine.setAttribute('stroke-width', '3');
      headG.appendChild(divLine);
      svg.appendChild(headG);

      [142, 334].forEach((x) => {
        const hole = document.createElementNS(svgNS, 'rect');
        hole.setAttribute('x', String(x + 4));
        hole.setAttribute('y', '104');
        hole.setAttribute('width', '28');
        hole.setAttribute('height', '36');
        hole.setAttribute('rx', '12');
        hole.setAttribute('fill', '#0f172a');
        hole.setAttribute('opacity', '0.4');
        svg.appendChild(hole);

        const ring = document.createElementNS(svgNS, 'rect');
        ring.setAttribute('x', String(x));
        ring.setAttribute('y', '54');
        ring.setAttribute('width', '36');
        ring.setAttribute('height', '78');
        ring.setAttribute('rx', '18');
        ring.setAttribute('fill', 'url(#dtCalRing)');
        ring.setAttribute('stroke', '#64748b');
        ring.setAttribute('stroke-width', '1.5');
        svg.appendChild(ring);

        const hl = document.createElementNS(svgNS, 'rect');
        hl.setAttribute('x', String(x + 6));
        hl.setAttribute('y', '56');
        hl.setAttribute('width', '6');
        hl.setAttribute('height', '74');
        hl.setAttribute('rx', '3');
        hl.setAttribute('fill', '#ffffff');
        hl.setAttribute('opacity', '0.75');
        svg.appendChild(hl);
      });

      const dateText = document.createElementNS(svgNS, 'text');
      dateText.setAttribute('x', '256');
      dateText.setAttribute('y', '362');
      dateText.setAttribute('text-anchor', 'middle');
      dateText.setAttribute('font-family', 'Segoe UI, -apple-system, sans-serif');
      dateText.setAttribute('font-weight', 'bold');
      dateText.setAttribute('font-size', '142');
      dateText.setAttribute('fill', '#15803d');
      dateText.setAttribute('letter-spacing', '-3');
      dateText.textContent = String(new Date().getDate());
      svg.appendChild(dateText);
    } else if (type === 'window') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '2');
      rect.setAttribute('y', '3');
      rect.setAttribute('width', '12');
      rect.setAttribute('height', '10');
      rect.setAttribute('rx', '2');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.2');
      const line = document.createElementNS(svgNS, 'line');
      line.setAttribute('x1', '2');
      line.setAttribute('y1', '6');
      line.setAttribute('x2', '14');
      line.setAttribute('y2', '6');
      line.setAttribute('stroke', 'currentColor');
      line.setAttribute('stroke-width', '1.2');
      svg.appendChild(rect);
      svg.appendChild(line);
    } else if (type === 'lock') {
      const rect = document.createElementNS(svgNS, 'rect');
      rect.setAttribute('x', '3');
      rect.setAttribute('y', '6.5');
      rect.setAttribute('width', '10');
      rect.setAttribute('height', '7.5');
      rect.setAttribute('rx', '1.5');
      rect.setAttribute('fill', 'none');
      rect.setAttribute('stroke', 'currentColor');
      rect.setAttribute('stroke-width', '1.2');
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 5,6.5 L 5,4.5 C 5,2.8 6.3,1.5 8,1.5 C 9.7,1.5 11,2.8 11,4.5 L 11,6.5');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.2');
      svg.appendChild(rect);
      svg.appendChild(path);
    } else if (type === 'code') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 5.5,4.5 L 2,8 L 5.5,11.5 M 10.5,4.5 L 14,8 L 10.5,11.5 M 9,3 L 7,13');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.2');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(path);
    } else if (type === 'update') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 4,7.5 L 8,3.5 L 12,7.5 M 8,3.5 L 8,12.5');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.6');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      path.setAttribute('fill', 'none');
      svg.appendChild(path);
    } else if (type === 'x-small') {
      const path = document.createElementNS(svgNS, 'path');
      path.setAttribute('d', 'M 4.5,4.5 L 11.5,11.5 M 11.5,4.5 L 4.5,11.5');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    }
    return svg;
  }

  // Preference Storage Helper
  function getPref(key, defaultVal) {
    try {
      const val = localStorage.getItem('desktop_pref_' + key);
      return val !== null ? val === 'true' : defaultVal;
    } catch (_) {
      return defaultVal;
    }
  }

  function setPref(key, boolVal) {
    try {
      localStorage.setItem('desktop_pref_' + key, boolVal ? 'true' : 'false');
    } catch (_) {}
  }

  // Application Version & Update Management
  const currentVer = '0.9.0';

  function getAppVersion() {
    return (typeof window !== 'undefined' && window.APP_VERSION) || currentVer;
  }

  function isNewerVersion(latest, current) {
    const p1 = latest.split('.').map((n) => parseInt(n, 10) || 0);
    const p2 = current.split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(p1.length, p2.length); i++) {
      const num1 = p1[i] || 0;
      const num2 = p2[i] || 0;
      if (num1 > num2) return true;
      if (num1 < num2) return false;
    }
    return false;
  }

  let activeUpdateInfo = null;

  function updateTitlebarPill(version, releaseUrl) {
    activeUpdateInfo = { version, url: releaseUrl };
    let pill = document.getElementById('desktop-caption-update-pill');
    if (pill) {
      pill.style.display = 'inline-flex';
      pill.title = 'Update available (v' + version + ')';
    }
  }

  function showUpdateBanner(version, releaseUrl) {
    updateTitlebarPill(version, releaseUrl);
  }

  function dismissUpdateBanner(version) {
    const banner = document.getElementById('desktop-update-banner');
    if (banner) {
      banner.remove();
    }
  }

  function checkForUpdates(silent = true) {
    return fetch('https://api.github.com/repos/developer88/desktop-mail-and-calendar/releases/latest', {
      headers: { 'Accept': 'application/vnd.github.v3+json' }
    })
      .then((res) => {
        if (!res.ok) throw new Error('Status ' + res.status);
        return res.json();
      })
      .then((data) => {
        const latestTag = (data && data.tag_name) || '';
        const latestVer = latestTag.replace(/^v/, '');
        const currentVer = getAppVersion();

        if (latestVer && isNewerVersion(latestVer, currentVer)) {
          const releaseUrl = data.html_url || ('https://github.com/developer88/desktop-mail-and-calendar/releases/tag/' + latestTag);
          activeUpdateInfo = { version: latestVer, tag: latestTag, url: releaseUrl };

          // Activate sleek titlebar update pill
          updateTitlebarPill(latestVer, releaseUrl);

          return { updateAvailable: true, version: latestVer, tag: latestTag, url: releaseUrl };
        } else {
          return { updateAvailable: false, version: currentVer };
        }
      })
      .catch((err) => {
        if (!silent) console.warn('[Update Check]', err);
        return { updateAvailable: false, error: err };
      });
  }

  function initAutoUpdateChecker() {
    try {
      if (window.self !== window.top || window.parent !== window || window.frameElement) return;
    } catch (_) {
      return;
    }

    setTimeout(() => {
      checkForUpdates(true);
    }, 4000);

    setInterval(() => {
      checkForUpdates(true);
    }, 4 * 60 * 60 * 1000);
  }

  // Multi-account state & Jira-style avatar stack helpers
  let accountsState = {
    active_account_id: 'default',
    accounts: [{ id: 'default', email: null, name: null, avatar_url: null, unread_count: 0 }],
    notifications_enabled: true,
    show_unread_badge: true,
    global_hotkey_enabled: true,
    global_hotkey_shortcut: null
  };
  let activeAccountsRerender = null;

  const ACCOUNT_GRADIENTS = [
    'linear-gradient(135deg, #2563eb 0%, #3b82f6 100%)',
    'linear-gradient(135deg, #059669 0%, #10b981 100%)',
    'linear-gradient(135deg, #ea580c 0%, #f97316 100%)',
    'linear-gradient(135deg, #7c3aed 0%, #8b5cf6 100%)',
    'linear-gradient(135deg, #0d9488 0%, #14b8a6 100%)',
    'linear-gradient(135deg, #db2777 0%, #ec4899 100%)'
  ];

  function sanitizeAccountName(rawName) {
    if (!rawName) return '';
    return String(rawName)
      .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, ' ')
      .replace(/,?\s*Google\s+(membership|One|Workspace)\b.*/i, '')
      .replace(/[,\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getAccountInitials(acc, _idx) {
    const cleanName = sanitizeAccountName(acc.name);
    const src = (cleanName || acc.email || '').trim();
    if (!src) return '';
    if (cleanName) {
      const parts = cleanName.split(/\s+/);
      if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
      return parts[0].slice(0, 2).toUpperCase();
    }
    return src.slice(0, 2).toUpperCase();
  }

  function getAccountGradient(idx) {
    return ACCOUNT_GRADIENTS[idx % ACCOUNT_GRADIENTS.length];
  }

  function createAvatarContent(acc, idx, imgClass, fallbackClass) {
    const initials = getAccountInitials(acc, idx);
    const fallback = document.createElement('span');
    fallback.className = fallbackClass;
    if (initials) {
      fallback.textContent = initials;
      fallback.style.background = getAccountGradient(idx);
    } else {
      fallback.style.background = 'linear-gradient(135deg, #64748b 0%, #475569 100%)';
      const userSvg = createSvgIcon('user');
      userSvg.setAttribute('width', '12');
      userSvg.setAttribute('height', '12');
      fallback.appendChild(userSvg);
    }

    if (acc.avatar_url) {
      const img = document.createElement('img');
      img.className = imgClass;
      img.alt = '';
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.src = acc.avatar_url;
      img.addEventListener('error', () => {
        if (img.parentNode) {
          img.parentNode.replaceChild(fallback, img);
        }
      });
      return img;
    }
    return fallback;
  }

  function renderTitlebarAccountStack() {
    const stack = document.getElementById('desktop-account-stack');
    if (!stack) return;

    while (stack.firstChild) {
      stack.removeChild(stack.firstChild);
    }

    const list = (accountsState && Array.isArray(accountsState.accounts)) ? accountsState.accounts : [];
    if (list.length <= 1) {
      stack.classList.remove('visible');
      return;
    }

    stack.classList.add('visible');
    list.forEach((acc, idx) => {
      const btn = document.createElement('button');
      const isActive = acc.id === accountsState.active_account_id;
      btn.className = 'desktop-account-avatar-btn' + (isActive ? ' active' : '');
      btn.setAttribute('data-account-id', acc.id);
      btn.style.zIndex = String(20 - idx);

      const label = acc.email || acc.name || ('Account ' + (idx + 1));
      const unreadSuffix = (!isCalendar && acc.unread_count > 0) ? (' (' + acc.unread_count + ' unread)') : '';
      btn.title = label + unreadSuffix;

      btn.appendChild(createAvatarContent(acc, idx, 'desktop-account-avatar-img', 'desktop-account-avatar-fallback'));

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (window.__TAURI__ && window.__TAURI__.core) {
          window.__TAURI__.core.invoke('switch_account', { accountId: acc.id }).catch(() => {});
        }
      });

      stack.appendChild(btn);
    });
  }

  window.__desktop_update_accounts = function(newState) {
    if (!newState || !Array.isArray(newState.accounts)) return;
    accountsState = newState;
    if (typeof newState.notifications_enabled === 'boolean') {
      setPref('notifications_enabled', newState.notifications_enabled);
    }
    if (typeof newState.show_unread_badge === 'boolean') {
      setPref('show_unread_badge', newState.show_unread_badge);
    }
    if (typeof newState.global_hotkey_enabled === 'boolean') {
      setPref('global_hotkey_enabled', newState.global_hotkey_enabled);
    }
    if (typeof newState.global_hotkey_shortcut === 'string' && newState.global_hotkey_shortcut.trim()) {
      setPref('global_hotkey_shortcut', newState.global_hotkey_shortcut.trim());
    }
    renderTitlebarAccountStack();
    if (typeof activeAccountsRerender === 'function') {
      activeAccountsRerender();
    }
  };

  function fetchInitialAccountsState() {
    if (window.__TAURI__ && window.__TAURI__.core) {
      window.__TAURI__.core.invoke('get_accounts_state')
        .then((state) => {
          if (state) window.__desktop_update_accounts(state);
        })
        .catch(() => {});
    }
  }

  // Settings Modal Dialog with 4 sections (General, Accounts, Privacy, About)
  function openSettingsDialog(initialTab) {
    if (document.getElementById('desktop-settings-overlay')) return;
    initAccentColorSync();
    const existingSplash = document.getElementById('desktop-splash-overlay');
    if (existingSplash) existingSplash.remove();

    const overlay = document.createElement('div');
    overlay.id = 'desktop-settings-overlay';

    const dialog = document.createElement('div');
    dialog.id = 'desktop-settings-dialog';

    // Body (full-height Windows 11 Mica NavigationView + layered content pane)
    const body = document.createElement('div');
    body.className = 'desktop-settings-body';

    // Sidebar navigation
    const nav = document.createElement('div');
    nav.className = 'desktop-settings-nav';
    nav.setAttribute('data-tauri-drag-region', 'deep');

    const brand = document.createElement('div');
    brand.className = 'desktop-settings-brand';
    brand.setAttribute('data-tauri-drag-region', 'deep');

    const brandIcon = document.createElement('div');
    brandIcon.className = 'desktop-settings-brand-icon';
    brandIcon.appendChild(createSvgIcon(isCalendar ? 'calendar-logo' : 'mail-logo'));

    const brandText = document.createElement('div');
    brandText.className = 'desktop-settings-brand-text';
    const brandTitle = document.createElement('div');
    brandTitle.className = 'desktop-settings-brand-title';
    brandTitle.textContent = isCalendar ? 'Desktop Calendar' : 'Desktop Mail';
    const brandSub = document.createElement('div');
    brandSub.className = 'desktop-settings-brand-sub';
    brandSub.textContent = 'Settings';
    brandText.appendChild(brandTitle);
    brandText.appendChild(brandSub);

    brand.appendChild(brandIcon);
    brand.appendChild(brandText);
    nav.appendChild(brand);

    const tabs = [
      { id: 'general', label: 'General', icon: 'gear' },
      { id: 'accounts', label: 'Accounts', icon: 'users' },
      { id: 'privacy', label: 'Privacy & permissions', icon: 'shield' },
      { id: 'about', label: 'About', icon: 'info' }
    ];

    const mainPane = document.createElement('div');
    mainPane.className = 'desktop-settings-main';

    const topbar = document.createElement('div');
    topbar.className = 'desktop-settings-topbar';
    topbar.setAttribute('data-tauri-drag-region', 'deep');

    const pageTitle = document.createElement('div');
    pageTitle.className = 'desktop-settings-page-title';

    const closeBtn = document.createElement('button');
    closeBtn.className = 'desktop-settings-close-btn';
    closeBtn.title = 'Close';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.appendChild(createSvgIcon('close'));
    closeBtn.addEventListener('click', closeSettingsDialog);

    topbar.appendChild(pageTitle);
    topbar.appendChild(closeBtn);

    const contentArea = document.createElement('div');
    contentArea.className = 'desktop-settings-content';

    mainPane.appendChild(topbar);
    mainPane.appendChild(contentArea);

    const startTab = (initialTab === 'about' || initialTab === 'privacy' || initialTab === 'accounts') ? initialTab : 'general';
    let currentTab = startTab;
    const navItems = {};

    function renderToggleCard(parent, iconName, title, desc, prefKey, defaultVal, onToggle) {
      const card = document.createElement('div');
      card.className = 'desktop-settings-card';

      const info = document.createElement('div');
      info.className = 'desktop-card-info';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'desktop-card-icon';
      iconWrap.appendChild(createSvgIcon(iconName));

      const textWrap = document.createElement('div');
      textWrap.className = 'desktop-card-text';

      const titleEl = document.createElement('div');
      titleEl.className = 'desktop-card-title';
      titleEl.textContent = title;

      const descEl = document.createElement('div');
      descEl.className = 'desktop-card-sub';
      descEl.textContent = desc;

      textWrap.appendChild(titleEl);
      textWrap.appendChild(descEl);
      info.appendChild(iconWrap);
      info.appendChild(textWrap);

      // Toggle switch
      const switchEl = document.createElement('div');
      switchEl.className = 'desktop-toggle-switch' + (getPref(prefKey, defaultVal) ? ' on' : '');

      const knob = document.createElement('div');
      knob.className = 'desktop-toggle-knob';
      switchEl.appendChild(knob);

      switchEl.addEventListener('click', () => {
        const isNowOn = !switchEl.classList.contains('on');
        if (isNowOn) {
          switchEl.classList.add('on');
        } else {
          switchEl.classList.remove('on');
        }
        setPref(prefKey, isNowOn);
        if (onToggle) onToggle(isNowOn);
      });

      card.appendChild(info);
      card.appendChild(switchEl);
      parent.appendChild(card);
      return { card, info, textWrap, switchEl };
    }

    function renderActionCard(parent, iconName, title, desc, btnText, onAction) {
      const card = document.createElement('div');
      card.className = 'desktop-settings-card';

      const info = document.createElement('div');
      info.className = 'desktop-card-info';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'desktop-card-icon';
      iconWrap.appendChild(createSvgIcon(iconName));

      const textWrap = document.createElement('div');
      textWrap.className = 'desktop-card-text';

      const titleEl = document.createElement('div');
      titleEl.className = 'desktop-card-title';
      titleEl.textContent = title;

      const descEl = document.createElement('div');
      descEl.className = 'desktop-card-sub';
      descEl.textContent = desc;

      textWrap.appendChild(titleEl);
      textWrap.appendChild(descEl);
      info.appendChild(iconWrap);
      info.appendChild(textWrap);

      const btn = document.createElement('button');
      btn.className = 'desktop-settings-action-btn';
      btn.textContent = btnText;
      btn.addEventListener('click', onAction);

      card.appendChild(info);
      card.appendChild(btn);
      parent.appendChild(card);
    }

    function renderContent(tabId) {
      contentArea.scrollTop = 0;
      contentArea.scrollLeft = 0;
      contentArea.className = 'desktop-settings-content' + (tabId === 'about' ? ' about-view' : '');
      const activeTabObj = tabs.find((t) => t.id === tabId);
      pageTitle.textContent = activeTabObj ? activeTabObj.label : 'Settings';
      while (contentArea.firstChild) {
        contentArea.removeChild(contentArea.firstChild);
      }

      if (tabId === 'general') {
        const secDesc = document.createElement('div');
        secDesc.className = 'desktop-settings-section-desc';
        secDesc.textContent = 'Application preferences and system integration.';
        contentArea.appendChild(secDesc);

        const notifGroupLabel = document.createElement('div');
        notifGroupLabel.className = 'desktop-settings-group-label';
        notifGroupLabel.textContent = isCalendar ? 'Notifications' : 'Notifications & Taskbar';
        contentArea.appendChild(notifGroupLabel);

        // 1. Desktop Notifications (enabled by default)
        const notifCardData = renderToggleCard(
          contentArea,
          'bell',
          'Desktop Notifications',
          isCalendar
            ? 'Allow notifications for upcoming calendar events and reminders.'
            : 'Allow notifications for incoming emails.',
          'notifications_enabled',
          true,
          (enabled) => {
            if (typeof Notification !== 'undefined') {
              if (enabled) {
                Notification.requestPermission();
              }
            }
            if (window.__TAURI__ && window.__TAURI__.core) {
              window.__TAURI__.core.invoke('set_notifications_enabled', { enabled: Boolean(enabled) }).catch(() => {});
            }
          }
        );

        // Test Notification Action Button inline on the right next to the toggle switch
        const controlsRow = document.createElement('div');
        controlsRow.className = 'desktop-card-controls';
        const testBtn = document.createElement('button');
        testBtn.className = 'desktop-test-notif-btn';
        testBtn.textContent = 'Send test notification';
        testBtn.addEventListener('click', () => {
          testBtn.textContent = 'Notification sent';
          try {
            if (typeof Notification !== 'undefined') {
              new Notification(isCalendar ? 'Desktop Calendar' : 'Desktop Mail', {
                body: isCalendar
                  ? 'Notifications are working! You will receive alerts for upcoming events.'
                  : 'Notifications are working! You will receive alerts when new messages arrive.'
              });
            }
          } catch (_) {}
          setTimeout(() => {
            testBtn.textContent = 'Send test notification';
          }, 3000);
        });
        notifCardData.card.replaceChild(controlsRow, notifCardData.switchEl);
        controlsRow.appendChild(testBtn);
        controlsRow.appendChild(notifCardData.switchEl);

        // 1b. Taskbar Unread Badge Pill (Desktop Mail only, enabled by default)
        if (!isCalendar) {
          renderToggleCard(
            contentArea,
            'badge',
            'Taskbar Unread Badge',
            'Show unread email count pill on the taskbar icon.',
            'show_unread_badge',
            true,
            (enabled) => {
              if (window.__TAURI__ && window.__TAURI__.core) {
                window.__TAURI__.core.invoke('set_unread_badge_enabled', { enabled: Boolean(enabled) }).catch(() => {});
              }
            }
          );
        }

        const hotkeyGroupLabel = document.createElement('div');
        hotkeyGroupLabel.className = 'desktop-settings-group-label';
        hotkeyGroupLabel.textContent = 'Keyboard Shortcuts';
        contentArea.appendChild(hotkeyGroupLabel);

        const defaultShortcut = isCalendar ? 'Win+Alt+C' : 'Win+Alt+M';
        const initialShortcut = (typeof accountsState.global_hotkey_shortcut === 'string' && accountsState.global_hotkey_shortcut.trim())
          ? accountsState.global_hotkey_shortcut.trim()
          : getPref('global_hotkey_shortcut', defaultShortcut);

        const hotkeyCardData = renderToggleCard(
          contentArea,
          'keyboard',
          'Global Keyboard Shortcut',
          isCalendar
            ? 'Bring Desktop Calendar to the foreground from anywhere.'
            : 'Focus Desktop Mail and open compose from anywhere.',
          'global_hotkey_enabled',
          true,
          (enabled) => {
            applyHotkeyChange(Boolean(enabled), hotkeyInput.value);
          }
        );

        const hotkeyStatusEl = document.createElement('div');
        hotkeyStatusEl.className = 'desktop-hotkey-status';
        hotkeyCardData.textWrap.appendChild(hotkeyStatusEl);

        const hotkeyControls = document.createElement('div');
        hotkeyControls.className = 'desktop-card-controls';

        const hotkeyInput = document.createElement('input');
        hotkeyInput.type = 'text';
        hotkeyInput.className = 'desktop-hotkey-input';
        hotkeyInput.value = initialShortcut;
        hotkeyInput.setAttribute('aria-label', 'Global keyboard shortcut');
        hotkeyInput.title = 'Press a key combination or type a shortcut (e.g. Win+Alt+M) and press Enter';

        const hotkeyResetBtn = document.createElement('button');
        hotkeyResetBtn.type = 'button';
        hotkeyResetBtn.className = 'desktop-hotkey-reset-btn';
        hotkeyResetBtn.textContent = 'Reset';
        hotkeyResetBtn.title = 'Reset to ' + defaultShortcut;

        let lastCommittedShortcut = initialShortcut;

        function syncHotkeyResetVisibility(val) {
          if (val && val.trim() === defaultShortcut) {
            hotkeyResetBtn.classList.remove('visible');
          } else {
            hotkeyResetBtn.classList.add('visible');
          }
        }
        syncHotkeyResetVisibility(initialShortcut);

        function setHotkeyError(msg) {
          if (msg) {
            hotkeyStatusEl.textContent = msg;
            hotkeyStatusEl.classList.add('error');
          } else {
            hotkeyStatusEl.textContent = '';
            hotkeyStatusEl.classList.remove('error');
          }
        }

        function formatKeyEventToShortcut(e) {
          const mods = [];
          if (e.metaKey) mods.push('Win');
          if (e.ctrlKey) mods.push('Ctrl');
          if (e.altKey) mods.push('Alt');
          if (e.shiftKey) mods.push('Shift');
          if (mods.length === 0) return null;

          const rawKey = e.key || '';
          const modKeys = ['Control', 'Alt', 'Shift', 'Meta', 'OS'];
          if (modKeys.indexOf(rawKey) !== -1) return null;

          let keyLabel = '';
          if (/^[a-zA-Z0-9]$/.test(rawKey)) {
            keyLabel = rawKey.toUpperCase();
          } else if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(rawKey)) {
            keyLabel = rawKey.toUpperCase();
          } else if (rawKey === ' ') {
            keyLabel = 'Space';
          } else if (rawKey === 'ArrowUp') {
            keyLabel = 'Up';
          } else if (rawKey === 'ArrowDown') {
            keyLabel = 'Down';
          } else if (rawKey === 'ArrowLeft') {
            keyLabel = 'Left';
          } else if (rawKey === 'ArrowRight') {
            keyLabel = 'Right';
          } else if (['Enter', 'Tab', 'Escape', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown'].indexOf(rawKey) !== -1) {
            keyLabel = rawKey;
          } else if (e.code && /^Key([A-Z])$/.test(e.code)) {
            keyLabel = e.code.slice(3);
          } else if (e.code && /^Digit([0-9])$/.test(e.code)) {
            keyLabel = e.code.slice(5);
          } else {
            return null;
          }

          return mods.concat([keyLabel]).join('+');
        }

        function applyHotkeyChange(enabled, rawShortcut) {
          const shortcutStr = (rawShortcut || '').trim() || defaultShortcut;
          setPref('global_hotkey_enabled', Boolean(enabled));
          setPref('global_hotkey_shortcut', shortcutStr);
          syncHotkeyResetVisibility(shortcutStr);
          setHotkeyError('');

          if (window.__TAURI__ && window.__TAURI__.core) {
            window.__TAURI__.core
              .invoke('set_global_hotkey', { enabled: Boolean(enabled), shortcut: shortcutStr })
              .then((status) => {
                if (status && status.shortcut) {
                  lastCommittedShortcut = status.shortcut;
                  hotkeyInput.value = status.shortcut;
                  setPref('global_hotkey_shortcut', status.shortcut);
                  syncHotkeyResetVisibility(status.shortcut);
                }
                if (status && status.error) {
                  setHotkeyError(status.error);
                } else {
                  setHotkeyError('');
                }
              })
              .catch((err) => {
                setHotkeyError(typeof err === 'string' ? err : 'Invalid shortcut combination.');
                hotkeyInput.value = lastCommittedShortcut;
                syncHotkeyResetVisibility(lastCommittedShortcut);
              });
          } else {
            lastCommittedShortcut = shortcutStr;
          }
        }

        hotkeyInput.addEventListener('focus', () => {
          hotkeyInput.select();
        });

        hotkeyInput.addEventListener('keydown', (e) => {
          if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
            e.preventDefault();
            hotkeyInput.value = lastCommittedShortcut;
            hotkeyInput.blur();
            return;
          }
          if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
            e.preventDefault();
            const isEnabled = hotkeyCardData.switchEl.classList.contains('on');
            applyHotkeyChange(isEnabled, hotkeyInput.value);
            hotkeyInput.blur();
            return;
          }
          const captured = formatKeyEventToShortcut(e);
          if (captured) {
            e.preventDefault();
            e.stopPropagation();
            hotkeyInput.value = captured;
            const isEnabled = hotkeyCardData.switchEl.classList.contains('on');
            applyHotkeyChange(isEnabled, captured);
            hotkeyInput.blur();
          }
        });

        hotkeyInput.addEventListener('blur', () => {
          const val = hotkeyInput.value.trim();
          if (!val) {
            hotkeyInput.value = lastCommittedShortcut;
            syncHotkeyResetVisibility(lastCommittedShortcut);
          } else if (val !== lastCommittedShortcut) {
            const isEnabled = hotkeyCardData.switchEl.classList.contains('on');
            applyHotkeyChange(isEnabled, val);
          }
        });

        hotkeyResetBtn.addEventListener('click', () => {
          hotkeyInput.value = defaultShortcut;
          const isEnabled = hotkeyCardData.switchEl.classList.contains('on');
          applyHotkeyChange(isEnabled, defaultShortcut);
        });

        hotkeyCardData.card.replaceChild(hotkeyControls, hotkeyCardData.switchEl);
        hotkeyControls.appendChild(hotkeyInput);
        hotkeyControls.appendChild(hotkeyResetBtn);
        hotkeyControls.appendChild(hotkeyCardData.switchEl);

        if (window.__TAURI__ && window.__TAURI__.core) {
          window.__TAURI__.core.invoke('get_global_hotkey_status').then((status) => {
            if (!status) return;
            if (typeof status.shortcut === 'string' && status.shortcut) {
              lastCommittedShortcut = status.shortcut;
              hotkeyInput.value = status.shortcut;
              syncHotkeyResetVisibility(status.shortcut);
            }
            if (status.error) {
              setHotkeyError(status.error);
            }
          }).catch(() => {});
        }

        const sysGroupLabel = document.createElement('div');
        sysGroupLabel.className = 'desktop-settings-group-label';
        sysGroupLabel.textContent = 'System Integration';
        contentArea.appendChild(sysGroupLabel);

        // 2. Open at login (off by default)
        renderToggleCard(
          contentArea,
          'login',
          'Open at login',
          isCalendar
            ? 'Start Desktop Calendar automatically when you sign into Windows.'
            : 'Start Desktop Mail automatically when you sign into Windows.',
          'open_at_login',
          false,
          (enabled) => {
            triggerAction(enabled ? 'autostart:on' : 'autostart:off');
          }
        );

        // 4. Default app instruction with deep link to Windows Settings
        renderActionCard(
          contentArea,
          'link',
          isCalendar ? 'Default Calendar App' : 'Default Email App',
          isCalendar
            ? 'To set as default for calendar links (.ics & webcal://), select Desktop Calendar under Default apps in Windows Settings.'
            : 'To set as default for mailto: links, select Desktop Mail under Default apps in Windows Settings.',
          'Open Windows Settings',
          () => {
            triggerAction('open:defaultapps');
          }
        );

        // 4. Protocol & file association registration
        renderActionCard(
          contentArea,
          'link',
          isCalendar ? 'Protocol & File Associations' : 'Protocol Associations',
          isCalendar
            ? 'Ensure webcal://, webcals:// protocols and .ics file associations are registered with Windows.'
            : 'Ensure mailto: protocol association is registered with Windows.',
          'Register Associations',
          () => {
            triggerAction('register:protocols');
          }
        );
      } else if (tabId === 'accounts') {
        const headerRow = document.createElement('div');
        headerRow.className = 'desktop-accounts-header';

        const headerText = document.createElement('div');
        const secTitle = document.createElement('div');
        secTitle.className = 'desktop-accounts-header-title';
        secTitle.textContent = 'Google Accounts';
        const secDesc = document.createElement('div');
        secDesc.className = 'desktop-accounts-header-sub';
        secDesc.textContent = 'All accounts stay active in the background for notifications and unread counts.';
        headerText.appendChild(secTitle);
        headerText.appendChild(secDesc);

        const addBtn = document.createElement('button');
        addBtn.id = 'desktop-accounts-add-btn';
        addBtn.className = 'desktop-accounts-add-btn';
        addBtn.appendChild(createSvgIcon('plus'));
        const addLabel = document.createElement('span');
        addLabel.textContent = 'Add account';
        addBtn.appendChild(addLabel);
        addBtn.addEventListener('click', () => {
          if (window.__TAURI__ && window.__TAURI__.core) {
            window.__TAURI__.core.invoke('add_account').catch(() => {});
          }
        });

        headerRow.appendChild(headerText);
        headerRow.appendChild(addBtn);
        contentArea.appendChild(headerRow);

        const listContainer = document.createElement('div');
        listContainer.id = 'desktop-accounts-list';
        contentArea.appendChild(listContainer);

        function renderAccountsList() {
          while (listContainer.firstChild) {
            listContainer.removeChild(listContainer.firstChild);
          }
          const list = (accountsState && Array.isArray(accountsState.accounts)) ? accountsState.accounts : [];
          list.forEach((acc, idx) => {
            const isActive = acc.id === accountsState.active_account_id;
            const card = document.createElement('div');
            card.className = 'desktop-settings-card desktop-account-card' + (isActive ? ' active-card' : '');

            const left = document.createElement('div');
            left.className = 'desktop-account-row-left';

            const avatarWrap = document.createElement('div');
            avatarWrap.className = 'desktop-account-row-avatar';
            avatarWrap.appendChild(createAvatarContent(acc, idx, 'desktop-account-avatar-img', 'desktop-account-avatar-fallback'));

            const meta = document.createElement('div');
            meta.className = 'desktop-account-row-meta';

            const nameRow = document.createElement('div');
            nameRow.className = 'desktop-account-row-name';
            const cleanName = sanitizeAccountName(acc.name);
            const nameSpan = document.createElement('span');
            nameSpan.textContent = cleanName || acc.email || ('Account ' + (idx + 1));
            nameRow.appendChild(nameSpan);

            if (isActive) {
              const activeBadge = document.createElement('span');
              activeBadge.className = 'desktop-account-active-badge';
              activeBadge.textContent = 'Active';
              nameRow.appendChild(activeBadge);
            }

            const emailRow = document.createElement('div');
            emailRow.className = 'desktop-account-row-email';
            emailRow.textContent = acc.email || 'Sign in to sync this account';

            meta.appendChild(nameRow);
            meta.appendChild(emailRow);
            left.appendChild(avatarWrap);
            left.appendChild(meta);

            const actions = document.createElement('div');
            actions.className = 'desktop-account-row-actions';

            if (!isActive) {
              const switchBtn = document.createElement('button');
              switchBtn.className = 'desktop-account-action-btn';
              switchBtn.textContent = 'Switch';
              switchBtn.addEventListener('click', () => {
                if (window.__TAURI__ && window.__TAURI__.core) {
                  window.__TAURI__.core.invoke('switch_account', { accountId: acc.id }).catch(() => {});
                }
              });
              actions.appendChild(switchBtn);
            }

            if (list.length > 1) {
              const removeBtn = document.createElement('button');
              removeBtn.className = 'desktop-account-action-btn danger';
              removeBtn.textContent = 'Remove';
              removeBtn.addEventListener('click', () => {
                if (window.__TAURI__ && window.__TAURI__.core) {
                  window.__TAURI__.core.invoke('remove_account', { accountId: acc.id }).catch(() => {});
                }
              });
              actions.appendChild(removeBtn);
            }

            card.appendChild(left);
            card.appendChild(actions);
            listContainer.appendChild(card);
          });
        }

        activeAccountsRerender = renderAccountsList;
        renderAccountsList();
        fetchInitialAccountsState();
      } else if (tabId === 'privacy') {
        const secDesc = document.createElement('div');
        secDesc.className = 'desktop-settings-section-desc';
        secDesc.textContent = isCalendar
          ? 'Control what device hardware and capabilities Calendar can access.'
          : 'Control what device hardware and capabilities Mail can access.';

        contentArea.appendChild(secDesc);

        // Permissions needed for calls and media (all off by default)
        renderToggleCard(
          contentArea,
          'mic',
          'Microphone',
          isCalendar
            ? 'Allow voice calls and meetings inside Calendar to access your microphone.'
            : 'Allow Desktop Mail to access your microphone for audio and voice calls.',
          'perm_mic',
          false
        );

        renderToggleCard(
          contentArea,
          'camera',
          'Camera',
          isCalendar
            ? 'Allow video calls and meetings inside Calendar to access your camera.'
            : 'Allow Desktop Mail to access your camera for video calls.',
          'perm_camera',
          false
        );

        renderToggleCard(
          contentArea,
          'location',
          'Location',
          isCalendar
            ? 'Allow Desktop Calendar to access approximate location for event addresses and directions.'
            : 'Allow Desktop Mail to access approximate location for security alerts and sign-in verification.',
          'perm_location',
          false
        );

        // Reset stored permissions inside Privacy section
        const resetWrap = document.createElement('div');
        resetWrap.className = 'desktop-privacy-reset-wrap';

        const resetBtn = document.createElement('button');
        resetBtn.className = 'desktop-reset-btn';
        resetBtn.textContent = 'Reset stored permissions';
        resetBtn.addEventListener('click', () => {
          ['notifications_enabled', 'show_unread_badge', 'open_at_login', 'perm_mic', 'perm_camera', 'perm_location'].forEach((k) => {
            try { localStorage.removeItem('desktop_pref_' + k); } catch (_) {}
          });
          try { localStorage.removeItem('desktop_first_run_completed'); } catch (_) {}
          renderContent('privacy');
        });

        resetWrap.appendChild(resetBtn);
        contentArea.appendChild(resetWrap);
      } else if (tabId === 'about') {
        // Version & Check for Updates row
        const verRow = document.createElement('div');
        verRow.className = 'desktop-settings-card desktop-version-row';

        const verLeft = document.createElement('div');
        verLeft.className = 'desktop-version-label';
        verLeft.textContent = 'Build Version ';
        const verNum = document.createElement('span');
        verNum.className = 'desktop-version-num';
        verNum.textContent = '0.9.0';
        if (typeof window !== 'undefined' && window.APP_VERSION) {
          verNum.textContent = window.APP_VERSION;
        }
        verLeft.appendChild(verNum);

        const updateBtn = document.createElement('button');
        updateBtn.className = 'desktop-update-btn';
        updateBtn.textContent = 'Check for Updates';

        let targetUpdateUrl = activeUpdateInfo ? activeUpdateInfo.url : null;
        if (targetUpdateUrl && activeUpdateInfo) {
          updateBtn.textContent = 'Download ' + activeUpdateInfo.tag + ' ↗';
          updateBtn.style.background = isCalendar ? '#16a34a' : '#ea580c';
          updateBtn.style.color = '#ffffff';
          updateBtn.style.borderColor = 'transparent';
        }

        updateBtn.addEventListener('click', () => {
          if (targetUpdateUrl) {
            window.open(targetUpdateUrl, '_blank');
            return;
          }

          updateBtn.disabled = true;
          updateBtn.textContent = 'Checking for updates...';

          checkForUpdates(false)
            .then((res) => {
              if (res && res.updateAvailable) {
                targetUpdateUrl = res.url;
                updateBtn.disabled = false;
                updateBtn.textContent = 'Download ' + res.tag + ' ↗';
                updateBtn.style.background = isCalendar ? '#16a34a' : '#ea580c';
                updateBtn.style.color = '#ffffff';
                updateBtn.style.borderColor = 'transparent';
              } else {
                updateBtn.textContent = 'You are on the latest version (v' + getAppVersion() + ')';
                setTimeout(() => {
                  updateBtn.disabled = false;
                  updateBtn.textContent = 'Check for Updates';
                }, 3500);
              }
            })
            .catch(() => {
              updateBtn.textContent = 'You are on the latest version (v' + getAppVersion() + ')';
              setTimeout(() => {
                updateBtn.disabled = false;
                updateBtn.textContent = 'Check for Updates';
              }, 3000);
            });
        });

        verRow.appendChild(verLeft);
        verRow.appendChild(updateBtn);
        contentArea.appendChild(verRow);

        // Buy Me a Coffee / Support Card
        const supportCard = document.createElement('div');
        supportCard.className = 'desktop-settings-card';

        const supportInfo = document.createElement('div');
        supportInfo.className = 'desktop-card-info';
        const supportText = document.createElement('div');
        supportText.className = 'desktop-card-text';
        const supportTitle = document.createElement('div');
        supportTitle.className = 'desktop-card-title';
        supportTitle.textContent = 'Support Development';
        const supportSub = document.createElement('div');
        supportSub.className = 'desktop-card-sub';
        supportSub.textContent = 'Free and open source. Contributions help keep updates coming.';
        supportText.appendChild(supportTitle);
        supportText.appendChild(supportSub);
        supportInfo.appendChild(supportText);

        const coffeeRow = document.createElement('div');
        coffeeRow.className = 'desktop-about-coffee-row';

        const coffeeLink = document.createElement('a');
        coffeeLink.href = 'https://ko-fi.com/O5K12AQJGT';
        coffeeLink.target = '_blank';
        coffeeLink.rel = 'noopener noreferrer';
        coffeeLink.title = 'Buy Me a Coffee at ko-fi.com';

        const coffeeImg = document.createElement('img');
        coffeeImg.height = 32;
        coffeeImg.style.border = '0px';
        coffeeImg.style.height = '32px';
        coffeeImg.style.display = 'block';
        coffeeImg.src = 'https://storage.ko-fi.com/cdn/kofi4.png?v=6';
        coffeeImg.setAttribute('border', '0');
        coffeeImg.alt = 'Buy Me a Coffee at ko-fi.com';

        coffeeLink.appendChild(coffeeImg);
        coffeeRow.appendChild(coffeeLink);

        coffeeLink.addEventListener('click', (e) => {
          e.preventDefault();
          if (typeof window !== 'undefined' && window.__TAURI__ && window.__TAURI__.core) {
            window.__TAURI__.core.invoke('open_external_url', { url: 'https://ko-fi.com/O5K12AQJGT' }).catch(() => {
              window.open('https://ko-fi.com/O5K12AQJGT', '_blank');
            });
          } else {
            window.open('https://ko-fi.com/O5K12AQJGT', '_blank');
          }
        });

        supportCard.appendChild(supportInfo);
        supportCard.appendChild(coffeeRow);
        contentArea.appendChild(supportCard);

        // Disclaimer Box
        const discBox = document.createElement('div');
        discBox.className = 'desktop-disclaimer-box';

        const discTitle = document.createElement('div');
        discTitle.className = 'desktop-disclaimer-title';
        discTitle.textContent = 'Disclaimer & Legal Notice';

        const discText = document.createElement('div');
        discText.textContent = isCalendar
          ? 'Desktop Calendar is an independent open-source wrapper created solely to provide a focused desktop window for Google Calendar. It has no affiliation, connection, or endorsement with Google LLC or Alphabet Inc. All Google Calendar trademarks, logos, web interfaces, and intellectual property remain the exclusive property of Google LLC.'
          : 'Desktop Mail is an independent open-source wrapper created solely to provide a focused desktop window for Gmail. It has no affiliation, connection, or endorsement with Google LLC or Alphabet Inc. All Gmail trademarks, logos, web interfaces, and intellectual property remain the exclusive property of Google LLC.';

        const discLiability = document.createElement('div');
        discLiability.style.marginTop = '8px';
        discLiability.style.fontSize = '11px';
        discLiability.style.opacity = '0.85';
        discLiability.textContent = 'NO WARRANTY: THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES, MISSED NOTIFICATIONS, OR OTHER LIABILITY ARISING FROM THE USE OF THIS SOFTWARE.';

        discBox.appendChild(discTitle);
        discBox.appendChild(discText);
        discBox.appendChild(discLiability);

        const noticeLink = document.createElement('button');
        noticeLink.className = 'desktop-about-link-btn';
        noticeLink.textContent = 'Review Welcome & Privacy Notice';
        noticeLink.addEventListener('click', () => {
          if (window.__DESKTOP_DIALOG_MODE__) {
            if (window.__desktop_open_dialog_mode) {
              window.__desktop_open_dialog_mode('welcome', true);
            }
            return;
          }
          closeSettingsDialog();
          showWelcomeSplash(true);
        });
        discBox.appendChild(noticeLink);

        contentArea.appendChild(discBox);
      }
    }

    tabs.forEach((tab) => {
      const navItem = document.createElement('div');
      navItem.className = 'desktop-settings-nav-item' + (tab.id === currentTab ? ' active' : '');
      navItem.appendChild(createSvgIcon(tab.icon));

      const label = document.createElement('span');
      label.textContent = tab.label;
      navItem.appendChild(label);

      navItem.addEventListener('click', () => {
        if (currentTab === tab.id) return;
        currentTab = tab.id;
        Object.keys(navItems).forEach((id) => {
          if (id === tab.id) {
            navItems[id].classList.add('active');
          } else {
            navItems[id].classList.remove('active');
          }
        });
        renderContent(tab.id);
      });

      navItems[tab.id] = navItem;
      nav.appendChild(navItem);
    });

    body.appendChild(nav);
    body.appendChild(mainPane);

    // Initial render
    renderContent(startTab);

    dialog.appendChild(body);
    overlay.appendChild(dialog);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeSettingsDialog();
      }
    });

    (document.body || document.documentElement).appendChild(overlay);
  }

  window.__desktop_open_dialog_mode = function(mode, isRevisit) {
    window.__DESKTOP_DIALOG_MODE__ = mode;
    if (mode === 'welcome') {
      const existingSettings = document.getElementById('desktop-settings-overlay');
      if (existingSettings) existingSettings.remove();
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('resize_dialog', { mode: 'welcome' }).catch(() => {});
      }
      if (!document.getElementById('desktop-splash-overlay')) {
        showWelcomeSplash(Boolean(isRevisit));
      }
      return;
    }
    const existingSplash = document.getElementById('desktop-splash-overlay');
    if (existingSplash) existingSplash.remove();
    const targetTab = (mode === 'about' || mode === 'privacy' || mode === 'accounts') ? mode : 'general';
    const existingSettings = document.getElementById('desktop-settings-overlay');
    if (!existingSettings) {
      openSettingsDialog(targetTab);
      return;
    }
    const navItems = existingSettings.querySelectorAll('.desktop-settings-nav-item');
    const tabOrder = ['general', 'accounts', 'privacy', 'about'];
    const idx = tabOrder.indexOf(targetTab);
    if (idx >= 0 && navItems[idx]) {
      navItems[idx].click();
    }
    const contentEl = existingSettings.querySelector('.desktop-settings-content');
    if (contentEl) {
      contentEl.scrollTop = 0;
    }
  };

  function closeSettingsDialog() {
    if (window.__DESKTOP_DIALOG_MODE__ && window.__TAURI__ && window.__TAURI__.core) {
      window.__TAURI__.core.invoke('close_dialog').catch(() => {});
      return;
    }
    const overlay = document.getElementById('desktop-settings-overlay');
    if (overlay) overlay.remove();
  }

  // Welcome & Privacy Notice Splash Screen (shown on very first load)
  function showWelcomeSplash(isRevisit) {
    if (document.getElementById('desktop-splash-overlay')) return;
    const existingSettings = document.getElementById('desktop-settings-overlay');
    if (existingSettings) existingSettings.remove();

    const overlay = document.createElement('div');
    overlay.id = 'desktop-splash-overlay';

    const dialog = document.createElement('div');
    dialog.id = 'desktop-splash-dialog';

    // Badge with app logo
    const badge = document.createElement('div');
    badge.className = 'desktop-splash-badge ' + (isCalendar ? 'calendar-theme' : 'mail-theme');
    const logoSvg = createSvgIcon(isCalendar ? 'calendar-logo' : 'mail-logo');
    logoSvg.setAttribute('width', '36');
    logoSvg.setAttribute('height', '36');
    badge.appendChild(logoSvg);

    // Title
    const title = document.createElement('h1');
    title.className = 'desktop-splash-title';
    title.textContent = isCalendar ? 'Welcome to Desktop Calendar' : 'Welcome to Desktop Mail';

    // Subtitle / Description
    const desc = document.createElement('p');
    desc.className = 'desktop-splash-desc';
    desc.textContent = isCalendar
      ? 'An independent, fast, and focused desktop experience for Calendar.'
      : 'An independent, fast, and focused desktop experience for Mail.';

    // Disclaimer & Privacy Highlights Cards
    const cards = document.createElement('div');
    cards.className = 'desktop-splash-cards';

    const items = [
      {
        icon: 'window',
        title: 'Independent Wrapper',
        desc: isCalendar
          ? 'Desktop Calendar is an unofficial desktop client created solely to provide a focused native window for Calendar.'
          : 'Desktop Mail is an unofficial desktop client created solely to provide a focused native window for Mail.'
      },
      {
        icon: 'shield',
        title: 'Privacy-First (No Tracking & No Logging)',
        desc: 'Strictly zero telemetry. The wrapper does not collect analytics, track your activity, or record background diagnostic logs.'
      },
      {
        icon: 'lock',
        title: 'Zero Data Access',
        desc: isCalendar
          ? 'The wrapper never reads, inspects, intercepts, or alters your calendar events, agendas, or account credentials.'
          : 'The wrapper never reads, inspects, intercepts, or alters your emails, messages, contacts, or account credentials.'
      },
      {
        icon: 'code',
        title: '100% Free & Open Source',
        desc: 'Built with Rust and Tauri. The complete source code is transparent, publicly auditable, and freely available on GitHub.'
      }
    ];

    items.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'desktop-splash-card-row';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'desktop-splash-card-icon';
      iconWrap.appendChild(createSvgIcon(item.icon));

      const textWrap = document.createElement('div');
      textWrap.className = 'desktop-splash-card-text';

      const head = document.createElement('div');
      head.className = 'desktop-splash-card-header';
      head.textContent = item.title;

      const body = document.createElement('div');
      body.className = 'desktop-splash-card-body';
      body.textContent = item.desc;

      textWrap.appendChild(head);
      textWrap.appendChild(body);
      row.appendChild(iconWrap);
      row.appendChild(textWrap);
      cards.appendChild(row);
    });

    // Action button
    const actionBtn = document.createElement('button');
    actionBtn.className = 'desktop-splash-btn ' + (isCalendar ? 'calendar-theme' : 'mail-theme');
    actionBtn.textContent = isRevisit ? 'Got It' : 'Get Started';

    function dismissSplash() {
      try {
        localStorage.setItem('desktop_first_run_completed', 'true');
        sessionStorage.setItem('desktop_first_run_completed', 'true');
        window.__desktop_first_run_completed = true;
      } catch (_) {}
      triggerAction('first_run_completed');
      overlay.classList.add('closing');
      setTimeout(() => {
        overlay.remove();
        if (window.__DESKTOP_DIALOG_MODE__ && window.__TAURI__ && window.__TAURI__.core) {
          window.__TAURI__.core.invoke('close_dialog').catch(() => {});
        }
      }, 200);
    }

    actionBtn.addEventListener('click', dismissSplash);

    dialog.appendChild(badge);
    dialog.appendChild(title);
    dialog.appendChild(desc);
    dialog.appendChild(cards);
    dialog.appendChild(actionBtn);

    overlay.appendChild(dialog);

    if (isRevisit) {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          dismissSplash();
        }
      });
    }

    const root = document.body || document.documentElement;
    if (root) {
      root.appendChild(overlay);
    }
  }

  function checkFirstRunSplash() {
    try {
      if (window.self !== window.top || window.parent !== window || window.frameElement) return;
      if (window.__desktop_first_run_completed) return;
      if (sessionStorage.getItem('desktop_first_run_completed') === 'true') return;
      if (localStorage.getItem('desktop_first_run_completed') === 'true') return;
      if (typeof window.__DESKTOP_FIRST_RUN__ !== 'undefined' && !window.__DESKTOP_FIRST_RUN__) return;

      showWelcomeSplash(false);
    } catch (_) {}
  }

  // Dropdown Menu System matching Gemini Desktop app
  let activeDropdown = null;
  let activeSubmenu = null;

  function closeSubmenu() {
    if (activeSubmenu) {
      activeSubmenu.remove();
      activeSubmenu = null;
    }
  }

  function closeMenu() {
    closeSubmenu();
    if (activeDropdown) {
      activeDropdown.remove();
      activeDropdown = null;
    }
  }

  function createSubmenu(parentItem, items) {
    closeSubmenu();

    const submenu = document.createElement('div');
    submenu.className = 'desktop-menu-dropdown desktop-submenu';

    items.forEach((itemDef) => {
      if (itemDef.separator) {
        const sep = document.createElement('div');
        sep.className = 'desktop-menu-separator';
        submenu.appendChild(sep);
        return;
      }

      const item = document.createElement('div');
      item.className = 'desktop-menu-item';

      const label = document.createElement('span');
      label.className = 'desktop-menu-item-label';
      label.textContent = itemDef.label;
      item.appendChild(label);

      if (itemDef.shortcut) {
        const sc = document.createElement('span');
        sc.className = 'desktop-menu-item-shortcut';
        sc.textContent = itemDef.shortcut;
        item.appendChild(sc);
      }

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMenu();
        if (itemDef.action) itemDef.action();
      });

      submenu.appendChild(item);
    });

    const rect = parentItem.getBoundingClientRect();
    submenu.style.top = rect.top + 'px';

    const subWidth = 190;
    if (rect.left - subWidth < 10) {
      submenu.style.left = (rect.right + 2) + 'px';
    } else {
      submenu.style.right = (window.innerWidth - rect.left + 2) + 'px';
    }

    (document.documentElement || document.body).appendChild(submenu);
    activeSubmenu = submenu;
  }

  function toggleMenu(anchorBtn) {
    if (activeDropdown) {
      closeMenu();
      return;
    }

    const dropdown = document.createElement('div');
    dropdown.id = 'desktop-menu-dropdown';
    dropdown.className = 'desktop-menu-dropdown';

    const menuStructure = [
      {
        label: 'File',
        subitems: [
          { label: 'Settings', action: () => openSettingsDialog() },
          { separator: true },
          { label: 'Exit', shortcut: 'Alt+F4', action: () => triggerAction('close') }
        ]
      },
      {
        label: 'Edit',
        subitems: [
          { label: 'Undo', shortcut: 'Ctrl+Z', action: () => document.execCommand('undo') },
          { label: 'Redo', shortcut: 'Ctrl+Y', action: () => document.execCommand('redo') },
          { separator: true },
          { label: 'Cut', shortcut: 'Ctrl+X', action: () => document.execCommand('cut') },
          { label: 'Copy', shortcut: 'Ctrl+C', action: () => document.execCommand('copy') },
          { label: 'Paste', shortcut: 'Ctrl+V', action: () => document.execCommand('paste') },
          { separator: true },
          { label: 'Select all', shortcut: 'Ctrl+A', action: () => document.execCommand('selectAll') }
        ]
      },
      {
        label: 'View',
        subitems: [
          { label: 'Reload', shortcut: 'Ctrl+R', action: () => window.location.reload() },
          { label: 'Force Reload', shortcut: 'Ctrl+Shift+R', action: () => window.location.reload(true) },
          { separator: true },
          { label: 'Actual size', shortcut: 'Ctrl+0', action: () => applyZoom(1.0) },
          { label: 'Zoom in', shortcut: 'Ctrl++', action: () => applyZoom(currentZoom + 0.1) },
          { label: 'Zoom out', shortcut: 'Ctrl+-', action: () => applyZoom(currentZoom - 0.1) },
          { separator: true },
          { label: 'Toggle full screen', shortcut: 'F11', action: () => triggerAction('fullscreen') }
        ]
      },
      {
        label: 'Window',
        subitems: [
          { label: 'Minimize', action: () => triggerAction('minimize') },
          { label: 'Maximize', action: () => triggerAction('maximize') }
        ]
      }
    ];

    menuStructure.forEach((category) => {
      const item = document.createElement('div');
      item.className = 'desktop-menu-item has-sub';

      const label = document.createElement('span');
      label.className = 'desktop-menu-item-label';
      label.textContent = category.label;
      item.appendChild(label);

      const arrow = document.createElement('span');
      arrow.className = 'desktop-menu-arrow';
      arrow.textContent = '›';
      item.appendChild(arrow);

      item.addEventListener('mouseenter', () => {
        createSubmenu(item, category.subitems);
      });

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        createSubmenu(item, category.subitems);
      });

      dropdown.appendChild(item);
    });

    const rect = anchorBtn.getBoundingClientRect();
    dropdown.style.top = (rect.bottom + 4) + 'px';
    dropdown.style.right = (window.innerWidth - rect.right) + 'px';

    (document.documentElement || document.body).appendChild(dropdown);
    activeDropdown = dropdown;
  }

  // Dismiss menu on outside clicks
  window.addEventListener('pointerdown', (e) => {
    if (activeDropdown || activeSubmenu) {
      const inDropdown = activeDropdown && activeDropdown.contains(e.target);
      const inSubmenu = activeSubmenu && activeSubmenu.contains(e.target);
      const menuBtn = document.getElementById('desktop-caption-menu');
      const inMenuBtn = menuBtn && menuBtn.contains(e.target);

      if (!inDropdown && !inSubmenu && !inMenuBtn) {
        closeMenu();
      }
    }
  });

  // Global Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('desktop-settings-overlay')) {
        closeSettingsDialog();
      } else if (activeDropdown) {
        closeMenu();
      }
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      if (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd') {
        e.preventDefault();
        applyZoom(currentZoom + 0.1);
      } else if (e.key === '-' || e.code === 'NumpadSubtract') {
        e.preventDefault();
        applyZoom(currentZoom - 0.1);
      } else if (e.key === '0' || e.code === 'Numpad0') {
        e.preventDefault();
        applyZoom(1.0);
      } else if (e.key === 'r' || e.key === 'R') {
        if (e.shiftKey) {
          e.preventDefault();
          window.location.reload(true);
        } else {
          e.preventDefault();
          window.location.reload();
        }
      }
    } else if (e.key === 'F11') {
      e.preventDefault();
      triggerAction('fullscreen');
    } else if (e.key === 'F5') {
      e.preventDefault();
      if (e.ctrlKey || e.shiftKey) {
        window.location.reload(true);
      } else {
        window.location.reload();
      }
    }
  });

  let titlebarMountInterval = null;
  function stopTitlebarMountInterval() {
    if (titlebarMountInterval !== null) {
      clearInterval(titlebarMountInterval);
      titlebarMountInterval = null;
    }
  }

  function createTitlebar() {
    if (window.__DESKTOP_DIALOG_MODE__) {
      if (!document.body) {
        setTimeout(createTitlebar, 16);
        return;
      }
      const mode = window.__DESKTOP_DIALOG_MODE__;
      if (!document.getElementById('desktop-settings-overlay') && !document.getElementById('desktop-splash-overlay')) {
        if (mode === 'welcome') {
          showWelcomeSplash(false);
        } else if (mode === 'about') {
          openSettingsDialog('about');
        } else {
          openSettingsDialog('general');
        }
      }
      if (document.getElementById('desktop-settings-overlay') || document.getElementById('desktop-splash-overlay')) {
        stopTitlebarMountInterval();
      }
      return;
    }
    if (!window.__DESKTOP_SHELL_ONLY__) {
      checkFirstRunSplash();
    }
    if (document.getElementById('desktop-custom-titlebar')) {
      updateAdaptiveTheme();
      stopTitlebarMountInterval();
      return;
    }

    const titlebar = document.createElement('div');
    titlebar.id = 'desktop-custom-titlebar';
    titlebar.setAttribute('data-tauri-drag-region', 'deep');

    // Contextual Back Button (shown only on standalone sub-views like "View entire message")
    const backBtn = document.createElement('button');
    backBtn.className = 'desktop-caption-btn back-btn';
    backBtn.id = 'desktop-caption-back';
    backBtn.title = 'Back (Alt+Left)';
    backBtn.setAttribute('aria-label', 'Back');
    backBtn.appendChild(createSvgIcon('back'));
    backBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      closeMenu();
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('navigate_back').catch(() => {});
      } else if (window.history.length > 1) {
        window.history.back();
      }
    });

    const dragArea = document.createElement('div');
    dragArea.id = 'desktop-custom-titlebar-drag';
    dragArea.setAttribute('data-tauri-drag-region', 'deep');

    const title = document.createElement('span');
    title.id = 'desktop-custom-titlebar-title';
    title.textContent = '';
    title.style.display = 'none';
    dragArea.appendChild(title);

    const controls = document.createElement('div');
    controls.id = 'desktop-custom-titlebar-controls';

    // Chrome-Style Update Pill Button (shown when a newer release is ready)
    const updatePill = document.createElement('button');
    updatePill.className = 'desktop-caption-update-pill ' + (isCalendar ? 'calendar-theme' : 'mail-theme');
    updatePill.id = 'desktop-caption-update-pill';
    updatePill.title = 'Update available';
    const pillIcon = createSvgIcon('update');
    pillIcon.setAttribute('width', '12');
    pillIcon.setAttribute('height', '12');
    updatePill.appendChild(pillIcon);
    const pillText = document.createElement('span');
    pillText.textContent = 'Update';
    updatePill.appendChild(pillText);

    if (activeUpdateInfo) {
      updatePill.style.display = 'inline-flex';
      updatePill.title = 'Update available (v' + activeUpdateInfo.version + ')';
    }

    updatePill.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (activeUpdateInfo && activeUpdateInfo.url) {
        window.open(activeUpdateInfo.url, '_blank');
      }
    });

    // Add Account (+) Button
    const addAccountBtn = document.createElement('button');
    addAccountBtn.className = 'desktop-caption-btn add-account';
    addAccountBtn.id = 'desktop-caption-add-account';
    addAccountBtn.title = 'Add Google account';
    addAccountBtn.appendChild(createSvgIcon('plus'));

    // Jira-style Overlapping Account Avatar Stack (visible only when 2+ accounts exist)
    const accountStack = document.createElement('div');
    accountStack.id = 'desktop-account-stack';

    // Hamburger Menu Button (3 horizontal lines)
    const menuBtn = document.createElement('button');
    menuBtn.className = 'desktop-caption-btn menu';
    menuBtn.id = 'desktop-caption-menu';
    menuBtn.title = 'Menu';
    menuBtn.appendChild(createSvgIcon('menu'));

    const minBtn = document.createElement('button');
    minBtn.className = 'desktop-caption-btn';
    minBtn.id = 'desktop-caption-min';
    minBtn.title = 'Minimize';
    minBtn.appendChild(createSvgIcon('min'));

    const maxBtn = document.createElement('button');
    maxBtn.className = 'desktop-caption-btn';
    maxBtn.id = 'desktop-caption-max';
    maxBtn.title = 'Maximize';
    maxBtn.appendChild(createSvgIcon('max'));

    const closeBtn = document.createElement('button');
    closeBtn.className = 'desktop-caption-btn close';
    closeBtn.id = 'desktop-caption-close';
    closeBtn.title = 'Close';
    closeBtn.appendChild(createSvgIcon('close'));

    controls.appendChild(updatePill);
    controls.appendChild(addAccountBtn);
    controls.appendChild(accountStack);
    controls.appendChild(menuBtn);
    controls.appendChild(minBtn);
    controls.appendChild(maxBtn);
    controls.appendChild(closeBtn);

    titlebar.appendChild(backBtn);
    titlebar.appendChild(dragArea);
    titlebar.appendChild(controls);

    const root = document.documentElement || document.body;
    if (root) {
      root.appendChild(titlebar);
      stopTitlebarMountInterval();
    }
    updateAdaptiveTheme();
    renderTitlebarAccountStack();
    if (window.__DESKTOP_SHELL_ONLY__ || window.__DESKTOP_DIALOG_MODE__) {
      fetchInitialAccountsState();
    }

    // Action handlers
    addAccountBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      closeMenu();
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('add_account').catch(() => {});
      }
    });
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (window.__DESKTOP_SHELL_ONLY__ && window.__TAURI__ && window.__TAURI__.core) {
        const rect = menuBtn.getBoundingClientRect();
        window.__TAURI__.core.invoke('show_app_menu', {
          x: Math.round(rect.left),
          y: 32
        }).catch(() => {});
        return;
      }
      toggleMenu(menuBtn);
    });

    minBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      closeMenu();
      triggerAction('minimize');
    });

    maxBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      closeMenu();
      triggerAction('maximize');
    });

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      closeMenu();
      triggerAction('close');
    });

    dragArea.addEventListener('mousedown', (e) => {
      if (e.button === 0 && e.detail === 1) {
        closeMenu();
        triggerAction('drag');
      }
    });

    dragArea.addEventListener('dblclick', (e) => {
      if (e.button === 0) {
        e.stopPropagation();
        e.preventDefault();
        closeMenu();
        triggerAction('maximize');
      }
    });
  }

  createTitlebar();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createTitlebar);
  }
  if (!document.getElementById('desktop-custom-titlebar') &&
      !(window.__DESKTOP_DIALOG_MODE__ && (document.getElementById('desktop-settings-overlay') || document.getElementById('desktop-splash-overlay')))) {
    titlebarMountInterval = setInterval(createTitlebar, 1500);
  }

  // Initialize background update checker
  initAutoUpdateChecker();

  // Windows 11 Personalization Accent Color: Enabled and applied by default
  function initAccentColorSync() {
    try {
      const styleEl = document.getElementById('desktop-accent-theme');
      if (styleEl) {
        styleEl.disabled = false;
      }
    } catch (_) {}
  }
  initAccentColorSync();

  window.__desktop_set_back_visible = function(visible) {
    const btn = document.getElementById('desktop-caption-back');
    if (btn) {
      if (visible) {
        btn.classList.add('visible');
      } else {
        btn.classList.remove('visible');
      }
    }
  };

  // Expose UI methods for runtime interactions and headless UI testing
  window.__desktop_ui = {
    openSettings: function(tab) { openSettingsDialog(tab); },
    showWelcome: function(isRevisit) { showWelcomeSplash(isRevisit); },
    closeSettings: closeSettingsDialog,
    checkForUpdates: function(silent) { return checkForUpdates(silent); },
    showUpdateBanner: function(version, url) {
      const ver = version || '0.9.0';
      const targetUrl = url || ('https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v' + ver);
      activeUpdateInfo = { version: ver, tag: 'v' + ver, url: targetUrl };
      updateTitlebarPill(ver, targetUrl);
      showUpdateBanner(ver, targetUrl);
    },
    dismissUpdateBanner: function() {
      dismissUpdateBanner(activeUpdateInfo ? activeUpdateInfo.version : null);
    },
    getAccentColor: function() {
      return (typeof window !== 'undefined' && window.__DESKTOP_ACCENT_COLOR__) || null;
    },
    applyAccentColor: function(color) {
      if (!color || !color.hex) return;
      window.__DESKTOP_ACCENT_COLOR__ = color;
      let styleEl = document.getElementById('desktop-accent-theme');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'desktop-accent-theme';
        (document.head || document.documentElement).appendChild(styleEl);
      }
      const r = color.r !== undefined ? color.r : 0;
      const g = color.g !== undefined ? color.g : 120;
      const b = color.b !== undefined ? color.b : 212;
      styleEl.textContent = ':root, :root:root, html { --win11-accent: ' + color.hex + ' !important; --win11-wrapper-accent: ' + color.hex + ' !important; --win11-wrapper-accent-rgb: ' + r + ', ' + g + ', ' + b + ' !important; --win11-wrapper-accent-subtle: rgba(' + r + ', ' + g + ', ' + b + ', 0.12) !important; --win11-wrapper-accent-subtle-dark: rgba(' + r + ', ' + g + ', ' + b + ', 0.24) !important; }\n' +
        '.desktop-toggle-switch.on, #desktop-settings-dialog .desktop-toggle-switch.on { background: ' + color.hex + ' !important; border-color: ' + color.hex + ' !important; }\n' +
        '#desktop-settings-dialog .desktop-settings-nav-item.active::before { background: ' + color.hex + ' !important; }\n' +
        '#desktop-settings-dialog .desktop-settings-done-btn { background: ' + color.hex + ' !important; }';
      styleEl.disabled = false;
    }
  };
})();
