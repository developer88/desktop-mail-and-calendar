const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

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

// 2. UpdateChecker SHA-256 verification before launching installer
const updater = readWinuiCore('UpdateChecker.cs');
assert(updater.includes('SHA256') || updater.includes('Sha256'), 'UpdateChecker.cs must verify SHA-256 checksums');
assert(updater.includes('SHA256SUMS.txt'), 'UpdateChecker.cs must fetch and verify SHA256SUMS.txt');

// 3. ContentScriptLoader auth flow isolation & zero innerHTML
const loader = readWinuiCore('ContentScriptLoader.cs');
assert(/if\s*\(isAuthFlow\(\)\)\s*\{?\s*return;/.test(loader), 'ContentScriptLoader.cs must exit immediately on auth flows');
assert(!loader.includes('.innerHTML'), 'ContentScriptLoader.cs must never use innerHTML');

// 4. ProtocolHandler safe argument, URL handling & .ics size cap
const proto = readWinuiCore('ProtocolHandler.cs');
assert(proto.includes('mailto:'), 'ProtocolHandler.cs must handle mailto: URLs');
assert(proto.includes('webcal'), 'ProtocolHandler.cs must handle webcal: URLs');
assert(/new FileInfo\([^)]+\)\.Length\s*>/.test(proto), 'ProtocolHandler.cs must enforce a file size cap before reading .ics files');

console.log('PASS: All WinUI 3 security hardening checks passed.');
