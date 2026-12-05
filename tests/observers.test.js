const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('jsdom');

console.log('Testing unread-observer and calendar-date-observer assets and logic...');

const root = path.resolve(__dirname, '..');
const unreadJs = fs.readFileSync(path.join(root, 'shared/scripts/unread-observer.js'), 'utf8');
const calJs = fs.readFileSync(path.join(root, 'shared/scripts/calendar-date-observer.js'), 'utf8');

// 1. Verify unread-observer BASE_ICON
const mailMatch = unreadJs.match(/const BASE_ICON = 'data:image\/png;base64,([^']+)';/);
assert(mailMatch, 'BASE_ICON must be defined in unread-observer.js');
const mailBuf = Buffer.from(mailMatch[1], 'base64');
assert.strictEqual(mailBuf.readUInt32BE(16), 512, 'Mail BASE_ICON width must be 512');
assert.strictEqual(mailBuf.readUInt32BE(20), 512, 'Mail BASE_ICON height must be 512');

// 2. Verify calendar-date-observer BASE_CALENDAR_ICON
const calMatch = calJs.match(/const BASE_CALENDAR_ICON = 'data:image\/png;base64,([^']+)';/);
assert(calMatch, 'BASE_CALENDAR_ICON must be defined in calendar-date-observer.js');
const calBuf = Buffer.from(calMatch[1], 'base64');
assert.strictEqual(calBuf.readUInt32BE(16), 512, 'Calendar BASE_CALENDAR_ICON width must be 512');
assert.strictEqual(calBuf.readUInt32BE(20), 512, 'Calendar BASE_CALENDAR_ICON height must be 512');

// 3. Verify text color is emerald green (#15803d) and NOT Google blue (#1a73e8)
assert(calJs.includes('#15803d'), 'Calendar date observer must use emerald green #15803d');
assert(!calJs.includes('#1a73e8'), 'Calendar date observer must NOT use Google Blue #1a73e8');

// 4. Behavioral test: formatCountLabel (1-999, K, M) & extractUnreadCount in JSDOM
const formatMatch = unreadJs.match(/function formatCountLabel\(count\)\s*\{[\s\S]*?\n  \}/);
assert(formatMatch, 'formatCountLabel must exist in unread-observer.js');
const formatCountLabel = new Function('count', `${formatMatch[0]}; return formatCountLabel(count);`);
assert.strictEqual(formatCountLabel(1), '1');
assert.strictEqual(formatCountLabel(999), '999');
assert.strictEqual(formatCountLabel(1000), '1K');
assert.strictEqual(formatCountLabel(25400), '25K');
assert.strictEqual(formatCountLabel(1000000), '1M');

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
