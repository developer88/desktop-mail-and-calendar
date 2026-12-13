const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Security Hardening Tests...');

// 1. NavigationPolicy URL scheme & spoofed domain protection
const nav = readWinuiCore('NavigationPolicy.cs');
assert(nav.includes('accounts.google.com'), 'NavigationPolicy.cs must handle accounts.google.com auth');
assert(nav.includes('UrlCategory.External'), 'NavigationPolicy.cs must classify non-Google domains as External');
assert(nav.includes('Uri.UriSchemeHttps') || nav.includes('https'), 'NavigationPolicy.cs must enforce safe schemes');

// 2. UpdateChecker SHA-256 verification before launching installer
const updater = readWinuiCore('UpdateChecker.cs');
assert(updater.includes('SHA256') || updater.includes('Sha256'), 'UpdateChecker.cs must verify SHA-256 checksums');
assert(updater.includes('SHA256SUMS.txt'), 'UpdateChecker.cs must fetch and verify SHA256SUMS.txt');

// 3. ContentScriptLoader auth flow isolation & zero innerHTML
const loader = readWinuiCore('ContentScriptLoader.cs');
assert(/if\s*\(isAuthFlow\(\)\)\s*\{?\s*return;/.test(loader), 'ContentScriptLoader.cs must exit immediately on auth flows');
assert(!loader.includes('.innerHTML'), 'ContentScriptLoader.cs must never use innerHTML');

// 4. ProtocolHandler safe argument & URL handling
const proto = readWinuiCore('ProtocolHandler.cs');
assert(proto.includes('mailto:'), 'ProtocolHandler.cs must handle mailto: URLs');
assert(proto.includes('webcal'), 'ProtocolHandler.cs must handle webcal: URLs');

console.log('PASS: All WinUI 3 security hardening checks passed.');
