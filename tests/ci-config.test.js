const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

console.log('Running Local CI Configuration & Test Coverage Verification...');

// 1. Verify scripts/ci.sh uses LF line endings (no CRLF that breaks WSL bash)
const ciShPath = path.join(ROOT, 'scripts', 'ci.sh');
const ciSh = fs.readFileSync(ciShPath, 'utf8');
assert.strictEqual(
  ciSh.includes('\r\n'),
  false,
  'scripts/ci.sh must use LF line endings (no CRLF) for WSL bash compatibility'
);

// 2. Verify scripts/ci.sh includes required lint, audit, single-build, installer, and test steps
const requiredCiChecks = [
  'cargo fmt --all -- --check',
  'cargo clippy --package desktop-apps-core --all-targets -- -D warnings',
  'cargo clippy --target x86_64-pc-windows-msvc --workspace --all-targets --release -- -D warnings',
  'cargo audit',
  'npm audit',
  'npm run build',
  'cargo test --package desktop-apps-core',
  'cargo test --target x86_64-pc-windows-msvc --package desktop-apps-core --release --no-run',
  'npm run test:ui',
  'npm run build:installers',
  'npm run release:prepare',
  'npm run test:e2e',
];

for (const check of requiredCiChecks) {
  assert.ok(
    ciSh.includes(check),
    `scripts/ci.sh must include "${check}"`
  );
}

// Verify single-build order: build apps once, then run tests, then package installers, then run E2E
const buildIdx = ciSh.indexOf('npm run build');
const testUiIdx = ciSh.indexOf('npm run test:ui');
const installersIdx = ciSh.indexOf('npm run build:installers');
const e2eIdx = ciSh.indexOf('npm run test:e2e');
assert.ok(
  buildIdx !== -1 && testUiIdx !== -1 && installersIdx !== -1 && e2eIdx !== -1 &&
    buildIdx < testUiIdx && testUiIdx < installersIdx && installersIdx < e2eIdx,
  'scripts/ci.sh must build apps once before tests, installer packaging, and E2E verification'
);
assert.strictEqual(
  ciSh.match(/\bnpm run build\b(?!:)/g)?.length,
  1,
  'scripts/ci.sh must invoke "npm run build" exactly once'
);
console.log('PASS: scripts/ci.sh includes fmt, clippy, cargo audit, npm audit, single release build, installers, and all test suites.');

// 3. Verify package.json scripts exist and cover all tests/*.test.js files
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
assert.ok(pkg.scripts.fmt, 'package.json must define "fmt" script');
assert.ok(pkg.scripts.clippy, 'package.json must define "clippy" script');
assert.ok(pkg.scripts.lint, 'package.json must define "lint" script');
assert.ok(pkg.scripts['audit:cargo'], 'package.json must define "audit:cargo" script');
assert.ok(pkg.scripts['audit:npm'], 'package.json must define "audit:npm" script');
assert.ok(pkg.scripts.audit, 'package.json must define "audit" script');
assert.ok(
  pkg.scripts.build && !pkg.scripts.build.includes('test') && !pkg.scripts.build.includes('ci'),
  'package.json must keep a dedicated "build" script that builds the apps without running tests'
);
assert.ok(pkg.scripts['build:mail'], 'package.json must define "build:mail" script');
assert.ok(pkg.scripts['build:calendar'], 'package.json must define "build:calendar" script');
assert.ok(pkg.scripts['build:installers'], 'package.json must define "build:installers" script');

const combinedTestScripts = `${pkg.scripts['test:ui']} ${pkg.scripts['test:e2e']}`;
assert.ok(
  pkg.scripts['test:ui'].includes('tests/run-suite.js') &&
    pkg.scripts['test:e2e'].includes('tests/run-suite.js'),
  'test:ui and test:e2e must use tests/run-suite.js for shared module caching'
);
assert.ok(
  fs.existsSync(path.join(ROOT, 'tests', 'run-suite.js')),
  'tests/run-suite.js must exist'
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

// Enforce single-source-of-truth version consistency from root package.json
const expectedVersion = pkg.version;
const syncedJsonManifests = [
  'apps/desktop-mail/package.json',
  'apps/desktop-calendar/package.json',
  'apps/desktop-mail/src-tauri/tauri.conf.json',
  'apps/desktop-calendar/src-tauri/tauri.conf.json'
];
for (const rel of syncedJsonManifests) {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  assert.strictEqual(
    manifest.version,
    expectedVersion,
    `${rel} version (${manifest.version}) must match root package.json (${expectedVersion}). Run "npm run version:sync".`
  );
}
const cargoToml = fs.readFileSync(path.join(ROOT, 'Cargo.toml'), 'utf8');
const cargoMatch = cargoToml.match(/\[workspace\.package\][\s\S]*?\bversion\s*=\s*"([^"]+)"/);
assert.ok(cargoMatch, 'Cargo.toml must declare [workspace.package] version');
assert.strictEqual(
  cargoMatch[1],
  expectedVersion,
  `Cargo.toml version (${cargoMatch[1]}) must match root package.json (${expectedVersion}). Run "npm run version:sync".`
);

for (const scriptRel of ['shared/scripts/settings-dialog.js', 'shared/scripts/update-checker.js']) {
  const scriptSrc = fs.readFileSync(path.join(ROOT, scriptRel), 'utf8');
  assert.ok(
    !scriptSrc.includes(expectedVersion),
    `${scriptRel} must not hardcode release version ${expectedVersion}; rely on window.APP_VERSION`
  );
}

console.log(`PASS: All ${testFiles.length} test suites in tests/ are wired into package.json and local CI, and version ${expectedVersion} is synced from root package.json.`);
