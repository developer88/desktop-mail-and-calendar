'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WINUI_CORE = path.join(ROOT, 'winui', 'DesktopApps.Core');

function readWinuiCore(relPath) {
  if (relPath === 'MainWindow.cs') {
    return fs
      .readdirSync(WINUI_CORE)
      .filter((name) => name === 'MainWindow.cs' || (name.startsWith('MainWindow.') && name.endsWith('.cs')))
      .sort()
      .map((name) => fs.readFileSync(path.join(WINUI_CORE, name), 'utf8'))
      .join('\n');
  }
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

function parseCsStringArray(src, name) {
  const match = src.match(new RegExp(`\\b${name}\\s*=\\s*\\[([\\s\\S]*?)\\];`));
  if (!match) {
    throw new Error(`Could not locate string array ${name} in NavigationPolicy.cs`);
  }
  return Array.from(match[1].matchAll(/"([^"]+)"/g), (m) => m[1]);
}

function parseCsStringConst(src, name) {
  const match = src.match(new RegExp(`\\bconst\\s+string\\s+${name}\\s*=\\s*"([^"]+)";`));
  if (!match) {
    throw new Error(`Could not locate string const ${name} in NavigationPolicy.cs`);
  }
  return match[1];
}

function toJsArray(items) {
  return '[' + items.map((s) => `'${s}'`).join(', ') + ']';
}

/**
 * Extracts the exact JavaScript injected by ContentScriptLoader.BuildWebViewBridgeScript
 * for execution in JSDOM tests.
 */
function buildInjectedBridgeScript(appKind = 'mail') {
  const src = readWinuiCore('ContentScriptLoader.cs');
  const navSrc = readWinuiCore('NavigationPolicy.cs');
  const match = src.match(/sb\.AppendLine\((\$\$)?"""\s*\n([\s\S]*?)\n\s*"""\);/);
  if (!match) {
    throw new Error('Could not locate JS bridge template in ContentScriptLoader.cs');
  }
  let script = match[2];
  if (match[1] === '$$') {
    const replacements = {
      baseDomainsJs: toJsArray(parseCsStringArray(navSrc, 'GoogleBaseDomains')),
      sldsJs: toJsArray(parseCsStringArray(navSrc, 'GoogleSecondLevelLabelList')),
      authPrefixesJs: toJsArray(parseCsStringArray(navSrc, 'AuthHostPrefixes')),
      authExactHostsJs: toJsArray(parseCsStringArray(navSrc, 'AuthExactHosts')),
      authHostSuffixJs: `'${parseCsStringConst(navSrc, 'AuthHostSuffix')}'`,
      authPathPrefixJs: `'${parseCsStringConst(navSrc, 'AuthPathPrefix')}'`,
    };
    for (const [key, value] of Object.entries(replacements)) {
      script = script.replace(`{{${key}}}`, value);
    }
  }
  return `window.__DESKTOP_KIND__ = ${JSON.stringify(appKind)};\n` + script;
}

module.exports = {
  ROOT,
  WINUI_CORE,
  readWinuiCore,
  listWinuiCsFiles,
  buildInjectedBridgeScript,
};
