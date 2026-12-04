/**
 * Custom Floating Menu Window (Option 1)
 * Pure DOM + SVG (zero innerHTML, Trusted Types CSP compliant).
 */
(function initFloatingMenu() {
  const svgNS = 'http://www.w3.org/2000/svg';

  function createMenuSvg(type) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('shape-rendering', 'geometricPrecision');

    const paths = {
      reload: ['M13.5 8a5.5 5.5 0 1 1-1.4-3.65', 'M13.5 2.5v2.75h-2.75'],
      zoom: ['M10.5 10.5L14 14'],
      fullscreen: ['M2.5 6V2.5H6', 'M10 2.5h3.5V6', 'M13.5 10v3.5H10', 'M6 13.5H2.5V10'],
      settings: ['M8 1.5v1.8', 'M8 12.7v1.8', 'M1.5 8h1.8', 'M12.7 8h1.8', 'M3.4 3.4l1.3 1.3', 'M11.3 11.3l1.3 1.3', 'M3.4 12.6l1.3-1.3', 'M11.3 4.7l1.3-1.3'],
      about: ['M8 7.5v3.5', 'M8 5h.01'],
      exit: ['M6 13.5H3.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1H6', 'M10.5 11l3-3-3-3', 'M13.5 8H6']
    };

    if (type === 'zoom') {
      const c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('cx', '7');
      c.setAttribute('cy', '7');
      c.setAttribute('r', '4.5');
      svg.appendChild(c);
    } else if (type === 'settings') {
      svg.setAttribute('stroke-width', '1.4');
      const c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('cx', '8');
      c.setAttribute('cy', '8');
      c.setAttribute('r', '2.5');
      svg.appendChild(c);
    } else if (type === 'about') {
      const c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('cx', '8');
      c.setAttribute('cy', '8');
      c.setAttribute('r', '6');
      svg.appendChild(c);
    }

    (paths[type] || []).forEach((d) => {
      const p = document.createElementNS(svgNS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    });
    return svg;
  }

  function invokeCmd(cmd, args) {
    if (window.__TAURI__ && window.__TAURI__.core) {
      return window.__TAURI__.core.invoke(cmd, args || {}).catch(() => {});
    }
    return Promise.resolve();
  }

  let zoomValBtn = null;

  window.__desktop_set_menu_zoom = function(percent) {
    if (zoomValBtn) {
      zoomValBtn.textContent = Math.round(percent) + '%';
    }
  };

  function buildMenu() {
    if (!document.body) {
      setTimeout(buildMenu, 16);
      return;
    }
    if (document.getElementById('desktop-floating-menu')) return;

    const menu = document.createElement('div');
    menu.id = 'desktop-floating-menu';
    menu.setAttribute('role', 'menu');

    function addItem(iconType, labelText, kbdText, actionId, isDanger) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'desktop-fmenu-item' + (isDanger ? ' danger' : '');
      btn.setAttribute('data-menu-action', actionId);

      const left = document.createElement('span');
      left.className = 'desktop-fmenu-left';
      left.appendChild(createMenuSvg(iconType));
      const textSpan = document.createElement('span');
      textSpan.textContent = labelText;
      left.appendChild(textSpan);
      btn.appendChild(left);

      if (kbdText) {
        const kbd = document.createElement('span');
        kbd.className = 'desktop-fmenu-kbd';
        kbd.textContent = kbdText;
        btn.appendChild(kbd);
      }

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        invokeCmd('menu_action', { action: actionId });
      });

      menu.appendChild(btn);
    }

    function addSep() {
      const sep = document.createElement('div');
      sep.className = 'desktop-fmenu-sep';
      menu.appendChild(sep);
    }

    addItem('reload', 'Reload', 'Ctrl+R', 'reload', false);

    // Inline Zoom Row
    const zoomRow = document.createElement('div');
    zoomRow.className = 'desktop-fmenu-zoom-row';

    const zoomLeft = document.createElement('span');
    zoomLeft.className = 'desktop-fmenu-left';
    zoomLeft.appendChild(createMenuSvg('zoom'));
    const zoomLabel = document.createElement('span');
    zoomLabel.textContent = 'Zoom';
    zoomLeft.appendChild(zoomLabel);
    zoomRow.appendChild(zoomLeft);

    const zoomControls = document.createElement('span');
    zoomControls.className = 'desktop-fmenu-zoom-controls';

    const zoomOutBtn = document.createElement('button');
    zoomOutBtn.type = 'button';
    zoomOutBtn.className = 'desktop-fmenu-zoom-btn';
    zoomOutBtn.id = 'desktop-fmenu-zoom-out';
    zoomOutBtn.title = 'Zoom Out (Ctrl+-)';
    zoomOutBtn.textContent = '−';
    zoomOutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      invokeCmd('menu_zoom', { delta: -0.1 }).then((pct) => {
        if (typeof pct === 'number') window.__desktop_set_menu_zoom(pct);
      });
    });

    zoomValBtn = document.createElement('button');
    zoomValBtn.type = 'button';
    zoomValBtn.className = 'desktop-fmenu-zoom-val';
    zoomValBtn.id = 'desktop-fmenu-zoom-reset';
    zoomValBtn.title = 'Reset Zoom (Ctrl+0)';
    zoomValBtn.textContent = '100%';
    zoomValBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      invokeCmd('menu_zoom_reset').then((pct) => {
        window.__desktop_set_menu_zoom(typeof pct === 'number' ? pct : 100);
      });
    });

    const zoomInBtn = document.createElement('button');
    zoomInBtn.type = 'button';
    zoomInBtn.className = 'desktop-fmenu-zoom-btn';
    zoomInBtn.id = 'desktop-fmenu-zoom-in';
    zoomInBtn.title = 'Zoom In (Ctrl++)';
    zoomInBtn.textContent = '+';
    zoomInBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      invokeCmd('menu_zoom', { delta: 0.1 }).then((pct) => {
        if (typeof pct === 'number') window.__desktop_set_menu_zoom(pct);
      });
    });

    zoomControls.appendChild(zoomOutBtn);
    zoomControls.appendChild(zoomValBtn);
    zoomControls.appendChild(zoomInBtn);
    zoomRow.appendChild(zoomControls);
    menu.appendChild(zoomRow);

    addItem('fullscreen', 'Fullscreen', 'F11', 'fullscreen', false);
    addSep();
    addItem('settings', 'Settings...', '', 'settings', false);
    addItem('about', 'About', '', 'about', false);
    addSep();
    addItem('exit', 'Exit', 'Alt+F4', 'exit', true);

    document.body.appendChild(menu);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      invokeCmd('close_menu');
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', buildMenu);
  }
  buildMenu();
})();
