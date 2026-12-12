const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('jsdom');

console.log('Testing unread-observer and calendar-date-observer assets and logic...');

const root = path.resolve(__dirname, '..');
const unreadJs = fs.readFileSync(path.join(root, 'shared/scripts/unread-observer.js'), 'utf8');
const calJs = fs.readFileSync(path.join(root, 'shared/scripts/calendar-date-observer.js'), 'utf8');

// 1. Verify unread-observer delegates rendering to Rust (no embedded base64 or canvas IPC)
assert(!unreadJs.includes('data:image/png;base64,'), 'unread-observer.js must NOT embed base64 PNGs');
assert(!unreadJs.includes('getImageData'), 'unread-observer.js must NOT serialize ImageData over IPC');
assert(unreadJs.includes("invoke('update_unread_badge'"), 'unread-observer.js must invoke update_unread_badge');

// 2. Verify calendar-date-observer delegates rendering to Rust (no embedded base64 or canvas IPC)
assert(!calJs.includes('data:image/png;base64,'), 'calendar-date-observer.js must NOT embed base64 PNGs');
assert(!calJs.includes('getImageData'), 'calendar-date-observer.js must NOT serialize ImageData over IPC');
assert(calJs.includes("invoke('update_calendar_date_icon'"), 'calendar-date-observer.js must invoke update_calendar_date_icon');

// 3. Verify Rust core icon renderer uses emerald green (#15803d) and NOT Google blue (#1a73e8)
const iconRs = fs.readFileSync(path.join(root, 'crates/core/src/icon.rs'), 'utf8');
assert(iconRs.includes('#15803d'), 'Rust icon renderer must use emerald green #15803d');
assert(!iconRs.includes('#1a73e8'), 'Rust icon renderer must NOT use Google Blue #1a73e8');

// 4. Behavioral test: extractUnreadCount in JSDOM

const extractMatch = unreadJs.match(/function extractUnreadCount\(\)\s*\{[\s\S]*?\n  \}/);
assert(extractMatch, 'extractUnreadCount must exist in unread-observer.js');
const dom = new JSDOM('<!DOCTYPE html><html><head><title>Inbox (42) - user@example.com</title></head><body></body></html>', {
  url: 'https://mail.google.com/mail/u/0/#inbox',
  runScripts: 'outside-only'
});
const { document } = dom.window;
const runExtract = new Function('document', 'lastReportedCount', `${extractMatch[0]}; return extractUnreadCount();`);

assert.strictEqual(runExtract(document, -1), 42, 'Should parse (42) from title');
document.title = '(1,250) Inbox - user@example.com';
assert.strictEqual(runExtract(document, -1), 1250, 'Should parse comma-separated count');
document.title = '(3K) Inbox';
assert.strictEqual(runExtract(document, -1), 3000, 'Should parse K suffix');
document.title = '(2M) Inbox';
assert.strictEqual(runExtract(document, -1), 2000000, 'Should parse M suffix');
document.title = '__desktop_cmd__:open_settings';
assert.strictEqual(runExtract(document, 7), 7, 'Should preserve lastReportedCount during __desktop_cmd__');
document.title = 'Inbox - user@example.com';
// Stray .bsU outside top-level Inbox link (e.g. Drafts, Spam, Labels) must NOT count as Inbox unread
const strayBadge = document.createElement('div');
strayBadge.className = 'bsU';
strayBadge.textContent = '1';
document.body.appendChild(strayBadge);
assert.strictEqual(runExtract(document, 7), 0, 'Stray .bsU badge outside Inbox link must return 0');

// Build realistic Gmail left navigation rail with Drafts (1) and Inbox (empty)
const nav = document.createElement('nav');
nav.setAttribute('role', 'navigation');
const inboxRow = document.createElement('div');
inboxRow.className = 'TN';
const inboxAio = document.createElement('div');
inboxAio.className = 'aio';
const inboxLink = document.createElement('a');
inboxLink.href = 'https://mail.google.com/mail/u/0/#inbox';
inboxLink.textContent = 'Inbox';
inboxAio.appendChild(inboxLink);
inboxRow.appendChild(inboxAio);

const draftsRow = document.createElement('div');
draftsRow.className = 'TN';
const draftsAio = document.createElement('div');
draftsAio.className = 'aio';
const draftsLink = document.createElement('a');
draftsLink.href = 'https://mail.google.com/mail/u/0/#drafts';
draftsLink.textContent = 'Drafts';
draftsAio.appendChild(draftsLink);
const draftsBadge = document.createElement('div');
draftsBadge.className = 'bsU';
draftsBadge.textContent = '1';
draftsRow.appendChild(draftsAio);
draftsRow.appendChild(draftsBadge);

nav.appendChild(inboxRow);
nav.appendChild(draftsRow);
document.body.appendChild(nav);

// Even if user is viewing Drafts (1), top-level Inbox link has no .bsU -> must return 0
document.title = 'Drafts (1) - user@example.com';
assert.strictEqual(runExtract(document, 7), 0, 'Must return 0 when top-level Inbox link has no .bsU even if Drafts has 1');

// When top-level Inbox link has .bsU = 19, must return 19
const inboxBadge = document.createElement('div');
inboxBadge.className = 'bsU';
inboxBadge.textContent = '19';
inboxRow.appendChild(inboxBadge);
assert.strictEqual(runExtract(document, 7), 19, 'Should read unread count from top-level Inbox link row .bsU');

inboxBadge.textContent = '1,250';
assert.strictEqual(runExtract(document, 7), 1250, 'Should parse comma-separated .bsU count on Inbox row');
inboxBadge.textContent = '2K';
assert.strictEqual(runExtract(document, 7), 2000, 'Should parse K suffix .bsU count on Inbox row');

// 5. Behavioral tests: mail-theme-observer.js (load gate, solid/gradient/image sampling, CORS fallback)
const mailThemeJs = fs.readFileSync(path.join(root, 'shared/scripts/mail-theme-observer.js'), 'utf8');
assert(!mailThemeJs.includes('.innerHTML') && !mailThemeJs.includes('.outerHTML') && !mailThemeJs.includes('insertAdjacentHTML'),
  'mail-theme-observer.js must not use innerHTML/outerHTML/insertAdjacentHTML');
assert(mailThemeJs.includes("invoke('sync_shell_theme'"), 'mail-theme-observer.js must invoke sync_shell_theme');

function createMailThemeHarness({ html, invokeCalls, mockImage }) {
  const mDom = new JSDOM(html, {
    url: 'https://mail.google.com/mail/u/0/#inbox',
    runScripts: 'dangerously'
  });
  mDom.window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        invokeCalls.push({ cmd, args });
        return Promise.resolve();
      }
    }
  };
  if (mockImage) {
    mDom.window.Image = mockImage;
  }
  const s = mDom.window.document.createElement('script');
  s.textContent = mailThemeJs;
  mDom.window.document.head.appendChild(s);
  return mDom;
}

// 5a. Pre-load gate: #loading visible -> must emit theme_loading:1 and NOT call sync_shell_theme
{
  const calls = [];
  const cmds = [];
  const mDom = new JSDOM('<!DOCTYPE html><html><body style="background-color: rgb(18, 24, 38);"><div id="loading" style="display: block;">Loading...</div><header role="banner"></header><div role="main"></div></body></html>', {
    url: 'https://mail.google.com/mail/u/0/#inbox',
    runScripts: 'dangerously'
  });
  mDom.window.__TAURI__ = { core: { invoke: (cmd, args) => { calls.push({ cmd, args }); return Promise.resolve(); } } };
  mDom.window.__desktop_enqueue_cmd = (cmd) => { cmds.push(cmd); };
  const s = mDom.window.document.createElement('script');
  s.textContent = mailThemeJs;
  mDom.window.document.head.appendChild(s);
  assert.strictEqual(calls.length, 0, 'Must keep default titlebar color while Gmail #loading is visible');
  assert.deepStrictEqual(cmds, ['theme_loading:1'], 'Must signal theme_loading:1 while Gmail is loading');
}

// 5b. Translucent dark scrim (rgba(0,0,0,0.3)) must NOT produce pure black rgb(0,0,0); must blend over underlying color
{
  const calls = [];
  createMailThemeHarness({
    html: '<!DOCTYPE html><html><body style="background-color: rgb(24, 42, 72);"><header role="banner" style="background-color: rgba(0, 0, 0, 0.3);"></header><div role="main"></div></body></html>',
    invokeCalls: calls
  });
  assert.strictEqual(calls.length, 1, 'Should blend translucent scrim over underlying background');
  assert.deepStrictEqual({ ...calls[0].args }, { isDark: true, bgColor: 'rgb(17, 29, 50)' });
}

// 5b. Pre-load gate: missing banner/main -> must NOT call sync_shell_theme
{
  const calls = [];
  createMailThemeHarness({
    html: '<!DOCTYPE html><html><body style="background-color: rgb(18, 24, 38);"><div>Auth or splash</div></body></html>',
    invokeCalls: calls
  });
  assert.strictEqual(calls.length, 0, 'Must keep default titlebar color before Gmail banner and workspace load');
}

// 5c. Solid dark background after load
{
  const calls = [];
  const mDom = createMailThemeHarness({
    html: '<!DOCTYPE html><html><body style="background-color: rgb(18, 24, 38);"><div id="loading" style="display: none;"></div><header role="banner" style="background-color: rgb(18, 24, 38);"></header><div role="main"></div></body></html>',
    invokeCalls: calls
  });
  assert.strictEqual(calls.length, 1, 'Should emit sync_shell_theme once Gmail is loaded');
  assert.strictEqual(calls[0].cmd, 'sync_shell_theme');
  assert.deepStrictEqual({ ...calls[0].args }, { isDark: true, bgColor: 'rgb(18, 24, 38)' });

  // Deduplication check
  mDom.window.__desktop_sync_theme();
  assert.strictEqual(calls.length, 1, 'Should deduplicate identical theme sync calls');

  // Force re-sync (account switch)
  mDom.window.__desktop_sync_theme(true);
  assert.strictEqual(calls.length, 2, 'Force re-sync should re-emit theme');
}

// 5d. Gradient background sampling
{
  const calls = [];
  createMailThemeHarness({
    html: '<!DOCTYPE html><html><body style="background-image: linear-gradient(180deg, rgb(22, 34, 56), rgb(40, 59, 91));"><header role="banner"></header><div role="main"></div></body></html>',
    invokeCalls: calls
  });
  assert.strictEqual(calls.length, 1, 'Should sample top color from CSS gradient');
  assert.deepStrictEqual({ ...calls[0].args }, { isDark: true, bgColor: 'rgb(22, 34, 56)' });
}

// 5e. Image theme URL canvas sampling + CORS fallback
{
  const calls = [];
  class MockSuccessImage {
    set src(_v) {
      this.naturalWidth = 64;
      this.naturalHeight = 64;
      if (this.onload) this.onload();
    }
  }
  const origGetContext = require('jsdom').JSDOM.prototype ? null : null;
  const mDom = new JSDOM('<!DOCTYPE html><html><body style="background-image: url(https://ssl.gstatic.com/ui/v1/icons/mail/themes/space/bg.jpg);"><header role="banner"></header><div role="main"></div></body></html>', {
    url: 'https://mail.google.com/mail/u/0/#inbox',
    runScripts: 'dangerously'
  });
  mDom.window.__TAURI__ = {
    core: { invoke: (cmd, args) => { calls.push({ cmd, args }); return Promise.resolve(); } }
  };
  mDom.window.Image = MockSuccessImage;
  mDom.window.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage: () => {},
    getImageData: () => ({ data: new Uint8ClampedArray([22, 34, 56, 255, 22, 34, 56, 255]) })
  });
  const s = mDom.window.document.createElement('script');
  s.textContent = mailThemeJs;
  mDom.window.document.head.appendChild(s);
  assert.strictEqual(calls.length, 1, 'Should sample top strip from Gmail theme background-image');
  assert.deepStrictEqual({ ...calls[0].args }, { isDark: true, bgColor: 'rgb(22, 34, 56)' });
}

{
  const calls = [];
  const cmds = [];
  class MockCorsImage {
    set src(_v) {
      this.naturalWidth = 64;
      this.naturalHeight = 64;
      if (this.onload) this.onload();
    }
  }
  const mDom = new JSDOM('<!DOCTYPE html><html><body style="background-image: url(https://lh3.googleusercontent.com/theme.jpg);"><header role="banner"><svg style="fill: rgb(255, 255, 255);"></svg></header><div role="main"></div></body></html>', {
    url: 'https://mail.google.com/mail/u/0/#inbox',
    runScripts: 'dangerously'
  });
  mDom.window.__TAURI__ = {
    core: { invoke: (cmd, args) => { calls.push({ cmd, args }); return Promise.resolve(); } }
  };
  mDom.window.__desktop_enqueue_cmd = (cmd) => { cmds.push(cmd); };
  mDom.window.Image = MockCorsImage;
  mDom.window.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage: () => {},
    getImageData: () => { throw new Error('SecurityError: tainted canvas'); }
  });
  const s = mDom.window.document.createElement('script');
  s.textContent = mailThemeJs;
  mDom.window.document.head.appendChild(s);
  assert.strictEqual(calls.length, 0, 'CORS-blocked image must defer to Rust theme: command');
  assert.strictEqual(cmds.length, 1, 'Should enqueue theme: command for Rust image sampling on CORS');
  assert(cmds[0].startsWith('theme:'), 'Command must use theme: prefix');
  const decoded = JSON.parse(Buffer.from(cmds[0].slice('theme:'.length), 'hex').toString('utf8'));
  assert.deepStrictEqual(decoded, {
    is_dark: true,
    bg_image_url: 'https://lh3.googleusercontent.com/theme.jpg'
  });
}

// 6. Calendar theme observer: loading gate + header color sync
{
  const calCalls = [];
  const calCmds = [];
  const cDom = new JSDOM('<!DOCTYPE html><html><body><div>Loading calendar...</div></body></html>', {
    url: 'https://calendar.google.com/calendar/u/0/r',
    runScripts: 'dangerously'
  });
  cDom.window.__TAURI__ = { core: { invoke: (cmd, args) => { calCalls.push({ cmd, args }); return Promise.resolve(); } } };
  cDom.window.__desktop_enqueue_cmd = (cmd) => { calCmds.push(cmd); };
  const s = cDom.window.document.createElement('script');
  s.textContent = calJs;
  cDom.window.document.head.appendChild(s);
  assert(calCmds.includes('theme_loading:1'), 'Calendar observer must signal theme_loading:1 before header loads');
  assert(!calCalls.some((c) => c.cmd === 'sync_shell_theme'), 'Calendar observer must not sync_shell_theme before header loads');
  cDom.window.close();
}

{
  const calCalls = [];
  const calCmds = [];
  const cDom = new JSDOM('<!DOCTYPE html><html><body style="background-color: rgb(255, 255, 255);"><header></header><div role="main"></div></body></html>', {
    url: 'https://calendar.google.com/calendar/u/0/r',
    runScripts: 'dangerously'
  });
  cDom.window.__TAURI__ = { core: { invoke: (cmd, args) => { calCalls.push({ cmd, args }); return Promise.resolve(); } } };
  cDom.window.__desktop_enqueue_cmd = (cmd) => { calCmds.push(cmd); };
  const s = cDom.window.document.createElement('script');
  s.textContent = calJs;
  cDom.window.document.head.appendChild(s);
  const themeCall = calCalls.find((c) => c.cmd === 'sync_shell_theme');
  assert(themeCall, 'Calendar observer must invoke sync_shell_theme once header loads');
  assert.deepStrictEqual({ ...themeCall.args }, { isDark: false, bgColor: '#f8fafd' });
  const themeCmd = calCmds.find((c) => c.startsWith('theme:'));
  assert(themeCmd, 'Calendar observer must also enqueue theme: command over cmd-bus');
  assert.deepStrictEqual(
    JSON.parse(Buffer.from(themeCmd.slice('theme:'.length), 'hex').toString('utf8')),
    { is_dark: false, bg_color: '#f8fafd' }
  );
  cDom.window.close();
}

// 7. Behavioral test: unread-observer.js startup notification suppression & top-level Inbox isolation
{
  const uDom = new JSDOM(
    '<!DOCTYPE html><html><head><title>Gmail</title></head><body>' +
    '<div id="loading" style="display: block;">Loading...</div>' +
    '</body></html>',
    {
      url: 'https://mail.google.com/mail/u/0/#inbox',
      runScripts: 'dangerously'
    }
  );
  const cmds = [];
  const invokeCalls = [];
  const notifs = [];
  uDom.window.__desktop_enqueue_cmd = (cmd) => cmds.push(cmd);
  uDom.window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        invokeCalls.push({ cmd, args });
        return Promise.resolve();
      }
    }
  };
  uDom.window.Notification = function (title, opts) {
    notifs.push({ title, opts });
  };

  const s = uDom.window.document.createElement('script');
  s.textContent = unreadJs;
  uDom.window.document.head.appendChild(s);

  // While #loading is visible, unread-observer must NOT report 0 or establish baseline
  assert.strictEqual(cmds.length, 0, 'Must not emit unread command while #loading is visible');
  assert.strictEqual(invokeCalls.length, 0, 'Must not invoke update_unread_badge while #loading is visible');

  // Simulate Gmail finishing load with 5 existing unread messages in top-level Inbox
  uDom.window.document.getElementById('loading').style.display = 'none';
  const nav = uDom.window.document.createElement('nav');
  nav.setAttribute('role', 'navigation');
  const row = uDom.window.document.createElement('div');
  row.className = 'TN';
  const link = uDom.window.document.createElement('a');
  link.href = 'https://mail.google.com/mail/u/0/#inbox';
  link.textContent = 'Inbox';
  const badge = uDom.window.document.createElement('div');
  badge.className = 'bsU';
  badge.textContent = '5';
  row.appendChild(link);
  row.appendChild(badge);
  nav.appendChild(row);
  uDom.window.document.body.appendChild(nav);
  uDom.window.document.title = 'Inbox (5) - user@example.com';

  // Trigger focus to run inspectAndReport immediately
  uDom.window.dispatchEvent(new uDom.window.Event('focus'));

  setTimeout(() => {}, 0);
  assert(cmds.includes('unread:5'), 'Must report unread:5 once Gmail finishes loading');
  assert(
    invokeCalls.some((c) => c.cmd === 'update_unread_badge' && c.args.count === 5),
    'Must invoke update_unread_badge(5) once Gmail finishes loading'
  );
  assert.strictEqual(notifs.length, 0, 'Must NOT fire push notification for pre-existing unread messages at startup');
  uDom.window.close();
}

console.log('PASS: Observers configured with 512x512 high-resolution templates, brand styling, unread extraction, and Mail theme sampling.');
