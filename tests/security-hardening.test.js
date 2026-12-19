const assert = require('assert');
const vm = require('vm');
const { buildInjectedBridgeScript } = require('./winui-test-helpers');

console.log('Running WinUI 3 Security Hardening Tests (JS Behavioral Evaluation)...');

// Extract isGoogleHost and isAuthFlow from the generated WebView2 bridge script and evaluate them directly.
const bridgeJs = buildInjectedBridgeScript('mail');
const authFnMatch = bridgeJs.match(/(const GOOGLE_BASE_DOMAINS = [\s\S]*?function isAuthFlow\(\)[\s\S]*?\n {12}\})/);
assert(authFnMatch, 'ContentScriptLoader must emit GOOGLE_BASE_DOMAINS, isGoogleHost, and isAuthFlow');

const evalGoogleHost = (hostname) => {
  const fn = new Function(`${authFnMatch[1]}; return isGoogleHost(${JSON.stringify(hostname)});`);
  return fn();
};

const evalAuthFlow = (hostname, pathname = '/') => {
  const fn = new Function('location', `${authFnMatch[1]}; return isAuthFlow();`);
  return fn({ hostname, pathname });
};

// 1. isGoogleHost() allows legitimate Google domains & country TLDs, rejects spoofed/tracking domains
for (const host of [
  'google.com',
  'mail.google.com',
  'calendar.google.com',
  'accounts.google.de',
  'www.google.co.uk',
  'gds.google.com',
  'accounts.youtube.com',
  'gstatic.com',
]) {
  assert.strictEqual(evalGoogleHost(host), true, `isGoogleHost() must accept ${host}`);
}
for (const host of [
  '',
  'accounts.google.com.evil.test',
  'google.evil.com',
  'google-analytics.com',
  'googletagmanager.com',
  'googleadservices.com',
  'appspot.com',
  '1e100.net',
  'goo.gl',
]) {
  assert.strictEqual(evalGoogleHost(host), false, `isGoogleHost() must reject ${host}`);
}

// 2. isAuthFlow() isolates auth hosts, country TLDs, and /accounts/* redirects
for (const [host, path] of [
  ['accounts.google.com', '/v3/signin'],
  ['accounts.google.de', '/ServiceLogin'],
  ['accounts.google.co.uk', '/v3/signin'],
  ['sub.accounts.google.com', '/v3/signin'],
  ['myaccount.google.de', '/security'],
  ['consent.google.de', '/m'],
  ['gds.google.com', '/'],
  ['accounts.youtube.com', '/accounts/SetSID'],
  ['www.google.de', '/accounts/SetSID'],
  ['www.google.co.uk', '/accounts/Logout'],
]) {
  assert.strictEqual(evalAuthFlow(host, path), true, `isAuthFlow() must bail out on ${host}${path}`);
}
for (const [host, path] of [
  ['accounts.google.com.evil.test', '/v3/signin'],
  ['www.google.com', '/search'],
  ['mail.google.com', '/mail/u/0/'],
  ['calendar.google.com', '/calendar/u/0/r'],
]) {
  assert.strictEqual(evalAuthFlow(host, path), false, `isAuthFlow() must not classify ${host}${path} as auth`);
}

// 3. Execute the full bridge script inside a minimal sandbox to verify frame & auth bail-out behavior
function runBridgeInSandbox({ appKind = 'mail', hostname, pathname = '/', isIframe = false }) {
  const postedMessages = [];
  let notificationReplaced = false;
  let observerCount = 0;

  function FakeNotification() {}
  FakeNotification.permission = 'default';

  const win = {
    Notification: FakeNotification,
    matchMedia: null,
    chrome: {
      webview: {
        postMessage(msg) {
          postedMessages.push(msg);
        },
      },
    },
  };
  win.self = win;
  win.top = isIframe ? {} : win;

  Object.defineProperty(win, 'Notification', {
    get() { return FakeNotification; },
    set() { notificationReplaced = true; },
    configurable: true,
  });

  const doc = {
    readyState: 'loading',
    title: 'Inbox (1)',
    body: null,
    addEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };

  const sandbox = {
    window: win,
    document: doc,
    location: { hostname, pathname },
    EventTarget,
    MutationObserver: class { observe() { observerCount++; } },
    setInterval: () => 0,
    getComputedStyle: () => ({ backgroundColor: '' }),
  };

  const script = buildInjectedBridgeScript(appKind);
  vm.runInNewContext(script, sandbox, { timeout: 1000 });

  return {
    installed: Boolean(win.__desktopWinUIBridgeInstalled),
    notificationReplaced,
    postedMessages,
    observerCount,
  };
}

// Iframe must exit immediately before installing or touching Notification
const iframeResult = runBridgeInSandbox({ hostname: 'mail.google.com', pathname: '/mail/u/0/', isIframe: true });
assert.strictEqual(iframeResult.installed, false, 'Bridge must not install inside an iframe');
assert.strictEqual(iframeResult.notificationReplaced, false, 'Bridge must not replace Notification inside an iframe');
assert.strictEqual(iframeResult.postedMessages.length, 0, 'Bridge must not post messages from an iframe');

// Auth flow must mark guard flag and exit immediately without replacing Notification or posting messages
const authResult = runBridgeInSandbox({ hostname: 'accounts.google.com', pathname: '/v3/signin' });
assert.strictEqual(authResult.installed, true, 'Bridge sets __desktopWinUIBridgeInstalled guard on auth flow');
assert.strictEqual(authResult.notificationReplaced, false, 'Bridge must leave Notification untouched on auth flow');
assert.strictEqual(authResult.postedMessages.length, 0, 'Bridge must not post messages on auth flow');
assert.strictEqual(authResult.observerCount, 0, 'Bridge must not attach MutationObservers on auth flow');

// Normal app pages install the bridge and wrap Notification
const mailResult = runBridgeInSandbox({ appKind: 'mail', hostname: 'mail.google.com', pathname: '/mail/u/0/' });
assert.strictEqual(mailResult.installed, true, 'Bridge must install on mail.google.com');
assert.strictEqual(mailResult.notificationReplaced, true, 'Bridge must wrap Notification on mail.google.com');

const calResult = runBridgeInSandbox({ appKind: 'calendar', hostname: 'calendar.google.com', pathname: '/calendar/u/0/r' });
assert.strictEqual(calResult.installed, true, 'Bridge must install on calendar.google.com');
assert.strictEqual(calResult.notificationReplaced, true, 'Bridge must wrap Notification on calendar.google.com');

console.log('PASS: All WinUI 3 security hardening JS behavioral checks passed.');
