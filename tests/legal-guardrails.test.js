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

// 2. Check all WinUI C# files for zero innerHTML, zero Google blue (hex/RGB/byte), zero telemetry
const GOOGLE_BLUE_RE = /#1a73e8|0x1a\s*,\s*0x73\s*,\s*0xe8|\b26\s*,\s*115\s*,\s*232\b/i;
const FORBIDDEN_UI_STRINGS = [
  'Add Google account',
  'Google Accounts',
  'Manage connected Google accounts',
];
const csFiles = listWinuiCsFiles();
assert(csFiles.length >= 10, 'Expected WinUI C# source files');
for (const file of csFiles) {
  const src = fs.readFileSync(file, 'utf8');
  assert(!src.includes('.innerHTML'), `${file} must not assign .innerHTML (Trusted Types CSP)`);
  assert(!src.includes('.outerHTML'), `${file} must not assign .outerHTML`);
  assert(!src.includes('insertAdjacentHTML'), `${file} must not call insertAdjacentHTML`);
  assert(!GOOGLE_BLUE_RE.test(src), `${file} must not use Google blue (#1a73e8 / 0x1A,0x73,0xE8 / rgb(26,115,232))`);
  for (const phrase of FORBIDDEN_UI_STRINGS) {
    assert(!src.includes(phrase), `${file} must not contain non-URL trademark UI string: "${phrase}"`);
  }
  if (path.basename(file) !== 'NavigationPolicy.cs') {
    assert(!src.includes('google-analytics.com') && !src.includes('googletagmanager.com'), `${file} must contain zero telemetry`);
  }
}

// 2b. Check scripts/ and package.json contain zero non-URL "google" / "gmail" references
const URL_RE = /https?:\/\/[^\s"'`<>)]+/gi;
const scriptsDir = path.join(ROOT, 'scripts');
const scriptFiles = fs.readdirSync(scriptsDir)
  .filter((name) => /\.(ps1|sh|js|py|mjs|cjs)$/i.test(name))
  .map((name) => path.join(scriptsDir, name));
for (const file of [...scriptFiles, path.join(ROOT, 'package.json')]) {
  const stripped = fs.readFileSync(file, 'utf8').replace(URL_RE, '');
  assert(!/\b(google|gmail)\b/i.test(stripped), `${path.relative(ROOT, file)} must not contain non-URL Google/Gmail references`);
}

// 3. Check ContentScriptLoader keeps accounts.google.com 100% untouched and does not inject CSS into Google pages
const contentLoader = readWinuiCore('ContentScriptLoader.cs');
assert(contentLoader.includes('isAuthFlow()'), 'ContentScriptLoader.cs must guard auth flows with isAuthFlow()');
assert(contentLoader.includes('accounts.google.com'), 'ContentScriptLoader.cs must protect accounts.google.com');
assert(!contentLoader.includes("createElement('style')"), 'ContentScriptLoader.cs must never inject <style> into Google web pages');

// 4. Check installer disclaimer exists, states non-affiliation, and matches LegalTerms.cs
const disclaimerPath = path.join(ROOT, 'shared', 'installer', 'disclaimer.txt');
assert(fs.existsSync(disclaimerPath), 'shared/installer/disclaimer.txt must exist');
const disclaimer = fs.readFileSync(disclaimerPath, 'utf8');
assert(disclaimer.toLowerCase().includes('no affiliation'), 'disclaimer.txt must state non-affiliation with Google');

const legalTermsCs = readWinuiCore('LegalTerms.cs');
const rawMatch = legalTermsCs.match(/"""\r?\n([\s\S]*?)\r?\n\s*""";/);
assert(rawMatch, 'LegalTerms.cs must define LicenseAndDisclaimerText as a raw string literal');
const normalizedDisk = disclaimer.replace(/\r\n/g, '\n').trim();
const normalizedCode = rawMatch[1].replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/^        /, '')).join('\n').trim();
assert.strictEqual(normalizedCode, normalizedDisk, 'LegalTerms.cs must stay in sync with shared/installer/disclaimer.txt');

// 5. Check mandatory terms gating in WelcomeWindow and MainWindow
const welcomeCs = readWinuiCore('WelcomeWindow.cs');
assert(welcomeCs.includes('Accept & Continue') && welcomeCs.includes('Decline & Exit'),
  'WelcomeWindow.cs must display Accept & Continue and Decline & Exit buttons in mandatory mode');
assert(welcomeCs.includes('MarkTermsAccepted()') && welcomeCs.includes('LegalTerms.LicenseAndDisclaimerText'),
  'WelcomeWindow.cs must render LegalTerms and call MarkTermsAccepted() only on acceptance');
const mainCs = readWinuiCore('MainWindow.cs');
assert(mainCs.includes('HasAcceptedTerms()') && mainCs.includes('OpenMandatoryTermsWindow'),
  'MainWindow.cs must gate startup on HasAcceptedTerms() and open mandatory terms window');
assert(mainCs.includes('Application.Current.Exit()'),
  'MainWindow.cs must exit when the user declines or closes mandatory terms');
const mainWebViewCs = readWinuiCore('MainWindow.WebView.cs');
assert(mainWebViewCs.includes('if (!_config.HasAcceptedTerms())'),
  'MainWindow.WebView.cs must refuse to load WebViews before terms are accepted');

console.log('PASS: All legal, trademark, zero-telemetry, and auth-guardrail checks passed.');
