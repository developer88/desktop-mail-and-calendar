const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('Running Tauri IPC & WebView Security Hardening Test Suite...');

const root = path.resolve(__dirname, '..');

function readText(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

// 1. Capabilities isolation
console.log('[1/3] Verifying Tauri capability isolation...');
for (const app of ['desktop-mail', 'desktop-calendar']) {
  const defaultCap = JSON.parse(readText(`apps/${app}/src-tauri/capabilities/default.json`));
  assert(!defaultCap.remote, `${app} default.json must not grant capabilities to remote URLs`);
  assert(
    Array.isArray(defaultCap.webviews) &&
      defaultCap.webviews.includes('shell') &&
      defaultCap.webviews.includes('dialog') &&
      defaultCap.webviews.includes('menu'),
    `${app} default.json must scope to local UI webviews`
  );
  assert(
    !defaultCap.permissions.includes('shell:allow-open') &&
      !defaultCap.permissions.includes('shell:default'),
    `${app} default.json must not expose shell:allow-open or shell:default to frontend IPC`
  );

  const expectedRemoteHost = app === 'desktop-mail' ? 'mail.google.com' : 'calendar.google.com';
  const remoteCap = JSON.parse(readText(`apps/${app}/src-tauri/capabilities/remote-content.json`));
  assert(remoteCap.remote && Array.isArray(remoteCap.remote.urls), `${app} remote-content.json must declare remote.urls`);
  assert(remoteCap.remote.urls.length > 0, `${app} remote-content.json must list at least one remote URL`);
  for (const u of remoteCap.remote.urls) {
    const parsed = new URL(u.replace(/\*+$/, ''));
    assert.strictEqual(parsed.protocol, 'https:', `${app} remote-content.json URL must use https: ${u}`);
    assert.strictEqual(
      parsed.hostname,
      expectedRemoteHost,
      `${app} remote-content.json must only allow ${expectedRemoteHost}, got ${parsed.hostname}`
    );
  }
  assert.deepStrictEqual(
    remoteCap.permissions,
    ['core:default'],
    `${app} remote-content.json must only grant core:default`
  );
}
console.log('PASS: Capabilities are tightly scoped and isolated from accounts.google.com.');

// 2. No unescaped window.location.href eval interpolation & validated open_external_url
console.log('[2/3] Verifying Rust IPC command hardening...');
{
  const hostRs = readText('crates/core/src/host.rs');
  assert(
    !hostRs.includes("window.location.href = '{}'"),
    'core host.rs must not interpolate target_url into wv.eval()'
  );
  assert(
    hostRs.includes('crate::validate_external_url(&url)'),
    'open_external_url must validate URLs with validate_external_url'
  );
  assert(
    hostRs.includes('crate::toast::resolve_notification_meeting_url'),
    'notify handler must validate payload.meeting_url via resolve_notification_meeting_url'
  );
}
for (const app of ['desktop-mail', 'desktop-calendar']) {
  const libRs = readText(`apps/${app}/src-tauri/src/lib.rs`);
  assert(
    libRs.includes('run_desktop_app'),
    `${app} lib.rs must delegate to shared run_desktop_app`
  );
}
console.log('PASS: Rust IPC commands and eval sites are hardened.');

// 3. Core crate hardening checks
console.log('[3/3] Verifying core crate security helpers...');
{
  const accountsRs = readText('crates/core/src/accounts.rs');
  assert(accountsRs.includes('is_allowed_avatar_url'), 'accounts.rs must validate avatar URLs');
  assert(accountsRs.includes('--proto'), 'accounts.rs must pass --proto =https to curl');
  assert(accountsRs.includes('--max-redirs'), 'accounts.rs must limit curl redirects');
  assert(accountsRs.includes('has_valid_image_magic_bytes'), 'accounts.rs must verify image magic bytes');

  const iconRs = readText('crates/core/src/icon.rs');
  assert(iconRs.includes('validate_rgba_dimensions'), 'icon.rs must validate RGBA dimensions');
  assert(iconRs.includes('checked_mul'), 'icon.rs must use checked_mul to prevent integer overflow');
}
console.log('PASS: Core crate security helpers verified.');

console.log('\nALL SECURITY HARDENING TESTS PASSED!');
