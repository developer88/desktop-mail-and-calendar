const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

console.log('Running WinUI 3 CI Configuration & Version Sync Verification...');

// 1. Verify scripts/ci.sh uses LF line endings (no CRLF that breaks WSL bash)
const ciShPath = path.join(ROOT, 'scripts', 'ci.sh');
const ciSh = fs.readFileSync(ciShPath, 'utf8');
assert.strictEqual(
  ciSh.includes('\r\n'),
  false,
  'scripts/ci.sh must use LF line endings (no CRLF) for WSL bash compatibility'
);

// 2. Verify scripts/ci.sh has zero Rust/Cargo/Tauri steps and includes WinUI 3 + Node checks
for (const forbidden of ['cargo ', 'tauri', 'Cargo.toml']) {
  assert.ok(!ciSh.includes(forbidden), `scripts/ci.sh must not reference legacy "${forbidden}"`);
}
for (const check of ['npm audit', 'npm run dist:winui', 'npm run dist:winui:debug', 'npm run build', 'npm run test:dotnet', 'npm run test:ui', 'npm run test:e2e']) {
  assert.ok(ciSh.includes(check), `scripts/ci.sh must include "${check}"`);
}
console.log('PASS: scripts/ci.sh uses LF and runs WinUI 3 + Node CI without Rust.');

// 3. Verify package.json scripts exist and cover all tests/*.test.js files
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
assert.ok(!pkg.devDependencies?.['@tauri-apps/cli'], 'package.json must not depend on @tauri-apps/cli');
assert.ok(!pkg.workspaces, 'package.json must not reference legacy apps/* workspaces');
assert.ok(pkg.scripts.test && pkg.scripts.test.includes('test:dotnet'), 'package.json "test" must run test:dotnet');
assert.ok(pkg.scripts['dist:winui'], 'package.json must define "dist:winui"');
assert.ok(pkg.scripts['dist:winui:debug'], 'package.json must define "dist:winui:debug"');

const combinedTestScripts = `${pkg.scripts['test:ui']} ${pkg.scripts['test:e2e']}`;
assert.ok(
  pkg.scripts['test:ui'].includes('tests/run-suite.js') &&
    pkg.scripts['test:e2e'].includes('tests/run-suite.js'),
  'test:ui and test:e2e must use tests/run-suite.js for shared module caching'
);

const testFiles = fs
  .readdirSync(path.join(ROOT, 'tests'))
  .filter((name) => name.endsWith('.test.js'))
  .sort();

assert.ok(testFiles.length > 0, 'Expected at least one *.test.js file in tests/');
for (const file of testFiles) {
  assert.ok(
    combinedTestScripts.includes(`tests/${file}`),
    `Test file tests/${file} is not registered in package.json test:ui or test:e2e`
  );
}

// 4. Enforce single-source-of-truth version consistency across WinUI .csproj manifests
const expectedVersion = pkg.version;
for (const relCsproj of [
  'winui/DesktopApps.Core/DesktopApps.Core.csproj',
  'winui/DesktopMail/DesktopMail.csproj',
  'winui/DesktopCalendar/DesktopCalendar.csproj'
]) {
  const raw = fs.readFileSync(path.join(ROOT, relCsproj), 'utf8');
  const match = raw.match(/<Version>([^<]+)<\/Version>/);
  assert.ok(match, `${relCsproj} must declare <Version>`);
  assert.strictEqual(
    match[1],
    expectedVersion,
    `${relCsproj} version (${match[1]}) must match root package.json (${expectedVersion}). Run "npm run version:sync".`
  );
}

console.log(`PASS: All ${testFiles.length} test suites in tests/ are wired into package.json and WinUI manifests are synced to v${expectedVersion}.`);
