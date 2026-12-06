/**
 * First-run Welcome & Privacy Notice splash overlay.
 * Uses strict DOM methods (no innerHTML) to comply with Trusted Types CSP.
 */
(function(NS) {
  if (NS.__welcomeSplashLoaded) return;
  NS.__welcomeSplashLoaded = true;

  const isCalendar = NS.isCalendar;
  const createSvgIcon = NS.createSvgIcon;
  const triggerAction = NS.triggerAction;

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

  NS.showWelcomeSplash = showWelcomeSplash;
  NS.checkFirstRunSplash = checkFirstRunSplash;

  window.__desktop_ui = window.__desktop_ui || {};
  window.__desktop_ui.showWelcome = function(isRevisit) { showWelcomeSplash(isRevisit); };
})(window.__desktop = window.__desktop || {});
