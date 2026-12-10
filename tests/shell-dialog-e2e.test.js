const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('jsdom');

console.log('Running Dual-WebView Shell, Native Menu & Child Dialog E2E Tests...');

const root = path.resolve(__dirname, '..');
const calLibRs = fs.readFileSync(path.join(root, 'apps/desktop-calendar/src-tauri/src/lib.rs'), 'utf8');
const mailLibRs = fs.readFileSync(path.join(root, 'apps/desktop-mail/src-tauri/src/lib.rs'), 'utf8');
const coreHostRs = fs.readFileSync(path.join(root, 'crates/core/src/host.rs'), 'utf8');
const titlebarScript = [
  fs.readFileSync(path.join(root, 'shared/scripts/svg-icons.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared/scripts/update-checker.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared/scripts/welcome-splash.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared/scripts/settings-dialog.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared/scripts/shell-titlebar.js'), 'utf8')
].join('\n');
const shellCss = fs.readFileSync(path.join(root, 'shared/styles/shell.css'), 'utf8');
const win11ThemeCss = fs.readFileSync(path.join(root, 'shared/styles/win11-theme.css'), 'utf8');

// ============================================================================
// 1. Verify Floating Menu Window & Mica Backdrop in Shared Core Host
// ============================================================================
console.log('\n[1/4] Verifying floating menu window, off-thread dialog spawn, and Mica backdrop...');
assert(calLibRs.includes('run_desktop_app'), 'Desktop Calendar must delegate to run_desktop_app');
assert(mailLibRs.includes('run_desktop_app'), 'Desktop Mail must delegate to run_desktop_app');
for (const [name, src] of [['Core Host', coreHostRs]]) {
  // Single Settings/About actions (no duplicates, no New Event/New Message)
  assert(!src.includes('app_settings_top'), `${name} must NOT duplicate Settings at top level`);
  assert(!src.includes('file_new_event'), `${name} must NOT have New Event menu item`);
  assert(!src.includes('file_new_message'), `${name} must NOT have New Message menu item`);

  // Verify Option 1 floating "menu" WebView window & commands
  assert(src.includes('ensure_menu_window_impl'), `${name} must define ensure_menu_window_impl`);
  assert(src.includes('WebviewWindowBuilder::new(app, "menu"'), `${name} must build floating "menu" WebviewWindow`);
  assert(src.includes('WindowEvent::Focused(false)'), `${name} floating menu must auto-hide on focus loss`);
  assert(src.includes('commands::menu_action'), `${name} must register menu_action command`);
  assert(src.includes('commands::menu_zoom'), `${name} must register menu_zoom command`);
  assert(src.includes('commands::menu_zoom_reset'), `${name} must register menu_zoom_reset command`);
  assert(src.includes('commands::close_menu'), `${name} must register close_menu command`);

  // Ensure dialog window creation is spawned off the main thread and pre-warmed
  assert(src.includes('open_dialog_window_impl(&app_dlg, "settings", false, true);'), `${name} must spawn Settings dialog off main thread`);
  assert(src.includes('open_dialog_window_impl(&app_dlg, "about", false, true);'), `${name} must spawn About dialog off main thread`);
  assert(src.includes('open_dialog_window_impl(&app_prewarm, "settings", false, false);'), `${name} must pre-warm hidden dialog window for instant opening`);

  // Ensure Option 1: Windows 11 Mica + transparent main window + transparent shell webview
  assert(src.includes('WindowBackdrop::Mica'), `${name} must apply WindowBackdrop::Mica`);
  assert(src.includes('.transparent(true)'), `${name} must configure transparent(true) for Mica`);
  assert(src.includes('.owner_raw(hwnd)'), `${name} must use owner_raw(hwnd) for dialog window so it floats above WebView2`);
  assert(!src.includes('.parent_raw(hwnd)'), `${name} must NOT use parent_raw(hwnd) (WS_CHILD hides behind WebView2)`);

  // Ensure zero-reload overlay "subview" is wired in on_navigation, on_new_window, and navigate_back
  assert(src.includes('is_overlay_subview_url'), `${name} must check is_overlay_subview_url in navigation handlers`);
  assert(src.includes('WebviewBuilder::new("subview"'), `${name} must spawn in-window overlay subview`);
  assert(src.includes('app.get_webview("subview").is_some()'), `${name} navigate_back must close overlay subview without reloading main SPA`);
  assert(src.includes('is_standalone_subview_url(url_str,'), `${name} must auto-close overlay subview when returning to main SPA`);

  // Ensure single-instance, one-window-only, and AUMID attachment are wired
  assert(src.includes('tauri_plugin_single_instance::init'), `${name} must enforce single instance via tauri_plugin_single_instance::init`);
  assert(src.includes('url.scheme() != "about" && url.scheme() != "javascript"'), `${name} must guard about:/javascript: in on_new_window`);
  assert(src.includes('set_window_relaunch_properties'), `${name} must set window AUMID & relaunch properties`);
  assert(src.includes('apply_window_rounded_corners_win32'), `${name} must apply hardware-antialiased DWM rounded corners to dialog window`);
}
console.log('PASS: Native menu, off-thread dialog spawn, and Mica backdrop verified for both apps.');

// ============================================================================
// 2. Verify Shell WebView Renders on tauri.localhost & Invokes show_app_menu
// ============================================================================
console.log('\n[2/4] Verifying Shell WebView on tauri.localhost...');
{
  const dom = new JSDOM('<!DOCTYPE html><html><head><title>Desktop Shell</title></head><body></body></html>', {
    url: 'https://tauri.localhost/shell.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;
  const { document } = window;

  const invoked = [];
  window.APP_KIND = 'mail';
  window.PRIMARY_HOST = 'mail.google.com';
  window.__DESKTOP_SHELL_ONLY__ = true;
  window.__DESKTOP_FIRST_RUN__ = false;
  window.fetch = () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
  window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        invoked.push({ cmd, args });
        return Promise.resolve();
      }
    }
  };

  const styleEl = document.createElement('style');
  styleEl.textContent = shellCss;
  document.head.appendChild(styleEl);
  window.eval(titlebarScript);

  const titlebar = document.getElementById('desktop-custom-titlebar');
  assert(titlebar, 'Titlebar must render inside shell.html on tauri.localhost');
  const menuBtn = document.getElementById('desktop-caption-menu');
  assert(menuBtn, 'Menu button must exist in shell.html');
  menuBtn.click();

  const menuCall = invoked.find((c) => c.cmd === 'show_app_menu');
  assert(menuCall, 'Clicking menu button in shell mode must invoke show_app_menu');
  assert.strictEqual(menuCall.args.y, 32, 'Popup menu y coordinate must be 32');

  const minBtn = document.getElementById('desktop-caption-min');
  minBtn.click();
  assert(invoked.some((c) => c.cmd === 'minimize_window'), 'Minimize button must invoke minimize_window');

  // Verify contextual Back button in shell.html
  const backBtn = document.getElementById('desktop-caption-back');
  assert(backBtn, 'Contextual Back button must exist in shell.html');
  assert(!backBtn.classList.contains('visible'), 'Contextual Back button must be hidden by default');
  assert(backBtn.querySelector('svg'), 'Contextual Back button must render an SVG arrow icon');
  assert.strictEqual(backBtn.querySelector('svg').getAttribute('shape-rendering'), 'geometricPrecision', 'SVG icons must use geometricPrecision for crisp Retina rendering');
  assert(shellCss.includes('-webkit-font-smoothing: antialiased'), 'shell.css must enable antialiased font smoothing');
  assert(win11ThemeCss.includes('text-rendering: optimizeLegibility'), 'win11-theme.css must enable optimizeLegibility');
  assert(win11ThemeCss.includes('min-width: 154px'), 'win11-theme.css must lock .desktop-test-notif-btn min-width to prevent layout jump');
  assert(shellCss.includes('#desktop-caption-back.visible'), 'shell.css must define visible state for contextual Back button');
  window.__desktop_set_back_visible(true);
  assert(backBtn.classList.contains('visible'), '__desktop_set_back_visible(true) must show Back button');
  backBtn.click();
  assert(invoked.some((c) => c.cmd === 'navigate_back'), 'Clicking Back button must invoke navigate_back');
  window.__desktop_set_back_visible(false);
  assert(!backBtn.classList.contains('visible'), '__desktop_set_back_visible(false) must hide Back button');
  console.log('PASS: Shell WebView renders on tauri.localhost and dispatches native commands.');
}

// ============================================================================
// 3. Verify Dialog WebView Renders Settings, About, and Welcome Modes
// ============================================================================
console.log('\n[3/4] Verifying Child Dialog WebView modes (settings, about, welcome)...');
for (const mode of ['settings', 'about', 'welcome']) {
  const dom = new JSDOM('<!DOCTYPE html><html class="desktop-dialog-window"><head><title>Desktop Dialog</title></head><body></body></html>', {
    url: 'https://tauri.localhost/dialog.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;
  const { document } = window;
  const invoked = [];

  window.APP_KIND = 'calendar';
  window.PRIMARY_HOST = 'calendar.google.com';
  window.__DESKTOP_DIALOG_MODE__ = mode;
  window.__DESKTOP_FIRST_RUN__ = mode === 'welcome';
  window.fetch = () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
  window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        invoked.push({ cmd, args });
        return Promise.resolve();
      }
    }
  };

  const styleEl = document.createElement('style');
  styleEl.textContent = shellCss + '\n' + win11ThemeCss;
  document.head.appendChild(styleEl);
  window.eval(titlebarScript);

  if (mode === 'welcome') {
    const splash = document.getElementById('desktop-splash-dialog');
    assert(splash, 'Welcome dialog must render in welcome mode');
    const actionBtn = splash.querySelector('.desktop-splash-btn');
    assert(actionBtn, 'Welcome dialog must have Get Started button');
    actionBtn.click();
    assert(invoked.some((c) => c.cmd === 'mark_first_run_completed'), 'Dismissing welcome must invoke mark_first_run_completed');
  } else {
    const dialog = document.getElementById('desktop-settings-dialog');
    assert(dialog, `Settings/About dialog must render in ${mode} mode`);
    if (mode === 'settings') {
      const contentEl = dialog.querySelector('.desktop-settings-content');
      contentEl.scrollTop = 240;
      const navItems = dialog.querySelectorAll('.desktop-settings-nav-item');
      navItems[1].click();
      const accountsDesc = dialog.querySelector('.desktop-settings-section-desc');
      assert(
        accountsDesc && accountsDesc.textContent.includes('Manage connected Google accounts'),
        'Accounts tab must display a gray section description'
      );
      navItems[2].click();
      assert.strictEqual(contentEl.scrollTop, 0, 'Switching settings tabs must reset scrollTop to 0');
      contentEl.scrollTop = 180;
      window.__desktop_open_dialog_mode('general');
      assert.strictEqual(contentEl.scrollTop, 0, 'Reopening dialog mode must reset scrollTop to 0');
      assert(!dialog.textContent.includes('Taskbar Unread Badge'), 'Calendar Settings must NOT show Taskbar Unread Badge toggle');
      const regBtn = Array.from(dialog.querySelectorAll('.desktop-settings-action-btn')).find(
        (b) => b.textContent === 'Register Associations'
      );
      assert(regBtn, 'General tab must render Register Associations button');
      regBtn.click();
      assert.strictEqual(regBtn.textContent, 'Registering...', 'Clicking Register Associations must show Registering... feedback');
      assert(invoked.some((c) => c.cmd === 'register_app_protocols'), 'Clicking Register Associations must invoke register_app_protocols');
    }
    if (mode === 'about') {
      assert(dialog.textContent.includes('Desktop Calendar'), 'About mode must display Desktop Calendar info');
      const aboutDesc = dialog.querySelector('.desktop-settings-section-desc');
      assert(
        aboutDesc && aboutDesc.textContent.includes('independent, unofficial wrapper'),
        'About mode must display short disclaimer subtitle under the title'
      );
      const noticeLink = dialog.querySelector('.desktop-about-link-btn');
      assert(noticeLink, 'About mode must render Review Welcome & Privacy Notice link');
      const closeCallsBefore = invoked.filter((c) => c.cmd === 'close_dialog').length;
      noticeLink.click();
      const closeCallsAfter = invoked.filter((c) => c.cmd === 'close_dialog').length;
      assert.strictEqual(closeCallsAfter, closeCallsBefore, 'Clicking Review Welcome & Privacy Notice in standalone dialog must NOT hide/close the dialog window');
      const splash = document.getElementById('desktop-splash-overlay');
      assert(splash, 'Clicking Review Welcome & Privacy Notice must open the Welcome & Privacy Notice splash inside the dialog window');
      assert(invoked.some((c) => c.cmd === 'resize_dialog' && c.args && c.args.mode === 'welcome'), 'Clicking Review Welcome & Privacy Notice must resize dialog to welcome dimensions');
      const gotItBtn = splash.querySelector('.desktop-splash-btn');
      assert(gotItBtn && gotItBtn.textContent === 'Got It', 'Revisited Welcome splash must show Got It button');
      gotItBtn.click();
    } else {
      const closeBtn = dialog.querySelector('.desktop-settings-close-btn');
      assert(closeBtn, 'Settings/About dialog must have Close button');
      closeBtn.click();
      assert(invoked.some((c) => c.cmd === 'close_dialog'), 'Close button must invoke close_dialog');
    }
  }
}

// Verify Mail Settings includes Taskbar Unread Badge toggle (ON by default) and invokes set_unread_badge_enabled
{
  const dom = new JSDOM('<!DOCTYPE html><html class="desktop-dialog-window"><head><title>Desktop Dialog</title></head><body></body></html>', {
    url: 'https://tauri.localhost/dialog.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;
  const { document } = window;
  const invoked = [];
  window.APP_KIND = 'mail';
  window.PRIMARY_HOST = 'mail.google.com';
  window.__DESKTOP_DIALOG_MODE__ = 'settings';
  window.__DESKTOP_FIRST_RUN__ = false;
  window.fetch = () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });
  window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        invoked.push({ cmd, args });
        return Promise.resolve();
      }
    }
  };
  const styleEl = document.createElement('style');
  styleEl.textContent = shellCss + '\n' + win11ThemeCss;
  document.head.appendChild(styleEl);
  window.eval(titlebarScript);

  const dialog = document.getElementById('desktop-settings-dialog');
  assert(dialog.textContent.includes('Taskbar Unread Badge'), 'Mail Settings must show Taskbar Unread Badge toggle');
  const cards = Array.from(dialog.querySelectorAll('.desktop-settings-card'));
  const badgeCard = cards.find((c) => c.textContent.includes('Taskbar Unread Badge'));
  assert(badgeCard, 'Taskbar Unread Badge card must exist');
  const toggleBtn = badgeCard.querySelector('.desktop-toggle-switch');
  assert(toggleBtn && toggleBtn.classList.contains('on'), 'Taskbar Unread Badge toggle must be ON by default');
  toggleBtn.click();
  assert(!toggleBtn.classList.contains('on'), 'Clicking Taskbar Unread Badge toggle must turn it OFF');
  assert(
    invoked.some((c) => c.cmd === 'set_unread_badge_enabled' && c.args && c.args.enabled === false),
    'Toggling Taskbar Unread Badge OFF must invoke set_unread_badge_enabled(false)'
  );
  toggleBtn.click();
  assert(toggleBtn.classList.contains('on'), 'Clicking Taskbar Unread Badge toggle again must turn it ON');
  assert(
    invoked.some((c) => c.cmd === 'set_unread_badge_enabled' && c.args && c.args.enabled === true),
    'Toggling Taskbar Unread Badge ON must invoke set_unread_badge_enabled(true)'
  );
}
console.log('PASS: All child dialog modes (settings, about, welcome) verified.');

// ============================================================================
// 4. Verify Dialog Mode Survives WebView2 document_start (null root/body)
// ============================================================================
console.log('\n[4/5] Verifying dialog mode handles WebView2 document_start (null body)...');
{
  const dom = new JSDOM('<!DOCTYPE html><html class="desktop-dialog-window"><head><title>Desktop Dialog</title></head><body></body></html>', {
    url: 'https://tauri.localhost/dialog.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;
  const { document } = window;
  const realBody = document.body;
  // Simulate document_start where body is not parsed yet
  Object.defineProperty(document, 'body', { get: () => null, configurable: true });
  Object.defineProperty(document, 'readyState', { get: () => 'loading', configurable: true });

  window.APP_KIND = 'calendar';
  window.PRIMARY_HOST = 'calendar.google.com';
  window.__DESKTOP_DIALOG_MODE__ = 'settings';
  window.fetch = () => Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({}) });

  window.eval(titlebarScript);
  assert.strictEqual(document.getElementById('desktop-settings-dialog'), null, 'Must defer dialog mount until body exists');

  // Restore body and fire DOMContentLoaded
  Object.defineProperty(document, 'body', { get: () => realBody, configurable: true });
  Object.defineProperty(document, 'readyState', { get: () => 'interactive', configurable: true });
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  assert(document.getElementById('desktop-settings-dialog'), 'Dialog must render cleanly on DOMContentLoaded after document_start');
  console.log('PASS: Dialog mode survives WebView2 document_start and renders on DOMContentLoaded.');
}

// ============================================================================
// 5. Verify UI HTML Entrypoints Exist for Both Apps & Floating Menu Behavior
// ============================================================================
console.log('\n[5/5] Verifying shell.html, dialog.html, menu.html, and floating menu behavior...');
for (const app of ['desktop-calendar', 'desktop-mail']) {
  for (const file of ['shell.html', 'dialog.html', 'menu.html']) {
    const p = path.join(root, 'apps', app, 'ui', file);
    assert(fs.existsSync(p), `Missing ${app}/ui/${file}`);
  }
}

{
  const menuScript = fs.readFileSync(path.join(root, 'shared/scripts/menu.js'), 'utf8');
  assert(!menuScript.includes('.innerHTML'), 'menu.js must never use .innerHTML');
  assert(!menuScript.includes('insertAdjacentHTML'), 'menu.js must never use insertAdjacentHTML');

  const dom = new JSDOM('<!DOCTYPE html><html class="desktop-menu-window"><head><title>Menu</title></head><body></body></html>', {
    url: 'https://tauri.localhost/menu.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;
  const { document } = window;
  const invoked = [];
  window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        invoked.push({ cmd, args });
        if (cmd === 'menu_zoom') return Promise.resolve(args.delta > 0 ? 110 : 90);
        if (cmd === 'menu_zoom_reset') return Promise.resolve(100);
        return Promise.resolve();
      }
    }
  };
  const styleEl = document.createElement('style');
  styleEl.textContent = shellCss;
  document.head.appendChild(styleEl);
  window.eval(menuScript);

  const menuEl = document.getElementById('desktop-floating-menu');
  assert(menuEl, 'Floating menu container must render in menu.html');
  assert(menuEl.querySelectorAll('svg').length >= 6, 'Floating menu must render crisp SVG icons');

  document.querySelector('[data-menu-action="settings"]').click();
  assert(invoked.some((c) => c.cmd === 'menu_action' && c.args.action === 'settings'), 'Clicking Settings must invoke menu_action(settings)');

  document.getElementById('desktop-fmenu-zoom-in').click();
  assert(invoked.some((c) => c.cmd === 'menu_zoom' && c.args.delta === 0.1), 'Clicking Zoom + must invoke menu_zoom(+0.1)');

  document.getElementById('desktop-fmenu-zoom-reset').click();
  assert(invoked.some((c) => c.cmd === 'menu_zoom_reset'), 'Clicking Zoom % must invoke menu_zoom_reset');

  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert(invoked.some((c) => c.cmd === 'close_menu'), 'Pressing Escape in menu must invoke close_menu');
}

// Verify every shell WebView bridge setter in shell-titlebar.js is wired in crates/core/src/host.rs
{
  const hostRs = fs.readFileSync(path.join(root, 'crates', 'core', 'src', 'host.rs'), 'utf8');
  for (const bridgeFn of ['__desktop_shell_set_theme', '__desktop_set_back_visible', '__desktop_update_accounts']) {
    assert(
      titlebarScript.includes(`window.${bridgeFn}`) && hostRs.includes(bridgeFn),
      `Shell bridge ${bridgeFn} must be both defined in shell-titlebar.js and invoked in crates/core/src/host.rs`
    );
  }
}

// Verify Mail titlebar M1 Fluent reflection + diagonal sweep CSS & __desktop_shell_set_theme behavior
{
  assert(
    shellCss.includes('#desktop-custom-titlebar.mail-titlebar') &&
      shellCss.includes('desktop-titlebar-m1-glide') &&
      shellCss.includes('desktop-titlebar-m1-fill'),
    'shell.css must define Mail titlebar M1 glass reflection and diagonal sweep animations'
  );
  assert(
    shellCss.includes('prefers-reduced-motion: reduce'),
    'shell.css must respect prefers-reduced-motion for titlebar animations'
  );

  const mailShellHtml = fs.readFileSync(path.join(root, 'apps', 'desktop-mail', 'ui', 'shell.html'), 'utf8');
  const mailShellDom = new JSDOM(mailShellHtml, {
    url: 'https://tauri.localhost/shell.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const win = mailShellDom.window;
  const doc = win.document;
  win.APP_KIND = 'mail';
  win.__DESKTOP_APP_KIND__ = 'mail';
  win.__DESKTOP_SHELL_ONLY__ = true;
  win.__DESKTOP_FIRST_RUN__ = false;
  win.__TAURI__ = { core: { invoke: () => Promise.resolve() } };
  win.eval(titlebarScript);

  const titlebar = doc.getElementById('desktop-custom-titlebar');
  assert(titlebar, 'Mail shell must render #desktop-custom-titlebar');

  win.__desktop_shell_set_theme(false, null, true);
  const m1Layer = doc.getElementById('desktop-titlebar-m1-layer');
  assert(m1Layer && m1Layer.querySelector('.desktop-titlebar-m1-reflect'), 'Loading state must render M1 glass reflection');

  win.__desktop_shell_set_theme(true, 'rgb(22, 34, 56)', false);
  assert(m1Layer.querySelector('.desktop-titlebar-m1-reflect'), 'M1 reflection must stay alive underneath sweep to prevent snap-back');
  const m1Sweep = m1Layer.querySelector('.desktop-titlebar-m1-sweep');
  assert(m1Sweep && m1Sweep.style.getPropertyValue('--desktop-m1-color') === 'rgb(22, 34, 56)', 'M1 sweep must use sampled Gmail color');
  assert.strictEqual(doc.documentElement.style.background, '', 'Must not clobber M1 layer with documentElement background');
  assert(titlebar.classList.contains('dark-mode'), 'Dark sampled color must enable .dark-mode');
  assert(!titlebar.classList.contains('mail-light-mode'), 'Dark sampled color must remove .mail-light-mode');

  win.__desktop_shell_set_theme(false, null);
  assert.strictEqual(titlebar.style.backgroundColor, '', 'Null bgColor must reset titlebar background-color to default');
  assert.strictEqual(doc.getElementById('desktop-titlebar-m1-layer'), null, 'Resetting theme must clear M1 layer');
  assert(titlebar.classList.contains('mail-light-mode'), 'Light reset must restore .mail-light-mode');

  // Calendar shell M1 loading reflection + sweep
  const calShellHtml = fs.readFileSync(path.join(root, 'apps', 'desktop-calendar', 'ui', 'shell.html'), 'utf8');
  const calShellDom = new JSDOM(calShellHtml, {
    url: 'https://tauri.localhost/shell.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const cWin = calShellDom.window;
  const cDoc = cWin.document;
  cWin.APP_KIND = 'calendar';
  cWin.__DESKTOP_APP_KIND__ = 'calendar';
  cWin.__DESKTOP_SHELL_ONLY__ = true;
  cWin.__DESKTOP_FIRST_RUN__ = false;
  cWin.__TAURI__ = { core: { invoke: () => Promise.resolve() } };
  cWin.eval(titlebarScript);

  cWin.__desktop_shell_set_theme(false, null, true);
  const calLayer = cDoc.getElementById('desktop-titlebar-m1-layer');
  assert(calLayer && calLayer.querySelector('.desktop-titlebar-m1-reflect'), 'Calendar loading state must render M1 glass reflection');
  cWin.__desktop_shell_set_theme(false, 'rgb(248, 250, 253)', false);
  assert(calLayer.querySelector('.desktop-titlebar-m1-sweep'), 'Calendar loaded state must run M1 diagonal sweep over reflection');
}

console.log('PASS: All shell.html, dialog.html, menu.html, and floating menu tests passed.');
console.log('\nALL DUAL-WEBVIEW SHELL & DIALOG E2E TESTS PASSED!');
process.exit(0);
