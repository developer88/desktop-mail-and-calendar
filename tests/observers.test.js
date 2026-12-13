const assert = require('assert');
const { JSDOM } = require('jsdom');
const { buildInjectedBridgeScript, readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 ContentScriptLoader Observer Tests...');

const mailScript = buildInjectedBridgeScript('mail');

// 1. Test Mail title, theme, account + avatarUrl detection in JSDOM
{
  const posted = [];
  const dom = new JSDOM(
    `<!doctype html><html><head><title>Inbox (12) - user@gmail.com - Gmail</title></head>
     <body style="background-color: rgb(255, 255, 255);">
       <header role="banner" style="background-color: rgb(255, 255, 255);"></header>
       <a aria-label="Google Account: User (user@gmail.com)" href="https://accounts.google.com/SignOutOptions">
         <img src="https://lh3.googleusercontent.com/a/test-avatar=s64-c" />
       </a>
     </body></html>`,
    { url: 'https://mail.google.com/mail/u/0/', runScripts: 'outside-only' }
  );
  dom.window.chrome = {
    webview: {
      postMessage: (msg) => posted.push(JSON.parse(msg)),
    },
  };
  dom.window.eval(mailScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.close();

  const titleMsgs = posted.filter((m) => m.type === 'title_changed');
  const readyMsgs = posted.filter((m) => m.type === 'mail_ready');
  const themeMsgs = posted.filter((m) => m.type === 'theme_changed');
  const accMsgs = posted.filter((m) => m.type === 'account_detected');

  assert(titleMsgs.length >= 1, 'Must post title_changed on mail.google.com');
  assert.strictEqual(titleMsgs[0].payload.title, 'Inbox (12) - user@gmail.com - Gmail');
  assert.strictEqual(readyMsgs.length, 1, 'Must post mail_ready once header is present');
  assert(themeMsgs.length >= 1, 'Must post theme_changed');
  assert(accMsgs.length >= 1, 'Must post account_detected');
  assert.strictEqual(accMsgs[0].payload.email, 'user@gmail.com');
  assert.strictEqual(accMsgs[0].payload.avatarUrl, 'https://lh3.googleusercontent.com/a/test-avatar=s64-c');
}

// 2. Test auth flow guard on accounts.google.com
{
  const posted = [];
  const dom = new JSDOM(
    `<!doctype html><html><head><title>Sign in - Google Accounts</title></head><body></body></html>`,
    { url: 'https://accounts.google.com/v3/signin', runScripts: 'outside-only' }
  );
  dom.window.chrome = {
    webview: {
      postMessage: (msg) => posted.push(JSON.parse(msg)),
    },
  };
  dom.window.eval(mailScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.close();
  assert.strictEqual(posted.length, 0, 'Must post zero messages on accounts.google.com');
}

// 3. Test Calendar/Gmail button[aria-label*="@"] + external img.gbii avatar fallback
{
  const posted = [];
  const dom = new JSDOM(
    `<!doctype html><html><head><title>Google Calendar</title></head>
     <body>
       <button aria-label="Google Account: Andrey (andrey@gmail.com)"></button>
       <img class="gbii" src="https://lh3.googleusercontent.com/a/cal-avatar=s64-c" />
     </body></html>`,
    { url: 'https://calendar.google.com/calendar/u/0/r', runScripts: 'outside-only' }
  );
  dom.window.chrome = { webview: { postMessage: (msg) => posted.push(JSON.parse(msg)) } };
  dom.window.eval(mailScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.close();
  const acc = posted.find((m) => m.type === 'account_detected');
  assert(acc && acc.payload.email === 'andrey@gmail.com', 'Must detect button[aria-label*="@"]');
  assert.strictEqual(acc.payload.avatarUrl, 'https://lh3.googleusercontent.com/a/cal-avatar=s64-c', 'Must detect img.gbii avatarUrl');
}

// 4. Test Google One decorative ring <img> before real googleusercontent.com avatar <img> inside account button
{
  const posted = [];
  const dom = new JSDOM(
    `<!doctype html><html><head><title>Inbox (3) - andrey@gmail.com</title></head>
     <body>
       <a aria-label="Google Account: Andrey (andrey@gmail.com)" href="https://accounts.google.com/SignOutOptions?hl=en">
         <img src="https://www.gstatic.com/identity/boq/profilepicture/ring.png" />
         <img class="gbii" src="https://lh3.googleusercontent.com/ogw/AF2bZyRealAvatar=s32-c-mo" />
       </a>
     </body></html>`,
    { url: 'https://mail.google.com/mail/u/0/', runScripts: 'outside-only' }
  );
  dom.window.chrome = { webview: { postMessage: (msg) => posted.push(JSON.parse(msg)) } };
  dom.window.eval(mailScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.close();
  const acc = posted.find((m) => m.type === 'account_detected');
  assert(acc && acc.payload.email === 'andrey@gmail.com', 'Must detect email on SignOutOptions link');
  assert.strictEqual(
    acc.payload.avatarUrl,
    'https://lh3.googleusercontent.com/ogw/AF2bZyRealAvatar=s32-c-mo',
    'Must skip gstatic decorative ring and pick the real googleusercontent.com avatar');
}

// 4b. When only a gstatic ring <img> is present, avatarUrl must stay empty (never pick ring)
{
  const posted = [];
  const dom = new JSDOM(
    `<!doctype html><html><head><title>Inbox - th@gmail.com</title></head>
     <body>
       <a aria-label="Google Account: TH (th@gmail.com)" href="https://accounts.google.com/SignOutOptions?hl=en">
         <img src="https://www.gstatic.com/identity/boq/profilepicture/ring.png" />
       </a>
     </body></html>`,
    { url: 'https://mail.google.com/mail/u/0/', runScripts: 'outside-only' }
  );
  dom.window.chrome = { webview: { postMessage: (msg) => posted.push(JSON.parse(msg)) } };
  dom.window.eval(mailScript);
  dom.window.document.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
  dom.window.close();
  const acc = posted.find((m) => m.type === 'account_detected');
  assert(acc && acc.payload.email === 'th@gmail.com', 'Must detect email');
  assert.strictEqual(acc.payload.avatarUrl, '', 'Must not pick gstatic decorative ring when no real avatar exists');
}

// 5. Verify ThemeAndBadgeHelper title parsing exists
const themeHelper = readWinuiCore('ThemeAndBadgeHelper.cs');
assert(themeHelper.includes('ParseUnreadCountFromTitle'), 'ThemeAndBadgeHelper.cs must parse unread count from title');

console.log('PASS: WinUI 3 ContentScriptLoader observer & auth guard tests passed.');
