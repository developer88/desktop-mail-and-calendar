/**
 * ipc-bus.test.js
 * Verifies:
 * 1. Shared serialized document.title IPC bus (cmd-bus.js) prevents concurrent command clobbering
 *    across notification-bridge, unread-observer, account-observer, and titlebar actions.
 * 2. account-observer.js uses a debounced MutationObserver instead of setInterval polling,
 *    including dynamically added <header> / [role="banner"] containers.
 * 3. titlebar.js stops its mount retry interval once #desktop-custom-titlebar is mounted.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('jsdom');

console.log('Running IPC Bus & Polling Interval Cleanup Tests...\n');

const root = path.resolve(__dirname, '..');
const cmdBusScript = fs.readFileSync(path.join(root, 'shared', 'scripts', 'cmd-bus.js'), 'utf8');
const notifBridgeScript = fs.readFileSync(path.join(root, 'shared', 'scripts', 'notification-bridge.js'), 'utf8');
const accountObserverScript = fs.readFileSync(path.join(root, 'shared', 'scripts', 'account-observer.js'), 'utf8');
const unreadObserverScript = fs.readFileSync(path.join(root, 'shared', 'scripts', 'unread-observer.js'), 'utf8');
const titlebarScript = [
  fs.readFileSync(path.join(root, 'shared', 'scripts', 'svg-icons.js'), 'utf8'),
  fs.readFileSync(path.join(root, 'shared', 'scripts', 'shell-titlebar.js'), 'utf8')
].join('\n');

function fromHex(hex) {
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.substr(i, 2), 16));
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

async function run() {
  // ==========================================================================
  // 1. Concurrent document.title commands are strictly serialized
  // ==========================================================================
  console.log('[1/4] Testing serialized document.title command queue...');
  {
    const titleLog = [];
    let currentTitle = 'Inbox (1) - user@gmail.com';
    let clobbered = false;

    const mockWin = {
      __desktop_last_notif_time: 0,
      localStorage: {
        getItem: () => null,
        setItem: () => {},
        removeItem: () => {}
      },
      navigator: {
        permissions: { query: async () => ({ state: 'granted', name: 'notifications' }) }
      },
      ServiceWorkerRegistration: function () {},
      document: {
        get title() {
          return currentTitle;
        },
        set title(val) {
          if (
            typeof currentTitle === 'string' &&
            currentTitle.startsWith('__desktop_cmd__:') &&
            typeof val === 'string' &&
            val.startsWith('__desktop_cmd__:')
          ) {
            clobbered = true;
          }
          currentTitle = val;
          titleLog.push(val);
        }
      },
      setTimeout,
      clearTimeout,
      console
    };
    mockWin.ServiceWorkerRegistration.prototype = {};
    mockWin.window = mockWin;

    new Function('window', 'document', 'setTimeout', cmdBusScript)(mockWin, mockWin.document, setTimeout);
    new Function('window', 'document', 'navigator', 'localStorage', 'ServiceWorkerRegistration', 'setTimeout', 'TextEncoder', notifBridgeScript)(
      mockWin,
      mockWin.document,
      mockWin.navigator,
      mockWin.localStorage,
      mockWin.ServiceWorkerRegistration,
      setTimeout,
      TextEncoder
    );

    // Enqueue 4 commands in the same synchronous tick: notify, profile, unread, maximize
    new mockWin.Notification('Alice', { body: 'Hello' });
    mockWin.__desktop_enqueue_cmd('profile:7b7d', 40);
    mockWin.__desktop_enqueue_cmd('unread:5', 40);
    mockWin.__desktop_enqueue_cmd('maximize', 40);

    await new Promise((r) => setTimeout(r, 320));

    assert(!clobbered, 'Concurrent __desktop_cmd__: writes must never overwrite an in-flight command');

    const cmds = titleLog.filter((t) => t.startsWith('__desktop_cmd__:'));
    assert.strictEqual(cmds.length, 4, 'All 4 serialized commands must be delivered');
    assert(cmds[0].startsWith('__desktop_cmd__:notify:'), 'First command must be notify:');
    assert.strictEqual(JSON.parse(fromHex(cmds[0].slice('__desktop_cmd__:notify:'.length))).title, 'Alice');
    assert.strictEqual(cmds[1], '__desktop_cmd__:profile:7b7d');
    assert.strictEqual(cmds[2], '__desktop_cmd__:unread:5');
    assert.strictEqual(cmds[3], '__desktop_cmd__:maximize');
    assert.strictEqual(currentTitle, 'Inbox (1) - user@gmail.com', 'Original title must be restored after queue drains');

    console.log('PASS: Concurrent commands serialized in FIFO order with zero clobbering.');
  }

  // ==========================================================================
  // 2. Empty initial document.title is cleanly restored between commands
  // ==========================================================================
  console.log('\n[2/4] Testing empty initial document.title restoration...');
  {
    const titleLog = [];
    let currentTitle = '';

    const mockWin = {
      document: {
        get title() { return currentTitle; },
        set title(val) {
          currentTitle = val;
          titleLog.push(val);
        }
      },
      setTimeout,
      clearTimeout
    };
    mockWin.window = mockWin;

    new Function('window', 'document', 'setTimeout', cmdBusScript)(mockWin, mockWin.document, setTimeout);
    mockWin.__desktop_enqueue_cmd('minimize', 30);
    mockWin.__desktop_enqueue_cmd('close', 30);

    await new Promise((r) => setTimeout(r, 150));

    assert.deepStrictEqual(
      titleLog,
      ['__desktop_cmd__:minimize', '', '__desktop_cmd__:close', ''],
      'Empty title must be restored between serialized commands'
    );
    console.log('PASS: Empty initial title restored cleanly between commands.');
  }

  // ==========================================================================
  // 3. account-observer.js uses debounced MutationObserver instead of setInterval
  // ==========================================================================
  console.log('\n[3/4] Testing account-observer.js MutationObserver (no polling)...');
  {
    assert(!/\bsetInterval\s*\(/.test(accountObserverScript), 'account-observer.js must not use setInterval');
    assert(accountObserverScript.includes('MutationObserver'), 'account-observer.js must use MutationObserver');

    const dom = new JSDOM('<!DOCTYPE html><html><head><title>Inbox - Gmail</title></head><body><div id="loading">Loading...</div></body></html>', {
      url: 'https://mail.google.com/mail/u/0/',
      runScripts: 'outside-only'
    });
    const { window } = dom;
    const { document } = window;
    const cmds = [];

    let titleVal = document.title;
    Object.defineProperty(document, 'title', {
      get: () => titleVal,
      set: (v) => {
        titleVal = v;
        if (typeof v === 'string' && v.startsWith('__desktop_cmd__:profile:')) {
          cmds.push(v);
        }
      },
      configurable: true
    });

    window.eval(cmdBusScript);
    window.eval(accountObserverScript);

    // Dynamically insert <header> after initial boot (simulating Gmail SPA render)
    await new Promise((r) => setTimeout(r, 100));
    const header = document.createElement('header');
    const link = document.createElement('a');
    link.setAttribute('aria-label', 'Google Account: Jane Doe (jane@example.com)');
    link.setAttribute('href', 'https://accounts.google.com/SignOutOptions');
    const img = document.createElement('img');
    img.src = 'https://lh3.googleusercontent.com/a/jane=s64';
    link.appendChild(img);
    header.appendChild(link);
    document.body.appendChild(header);

    // Wait for 300ms debounce + command dispatch
    await new Promise((r) => setTimeout(r, 450));
    assert(cmds.length >= 1, 'Account observer must detect dynamically inserted <header> via MutationObserver');
    const firstProfile = JSON.parse(fromHex(cmds[0].replace('__desktop_cmd__:profile:', '')));
    assert.strictEqual(firstProfile.email, 'jane@example.com');
    assert.strictEqual(firstProfile.name, 'Jane Doe');

    // Mutate attribute inside <header> (simulating account switch / profile update)
    const countBefore = cmds.length;
    link.setAttribute('aria-label', 'Google Account: Bob Smith (bob@example.com)');
    await new Promise((r) => setTimeout(r, 450));
    assert(cmds.length > countBefore, 'Account observer must detect attribute mutation inside <header>');
    const secondProfile = JSON.parse(fromHex(cmds[cmds.length - 1].replace('__desktop_cmd__:profile:', '')));
    assert.strictEqual(secondProfile.email, 'bob@example.com');

    console.log('PASS: account-observer.js detects dynamic header and profile mutations without polling.');
  }

  // ==========================================================================
  // 4. titlebar.js stops mount interval once #desktop-custom-titlebar is mounted
  // ==========================================================================
  console.log('\n[4/4] Testing titlebar.js stops mount interval after mounting...');
  {
    assert(titlebarScript.includes('clearInterval'), 'titlebar.js must call clearInterval once mounted');

    const dom = new JSDOM('<!DOCTYPE html><html><head><title>Desktop Mail</title></head><body></body></html>', {
      url: 'https://mail.google.com/mail/u/0/',
      runScripts: 'outside-only'
    });
    const { window } = dom;
    window.__DESKTOP_APP_KIND__ = 'mail';
    window.__DESKTOP_SHELL_ONLY__ = true;
    window.matchMedia = () => ({ matches: false, addEventListener: () => {} });

    const mountIntervalIds = new Set();
    const origSetInterval = window.setInterval.bind(window);
    const origClearInterval = window.clearInterval.bind(window);
    window.setInterval = (fn, ms) => {
      const id = origSetInterval(fn, ms);
      if (ms === 1500) {
        mountIntervalIds.add(id);
      }
      return id;
    };
    window.clearInterval = (id) => {
      mountIntervalIds.delete(id);
      return origClearInterval(id);
    };

    window.eval(cmdBusScript);
    window.eval(titlebarScript);

    assert(window.document.getElementById('desktop-custom-titlebar'), 'Titlebar must be mounted');
    assert.strictEqual(mountIntervalIds.size, 0, 'No 1500ms mount retry interval should remain active after titlebar is mounted');

    console.log('PASS: titlebar.js leaves zero active mount intervals after mounting.');
  }

  // Verify unread-observer.js delegates to __desktop_enqueue_cmd
  assert(unreadObserverScript.includes('__desktop_enqueue_cmd'), 'unread-observer.js must route commands through __desktop_enqueue_cmd');

  console.log('\nALL IPC BUS & POLLING CLEANUP TESTS PASSED!');
  process.exit(0);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
