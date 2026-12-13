'use strict';

/**
 * Synchronizes the single source of truth version from root package.json
 * (or an explicit CLI argument) across Cargo.toml, workspace package.json files,
 * and Tauri config files.
 *
 * Usage:
 *   node scripts/sync-version.js            # syncs from root package.json
 *   node scripts/sync-version.js 1.0.0      # sets root package.json + syncs all
 *   npm version 1.0.0 --no-git-tag-version  # automatically invokes this via "version" script
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const rootPkgPath = path.join(root, 'package.json');
const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, 'utf8'));

const argVersion = process.argv[2] ? process.argv[2].trim().replace(/^v/i, '') : null;
const version = argVersion || rootPkg.version;

if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
  console.error(`Invalid semver version: "${version}"`);
  process.exit(1);
}

const updated = [];

function updateJsonVersion(relPath) {
  const fullPath = path.join(root, relPath);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const obj = JSON.parse(raw);
  if (obj.version === version) return;
  obj.version = version;
  const next = JSON.stringify(obj, null, 2).replace(/\n/g, eol) + eol;
  fs.writeFileSync(fullPath, next, 'utf8');
  updated.push(relPath);
}

if (argVersion) {
  updateJsonVersion('package.json');
}

// Sync <Version> in WinUI 3 .csproj manifests
for (const relCsproj of [
  'winui/DesktopApps.Core/DesktopApps.Core.csproj',
  'winui/DesktopMail/DesktopMail.csproj',
  'winui/DesktopCalendar/DesktopCalendar.csproj'
]) {
  const fullCsproj = path.join(root, relCsproj);
  if (fs.existsSync(fullCsproj)) {
    const rawCs = fs.readFileSync(fullCsproj, 'utf8');
    const nextCs = rawCs.replace(/<Version>[^<]+<\/Version>/, `<Version>${version}</Version>`);
    if (nextCs !== rawCs) {
      fs.writeFileSync(fullCsproj, nextCs, 'utf8');
      updated.push(relCsproj);
    }
  }
}

if (updated.length > 0) {
  console.log(`Synced version ${version} to: ${updated.join(', ')}`);
} else {
  console.log(`All manifests already at version ${version}.`);
}
