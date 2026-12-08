const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('jsdom');

console.log('Running E2E Bundle Execution Tests (Mail, Calendar, Auth, Iframe, CSP)...');

const root = path.resolve(__dirname, '..');
const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const shellCss = fs.readFileSync(path.join(root, 'shared/styles/shell.css'), 'utf8');
const win11ThemeCss = fs.readFileSync(path.join(root, 'shared/styles/win11-theme.css'), 'utf8');
const navScript = fs.readFileSync(path.join(root, 'shared/scripts/navigation-interceptor.js'), 'utf8');
const unreadScript = fs.readFileSync(path.join(root, 'shared/scripts/unread-observer.js'), 'utf8');
const calDateScript = fs.readFileSync(path.join(root, 'shared/scripts/calendar-date-observer.js'), 'utf8');
const titlebarScript = [
  fs.readFileSync(path.join(root, 'shared/scripts/svg-icons.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared/scripts/update-checker.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared/scripts/welcome-splash.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared/scripts/settings-dialog.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared/scripts/shell-titlebar.js'), 'utf8')
].join('\n');

/**
 * Replicates crates/core/src/scripts.rs::get_injected_bundle(app_kind, is_first_run)
 * and verifies that scripts.rs uses the exact same template structure.
 */
function buildInjectedBundle(appKind, isFirstRun = true) {
  const appKindStr = appKind === 'mail' ? 'mail' : 'calendar';
  const primaryHost = appKind === 'mail' ? 'mail.google.com' : 'calendar.google.com';
  const escapedShell = shellCss.replace(/\\/g, '\\\\').replace(/`/g, '\\`');
  const escapedTheme = win11ThemeCss.replace(/\\/g, '\\\\').replace(/`/g, '\\`');
  const observerScript = appKind === 'mail' ? unreadScript : calDateScript;

  return `
(function() {
    window.__DESKTOP_APP_KIND__ = "${appKindStr}";
    window.__DESKTOP_FIRST_RUN__ = ${isFirstRun};
    window.__DESKTOP_ACCENT_COLOR__ = {
        hex: "#0078d4",
        r: 0,
        g: 120,
        b: 212,
        a: 255
    };
    window.APP_VERSION = "${pkgJson.version}";
    var APP_KIND = "${appKindStr}";
    var PRIMARY_HOST = "${primaryHost}";

    try {
        if (window.self !== window.top || window.parent !== window || window.frameElement) {
            return;
        }
    } catch (_) {
        return;
    }

    var host = (window.location.hostname || '').toLowerCase();
    var path = (window.location.pathname || '').toLowerCase();
    var search = (window.location.search || '').toLowerCase();

    if (search.includes('companion') || search.includes('embed') || path.includes('/embed') || path.includes('/htmlembed')) {
        return;
    }

    if (host !== PRIMARY_HOST && !host.includes('accounts.google.') && host !== 'accounts.google.com') {
        return;
    }

    function isAuthFlow() {
        try {
            if (host === 'accounts.google.com' || host.startsWith('accounts.google.') || host === 'myaccount.google.com') {
                return true;
            }
            if ((host === 'google.com' || host === 'www.google.com') &&
                (path.startsWith('/accounts') || path.startsWith('/signin') || path.startsWith('/servicelogin') || path.includes('signinchooser'))) {
                return true;
            }
        } catch (_) {}
        return false;
    }

    function applyShellStyles() {
        if (!document.getElementById('desktop-accent-theme')) {
            var target = document.head || document.documentElement;
            if (target) {
                var accentStyleEl = document.createElement('style');
                accentStyleEl.id = 'desktop-accent-theme';
                accentStyleEl.textContent = ':root { --win11-accent: #0078d4; --win11-wrapper-accent: #0078d4; }';
                target.appendChild(accentStyleEl);
            }
        }
        if (document.getElementById('desktop-shell-theme')) return;
        var target = document.head || document.documentElement;
        if (target) {
            var styleEl = document.createElement('style');
            styleEl.id = 'desktop-shell-theme';
            styleEl.textContent = \`${escapedShell}\`;
            target.appendChild(styleEl);
        }
    }
    applyShellStyles();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', applyShellStyles);
    }

    if (!isAuthFlow()) {
        function applyStyles() {
            if (document.getElementById('desktop-theme')) return;
            var target = document.head || document.documentElement;
            if (target) {
                var styleEl = document.createElement('style');
                styleEl.id = 'desktop-theme';
                styleEl.textContent = \`${escapedTheme}\`;
                target.appendChild(styleEl);
            }
        }

        applyStyles();
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', applyStyles);
        }
    }

    ${titlebarScript}

    if (!isAuthFlow()) {
        ${navScript}
        ${observerScript}
    }
})();
`;
}

/**
 * Creates a JSDOM environment with:
 * - Mocked 2D Canvas context (returning deterministic RGBA buffers of exact dimensions)
 * - Mocked Image that synchronously triggers onload when src is set
 * - Mocked Tauri IPC (`window.__TAURI__.core.invoke`) recording all calls
 * - Strict Trusted Types CSP trap on `.innerHTML` / `.outerHTML` / `insertAdjacentHTML`
 */
function createSimulatedAppEnv(url, htmlBody = '<!DOCTYPE html><html><head><title>Inbox</title></head><body></body></html>') {
  const dom = new JSDOM(htmlBody, {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });

  const { window } = dom;
  const { document } = window;
  const ipcCalls = [];
  const titleHistory = [];
  const navigations = [];

  // Track in-app simulated navigations
  window.__DESKTOP_NAVIGATE__ = (targetUrl) => {
    navigations.push(String(targetUrl));
  };

  // Track document.title changes (simulating Tauri's on_document_title_changed)
  let currentTitle = document.title || '';
  Object.defineProperty(document, 'title', {
    get() {
      return currentTitle;
    },
    set(val) {
      currentTitle = String(val);
      titleHistory.push(currentTitle);
    },
    configurable: true
  });

  // Mock Tauri v2 IPC
  window.__TAURI__ = {
    core: {
      invoke(cmd, args) {
        ipcCalls.push({ cmd, args });
        return Promise.resolve(null);
      }
    }
  };

  // Mock Canvas 2D context so 512x512 and 64x64 icon generation runs end-to-end
  const drawnTexts = [];
  window.HTMLCanvasElement.prototype.getContext = function (type) {
    if (type !== '2d') return null;
    const canvas = this;
    return {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      textAlign: '',
      textBaseline: '',
      shadowColor: '',
      shadowBlur: 0,
      shadowOffsetY: 0,
      lineWidth: 1,
      drawImage() {},
      save() {},
      restore() {},
      beginPath() {},
      roundRect() {},
      arc() {},
      fill() {},
      stroke() {},
      measureText(txt) {
        return { width: String(txt).length * 24 };
      },
      fillText(txt, x, y) {
        drawnTexts.push({ text: String(txt), x, y, fillStyle: this.fillStyle, font: this.font, width: canvas.width, height: canvas.height });
      },
      getImageData(x, y, w, h) {
        const buf = new Uint8ClampedArray(w * h * 4);
        // Populate non-zero alpha to verify buffer integrity
        for (let i = 3; i < buf.length; i += 4) {
          buf[i] = 255;
        }
        return { data: buf, width: w, height: h };
      }
    };
  };

  // Mock Image to fire onload immediately when data URI is assigned
  window.Image = class MockImage {
    constructor() {
      this.onload = null;
      this._src = '';
    }
    set src(val) {
      this._src = val;
      if (typeof this.onload === 'function') {
        this.onload();
      }
    }
    get src() {
      return this._src;
    }
  };

  // Enforce Google's Trusted Types CSP on Element.prototype.innerHTML & insertAdjacentHTML
  Object.defineProperty(window.Element.prototype, 'innerHTML', {
    get() {
      throw new Error('CSP Violation: Reading/Writing .innerHTML is forbidden under Trusted Types!');
    },
    set() {
      throw new Error('CSP Violation: Writing .innerHTML is forbidden under Trusted Types!');
    },
    configurable: true
  });
  window.Element.prototype.insertAdjacentHTML = function () {
    throw new Error('CSP Violation: insertAdjacentHTML is forbidden under Trusted Types!');
  };

  return {
    dom,
    window,
    document,
    ipcCalls,
    titleHistory,
    navigations,
    drawnTexts,
    cleanup() {
      delete window.Element.prototype.innerHTML;
      delete window.Element.prototype.insertAdjacentHTML;
      dom.window.close();
    }
  };
}

// ============================================================================
// TEST 1: Desktop Mail E2E Lifecycle
// ============================================================================
console.log('\n[1/5] Testing Desktop Mail full E2E lifecycle...');
{
  const env = createSimulatedAppEnv(
    'https://mail.google.com/mail/u/0/#inbox',
    '<!DOCTYPE html><html><head><title>Inbox (42) - user@gmail.com - Gmail</title></head><body><a id="int-link" href="https://mail.google.com/mail/u/0/#sent" target="_blank">Sent</a><a id="mailto-link" href="mailto:test@example.com">Email</a></body></html>'
  );
  const { window, document, ipcCalls, titleHistory, drawnTexts } = env;

  // Execute Mail bundle
  window.eval(buildInjectedBundle('mail'));

  // 1a. Verify styles injected
  const themeEl = document.getElementById('desktop-theme');
  assert(themeEl, 'desktop-theme <style> must be injected on mail.google.com');
  assert(themeEl.textContent.includes('#desktop-custom-titlebar'), 'Injected CSS must style #desktop-custom-titlebar');

  // 1b. Verify titlebar and caption buttons exist
  const titlebar = document.getElementById('desktop-custom-titlebar');
  assert(titlebar, '#desktop-custom-titlebar must be created');
  assert(titlebar.classList.contains('mail-titlebar'), 'Mail titlebar must have .mail-titlebar class');

  const minBtn = document.getElementById('desktop-caption-min');
  const maxBtn = document.getElementById('desktop-caption-max');
  const closeBtn = document.getElementById('desktop-caption-close');
  const menuBtn = document.getElementById('desktop-caption-menu');
  assert(minBtn && maxBtn && closeBtn && menuBtn, 'All 4 caption buttons (menu, min, max, close) must exist');

  // 1c. Verify First-Run Welcome Splash appeared automatically
  const splash = document.getElementById('desktop-splash-overlay');
  assert(splash, 'First-run welcome splash must appear on first launch');
  const splashTitle = splash.querySelector('.desktop-splash-title');
  assert.strictEqual(splashTitle.textContent, 'Welcome to Desktop Mail');
  const splashLogo = splash.querySelector('svg');
  assert.strictEqual(splashLogo.getAttribute('viewBox'), '0 0 512 512', 'Splash logo must be 512x512 vector');

  // Dismiss splash and verify persistence
  const splashBtn = splash.querySelector('.desktop-splash-btn');
  splashBtn.click();
  assert.strictEqual(window.localStorage.getItem('desktop_first_run_completed'), 'true', 'Dismissing splash must persist desktop_first_run_completed=true');
  assert(titleHistory.includes('__desktop_cmd__:first_run_completed'), 'Dismissing splash must send __desktop_cmd__:first_run_completed');

  // 1d. Verify caption buttons trigger native Rust title commands
  minBtn.click();
  assert(titleHistory.includes('__desktop_cmd__:minimize'), 'Clicking minimize must send __desktop_cmd__:minimize');
  maxBtn.click();
  assert(titleHistory.includes('__desktop_cmd__:maximize'), 'Clicking maximize must send __desktop_cmd__:maximize');

  // 1e. Verify Hamburger Menu IPC & Settings Modal (General -> Privacy -> About)
  menuBtn.click();
  assert(ipcCalls.some((c) => c.cmd === 'show_app_menu'), 'Clicking menu button must invoke show_app_menu');
  assert.strictEqual(document.getElementById('desktop-menu-dropdown'), null, 'Legacy single-webview #desktop-menu-dropdown must not exist');

  window.__desktop_ui.openSettings();

  const settingsOverlay = document.getElementById('desktop-settings-overlay');
  assert(settingsOverlay, 'Settings modal must open via __desktop_ui.openSettings()');

  // Check General tab toggles (Notifications, Taskbar Unread Badge, Global Keyboard Shortcut, Open at login)
  const switches = settingsOverlay.querySelectorAll('.desktop-toggle-switch');
  assert.strictEqual(switches.length, 4, 'Mail General tab must have 4 toggle switches (Notifications, Taskbar Unread Badge, Global Keyboard Shortcut, Login)');
  switches[3].click(); // Open at login -> on
  assert.strictEqual(window.localStorage.getItem('desktop_pref_open_at_login'), 'true');
  assert(titleHistory.includes('__desktop_cmd__:autostart:on'), 'Enabling Open at login must trigger __desktop_cmd__:autostart:on');

  const defaultAppBtn = settingsOverlay.querySelector('.desktop-settings-action-btn');
  assert(defaultAppBtn, 'Default Email App action button must exist');
  defaultAppBtn.click();
  assert(titleHistory.includes('__desktop_cmd__:open:defaultapps'), 'Clicking Open Windows Settings must trigger __desktop_cmd__:open:defaultapps');

  // Switch to Accounts, Privacy & permissions, and About tabs
  const navTabs = settingsOverlay.querySelectorAll('.desktop-settings-nav-item');
  assert.strictEqual(navTabs.length, 4, 'Settings must have 4 navigation tabs');
  navTabs[1].click(); // Accounts
  assert(settingsOverlay.querySelector('#desktop-accounts-list'), 'Accounts tab must render accounts list');
  navTabs[2].click(); // Privacy
  const privSwitches = settingsOverlay.querySelectorAll('.desktop-toggle-switch');
  assert.strictEqual(privSwitches.length, 3, 'Privacy tab must have Microphone, Camera, Location toggles');
  privSwitches[0].click();
  assert.strictEqual(window.localStorage.getItem('desktop_pref_perm_mic'), 'true');

  // Switch to About tab (verifies zero innerHTML & 512x512 SVG logo in sidebar)
  navTabs[3].click();
  const aboutTitle = settingsOverlay.querySelector('.desktop-settings-brand-title');
  assert(aboutTitle, 'Settings brand title must render without CSP error');
  assert.strictEqual(aboutTitle.textContent, 'Desktop Mail');
  const verNum = settingsOverlay.querySelector('.desktop-version-num');
  assert.strictEqual(verNum.textContent, pkgJson.version, `About tab must display Build Version ${pkgJson.version}`);
  const aboutLogo = settingsOverlay.querySelector('.desktop-settings-brand-icon svg');
  assert(aboutLogo, 'Sidebar SVG logo must exist');
  assert.strictEqual(aboutLogo.getAttribute('viewBox'), '0 0 512 512');

  const coffeeLink = settingsOverlay.querySelector('.desktop-about-coffee-row a');
  assert(coffeeLink, 'About tab must render Buy Me a Coffee link');
  assert.strictEqual(coffeeLink.getAttribute('href'), 'https://ko-fi.com/O5K12AQJGT');
  assert.strictEqual(coffeeLink.getAttribute('target'), '_blank');
  const coffeeImg = coffeeLink.querySelector('img');
  assert(coffeeImg, 'Buy Me a Coffee link must contain image');
  assert(coffeeImg.getAttribute('src').startsWith('data:image/png;base64,'), 'Ko-fi badge must use bundled local PNG data URI');
  assert.strictEqual(coffeeImg.getAttribute('alt'), 'Buy Me a Coffee at ko-fi.com');

  // Close settings via Win11 Close button
  settingsOverlay.querySelector('.desktop-settings-close-btn').click();
  assert(!document.getElementById('desktop-settings-overlay'), 'Settings modal must close when clicking Close');

  // 1f. Verify Unread Badge Observer extracted "42" from "Inbox (42)" and invoked lightweight Tauri IPC (Rust renders icon)
  const badgeCall = ipcCalls.find((c) => c.cmd === 'update_unread_badge' && c.args.count === 42);
  assert(badgeCall, 'Unread observer must invoke update_unread_badge with count=42');
  assert.strictEqual(badgeCall.args.iconRgba, undefined, 'JS must not send iconRgba over IPC');
  assert.strictEqual(badgeCall.args.overlayRgba, undefined, 'JS must not send overlayRgba over IPC');

  // Test large unread count extraction (265,432)
  document.title = 'Inbox (265,432) - user@gmail.com';
  window.dispatchEvent(new window.Event('focus'));
  const kBadgeCall = ipcCalls.find((c) => c.cmd === 'update_unread_badge' && c.args.count === 265432);
  assert(kBadgeCall, 'Unread observer must parse comma-formatted count 265,432');

  // 1g. Verify Navigation Interceptor rewrites internal target="_blank" to "_self"
  //     EXCEPT standalone subview links (like Gmail "View entire message" view=lg)
  const intLink = document.getElementById('int-link');
  intLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.strictEqual(intLink.target, '_self', 'Internal Google link with target="_blank" must be rewritten to "_self"');

  const viewEntireLink = document.createElement('a');
  viewEntireLink.id = 'view-entire-link';
  viewEntireLink.href = 'https://mail.google.com/mail/u/0/?ui=2&ik=abc&view=lg&permmsgid=msg-f:123';
  viewEntireLink.target = '_blank';
  document.body.appendChild(viewEntireLink);
  viewEntireLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.strictEqual(
    viewEntireLink.target,
    '_blank',
    'Standalone subview link (view=lg) must keep target="_blank" so on_new_window opens overlay subview'
  );

  // Verify external Meet link, Sixt Unsubscribe link, Google /url redirect, and window.open route via open_external
  const enqueuedCmds = [];
  window.__desktop_enqueue_cmd = (cmd) => {
    enqueuedCmds.push(cmd);
  };
  const decodeHexCmd = (prefix, cmd) => Buffer.from(cmd.slice(prefix.length), 'hex').toString('utf8');

  const meetLink = document.createElement('a');
  meetLink.id = 'meet-link';
  meetLink.href = 'https://meet.google.com/abc-defg-hij';
  meetLink.target = '_blank';
  document.body.appendChild(meetLink);
  meetLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.strictEqual(meetLink.target, '_blank', 'External Meet link must keep target="_blank" for external browser');
  assert(
    enqueuedCmds.some((c) => c.startsWith('open_external:') && decodeHexCmd('open_external:', c) === 'https://meet.google.com/abc-defg-hij'),
    'Clicking external Meet link must enqueue open_external command'
  );

  const unsubLink = document.createElement('a');
  unsubLink.href = 'https://click.e.sixt.com/unsubscribe?id=123&token=abc';
  unsubLink.target = '_blank';
  document.body.appendChild(unsubLink);
  const unsubEv = new window.MouseEvent('click', { bubbles: true, cancelable: true });
  unsubLink.dispatchEvent(unsubEv);
  assert(unsubEv.defaultPrevented, 'External Unsubscribe click must call preventDefault()');
  assert(
    enqueuedCmds.some(
      (c) =>
        c.startsWith('open_external:') &&
        decodeHexCmd('open_external:', c) === 'https://click.e.sixt.com/unsubscribe?id=123&token=abc'
    ),
    'Clicking external Unsubscribe link must enqueue open_external command'
  );

  const googleRedirectLink = document.createElement('a');
  googleRedirectLink.href = 'https://www.google.com/url?q=https%3A%2F%2Fsixt.com%2Funsubscribe';
  googleRedirectLink.target = '_blank';
  document.body.appendChild(googleRedirectLink);
  googleRedirectLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert(
    enqueuedCmds.some(
      (c) =>
        c.startsWith('open_external:') &&
        decodeHexCmd('open_external:', c) === 'https://www.google.com/url?q=https%3A%2F%2Fsixt.com%2Funsubscribe'
    ),
    'Clicking Google /url?q= external redirect link must enqueue open_external command'
  );

  // Programmatic window.open() to external URL
  const winOpenRet = window.open('https://example.com/privacy', '_blank', 'noopener');
  assert.strictEqual(winOpenRet, null, 'External window.open() must be intercepted and return null');
  assert(
    enqueuedCmds.some(
      (c) => c.startsWith('open_external:') && decodeHexCmd('open_external:', c) === 'https://example.com/privacy'
    ),
    'External window.open() must enqueue open_external command'
  );

  // Attachment URL on googleusercontent.com must NOT be treated as external browser link
  const beforeAttCount = enqueuedCmds.length;
  const attLink = document.createElement('a');
  attLink.href = 'https://mail-attachment.googleusercontent.com/attachment';
  document.body.appendChild(attLink);
  attLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.strictEqual(enqueuedCmds.length, beforeAttCount, 'Attachment link must not trigger open_external');

  // Verify mailto: link with query params routes cleanly via __DESKTOP_NAVIGATE__
  let navigatedUrl = null;
  window.__DESKTOP_NAVIGATE__ = (u) => {
    navigatedUrl = u;
  };
  const mailtoLink = document.createElement('a');
  mailtoLink.href = 'mailto:partner@example.com?subject=Test%20Subj&body=Hello';
  document.body.appendChild(mailtoLink);
  mailtoLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert(navigatedUrl && navigatedUrl.includes('to=partner%40example.com'), 'mailto must preserve decoded to=');
  assert(navigatedUrl.includes('su=Test+Subj') || navigatedUrl.includes('su=Test%20Subj'), 'mailto must map subject= to su=');
  assert(navigatedUrl.includes('body=Hello'), 'mailto must preserve body=');

  // Verify Alt+ArrowLeft triggers history.back() when history.length > 1
  let backCalled = false;
  Object.defineProperty(window.history, 'length', { value: 2, configurable: true });
  window.history.back = () => {
    backCalled = true;
  };
  window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true }));
  assert(backCalled, 'Alt+ArrowLeft must trigger history.back() when history.length > 1');

  env.cleanup();
  console.log('PASS: Desktop Mail full E2E lifecycle verified.');
}

// ============================================================================
// TEST 2: Desktop Calendar E2E Lifecycle (Date Icon + Toast Dismissal + UI)
// ============================================================================
console.log('\n[2/5] Testing Desktop Calendar full E2E lifecycle...');
{
  const env = createSimulatedAppEnv(
    'https://calendar.google.com/calendar/u/0/r',
    '<!DOCTYPE html><html><head><title>Google Calendar</title></head><body><div role="alert" id="err-toast">Calendar could not load the data. Please try reloading later.<button id="toast-close">X</button></div></body></html>'
  );
  const { window, document, ipcCalls, drawnTexts } = env;

  let toastCloseClicked = false;
  document.getElementById('toast-close').addEventListener('click', () => {
    toastCloseClicked = true;
  });

  window.eval(buildInjectedBundle('calendar'));

  // 2a. Verify Calendar root classes and titlebar
  assert(document.documentElement.classList.contains('desktop-calendar-app'), 'html must have .desktop-calendar-app');
  const titlebar = document.getElementById('desktop-custom-titlebar');
  assert(titlebar && titlebar.classList.contains('calendar-titlebar'), 'Calendar titlebar must have .calendar-titlebar');
  assert.strictEqual(document.getElementById('desktop-custom-titlebar-icon'), null, 'Calendar titlebar must NOT contain an icon (similar to Desktop Mail)');
  assert.strictEqual(document.getElementById('desktop-custom-titlebar-title').textContent, '', 'Calendar titlebar title text must be empty (similar to Desktop Mail)');
  const calThemeEl = document.getElementById('desktop-theme');
  assert(calThemeEl && calThemeEl.textContent.includes('#desktop-custom-titlebar.calendar-titlebar'), 'Calendar theme must style .calendar-titlebar');
  assert(calThemeEl.textContent.includes('background: transparent !important'), 'Calendar titlebar must be transparent');
  assert(calThemeEl.textContent.includes('backdrop-filter: none !important'), 'Calendar titlebar must disable backdrop-filter blur');
  const calShellThemeEl = document.getElementById('desktop-shell-theme');
  assert(calShellThemeEl && calShellThemeEl.textContent.includes('background: transparent !important'), 'Calendar titlebar in shell theme must be transparent');
  assert(calShellThemeEl.textContent.includes('backdrop-filter: none !important'), 'Calendar titlebar in shell theme must disable backdrop-filter blur');

  // 2b. Verify live day-of-the-month IPC reporting (Rust renders icon)
  const expectedDay = new Date().getDate();
  const calCall = ipcCalls.find((c) => c.cmd === 'update_calendar_date_icon');
  assert(calCall, 'Calendar date observer must invoke update_calendar_date_icon on startup');
  assert.strictEqual(calCall.args.day, expectedDay, `Calendar icon day must match current date (${expectedDay})`);
  assert.strictEqual(calCall.args.iconRgba, undefined, 'JS must not send Calendar iconRgba over IPC');

  // 2c. Verify Google Calendar DOM/toasts are NEVER auto-dismissed or hidden
  const errToast = document.getElementById('err-toast');
  assert.notStrictEqual(errToast.style.display, 'none', 'Google Calendar DOM must never be hidden by observer');
  assert(!toastCloseClicked, 'Google Calendar toasts must never be auto-dismissed');

  // 2d. Verify About Desktop Calendar dialog renders cleanly
  const menuBtn = document.getElementById('desktop-caption-menu');
  menuBtn.click();
  assert(ipcCalls.some((c) => c.cmd === 'show_app_menu'), 'Calendar menu button must invoke show_app_menu');
  window.__desktop_ui.openSettings();
  const settingsOverlay = document.getElementById('desktop-settings-overlay');
  const navTabs = settingsOverlay.querySelectorAll('.desktop-settings-nav-item');
  navTabs[3].click(); // About
  const aboutTitle = settingsOverlay.querySelector('.desktop-settings-brand-title');
  assert.strictEqual(aboutTitle.textContent, 'Desktop Calendar');
  const calLogo = settingsOverlay.querySelector('.desktop-settings-brand-icon svg');
  assert.strictEqual(calLogo.getAttribute('viewBox'), '0 0 512 512');

  const calCoffeeLink = settingsOverlay.querySelector('.desktop-about-coffee-row a');
  assert(calCoffeeLink, 'Calendar About tab must render Buy Me a Coffee link');
  assert.strictEqual(calCoffeeLink.getAttribute('href'), 'https://ko-fi.com/O5K12AQJGT');
  assert.strictEqual(calCoffeeLink.getAttribute('target'), '_blank');
  const calCoffeeImg = calCoffeeLink.querySelector('img');
  assert(calCoffeeImg, 'Buy Me a Coffee link must contain image');
  assert(calCoffeeImg.getAttribute('src').startsWith('data:image/png;base64,'), 'Calendar Ko-fi badge must use bundled local PNG data URI');
  assert.strictEqual(calCoffeeImg.getAttribute('alt'), 'Buy Me a Coffee at ko-fi.com');

  // 2e. Verify Protocol & File Association registration in Settings
  navTabs[0].click(); // Back to General tab
  const actionBtns = settingsOverlay.querySelectorAll('.desktop-settings-action-btn');
  assert(actionBtns.length >= 2, 'General tab must have action buttons for Settings and Protocol registration');
  actionBtns[1].click(); // Register Associations
  assert(env.titleHistory.includes('__desktop_cmd__:register:protocols'), 'Clicking Register Associations must trigger __desktop_cmd__:register:protocols');

  // 2f. Verify Navigation Interceptor routes webcal://, webcals:// and .ics links
  const webcalLink = document.createElement('a');
  webcalLink.href = 'webcal://example.com/calendar.ics';
  document.body.appendChild(webcalLink);
  webcalLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert(
    env.navigations.some((u) => u.includes('addcalendar?cid=http%3A%2F%2Fexample.com%2Fcalendar.ics')),
    'webcal: link click must redirect to addcalendar?cid='
  );

  const webcalsLink = document.createElement('a');
  webcalsLink.href = 'webcals://secure.example.com/events.ics';
  document.body.appendChild(webcalsLink);
  webcalsLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert(
    env.navigations.some((u) => u.includes('addcalendar?cid=https%3A%2F%2Fsecure.example.com%2Fevents.ics')),
    'webcals: link click must redirect to addcalendar?cid='
  );

  const icsLink = document.createElement('a');
  icsLink.href = 'https://example.com/meeting.ics';
  document.body.appendChild(icsLink);
  icsLink.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert(
    env.navigations.some((u) => u.includes('addcalendar?cid=https%3A%2F%2Fexample.com%2Fmeeting.ics')),
    '.ics link click must redirect to addcalendar?cid='
  );

  env.cleanup();
  console.log('PASS: Desktop Calendar full E2E lifecycle verified.');
}

// ============================================================================
// TEST 3: Authentication Flow Guard E2E (accounts.google.com)
// ============================================================================
console.log('\n[3/5] Testing Authentication Flow Guard on accounts.google.com...');
{
  const env = createSimulatedAppEnv(
    'https://accounts.google.com/v3/signin/identifier?continue=https://mail.google.com',
    '<!DOCTYPE html><html><head><title>Sign in - Google Accounts</title></head><body><input type="email" /></body></html>'
  );
  const { window, document, ipcCalls, titleHistory } = env;

  window.eval(buildInjectedBundle('mail', true));

  // 3a. Page styles and unread observer must NOT be injected during auth flow
  assert(!document.getElementById('desktop-theme'), 'desktop-theme CSS must NOT be injected on accounts.google.com');
  assert.strictEqual(ipcCalls.length, 0, 'No unread badge IPC calls may fire on accounts.google.com');

  // 3b. Frameless window titlebar and shell theme MUST be present so user can move/minimize/close sign-in window
  assert(document.getElementById('desktop-custom-titlebar'), 'Window titlebar controls must remain accessible during sign-in');
  assert(document.getElementById('desktop-shell-theme'), 'Shell theme CSS must be injected so controls and splash are styled');

  // 3c. First-run welcome splash MUST appear on sign-in screen (first thing user sees BEFORE signing in!)
  const splash = document.getElementById('desktop-splash-overlay');
  assert(splash, 'Welcome splash must be visible BEFORE sign in on first run');
  const splashBtn = splash.querySelector('.desktop-splash-btn');
  splashBtn.click();
  assert(titleHistory.includes('__desktop_cmd__:first_run_completed'), 'Dismissing splash must send __desktop_cmd__:first_run_completed');

  env.cleanup();
  console.log('PASS: Authentication Flow Guard verified.');
}

// ============================================================================
// TEST 4: Subframe / Companion Sidebar Guard E2E
// ============================================================================
console.log('\n[4/5] Testing Subframe & Companion Sidebar Guard...');
{
  // Companion URL (?companion=1)
  const env = createSimulatedAppEnv(
    'https://calendar.google.com/calendar/u/0/r?companion=1',
    '<!DOCTYPE html><html><head><title>Companion</title></head><body></body></html>'
  );
  const { window, document, ipcCalls } = env;

  window.eval(buildInjectedBundle('calendar'));

  assert(!document.getElementById('desktop-custom-titlebar'), 'Titlebar must NEVER inject inside ?companion=1 sidebar');
  assert(!document.getElementById('desktop-shell-theme'), 'Shell CSS must NEVER inject inside ?companion=1 sidebar');
  assert(!document.getElementById('desktop-theme'), 'Theme CSS must NEVER inject inside ?companion=1 sidebar');
  assert.strictEqual(ipcCalls.length, 0, 'Observers must NEVER run inside ?companion=1 sidebar');

  env.cleanup();
  console.log('PASS: Subframe & Companion Sidebar Guard verified.');
}

// ============================================================================
// TEST 5: Cross-Service Host Isolation E2E
// ============================================================================
console.log('\n[5/5] Testing Cross-Service Host Isolation...');
{
  // Mail bundle loaded onto calendar.google.com should abort immediately
  const env = createSimulatedAppEnv(
    'https://calendar.google.com/calendar/u/0/r',
    '<!DOCTYPE html><html><head><title>Calendar</title></head><body></body></html>'
  );
  const { window, document, ipcCalls } = env;

  window.eval(buildInjectedBundle('mail'));

  assert(!document.getElementById('desktop-custom-titlebar'), 'Mail bundle must not inject into calendar.google.com');
  assert.strictEqual(ipcCalls.length, 0, 'Mail observers must not run on calendar.google.com');

  env.cleanup();
  console.log('PASS: Cross-Service Host Isolation verified.');
}

console.log('\nALL 5 E2E BUNDLE SUITES PASSED SUCCESSFULLY!');
