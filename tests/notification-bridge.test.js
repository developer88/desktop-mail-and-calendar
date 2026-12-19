const assert = require('assert');
const { JSDOM } = require('jsdom');
const { buildInjectedBridgeScript, readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Notification Bridge Tests...');

const mailScript = buildInjectedBridgeScript('mail');
const posted = [];

const dom = new JSDOM(`<!doctype html><html><head><title>Inbox</title></head><body></body></html>`, {
  url: 'https://mail.google.com/mail/u/0/',
  runScripts: 'outside-only',
});
dom.window.Notification = function () {};
dom.window.chrome = { webview: { postMessage: (m) => posted.push(JSON.parse(m)) } };
dom.window.eval(mailScript);

assert.strictEqual(dom.window.Notification.permission, 'granted');
const n = new dom.window.Notification('New email from Alice', { body: 'Join call: https://meet.google.com/abc-defg-hij' });
assert.strictEqual(n instanceof dom.window.Notification, true, 'Notification instance must pass instanceof check');
let closed = false;
n.onclose = () => { closed = true; };
n.close();
assert.strictEqual(closed, true, 'Notification.close() must invoke onclose handler');

// Respect disabled notifications toggle dynamically
dom.window.__desktopNotificationsEnabled = false;
assert.strictEqual(dom.window.Notification.permission, 'denied');
const postedBeforeDenied = posted.length;
new dom.window.Notification('Should be suppressed', { body: 'Hidden' });
assert.strictEqual(posted.length, postedBeforeDenied, 'Denied notifications must not post to WinUI host');
dom.window.Notification.requestPermission().then((perm) => {
  assert.strictEqual(perm, 'denied');
});

dom.window.close();

const notif = posted.find((m) => m.type === 'web_notification');
assert(notif, 'Expected web_notification message to be posted to WinUI host');
assert.strictEqual(notif.payload.title, 'New email from Alice');
assert(notif.payload.body.includes('https://meet.google.com/abc-defg-hij'));

const toastBridge = readWinuiCore('ToastBridge.cs');
assert(toastBridge.includes('ExtractVideoCallUrl'), 'ToastBridge.cs must extract video call URLs');
assert(toastBridge.includes('Join Video Call'), 'ToastBridge.cs must include Join Video Call action');

console.log('PASS: WinUI 3 notification bridge & ToastBridge verified.');
