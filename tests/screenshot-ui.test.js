const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');
const { execSync, execFile } = require('child_process');
const { comparePngBuffers } = require('./lib/png-diff');

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 16 * 1024 * 1024, ...opts }, (err, stdout, stderr) => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

async function runPool(items, concurrency, fn) {
  let idx = 0;
  const results = new Array(items.length);
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async (_, workerId) => {
    while (idx < items.length) {
      const current = idx++;
      results[current] = await fn(items[current], current, workerId);
    }
  });
  await Promise.all(workers);
  return results;
}

const updateBaselines =
  process.argv.includes('--update-baselines') || process.env.UPDATE_BASELINES === '1';

console.log(
  updateBaselines
    ? 'Running UI Screenshot Baseline Generator (--update-baselines)...'
    : 'Running UI Screenshot & Visual Regression Test Suite...'
);

const root = path.resolve(__dirname, '..');
// Pin deterministic version & calendar day in screenshot harnesses so version bumps
// or calendar rollovers do not cause false-positive pixel diffs against baselines.
const appVersion = '0.9.0';
const deterministicDateScript = '<script>Date.prototype.getDate = function () { return 25; };</script>';
const disableAnimationsStyle =
  '<style>*, *::before, *::after { animation: none !important; animation-duration: 0s !important; transition: none !important; transition-duration: 0s !important; }</style>';
const baselinesDir = path.join(root, 'tests', 'baselines');
const outputDir = path.join(root, 'tests', 'screenshots');
const harnessDir = path.join(root, 'tests', '.screenshot-harness');

if (updateBaselines && !fs.existsSync(baselinesDir)) {
  fs.mkdirSync(baselinesDir, { recursive: true });
}
if (!fs.existsSync(outputDir)) {
  fs.mkdirSync(outputDir, { recursive: true });
}
if (!fs.existsSync(harnessDir)) {
  fs.mkdirSync(harnessDir, { recursive: true });
}

// 1. Locate Headless Edge or Chrome browser executable
const browserCandidates = [
  '/mnt/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/mnt/c/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/mnt/c/Program Files/Google/Chrome/Application/chrome.exe',
  '/mnt/c/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'google-chrome',
  'chromium-browser',
  'chromium'
];

let browserPath = null;
for (const cand of browserCandidates) {
  try {
    if (cand.startsWith('/mnt/c/')) {
      if (fs.existsSync(cand)) {
        browserPath = cand;
        break;
      }
    } else {
      execSync(`which ${cand}`, { stdio: 'ignore' });
      browserPath = cand;
      break;
    }
  } catch (_) {}
}

if (browserPath) {
  console.log(`Using headless browser engine: ${browserPath}`);
}

function toWindowsPath(p) {
  if (p.startsWith('/mnt/c/')) {
    return 'C:\\' + p.slice(7).replace(/\//g, '\\');
  }
  return p.replace(/\//g, '\\');
}

function toFileUrl(p) {
  const win = toWindowsPath(p);
  return 'file:///' + win.replace(/\\/g, '/');
}

const titlebarScriptsTags = [
  'svg-icons.js',
  'update-checker.js',
  'welcome-splash.js',
  'settings-dialog.js',
  'shell-titlebar.js'
].map((f) => `<script src="${toFileUrl(path.join(root, 'shared', 'scripts', f))}"></script>`).join('\n        ');

// 2. Define test scenarios
const scenarios = [
  {
    name: '01-mail-offline-splash',
    title: 'Desktop Mail Offline / Splash Screen',
    sourceHtml: path.join(root, 'apps', 'desktop-mail', 'ui', 'index.html'),
    queryString: '?offline=true'
  },
  {
    name: '02-calendar-offline-splash',
    title: 'Desktop Calendar Offline / Splash Screen',
    sourceHtml: path.join(root, 'apps', 'desktop-calendar', 'ui', 'index.html'),
    queryString: '?offline=true'
  },
  {
    name: '03-mail-titlebar-shell',
    title: 'Desktop Mail Frameless Titlebar & Window Shell',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Desktop Mail</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>
          body { margin: 0; padding: 0; background: #f6f8fc; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; overflow: hidden; }
          .mock-body { margin-top: 36px; padding: 24px; display: flex; gap: 20px; }
          .mock-nav { width: 220px; background: #f0f4f9; border-radius: 12px; height: 500px; padding: 16px; box-sizing: border-box; }
          .mock-list { flex: 1; background: #ffffff; border-radius: 12px; height: 500px; padding: 16px; box-sizing: border-box; box-shadow: 0 1px 3px rgba(0,0,0,0.06); }
        </style>
      </head>
      <body>
        <div class="mock-body">
          <div class="mock-nav"><div style="font-weight: 600; color: #444746;">Desktop Mail Folders</div></div>
          <div class="mock-list"><div style="font-weight: 600; color: #1f1f1f;">Offline Mail Client Preview</div></div>
        </div>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
      </body>
      </html>
    `
  },
  {
    name: '04-calendar-titlebar-shell',
    title: 'Desktop Calendar Frameless Titlebar & Window Shell',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Desktop Calendar</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>
          body { margin: 0; padding: 0; background: #ffffff; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; overflow: hidden; }
          .mock-body { margin-top: 36px; padding: 24px; display: flex; gap: 20px; }
          .mock-cal-sidebar { width: 240px; background: #f8fafc; border-radius: 12px; height: 500px; padding: 16px; box-sizing: border-box; }
          .mock-cal-grid { flex: 1; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; height: 500px; padding: 16px; box-sizing: border-box; }
        </style>
      </head>
      <body>
        <div class="mock-body">
          <div class="mock-cal-sidebar"><div style="font-weight: 600; color: #15803d;">Desktop Calendar Mini-Month</div></div>
          <div class="mock-cal-grid"><div style="font-weight: 600; color: #1e293b;">Schedule View Preview</div></div>
        </div>
        <script>
          window.APP_KIND = 'calendar';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
      </body>
      </html>
    `
  },
  {
    name: '05-mail-welcome-overlay',
    title: 'Desktop Mail First-Run Welcome & Privacy Overlay',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>body { margin: 0; background: #f6f8fc; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; }</style>
      </head>
      <body>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.showWelcome(false);
        </script>
      </body>
      </html>
    `
  },
  {
    name: '06-calendar-welcome-overlay',
    title: 'Desktop Calendar First-Run Welcome & Privacy Overlay',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>body { margin: 0; background: #ffffff; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; }</style>
      </head>
      <body>
        <script>
          window.APP_KIND = 'calendar';
          window.APP_VERSION = '${appVersion}';
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.showWelcome(false);
        </script>
      </body>
      </html>
    `
  },
  {
    name: '07-mail-settings-general',
    title: 'Desktop Mail Settings Dialog (General Tab)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>body { margin: 0; background: #f6f8fc; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; }</style>
      </head>
      <body>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.openSettings('general');
        </script>
      </body>
      </html>
    `
  },
  {
    name: '08-calendar-settings-general',
    title: 'Desktop Calendar Settings Dialog (General Tab)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>body { margin: 0; background: #ffffff; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; }</style>
      </head>
      <body>
        <script>
          window.APP_KIND = 'calendar';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.openSettings('general');
        </script>
      </body>
      </html>
    `
  },
  {
    name: '09-mail-settings-about',
    title: 'Desktop Mail About Dialog (Tactile Orange Branding)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>body { margin: 0; background: #f6f8fc; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; }</style>
      </head>
      <body>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.openSettings('about');
        </script>
      </body>
      </html>
    `
  },
  {
    name: '10-calendar-settings-about',
    title: 'Desktop Calendar About Dialog (Emerald Green "31" Branding)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>body { margin: 0; background: #ffffff; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; }</style>
      </head>
      <body>
        <script>
          window.APP_KIND = 'calendar';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.openSettings('about');
        </script>
      </body>
      </html>
    `
  },
  {
    name: '11-calendar-update-banner',
    title: 'Desktop Calendar Non-Intrusive Titlebar Update Pill',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Desktop Calendar</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>
          body { margin: 0; padding: 0; background: #ffffff; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; overflow: hidden; }
          .mock-body { margin-top: 36px; padding: 24px; display: flex; gap: 20px; }
          .mock-cal-sidebar { width: 240px; background: #f8fafc; border-radius: 12px; height: 500px; padding: 16px; box-sizing: border-box; }
          .mock-cal-grid { flex: 1; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; height: 500px; padding: 16px; box-sizing: border-box; }
        </style>
      </head>
      <body>
        <div class="mock-body">
          <div class="mock-cal-sidebar"><div style="font-weight: 600; color: #15803d;">Desktop Calendar Sidebar</div></div>
          <div class="mock-cal-grid"><div style="font-weight: 600; color: #1e293b;">Calendar Schedule Grid</div></div>
        </div>
        <script>
          window.APP_KIND = 'calendar';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.showUpdateBanner('0.6.0', 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.6.0');
        </script>
      </body>
      </html>
    `
  },
  {
    name: '12-mail-update-banner',
    title: 'Desktop Mail Non-Intrusive Titlebar Update Pill',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Desktop Mail</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>
          body { margin: 0; padding: 0; background: #f6f8fc; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; overflow: hidden; }
          .mock-body { margin-top: 36px; padding: 24px; display: flex; gap: 20px; }
          .mock-nav { width: 220px; background: #ffffff; border-radius: 12px; height: 500px; padding: 16px; box-sizing: border-box; }
          .mock-list { flex: 1; background: #ffffff; border-radius: 12px; height: 500px; padding: 16px; box-sizing: border-box; }
        </style>
      </head>
      <body>
        <div class="mock-body">
          <div class="mock-nav"><div style="font-weight: 600; color: #444746;">Desktop Mail Folders</div></div>
          <div class="mock-list"><div style="font-weight: 600; color: #1f1f1f;">Inbox - Email List View</div></div>
        </div>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.showUpdateBanner('0.6.0', 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.6.0');
        </script>
      </body>
      </html>
    `
  },
  {
    name: '13-shell-titlebar-calendar',
    title: 'Desktop Calendar 32px Shell WebView (Mica Backdrop Simulation)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Desktop Shell</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>
          html, body { margin: 0; padding: 0; background: #f3f3f3; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; overflow: hidden; }
        </style>
      </head>
      <body>
        <script>
          window.APP_KIND = 'calendar';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_SHELL_ONLY__ = true;
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.showUpdateBanner('0.9.0', 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.9.0');
        </script>
      </body>
      </html>
    `
  },
  {
    name: '14-shell-titlebar-mail',
    title: 'Desktop Mail 32px Shell WebView (Mica Backdrop Simulation)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <title>Desktop Shell</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
        <style>
          html, body { margin: 0; padding: 0; background: #f3f3f3; font-family: 'Segoe UI Variable', system-ui, sans-serif; height: 100vh; overflow: hidden; }
        </style>
      </head>
      <body>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_SHELL_ONLY__ = true;
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.__desktop_ui.showUpdateBanner('0.9.0', 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.9.0');
        </script>
      </body>
      </html>
    `
  },
  {
    name: '15-dialog-settings-general',
    title: 'Child Dialog Window - Settings (General Tab)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html class="desktop-dialog-window">
      <head>
        <meta charset="utf-8">
        <title>Settings</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
      </head>
      <body>
        <script>
          window.APP_KIND = 'calendar';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_DIALOG_MODE__ = 'settings';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
      </body>
      </html>
    `
  },
  {
    name: '16-dialog-settings-about',
    title: 'Child Dialog Window - About',
    generateHarness: () => `
      <!DOCTYPE html>
      <html class="desktop-dialog-window">
      <head>
        <meta charset="utf-8">
        <title>About</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
      </head>
      <body>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_DIALOG_MODE__ = 'about';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
      </body>
      </html>
    `
  },
  {
    name: '17-dialog-welcome',
    title: 'Child Dialog Window - First-Run Welcome',
    generateHarness: () => `
      <!DOCTYPE html>
      <html class="desktop-dialog-window">
      <head>
        <meta charset="utf-8">
        <title>Welcome</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
      </head>
      <body>
        <script>
          window.APP_KIND = 'calendar';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_DIALOG_MODE__ = 'welcome';
          window.__DESKTOP_FIRST_RUN__ = true;
        </script>
        ${titlebarScriptsTags}
      </body>
      </html>
    `
  },
  {
    name: '18-floating-menu',
    title: 'Floating Hamburger Menu Window (Option 1)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html class="desktop-menu-window">
      <head>
        <meta charset="utf-8">
        <title>Menu</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
      </head>
      <body>
        <script src="${toFileUrl(path.join(root, 'shared', 'scripts', 'menu.js'))}"></script>
      </body>
      </html>
    `
  },
  {
    name: '19-dialog-settings-accounts',
    title: 'Child Dialog Window - Settings (Accounts Tab)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html class="desktop-dialog-window">
      <head>
        <meta charset="utf-8">
        <title>Accounts</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
      </head>
      <body>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_DIALOG_MODE__ = 'settings';
          window.__DESKTOP_FIRST_RUN__ = false;
          window.__TAURI__ = {
            core: {
              invoke: function(cmd) {
                if (cmd === 'get_accounts_state') {
                  return Promise.resolve({
                    active_account_id: 'acc-1',
                    accounts: [
                      { id: 'acc-1', label: 'Personal', email: 'andrey@example.com', display_name: 'Andrey', unread_count: 4 },
                      { id: 'acc-2', label: 'Work', email: 'work@company.com', display_name: 'Andrey Work', unread_count: 0 }
                    ]
                  });
                }
                return Promise.resolve(null);
              }
            }
          };
        </script>
        ${titlebarScriptsTags}
        <script>
          window.addEventListener('DOMContentLoaded', function() {
            if (window.__desktop_open_dialog_mode) {
              window.__desktop_open_dialog_mode('accounts');
            }
          });
        </script>
      </body>
      </html>
    `
  },
  {
    name: '20-dialog-settings-privacy',
    title: 'Child Dialog Window - Settings (Privacy & permissions Tab)',
    generateHarness: () => `
      <!DOCTYPE html>
      <html class="desktop-dialog-window">
      <head>
        <meta charset="utf-8">
        <title>Privacy &amp; permissions</title>
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
        <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
      </head>
      <body>
        <script>
          window.APP_KIND = 'mail';
          window.APP_VERSION = '${appVersion}';
          window.__DESKTOP_DIALOG_MODE__ = 'settings';
          window.__DESKTOP_FIRST_RUN__ = false;
        </script>
        ${titlebarScriptsTags}
        <script>
          window.addEventListener('DOMContentLoaded', function() {
            if (window.__desktop_open_dialog_mode) {
              window.__desktop_open_dialog_mode('privacy');
            }
          });
        </script>
      </body>
      </html>
    `
  }
];

// 3. Execute Screenshot Capture & Verification (parallelized across worker profiles)
async function main() {
  if (!browserPath) {
    console.log('WARNING: Headless browser not found. Skipping screenshot visual capture.');
    return;
  }

  console.log(`\nExecuting ${scenarios.length} screenshot tests in parallel...`);

  let passedCount = 0;
  const maxDiffPercent = 0.2;
  const concurrency = Math.min(8, Math.max(2, os.cpus().length));

  const scenarioResults = await runPool(scenarios, concurrency, async (sc, i, workerId) => {
    let targetUrl = '';
    if (sc.sourceHtml) {
      targetUrl = toFileUrl(sc.sourceHtml) + (sc.queryString || '');
    } else if (sc.generateHarness) {
      const harnessPath = path.join(harnessDir, `${sc.name}.html`);
      const html = sc
        .generateHarness()
        .replace('<head>', `<head>\n        ${deterministicDateScript}`)
        .replace('</body>', `        ${disableAnimationsStyle}\n      </body>`);
      fs.writeFileSync(harnessPath, html);
      targetUrl = toFileUrl(harnessPath);
    }

    const outPngPath = path.join(outputDir, `${sc.name}.png`);
    const baselinePngPath = path.join(baselinesDir, `${sc.name}.png`);
    const diffPngPath = path.join(outputDir, `${sc.name}.diff.png`);
    const winOutPng = toWindowsPath(outPngPath);

    // Capture headless screenshot with 1280x800 resolution matching app windows
    await execFileAsync(browserPath, [
      '--headless=new',
      '--virtual-time-budget=1000',
      `--screenshot=${winOutPng}`,
      '--window-size=1280,800',
      targetUrl
    ]);

    assert(fs.existsSync(outPngPath), `Screenshot file ${outPngPath} was not created`);
    const buf = fs.readFileSync(outPngPath);

    // Assert valid PNG magic bytes
    assert.strictEqual(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'File must be a valid PNG');

    // Assert minimum file size (ensuring non-blank rendered UI)
    assert(buf.length > 5000, `Screenshot size (${buf.length} bytes) is suspiciously small`);

    // Assert PNG width and height chunk (IHDR)
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.strictEqual(width, 1280, `Expected width 1280, got ${width}`);
    assert.strictEqual(height, 800, `Expected height 800, got ${height}`);

    if (updateBaselines) {
      if (fs.existsSync(baselinePngPath)) {
        fs.unlinkSync(baselinePngPath);
      }
      fs.writeFileSync(baselinePngPath, buf);
      return `[${i + 1}/${scenarios.length}] UPDATED BASELINE: ${sc.name}.png (${buf.length} bytes, 1280x800)`;
    }

    assert(
      fs.existsSync(baselinePngPath),
      `Missing baseline screenshot ${baselinePngPath}. Run "npm run test:update-baselines" inside WSL to generate baselines.`
    );
    const baselineBuf = fs.readFileSync(baselinePngPath);
    const result = comparePngBuffers(baselineBuf, buf, { channelTolerance: 12 });

    if (result.diffPercent > maxDiffPercent) {
      if (result.diffPngBuffer) {
        fs.writeFileSync(diffPngPath, result.diffPngBuffer);
      }
      assert.fail(
        `Visual regression detected in ${sc.name}: ${result.diffPixels} pixels (${result.diffPercent.toFixed(3)}%) differ from baseline (max allowed ${maxDiffPercent}%). Diff saved to ${diffPngPath}`
      );
    } else if (fs.existsSync(diffPngPath)) {
      fs.unlinkSync(diffPngPath);
    }

    return `[${i + 1}/${scenarios.length}] PASS: ${sc.name}.png (${buf.length} bytes, 1280x800, diff: ${result.diffPercent.toFixed(3)}%)`;
  });

  for (const msg of scenarioResults) {
    console.log(msg);
    passedCount++;
  }

// Real Headless Chromium/Edge DOM Geometry Verification:
// 1. Verify .desktop-test-notif-btn keeps identical width, height, and outline-style='none' on click
// 2. Verify #desktop-floating-menu fits snugly inside 268x264 without overflow or excess bottom whitespace
{
  console.log('\n[Geometry] Verifying real headless browser layout & button stability...');
  const geomPath = path.join(harnessDir, 'geometry-check.html');
  fs.writeFileSync(
    geomPath,
    `<!DOCTYPE html>
    <html class="desktop-dialog-window">
    <head>
      <meta charset="utf-8">
      <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'win11-theme.css'))}">
      <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
    </head>
    <body>
      <script>
        window.APP_KIND = 'mail';
        window.APP_VERSION = '${appVersion}';
        window.__DESKTOP_DIALOG_MODE__ = 'settings';
        window.__DESKTOP_FIRST_RUN__ = false;
      </script>
      ${titlebarScriptsTags}
      <script>
        window.addEventListener('load', function() {
          setTimeout(function() {
            var btn = document.querySelector('.desktop-test-notif-btn');
            var cardTitle = document.querySelector('.desktop-card-title');
            var cardTitleH = cardTitle ? cardTitle.getBoundingClientRect().height : 0;
            var before = btn.getBoundingClientRect();
            btn.focus();
            btn.click();
            var after = btn.getBoundingClientRect();
            var cs = getComputedStyle(btn);
            var outlineStyle = cs.outlineStyle;
            var outlineWidth = cs.outlineWidth;
            var textAfter = btn.textContent;
            var navItems = Array.from(document.querySelectorAll('.desktop-settings-nav-item'));
            var maxNavH = 0;
            navItems.forEach(function(item) {
              item.click();
              var h = item.getBoundingClientRect().height;
              if (h > maxNavH) maxNavH = h;
            });
            document.documentElement.setAttribute('data-notif-check', JSON.stringify({
              beforeW: Math.round(before.width),
              beforeH: Math.round(before.height),
              afterW: Math.round(after.width),
              afterH: Math.round(after.height),
              outline: outlineStyle,
              outlineW: outlineWidth,
              textAfter: textAfter,
              maxNavH: Math.round(maxNavH),
              cardTitleH: Math.round(cardTitleH)
            }));
          }, 100);
        });
      </script>
    </body>
    </html>`
  );

  // Verify floating menu content height fits snugly inside 264px
  const menuGeomPath = path.join(harnessDir, 'menu-geometry-check.html');
  fs.writeFileSync(
    menuGeomPath,
    `<!DOCTYPE html>
    <html class="desktop-menu-window">
    <head>
      <meta charset="utf-8">
      <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
    </head>
    <body>
      <script src="${toFileUrl(path.join(root, 'shared', 'scripts', 'menu.js'))}"></script>
      <script>
        window.addEventListener('load', function() {
          var m = document.getElementById('desktop-floating-menu');
          document.documentElement.setAttribute('data-menu-h', String(Math.round(m.scrollHeight)));
        });
      </script>
    </body>
    </html>`
  );

  // Verify Update pill SVG icon and label are vertically centered with each other
  const pillGeomPath = path.join(harnessDir, 'pill-geometry-check.html');
  fs.writeFileSync(
    pillGeomPath,
    `<!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <link rel="stylesheet" href="${toFileUrl(path.join(root, 'shared', 'styles', 'shell.css'))}">
    </head>
    <body>
      <script>
        window.APP_KIND = 'calendar';
        window.PRIMARY_HOST = 'calendar.google.com';
        window.__DESKTOP_SHELL_ONLY__ = true;
      </script>
      ${titlebarScriptsTags}
      <script>
        window.addEventListener('load', function() {
          window.__desktop_ui.showUpdateBanner('9.9.9', 'https://example.com');
          var pill = document.getElementById('desktop-caption-update-pill');
          var svg = pill.querySelector('svg').getBoundingClientRect();
          var txt = pill.querySelector('span').getBoundingClientRect();
          var diff = Math.abs((svg.top + svg.height / 2) - (txt.top + txt.height / 2));
          document.documentElement.setAttribute('data-pill-diff', diff.toFixed(2));
        });
      </script>
    </body>
    </html>`
  );

  const [geomRes, menuRes, pillRes] = await Promise.all([
    execFileAsync(browserPath, [
      '--headless=new',
      '--virtual-time-budget=1500',
      '--dump-dom',
      '--window-size=740,540',
      toFileUrl(geomPath)
    ]),
    execFileAsync(browserPath, [
      '--headless=new',
      '--virtual-time-budget=1000',
      '--dump-dom',
      '--window-size=400,400',
      toFileUrl(menuGeomPath)
    ]),
    execFileAsync(browserPath, [
      '--headless=new',
      '--virtual-time-budget=1000',
      '--dump-dom',
      '--window-size=600,100',
      toFileUrl(pillGeomPath)
    ])
  ]);

  const domOut = geomRes.stdout;
  const match = domOut.match(/data-notif-check="([^"]+)"/);
  assert(match, 'Headless browser must compute data-notif-check geometry');
  const check = JSON.parse(match[1].replace(/&quot;/g, '"'));
  assert.strictEqual(check.beforeW, check.afterW, `Test notification button width must not jump (${check.beforeW} -> ${check.afterW})`);
  assert.strictEqual(check.beforeH, check.afterH, `Test notification button height must not jump (${check.beforeH} -> ${check.afterH})`);
  assert(check.outline === 'none' || check.outlineW === '0px', `Test notification button must not show focus outline (got style=${check.outline}, width=${check.outlineW})`);
  assert.strictEqual(check.textAfter, 'Notification sent');
  assert(check.maxNavH <= 40, `All settings nav items (even active) must stay single-line (max height=${check.maxNavH}px)`);
  assert(check.cardTitleH > 0 && check.cardTitleH <= 24, `Desktop Notifications card title must stay single-line at 740x540 (got ${check.cardTitleH}px)`);

  const menuDomOut = menuRes.stdout;
  const menuMatch = menuDomOut.match(/data-menu-h="(\d+)"/);
  assert(menuMatch, 'Headless browser must compute data-menu-h');
  const menuH = parseInt(menuMatch[1], 10);
  // Extract inner_size(268.0, H) from desktop-mail and desktop-calendar to ensure exact pixel fit
  for (const appName of ['desktop-mail', 'desktop-calendar']) {
    const libSrc = fs.readFileSync(path.join(root, 'apps', appName, 'src-tauri', 'src', 'lib.rs'), 'utf8');
    const sizeMatch = libSrc.match(/WebviewWindowBuilder::new\(app,\s*"menu"[\s\S]*?\.inner_size\(268\.0,\s*([0-9.]+)\)/);
    assert(sizeMatch, `${appName} must configure inner_size(268.0, ...) on menu window`);
    const configuredH = parseFloat(sizeMatch[1]);
    assert(
      Math.abs(configuredH - menuH) <= 4,
      `${appName} floating menu inner_size height (${configuredH}px) must match actual rendered height (${menuH}px) within 4px`
    );
  }

  const pillDomOut = pillRes.stdout;
  const pillMatch = pillDomOut.match(/data-pill-diff="([0-9.]+)"/);
  assert(pillMatch, 'Headless browser must compute data-pill-diff');
  const pillDiff = parseFloat(pillMatch[1]);
  assert(pillDiff <= 1.5, `Update pill icon/text vertical centers must align within 1.5px (got ${pillDiff}px)`);

  console.log(`  PASS: Button geometry stable (${check.beforeW}x${check.beforeH}, outline=${check.outline}), menu=${menuH}px, update pill diff=${pillDiff}px.`);
}

// 4. Clean up temporary test harnesses
try {
  fs.rmSync(harnessDir, { recursive: true, force: true });
} catch (_) {}

if (updateBaselines) {
  console.log(`\nUPDATED ${passedCount} BASELINE SCREENSHOTS IN: ${baselinesDir}`);
} else {
  console.log(`\nALL ${passedCount} UI SCREENSHOT VISUAL REGRESSION TESTS PASSED SUCCESSFULLY!`);
  console.log(`Artifacts saved in: ${outputDir}`);
}
}

main().catch((err) => {
  try {
    fs.rmSync(harnessDir, { recursive: true, force: true });
  } catch (_) {}
  console.error(err);
  process.exit(1);
});
