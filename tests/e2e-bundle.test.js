const assert = require('assert');
const { JSDOM } = require('jsdom');
const { buildInjectedBridgeScript, readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 E2E Bridge Bundle Execution Tests...');

const mailScript = buildInjectedBridgeScript('mail');
const calScript = buildInjectedBridgeScript('calendar');

// 1. Desktop Mail full lifecycle
{
  const messages = [];
  const dom = new JSDOM(
    `<!doctype html><html><head><title>Inbox (4) - test@gmail.com</title></head>
     <body style="background-color: rgb(246, 248, 252);"><header role="banner" style="background-color: rgb(246, 248, 252);"></header></body></html>`,
    { url: 'https://mail.google.com/mail/u/0/', runScripts: 'outside-only' }
  );
  dom.window.chrome = { webview: { postMessage: (m) => messages.push(JSON.parse(m)) } };
  dom.window.eval(mailScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.close();
  assert(messages.some((m) => m.type === 'title_changed' && m.payload.title.includes('(4)')));
  assert(messages.some((m) => m.type === 'theme_changed'));
}

// 2. Desktop Calendar full lifecycle
{
  const messages = [];
  const dom = new JSDOM(
    `<!doctype html><html><head><title>Google Calendar</title></head>
     <body style="background-color: rgb(255, 255, 255);"><header role="banner" style="background-color: rgb(255, 255, 255);"></header></body></html>`,
    { url: 'https://calendar.google.com/calendar/u/0/r', runScripts: 'outside-only' }
  );
  dom.window.chrome = { webview: { postMessage: (m) => messages.push(JSON.parse(m)) } };
  dom.window.eval(calScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.close();
  assert(messages.some((m) => m.type === 'title_changed'));
  assert(messages.some((m) => m.type === 'theme_changed'));
}

// 3. Auth isolation on accounts.google.com & myaccount.google.com
for (const authUrl of ['https://accounts.google.com/signin', 'https://myaccount.google.com/security']) {
  const messages = [];
  const dom = new JSDOM(`<!doctype html><html><head><title>Google</title></head><body></body></html>`, {
    url: authUrl,
    runScripts: 'outside-only',
  });
  dom.window.chrome = { webview: { postMessage: (m) => messages.push(JSON.parse(m)) } };
  dom.window.eval(mailScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.close();
  assert.strictEqual(messages.length, 0, `Must remain silent on ${authUrl}`);
}

// 4. NavigationPolicy cross-service isolation
const nav = readWinuiCore('NavigationPolicy.cs');
assert(nav.includes('mail.google.com'), 'NavigationPolicy.cs must handle mail.google.com');
assert(nav.includes('calendar.google.com'), 'NavigationPolicy.cs must handle calendar.google.com');

console.log('PASS: All WinUI 3 E2E bridge bundle suites passed.');
