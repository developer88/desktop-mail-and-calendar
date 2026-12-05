const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('Running Trademark, Legal & Store Listing Guardrails Test Suite...');

const root = path.resolve(__dirname, '..');

function readText(relPath) {
  return fs.readFileSync(path.join(root, relPath), 'utf8');
}

function walkFiles(dir, exts, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'target' || entry.name === 'dist' || entry.name === '.git') {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.some(ext => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

// 1. Package metadata, crate names & public URLs must not contain "google"
console.log('[1/5] Verifying package metadata, crate names, and public repository URLs...');
{
  const pkg = JSON.parse(readText('package.json'));
  assert(!pkg.name.toLowerCase().includes('google'), `package.json name must not contain "google": ${pkg.name}`);
  assert(!pkg.description.toLowerCase().includes('gmail') && !pkg.description.toLowerCase().includes('google'),
    `package.json description must not use Google trademarks: ${pkg.description}`);

  const rootCargo = readText('Cargo.toml');
  assert(!rootCargo.includes('desktop-google-apps'), 'Cargo.toml repository URL must not contain desktop-google-apps');
  assert(rootCargo.includes('https://github.com/developer88/desktop-mail-and-calendar'),
    'Cargo.toml repository URL must point to desktop-mail-and-calendar');

  const coreCargo = readText('crates/core/Cargo.toml');
  assert(!coreCargo.includes('desktop-google-core'), 'crates/core/Cargo.toml must not use desktop-google-core');

  for (const app of ['desktop-mail', 'desktop-calendar']) {
    const appCargo = readText(`apps/${app}/src-tauri/Cargo.toml`);
    assert(!appCargo.includes('desktop-google-core'), `${app} Cargo.toml must not reference desktop-google-core`);
  }
  console.log('PASS: Package metadata and public URLs are free of Google trademarks.');
}

// 2. App titles & Tauri productName must strictly be "Desktop Mail" and "Desktop Calendar"
console.log('[2/5] Verifying app titles, productName, and identifiers...');
{
  const mailConf = JSON.parse(readText('apps/desktop-mail/src-tauri/tauri.conf.json'));
  assert.strictEqual(mailConf.productName, 'Desktop Mail', 'Mail productName must be "Desktop Mail"');
  assert(!mailConf.identifier.toLowerCase().includes('google') && !mailConf.identifier.toLowerCase().includes('gmail'),
    `Mail identifier must not contain Google trademarks: ${mailConf.identifier}`);

  const calConf = JSON.parse(readText('apps/desktop-calendar/src-tauri/tauri.conf.json'));
  assert.strictEqual(calConf.productName, 'Desktop Calendar', 'Calendar productName must be "Desktop Calendar"');
  assert(!calConf.identifier.toLowerCase().includes('google'),
    `Calendar identifier must not contain Google trademarks: ${calConf.identifier}`);
  console.log('PASS: App titles and identifiers comply with trademark guardrails.');
}

// 3. No ad-blocking / declutter CSS / Google DOM edits
console.log('[3/5] Verifying zero ad-blocking, declutter CSS, or Google DOM edits...');
{
  assert(!fs.existsSync(path.join(root, 'shared/styles/declutter.css')),
    'shared/styles/declutter.css must be removed');

  const scriptsRs = readText('crates/core/src/scripts.rs');
  assert(!scriptsRs.includes('DECLUTTER_CSS'), 'DECLUTTER_CSS must be removed from crates/core/src/scripts.rs');
  assert(!scriptsRs.includes('declutter.css'), 'declutter.css reference must be removed from crates/core/src/scripts.rs');

  const buildRs = readText('crates/core/build.rs');
  assert(!buildRs.includes('declutter.css'), 'declutter.css must be removed from crates/core/build.rs');

  // Verify get_content_bundle has isAuthFlow() guarding accounts.google.com and injects zero CSS
  assert(scriptsRs.includes('pub fn get_content_bundle'), 'get_content_bundle must exist');
  assert(scriptsRs.includes('accounts.google.com') && scriptsRs.includes('isAuthFlow'),
    'scripts.rs must guard accounts.google.com with isAuthFlow()');
  console.log('PASS: Zero declutter CSS or Google DOM edits verified.');
}

// 4. No Google blue (#1a73e8) in custom branding/scripts/styles/UI
console.log('[4/5] Verifying no Google blue (#1a73e8) in custom UI, styles, or scripts...');
{
  const uiFiles = [
    ...walkFiles(path.join(root, 'shared/scripts'), ['.js']),
    ...walkFiles(path.join(root, 'shared/styles'), ['.css']),
    ...walkFiles(path.join(root, 'apps/desktop-mail/ui'), ['.html', '.js', '.css']),
    ...walkFiles(path.join(root, 'apps/desktop-calendar/ui'), ['.html', '.js', '.css']),
  ];
  for (const file of uiFiles) {
    const content = fs.readFileSync(file, 'utf8').toLowerCase();
    assert(!content.includes('#1a73e8'), `Google blue (#1a73e8) found in ${path.relative(root, file)}`);
  }
  console.log('PASS: Zero Google blue branding colors found.');
}

// 5. Zero telemetry, analytics, or data-collection SDKs/endpoints
console.log('[5/5] Verifying zero telemetry or data-collection endpoints...');
{
  const forbiddenTelemetry = [
    'google-analytics.com',
    'googletagmanager.com',
    'mixpanel.com',
    'amplitude.com',
    'segment.io',
    'sentry.io',
    'posthog.com',
    'clarity.ms',
  ];
  const codeFiles = [
    ...walkFiles(path.join(root, 'crates'), ['.rs', '.toml']),
    ...walkFiles(path.join(root, 'apps'), ['.rs', '.toml', '.html', '.js', '.json']),
    ...walkFiles(path.join(root, 'shared'), ['.js', '.css']),
  ];
  for (const file of codeFiles) {
    const content = fs.readFileSync(file, 'utf8').toLowerCase();
    for (const tracker of forbiddenTelemetry) {
      assert(
        !content.includes(`https://${tracker}`) && !content.includes(`http://${tracker}`),
        `Forbidden telemetry endpoint "${tracker}" found in ${path.relative(root, file)}`
      );
    }
  }
  console.log('PASS: Zero telemetry or tracking endpoints found.');
}

console.log('\nALL TRADEMARK, LEGAL & STORE LISTING GUARDRAIL TESTS PASSED!');
