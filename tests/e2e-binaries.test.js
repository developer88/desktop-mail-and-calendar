const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./winui-test-helpers');

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function assertValidPeAndVersionInfo(exePath, expectedStrings) {
  assert(fs.existsSync(exePath), `Expected executable not found: ${exePath}`);
  const buf = fs.readFileSync(exePath);
  assert(buf.length > 50 * 1024, `Executable too small: ${exePath} (${buf.length} bytes)`);
  assert.strictEqual(buf.subarray(0, 2).toString('ascii'), 'MZ', `${exePath} must have MZ PE header`);
  const utf16 = buf.toString('utf16le');
  for (const s of expectedStrings) {
    assert(utf16.includes(s), `${exePath} VERSIONINFO missing "${s}"`);
  }
}

console.log('Running WinUI 3 E2E Binary, Installer, PE Metadata & Manifest Verification Tests...');

// 1. Version sync across package.json and WinUI .csproj files
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const expectedVersion = pkg.version;
for (const rel of [
  'winui/DesktopApps.Core/DesktopApps.Core.csproj',
  'winui/DesktopMail/DesktopMail.csproj',
  'winui/DesktopCalendar/DesktopCalendar.csproj',
]) {
  const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const m = raw.match(/<Version>([^<]+)<\/Version>/);
  assert(m && m[1] === expectedVersion, `${rel} version must match ${expectedVersion}`);
}
console.log(`PASS: All WinUI manifests synchronized to v${expectedVersion}.`);

// 2. Compiled WinUI PE executables in dist/
const distDir = path.join(ROOT, 'dist');
assertValidPeAndVersionInfo(path.join(distDir, 'desktop-mail', 'desktop-mail.exe'), ['Desktop Mail', 'Andrey Eremin']);
assertValidPeAndVersionInfo(path.join(distDir, 'desktop-calendar', 'desktop-calendar.exe'), ['Desktop Calendar', 'Andrey Eremin']);
console.log('PASS: WinUI 3 executables have valid PE headers and VERSIONINFO metadata.');

// 3. NSIS setup installers & build-winui-dist.js checks
const mailSetup = path.join(distDir, 'desktop-mail-setup.exe');
const calSetup = path.join(distDir, 'desktop-calendar-setup.exe');
assert(fs.existsSync(mailSetup) && fs.statSync(mailSetup).size > 1024 * 1024, 'dist/desktop-mail-setup.exe must exist');
assert(fs.existsSync(calSetup) && fs.statSync(calSetup).size > 1024 * 1024, 'dist/desktop-calendar-setup.exe must exist');

const distScript = fs.readFileSync(path.join(ROOT, 'scripts', 'build-winui-dist.js'), 'utf8');
for (const req of ['ManifestDPIAware true', 'VIProductVersion', 'DesktopMail.Url.mailto', 'DesktopCalendar.Url.webcal', 'DesktopCalendar.Assoc.ics', 'FriendlyAppName', 'AppUserModelId', 'disclaimer.txt']) {
  assert(distScript.includes(req), `scripts/build-winui-dist.js missing "${req}"`);
}
console.log('PASS: NSIS setup installers & High-DPI/protocol metadata verified.');

// 4. dist/release-manifest.json and dist/SHA256SUMS.txt integrity
const manifestPath = path.join(distDir, 'release-manifest.json');
const sumsPath = path.join(distDir, 'SHA256SUMS.txt');
assert(fs.existsSync(manifestPath), 'dist/release-manifest.json must exist');
assert(fs.existsSync(sumsPath), 'dist/SHA256SUMS.txt must exist');

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
assert.strictEqual(manifest.version, expectedVersion, 'release-manifest.json version must match package.json');
assert.strictEqual(manifest.artifacts.length, 4, 'release-manifest.json must list all 4 staged artifacts');

const sumsContent = fs.readFileSync(sumsPath, 'utf8');
for (const artifact of manifest.artifacts) {
  const filePath = path.join(distDir, artifact.filename);
  assert(fs.existsSync(filePath), `Artifact ${artifact.filename} must exist`);
  assert.strictEqual(artifact.sizeBytes, fs.statSync(filePath).size, `Size mismatch for ${artifact.filename}`);
  const actualHash = sha256File(filePath);
  assert.strictEqual(artifact.sha256, actualHash, `SHA-256 mismatch for ${artifact.filename}`);
  assert(sumsContent.includes(`${actualHash}  ${artifact.filename}`), `SHA256SUMS.txt missing ${artifact.filename}`);
}

console.log('PASS: Release manifest and SHA256SUMS match all 4 staged artifacts.');
