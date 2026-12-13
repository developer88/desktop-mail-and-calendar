'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WINUI_CORE = path.join(ROOT, 'winui', 'DesktopApps.Core');

function readWinuiCore(relPath) {
  return fs.readFileSync(path.join(WINUI_CORE, relPath), 'utf8');
}

function listWinuiCsFiles() {
  const dirs = [
    path.join(ROOT, 'winui', 'DesktopApps.Core'),
    path.join(ROOT, 'winui', 'DesktopMail'),
    path.join(ROOT, 'winui', 'DesktopCalendar'),
  ];
  const files = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      if (entry.endsWith('.cs')) {
        files.push(path.join(dir, entry));
      }
    }
  }
  return files;
}

/**
 * Extracts the exact JavaScript injected by ContentScriptLoader.BuildWebViewBridgeScript
 * for execution in JSDOM tests.
 */
function buildInjectedBridgeScript(appKind = 'mail') {
  const src = readWinuiCore('ContentScriptLoader.cs');
  const match = src.match(/sb\.AppendLine\("""\s*\n([\s\S]*?)\n\s*"""\);/);
  if (!match) {
    throw new Error('Could not locate JS bridge template in ContentScriptLoader.cs');
  }
  return `window.__DESKTOP_KIND__ = ${JSON.stringify(appKind)};\n` + match[1];
}

module.exports = {
  ROOT,
  WINUI_CORE,
  readWinuiCore,
  listWinuiCsFiles,
  buildInjectedBridgeScript,
};
