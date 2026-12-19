const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

console.log('Running WinUI 3 CI Configuration & Version Sync Verification...');

// 1. Verify scripts/ci.sh uses LF line endings and scripts/ci.ps1 runs natively on Windows without WSL
const ciShPath = path.join(ROOT, 'scripts', 'ci.sh');
const ciSh = fs.readFileSync(ciShPath, 'utf8');
assert.strictEqual(
  ciSh.includes('\r\n'),
  false,
  'scripts/ci.sh must use LF line endings (no CRLF)'
);

const ciPs1Path = path.join(ROOT, 'scripts', 'ci.ps1');
const ciPs1 = fs.readFileSync(ciPs1Path, 'utf8');
const ciPs1Code = ciPs1
  .replace(/<#[\s\S]*?#>/g, '')
  .split(/\r?\n/)
  .filter((line) => !line.trim().startsWith('#'))
  .join('\n');
assert.ok(!/\bwsl(?:path)?\b/i.test(ciPs1Code), 'scripts/ci.ps1 must run natively on Windows without delegating to WSL');
assert.ok(!ciSh.includes('DESKTOP_NODE_MODULES_CACHE'), 'scripts/ci.sh must not reference legacy WSL node_modules cache');

const buildDist = fs.readFileSync(path.join(ROOT, 'scripts', 'build-winui-dist.js'), 'utf8');
assert.ok(!buildDist.includes('wslpath'), 'scripts/build-winui-dist.js must not use wslpath');
assert.ok(!buildDist.includes('/mnt/c/'), 'scripts/build-winui-dist.js must not hardcode WSL /mnt/c/ paths');

assert.ok(!buildDist.includes('taskkill.exe'), 'scripts/build-winui-dist.js must not use indiscriminate taskkill.exe /IM');
assert.ok(buildDist.includes('StartsWith($target'), 'scripts/build-winui-dist.js must scope closeRunningApps to targetDir');
assert.ok(buildDist.includes('StartsWith($$dir'), 'NSIS installer must scope process shutdown to $INSTDIR');

// 2. Verify CI scripts have zero Rust/Cargo/Tauri steps, include WinUI 3 + Node checks, and avoid duplicate Release builds
for (const forbidden of ['cargo ', 'tauri', 'Cargo.toml']) {
  assert.ok(!ciSh.includes(forbidden), `scripts/ci.sh must not reference legacy "${forbidden}"`);
  assert.ok(!ciPs1.includes(forbidden), `scripts/ci.ps1 must not reference legacy "${forbidden}"`);
}
for (const check of ['npm audit', 'npm run dist:winui', 'npm run dist:winui:debug', 'npm run test:dotnet', 'npm run test:ui', 'npm run test:e2e']) {
  assert.ok(ciSh.includes(check), `scripts/ci.sh must include "${check}"`);
  assert.ok(ciPs1.includes(check), `scripts/ci.ps1 must include "${check}"`);
}
assert.ok(!ciSh.includes('npm run build'), 'scripts/ci.sh must not run redundant npm run build after dist:winui');
assert.ok(!ciPs1.includes('npm run build'), 'scripts/ci.ps1 must not run redundant npm run build after dist:winui');
console.log('PASS: scripts/ci.ps1 runs native Windows CI, scripts/ci.sh uses LF, and neither depends on Rust or WSL.');

// 3. Verify package.json scripts exist and cover all tests/*.test.js files
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
assert.ok(!pkg.devDependencies?.['@tauri-apps/cli'], 'package.json must not depend on @tauri-apps/cli');
assert.ok(!pkg.workspaces, 'package.json must not reference legacy apps/* workspaces');
assert.ok(pkg.scripts.test && pkg.scripts.test.includes('test:dotnet'), 'package.json "test" must run test:dotnet');
assert.ok(pkg.scripts['dist:winui'], 'package.json must define "dist:winui"');
assert.ok(pkg.scripts['dist:winui:debug'], 'package.json must define "dist:winui:debug"');
assert.ok(pkg.scripts.ci && pkg.scripts.ci.includes('scripts/ci.ps1'), 'package.json "ci" must run scripts/ci.ps1 natively on Windows');
assert.ok(!pkg.scripts['test:dotnet'].includes('dotnet.exe'), 'package.json "test:dotnet" must use native dotnet command');
assert.ok(!pkg.scripts.build.includes('dotnet.exe'), 'package.json "build" must use native dotnet command');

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
  assert.ok(!raw.includes('<TreatWarningsAsErrors>'), `${relCsproj} must inherit TreatWarningsAsErrors from winui/Directory.Build.props`);
  assert.ok(!raw.includes('<Company>'), `${relCsproj} must inherit Company from winui/Directory.Build.props`);
  assert.ok(!raw.includes('<Copyright>'), `${relCsproj} must inherit Copyright from winui/Directory.Build.props`);
}

// 5. Enforce shared winui/Directory.Build.props settings and metadata
const buildPropsPath = path.join(ROOT, 'winui', 'Directory.Build.props');
assert.ok(fs.existsSync(buildPropsPath), 'winui/Directory.Build.props must exist');
const buildProps = fs.readFileSync(buildPropsPath, 'utf8');
assert.ok(buildProps.includes('<TreatWarningsAsErrors>true</TreatWarningsAsErrors>'), 'Directory.Build.props must enable TreatWarningsAsErrors');
assert.ok(/<Company>[^<]+<\/Company>/.test(buildProps), 'Directory.Build.props must define <Company>');
assert.ok(/<Copyright>[^<]+<\/Copyright>/.test(buildProps), 'Directory.Build.props must define <Copyright>');

const buildWinuiScript = fs.readFileSync(path.join(ROOT, 'scripts', 'build-winui-dist.js'), 'utf8');
assert.ok(buildWinuiScript.includes('readSharedBuildMetadata()'), 'scripts/build-winui-dist.js must read shared metadata from Directory.Build.props');
assert.ok(!buildWinuiScript.includes('"Andrey Eremin"'), 'scripts/build-winui-dist.js must not hardcode author/company metadata');

// 6. Guard against CreateMenuPreviewElement mutating live _menuFlyout.Content
const mainWindowCs = fs.readFileSync(path.join(ROOT, 'winui', 'DesktopApps.Core', 'MainWindow.cs'), 'utf8');
assert.ok(!mainWindowCs.includes('_menuFlyout.Content = null'), 'CreateMenuPreviewElement must not detach live _menuFlyout.Content');

// 7. Guard cached ControlTemplate in TitleBarAccountStack
const accountStackCs = fs.readFileSync(path.join(ROOT, 'winui', 'DesktopApps.Core', 'TitleBarAccountStack.cs'), 'utf8');
assert.ok(accountStackCs.includes('_cachedCleanButtonTemplate'), 'TitleBarAccountStack must cache ControlTemplate');

console.log(`PASS: All ${testFiles.length} test suites in tests/ are wired into package.json and WinUI manifests are synced to v${expectedVersion}.`);
