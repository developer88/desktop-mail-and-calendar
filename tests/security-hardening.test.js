const assert = require('assert');
const { readWinuiCore, buildInjectedBridgeScript } = require('./winui-test-helpers');

console.log('Running WinUI 3 Security Hardening Tests...');

// 1. NavigationPolicy URL scheme, auth flow, redirector & spoofed domain protection
const nav = readWinuiCore('NavigationPolicy.cs');
assert(nav.includes('accounts.google.'), 'NavigationPolicy.cs must handle country-TLD accounts.google.* auth');
assert(nav.includes('myaccount.google.'), 'NavigationPolicy.cs must handle country-TLD myaccount.google.* auth');
assert(nav.includes('consent.google.'), 'NavigationPolicy.cs must handle country-TLD consent.google.* auth');
assert(nav.includes('gds.google.com'), 'NavigationPolicy.cs must handle gds.google.com auth');
assert(nav.includes('accounts.youtube.com'), 'NavigationPolicy.cs must handle accounts.youtube.com auth');
assert(nav.includes('"/accounts"'), 'NavigationPolicy.cs must handle /accounts/* cookie-sync redirects');
assert(nav.includes('UrlCategory.External'), 'NavigationPolicy.cs must classify non-Google domains as External');
assert(nav.includes('Uri.UriSchemeHttps') && nav.includes('Uri.UriSchemeHttp'), 'NavigationPolicy.cs must enforce safe http/https schemes');
assert(nav.includes('bool TryValidateExternalUrl('), 'NavigationPolicy.cs must expose TryValidateExternalUrl');
assert(nav.includes('ExtractRedirectTarget(Uri uri)'), 'NavigationPolicy.cs must expose ExtractRedirectTarget');

// 2. UpdateChecker SHA-256 verification, HTTPS enforcement, size caps & cleanup
const updater = readWinuiCore('UpdateChecker.cs');
assert(updater.includes('SHA256') || updater.includes('Sha256'), 'UpdateChecker.cs must verify SHA-256 checksums');
assert(updater.includes('SHA256SUMS.txt'), 'UpdateChecker.cs must fetch and verify SHA256SUMS.txt');
assert(updater.includes('IsHttpsUrl('), 'UpdateChecker.cs must validate https:// scheme on download URLs');
assert(updater.includes('MaxSumsBytes') && updater.includes('MaxInstallerBytes'), 'UpdateChecker.cs must enforce download byte limits');
assert(updater.includes('CleanupStaleStagedInstallers'), 'UpdateChecker.cs must prune stale staged installers');

// 3. ContentScriptLoader auth flow isolation & zero innerHTML
const loader = readWinuiCore('ContentScriptLoader.cs');
assert(/if\s*\(isAuthFlow\(\)\)\s*\{?\s*return;/.test(loader), 'ContentScriptLoader.cs must exit immediately on auth flows');
assert(!loader.includes('.innerHTML'), 'ContentScriptLoader.cs must never use innerHTML');

const bridgeJs = buildInjectedBridgeScript('mail');
const authFnMatch = bridgeJs.match(/(const GOOGLE_BASE_DOMAINS = [\s\S]*?function isAuthFlow\(\)[\s\S]*?\n {12}\})/);
assert(authFnMatch, 'ContentScriptLoader.cs must define GOOGLE_BASE_DOMAINS, isGoogleHost, and isAuthFlow');
const evalAuthFlow = (hostname, pathname = '/') => {
  const fn = new Function('location', `${authFnMatch[1]}; return isAuthFlow();`);
  return fn({ hostname, pathname });
};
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
  assert.strictEqual(evalAuthFlow(host, path), true, `ContentScriptLoader isAuthFlow() must bail out on ${host}${path}`);
}
for (const [host, path] of [
  ['accounts.google.com.evil.test', '/v3/signin'],
  ['www.google.com', '/search'],
  ['mail.google.com', '/mail/u/0/'],
  ['calendar.google.com', '/calendar/u/0/r'],
]) {
  assert.strictEqual(evalAuthFlow(host, path), false, `ContentScriptLoader isAuthFlow() must not classify ${host}${path} as auth`);
}

// 4. SingleInstanceManager pipe isolation & backoff
const singleInstance = readWinuiCore('SingleInstanceManager.cs');
assert(singleInstance.includes('PipeOptions.CurrentUserOnly'), 'SingleInstanceManager.cs must restrict named pipe to CurrentUserOnly');
assert(singleInstance.includes('Task.Delay(250, token)'), 'SingleInstanceManager.cs must back off on transient pipe errors');
assert(singleInstance.includes('_ownerThreadId'), 'SingleInstanceManager.cs must only release Mutex on acquiring thread');

// 4. ProtocolHandler safe argument, URL handling & .ics size cap
const proto = readWinuiCore('ProtocolHandler.cs');
assert(proto.includes('mailto:'), 'ProtocolHandler.cs must handle mailto: URLs');
assert(proto.includes('webcal'), 'ProtocolHandler.cs must handle webcal: URLs');
assert(/new FileInfo\([^)]+\)\.Length\s*>/.test(proto), 'ProtocolHandler.cs must enforce a file size cap before reading .ics files');

console.log('PASS: All WinUI 3 security hardening checks passed.');
