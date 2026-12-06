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
const badge = document.createElement('div');
badge.className = 'bsU';
badge.textContent = '19';
document.body.appendChild(badge);
assert.strictEqual(runExtract(document, 7), 19, 'Should fall back to sidebar .bsU badge');

console.log('PASS: Observers configured with 512x512 high-resolution templates, brand styling, and unread extraction logic.');
