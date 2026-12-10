/**
 * 32px frameless Windows 11 titlebar overlay, adaptive theme, account stack,
 * zoom controls, and global keyboard shortcuts.
 * Uses strict DOM methods (no innerHTML) to comply with Trusted Types CSP.
 */
(function initTitlebarOverlay(NS) {
  if (NS.__shellTitlebarLoaded) return;
  NS.__shellTitlebarLoaded = true;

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

  const isCalendar = NS.isCalendar;
  const createSvgIcon = NS.createSvgIcon;
  const triggerAction = NS.triggerAction;
  const initAccentColorSync = NS.initAccentColorSync;
  const createAvatarContent = NS.createAvatarContent;
  const fetchInitialAccountsState = NS.fetchInitialAccountsState;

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

      let isDarkTheme = false;

      if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        isDarkTheme = true;
      }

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

  let m1CommitTimer = null;
  let lastM1BgColor = null;

  function clearM1Layer() {
    if (m1CommitTimer) {
      clearTimeout(m1CommitTimer);
      m1CommitTimer = null;
    }
    const existing = document.getElementById('desktop-titlebar-m1-layer');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function ensureM1Layer(titlebar) {
    let layer = document.getElementById('desktop-titlebar-m1-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'desktop-titlebar-m1-layer';
      layer.setAttribute('aria-hidden', 'true');
      titlebar.insertBefore(layer, titlebar.firstChild);
    }
    return layer;
  }

  window.__desktop_shell_set_theme = function(isDark, bgColor, isLoading) {
    const titlebar = document.getElementById('desktop-custom-titlebar');
    if (!titlebar) return;

    if (isLoading) {
      if (m1CommitTimer) return; // Don't interrupt an active sweep
      const layer = ensureM1Layer(titlebar);
      if (!layer.querySelector('.desktop-titlebar-m1-reflect')) {
        const refl = document.createElement('div');
        refl.className = 'desktop-titlebar-m1-reflect';
        layer.appendChild(refl);
      }
      return;
    }

    const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (bgColor && typeof bgColor === 'string') {
      const currentBg = titlebar.style.backgroundColor;
      if (prefersReduced || currentBg === bgColor) {
        lastM1BgColor = bgColor;
        clearM1Layer();
        titlebar.style.setProperty('background-color', bgColor, 'important');
      } else if (lastM1BgColor !== bgColor || !m1CommitTimer) {
        lastM1BgColor = bgColor;
        if (m1CommitTimer) {
          clearTimeout(m1CommitTimer);
          m1CommitTimer = null;
        }
        // Keep any active .desktop-titlebar-m1-reflect running underneath so there is zero snap-back
        const layer = ensureM1Layer(titlebar);
        const oldSweeps = layer.querySelectorAll('.desktop-titlebar-m1-sweep');
        for (let i = 0; i < oldSweeps.length; i++) {
          layer.removeChild(oldSweeps[i]);
        }

        const sweep = document.createElement('div');
        sweep.className = 'desktop-titlebar-m1-sweep';
        sweep.style.setProperty('--desktop-m1-color', bgColor);
        layer.appendChild(sweep);

        const refl = layer.querySelector('.desktop-titlebar-m1-reflect');
        if (refl) {
          refl.style.opacity = '0';
        }

        m1CommitTimer = setTimeout(() => {
          m1CommitTimer = null;
          titlebar.style.setProperty('background-color', bgColor, 'important');
          const removeLayer = () => {
            if (layer.parentNode) {
              layer.parentNode.removeChild(layer);
            }
          };
          if (typeof window.requestAnimationFrame === 'function') {
            window.requestAnimationFrame(removeLayer);
          } else {
            removeLayer();
          }
        }, 1800);
      }
    } else {
      lastM1BgColor = null;
      clearM1Layer();
      titlebar.style.removeProperty('background-color');
    }

    if (isCalendar) {
      titlebar.classList.toggle('dark-mode', Boolean(isDark));
    } else {
      titlebar.classList.toggle('mail-light-mode', !isDark);
      titlebar.classList.toggle('dark-mode', Boolean(isDark));
    }
  };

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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if (currentZoom !== 1.0) applyZoom(currentZoom);
    });
  } else {
    if (currentZoom !== 1.0) applyZoom(currentZoom);
  }

  function renderTitlebarAccountStack() {
    const stack = document.getElementById('desktop-account-stack');
    if (!stack) return;

    while (stack.firstChild) {
      stack.removeChild(stack.firstChild);
    }

    const accountsState = NS.getAccountsState ? NS.getAccountsState() : null;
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

      if (!isCalendar && acc.unread_count > 0) {
        const dot = document.createElement('span');
        dot.className = 'desktop-account-unread-dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }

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

  NS._renderTitlebarAccountStack = renderTitlebarAccountStack;

  // Global Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (document.getElementById('desktop-settings-overlay') && NS.closeSettingsDialog) {
        NS.closeSettingsDialog();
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
      stopTitlebarMountInterval();
      return;
    }
    if (!window.__DESKTOP_SHELL_ONLY__ && NS.checkFirstRunSplash) {
      NS.checkFirstRunSplash();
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

    const activeUpdateInfo = NS.getActiveUpdateInfo ? NS.getActiveUpdateInfo() : null;
    if (activeUpdateInfo) {
      updatePill.style.display = 'inline-flex';
      updatePill.title = activeUpdateInfo.readyToInstall
        ? ('Restart to update (v' + activeUpdateInfo.version + ')')
        : ('Update available (v' + activeUpdateInfo.version + ')');
    }

    updatePill.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      const info = NS.getActiveUpdateInfo ? NS.getActiveUpdateInfo() : null;
      if (info && info.readyToInstall && NS.triggerRestartToUpdate) {
        NS.triggerRestartToUpdate();
        return;
      }
      if (info && info.url) {
        window.open(info.url, '_blank');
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
    if (window.__DESKTOP_SHELL_ONLY__) {
      fetchInitialAccountsState();
    }

    // Action handlers
    addAccountBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (window.__TAURI__ && window.__TAURI__.core) {
        window.__TAURI__.core.invoke('add_account').catch(() => {});
      }
    });

    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      if (window.__TAURI__ && window.__TAURI__.core) {
        const rect = menuBtn.getBoundingClientRect();
        window.__TAURI__.core.invoke('show_app_menu', {
          x: Math.round(rect.left),
          y: 32
        }).catch(() => {});
      }
    });

    minBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      triggerAction('minimize');
    });

    maxBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      triggerAction('maximize');
    });

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      e.preventDefault();
      triggerAction('close');
    });

    dragArea.addEventListener('mousedown', (e) => {
      if (e.button === 0 && e.detail === 1) {
        triggerAction('drag');
      }
    });

    dragArea.addEventListener('dblclick', (e) => {
      if (e.button === 0) {
        e.stopPropagation();
        e.preventDefault();
        triggerAction('maximize');
      }
    });
  }

  createTitlebar();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', createTitlebar);
  }
  if (!document.getElementById('desktop-custom-titlebar') && !window.__DESKTOP_DIALOG_MODE__) {
    titlebarMountInterval = setInterval(createTitlebar, 1500);
  }
  if (window.__DESKTOP_SHELL_ONLY__ && window.__TAURI__ && window.__TAURI__.core) {
    window.__TAURI__.core.invoke('get_shell_theme_state')
      .then((state) => {
        if (state && (state.is_loading || state.bg_color)) {
          window.__desktop_shell_set_theme(Boolean(state.is_dark), state.bg_color || null, Boolean(state.is_loading));
        }
      })
      .catch(() => {});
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
})(window.__desktop = window.__desktop || {});
