const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, listWinuiCsFiles, readWinuiCore } = require('./winui-test-helpers');

console.log('Running Legal, Trademark & Zero-Telemetry Guardrails Tests...');

// 1. Check WinUI .csproj Product/Description metadata
for (const [rel, expectedName] of [
  ['winui/DesktopMail/DesktopMail.csproj', 'Desktop Mail'],
  ['winui/DesktopCalendar/DesktopCalendar.csproj', 'Desktop Calendar'],
]) {
  const csproj = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert(csproj.includes(`<Product>${expectedName}</Product>`), `${rel} Product must be "${expectedName}"`);
  const productMatch = csproj.match(/<Product>([^<]+)<\/Product>/);
  const descMatch = csproj.match(/<FileDescription>([^<]+)<\/FileDescription>/);
  for (const field of [productMatch?.[1] || '', descMatch?.[1] || '']) {
    assert(!/\bgmail\b/i.test(field), `${rel} metadata must not use Gmail trademark: ${field}`);
    assert(!/\bgoogle\b/i.test(field), `${rel} metadata must not use Google trademark: ${field}`);
  }
}

// 2. Check all WinUI C# files for zero innerHTML, zero Google blue, zero telemetry
const csFiles = listWinuiCsFiles();
assert(csFiles.length >= 10, 'Expected WinUI C# source files');
for (const file of csFiles) {
  const src = fs.readFileSync(file, 'utf8');
  assert(!src.includes('.innerHTML'), `${file} must not assign .innerHTML (Trusted Types CSP)`);
  assert(!src.includes('.outerHTML'), `${file} must not assign .outerHTML`);
  assert(!src.includes('insertAdjacentHTML'), `${file} must not call insertAdjacentHTML`);
  assert(!src.toLowerCase().includes('#1a73e8'), `${file} must not use Google blue (#1a73e8)`);
  if (path.basename(file) !== 'NavigationPolicy.cs') {
    assert(!src.includes('google-analytics.com') && !src.includes('googletagmanager.com'), `${file} must contain zero telemetry`);
  }
}

// 3. Check ContentScriptLoader keeps accounts.google.com 100% untouched and does not inject CSS into Google pages
const contentLoader = readWinuiCore('ContentScriptLoader.cs');
assert(contentLoader.includes('isAuthFlow()'), 'ContentScriptLoader.cs must guard auth flows with isAuthFlow()');
assert(contentLoader.includes('accounts.google.com'), 'ContentScriptLoader.cs must protect accounts.google.com');
assert(!contentLoader.includes("createElement('style')"), 'ContentScriptLoader.cs must never inject <style> into Google web pages');

// 4. Check installer disclaimer exists and states non-affiliation
const disclaimerPath = path.join(ROOT, 'shared', 'installer', 'disclaimer.txt');
assert(fs.existsSync(disclaimerPath), 'shared/installer/disclaimer.txt must exist');
const disclaimer = fs.readFileSync(disclaimerPath, 'utf8');
assert(disclaimer.toLowerCase().includes('no affiliation'), 'disclaimer.txt must state non-affiliation with Google');

console.log('PASS: All legal, trademark, zero-telemetry, and auth-guardrail checks passed.');
