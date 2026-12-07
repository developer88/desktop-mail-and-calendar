const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { createMockDocument } = require('./mock-dom');

console.log('Testing About dialog execution in svg-icons.js & settings-dialog.js under strict Trusted Types CSP...');

const code = fs.readFileSync(path.join(__dirname, '../shared/scripts/svg-icons.js'), 'utf8');
const settingsCode = fs.readFileSync(path.join(__dirname, '../shared/scripts/settings-dialog.js'), 'utf8');

// Ensure no .innerHTML = is called on any SVG or DOM element inside svg-icons.js or settings-dialog.js
// By mocking document with our strict mock-dom that throws on innerHTML access
function runAboutTest(appName, isCalendar) {
  console.log(`\nTesting ${appName}...`);
  const mockDoc = createMockDocument();
  
  // We extract createSvgIcon from the script by running a scoped wrapper
  const svgNS = 'http://www.w3.org/2000/svg';
  
  // We can test createSvgIcon('mail-logo') and createSvgIcon('calendar-logo')
  const fnMatch = code.match(/function createSvgIcon\(type\)\s*\{([\s\S]*?)\n  \}/);
  assert(fnMatch, 'createSvgIcon function not found in titlebar.js');

  const createSvgIcon = new Function('document', 'svgNS', 'type', `
    ${fnMatch[0]}
    return createSvgIcon(type);
  `);

  const mailLogo = createSvgIcon(mockDoc, svgNS, 'mail-logo');
  assert.strictEqual(mailLogo.tagName, 'svg');
  assert.strictEqual(mailLogo.getAttribute('viewBox'), '0 0 512 512');
  assert(mailLogo.children.length > 5, 'mailLogo must have children');

  const calLogo = createSvgIcon(mockDoc, svgNS, 'calendar-logo');
  assert.strictEqual(calLogo.tagName, 'svg');
  assert.strictEqual(calLogo.getAttribute('viewBox'), '0 0 512 512');
  assert(calLogo.children.length > 5, 'calLogo must have children');

  console.log(`PASS: ${appName} SVG logo generated cleanly with zero innerHTML calls and valid 512x512 viewBox.`);
}

runAboutTest('Desktop Mail', false);
runAboutTest('Desktop Calendar', true);

// Test Buy Me a Coffee link configuration (local asset, no external CDN)
const httpsUrls = (settingsCode.match(/https:\/\/[^\s'"`]+/g) || []).map((raw) => new URL(raw));
assert(
  httpsUrls.some((u) => u.hostname === 'ko-fi.com' && u.pathname === '/O5K12AQJGT'),
  'settings-dialog.js must contain the Ko-fi link'
);
assert(
  !httpsUrls.some((u) => u.hostname === 'storage.ko-fi.com'),
  'settings-dialog.js must NOT load Ko-fi badge from external CDN'
);
assert(code.includes('KOFI_BADGE_DATA_URI'), 'svg-icons.js must bundle local KOFI_BADGE_DATA_URI');
assert(settingsCode.includes('KOFI_BADGE_DATA_URI'), 'settings-dialog.js must use local KOFI_BADGE_DATA_URI');
assert(settingsCode.includes('Buy Me a Coffee at ko-fi.com'), 'settings-dialog.js must contain the alt text for Ko-fi badge');
console.log('PASS: Buy Me a Coffee link and local badge configuration verified.');

console.log('\nALL ABOUT DIALOG TRUSTED TYPES TESTS PASSED!');
