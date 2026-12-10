const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('jsdom');

console.log('Running Update Notification & Background Release Checker Tests...');

const root = path.resolve(__dirname, '..');
const svgIconsScript = fs.readFileSync(path.join(root, 'shared', 'scripts', 'svg-icons.js'), 'utf8');
const updateCheckerScript = fs.readFileSync(path.join(root, 'shared', 'scripts', 'update-checker.js'), 'utf8');
const shellTitlebarScript = fs.readFileSync(path.join(root, 'shared', 'scripts', 'shell-titlebar.js'), 'utf8');
const settingsDialogScript = fs.readFileSync(path.join(root, 'shared', 'scripts', 'settings-dialog.js'), 'utf8');
const titlebarScript = [svgIconsScript, updateCheckerScript, shellTitlebarScript, settingsDialogScript].join('\n');
const shellCss = fs.readFileSync(path.join(root, 'shared', 'styles', 'shell.css'), 'utf8');

async function main() {
  const dom = new JSDOM('<!DOCTYPE html><html><head><title>Test App</title></head><body><div id="content">Hello</div></body></html>', {
    url: 'https://calendar.google.com/calendar/u/0/r',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });

  const { window } = dom;
  const { document } = window;

  window.APP_KIND = 'calendar';
  window.APP_VERSION = '0.6.0';
  window.PRIMARY_HOST = 'calendar.google.com';

  // Inject shell styles
  const styleEl = document.createElement('style');
  styleEl.textContent = shellCss;
  document.head.appendChild(styleEl);

  // Track window.open calls
  const openedUrls = [];
  window.open = function(targetUrl, target) {
    openedUrls.push({ url: targetUrl, target });
    return {};
  };

  // Mock fetch
  let mockReleaseTag = 'v0.6.0';
  let lastFetchedUrl = null;
  window.fetch = function(fetchUrl) {
    lastFetchedUrl = fetchUrl;
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve({
        tag_name: mockReleaseTag,
        html_url: 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/' + mockReleaseTag
      })
    });
  };

  // Trusted Types CSP guard: throw on innerHTML access
  Object.defineProperty(window.Element.prototype, 'innerHTML', {
    get() {
      throw new Error('CSP Violation: Reading/Writing .innerHTML is forbidden under Trusted Types!');
    },
    set() {
      throw new Error('CSP Violation: Writing .innerHTML is forbidden under Trusted Types!');
    },
    configurable: true
  });

  // Evaluate titlebar script
  window.eval(titlebarScript);
  assert(window.__desktop_ui, '__desktop_ui must be exported');

  // Test 1: Titlebar Update Pill Activation & Direct Open
  console.log('\n[1/4] Testing Titlebar Update Pill Activation & Direct Open...');
  {
    window.__desktop_ui.showUpdateBanner('0.6.0', 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.6.0');

    // Titlebar Update Pill
    const pill = document.getElementById('desktop-caption-update-pill');
    assert(pill, 'Titlebar update pill must exist in controls');
    assert.strictEqual(pill.style.display, 'inline-flex', 'Pill must be visible when update is ready');
    assert.strictEqual(pill.title, 'Update available (v0.6.0)', 'Pill title must include version');

    // Ensure no intrusive big banner exists
    const banner = document.getElementById('desktop-update-banner');
    assert.strictEqual(banner, null, 'Big banner row must NOT exist in the DOM');

    // Test clicking the titlebar pill directly opens the release URL
    pill.click();
    assert.strictEqual(openedUrls.length, 1);
    assert.strictEqual(openedUrls[0].url, 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.6.0');
    assert.strictEqual(openedUrls[0].target, '_blank');

    console.log('PASS: Titlebar update pill created cleanly without Trusted Types violations and opens release page.');
  }

  // Test 2: Pill Theme & Structure
  console.log('\n[2/4] Testing Titlebar Update Pill Branding Structure...');
  {
    const pill = document.getElementById('desktop-caption-update-pill');
    assert(pill.classList.contains('calendar-theme'), 'Pill must have calendar-theme class');
    assert(pill.textContent.includes('Update'), 'Pill must display Update text');
    const svg = pill.querySelector('svg');
    assert(svg, 'Pill must have arrow SVG icon');
    const path = svg.querySelector('path');
    assert(path, 'Pill SVG must contain arrow path');
    assert.strictEqual(path.getAttribute('d'), 'M 4,7.5 L 8,3.5 L 12,7.5 M 8,3.5 L 8,12.5', 'Update arrow must be geometrically centered in 16x16 viewBox');
    assert.strictEqual(path.getAttribute('stroke-width'), '1.6', 'Update arrow must use refined 1.6 stroke width');

    console.log('PASS: Titlebar update pill has correct structure, icon, and theme.');
  }

  // Test 3: Desktop Mail Update Pill Handling
  console.log('\n[3/4] Testing Subsequent Version Updates Seamlessly...');
  {
    // Re-trigger update with subsequent version
    window.__desktop_ui.showUpdateBanner('0.8.0', 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.8.0');
    const pill = document.getElementById('desktop-caption-update-pill');
    assert.strictEqual(pill.title, 'Update available (v0.8.0)');

    pill.click();
    assert.strictEqual(openedUrls.length, 2);
    assert.strictEqual(openedUrls[1].url, 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.8.0');

    console.log('PASS: Update pill handles subsequent version updates seamlessly.');
  }

  // Test 4: Background Release Checker
  console.log('\n[4/4] Testing Background Check Endpoint & SemVer Evaluation...');
  {
    mockReleaseTag = 'v0.9.0';
    const result = await window.__desktop_ui.checkForUpdates(false);
    assert(result.updateAvailable, 'Must detect update available when latest (0.9.0) > current (0.6.0)');
    assert.strictEqual(result.version, '0.9.0');
    assert.strictEqual(result.tag, 'v0.9.0');
    assert(lastFetchedUrl.includes('releases/latest'), 'Fetch URL must target releases/latest endpoint');

    const pill = document.getElementById('desktop-caption-update-pill');
    assert.strictEqual(pill.style.display, 'inline-flex');
    assert.strictEqual(pill.title, 'Update available (v0.9.0)');

    const autoBanner = document.getElementById('desktop-update-banner');
    assert.strictEqual(autoBanner, null, 'Background check must NOT spawn an intrusive big banner');

    // SemVer pre-release ordering
    window.APP_VERSION = '1.0.0-rc1';
    mockReleaseTag = 'v1.0.0-rc2';
    const rc2Res = await window.__desktop_ui.checkForUpdates(false);
    assert(rc2Res.updateAvailable, 'Must detect 1.0.0-rc2 as newer than 1.0.0-rc1');

    mockReleaseTag = 'v1.0.0';
    const finalRes = await window.__desktop_ui.checkForUpdates(false);
    assert(finalRes.updateAvailable, 'Must detect 1.0.0 as newer than 1.0.0-rc1');

    window.APP_VERSION = '1.0.0-rc10';
    mockReleaseTag = 'v1.0.0-rc2';
    const rcDowngrade = await window.__desktop_ui.checkForUpdates(false);
    assert.strictEqual(rcDowngrade.updateAvailable, false, 'Must NOT treat 1.0.0-rc2 as newer than 1.0.0-rc10');

    window.APP_VERSION = '1.0.0';
    mockReleaseTag = 'v1.0.0-rc2';
    const preFromFinal = await window.__desktop_ui.checkForUpdates(false);
    assert.strictEqual(preFromFinal.updateAvailable, false, 'Must NOT treat 1.0.0-rc2 as newer than 1.0.0');

    window.APP_VERSION = '1.0.0-rc1';
    mockReleaseTag = 'v1.0.1';
    const patchFromRc1 = await window.__desktop_ui.checkForUpdates(false);
    assert(patchFromRc1.updateAvailable, 'Must detect 1.0.1 as newer than 1.0.0-rc1');

    window.APP_VERSION = '0.6.0';
    console.log('PASS: Background release checker correctly queries GitHub and triggers sleek titlebar pill.');
  }

  // Test 5: Shell-Only Auto-Update Checker Guard
  console.log('\n[5/9] Testing initAutoUpdateChecker Shell-Only Guard...');
  {
    const dialogDom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
      url: 'https://tauri.localhost/dialog.html',
      runScripts: 'outside-only'
    });
    let dialogTimers = 0;
    const origSetTimeout = dialogDom.window.setTimeout;
    dialogDom.window.setTimeout = function(fn, delay) {
      if (delay === 4000) dialogTimers++;
      return origSetTimeout.call(dialogDom.window, fn, delay);
    };
    dialogDom.window.__DESKTOP_DIALOG_MODE__ = 'settings';
    dialogDom.window.eval(svgIconsScript + '\n' + updateCheckerScript);
    assert.strictEqual(dialogTimers, 0, 'initAutoUpdateChecker must NOT schedule 4s poll in dialog WebView');

    const shellDom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
      url: 'https://tauri.localhost/shell.html',
      runScripts: 'outside-only'
    });
    let shellTimers = 0;
    const origShellTimeout = shellDom.window.setTimeout;
    shellDom.window.setTimeout = function(fn, delay) {
      if (delay === 4000) shellTimers++;
      return 0;
    };
    shellDom.window.__DESKTOP_SHELL_ONLY__ = true;
    shellDom.window.eval(svgIconsScript + '\n' + updateCheckerScript);
    assert.strictEqual(shellTimers, 1, 'initAutoUpdateChecker MUST schedule 4s poll in shell WebView');
    void origShellTimeout;
    console.log('PASS: initAutoUpdateChecker only runs when __DESKTOP_SHELL_ONLY__ is true.');
  }

  // Test 6: Tauri Auto-Updater Downloading State
  console.log('\n[6/9] Testing Tauri Auto-Updater Downloading State...');
  {
    const invokedCalls = [];
    window.__TAURI__ = {
      core: {
        invoke: function(cmd, args) {
          invokedCalls.push({ cmd, args });
          return Promise.resolve({});
        }
      }
    };

    window.__desktop_ui.setUpdateState({
      status: 'downloading',
      currentVersion: '0.6.0',
      availableVersion: '0.9.1',
      availableTag: 'v0.9.1',
      releaseUrl: 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.9.1'
    });

    window.__desktop_ui.openSettings('about');
    const banner = document.getElementById('desktop-settings-update-banner');
    assert.strictEqual(banner, null, 'Update ready banner must NOT appear while still downloading');
    const aboutBtn = document.querySelector('.desktop-update-btn');
    assert(aboutBtn, 'About update button must exist');
    assert.strictEqual(aboutBtn.disabled, true, 'About update button must be disabled while downloading');
    assert(aboutBtn.textContent.includes('Downloading v0.9.1'), 'About button must show downloading progress');
    window.__desktop_ui.closeSettings();
    console.log('PASS: Downloading state shows progress and withholds Restart to update pill.');
  }

  // Test 7: Titlebar Update Pill & About Button Trigger Restart to Update
  console.log('\n[7/9] Testing Titlebar Update Pill & About Button Restart to Update...');
  {
    const invokedCalls = [];
    window.__TAURI__ = {
      core: {
        invoke: function(cmd, args) {
          invokedCalls.push({ cmd, args });
          return Promise.resolve({});
        }
      }
    };

    window.__desktop_ui.setUpdateState({
      status: 'ready',
      currentVersion: '0.6.0',
      availableVersion: '0.9.1',
      availableTag: 'v0.9.1',
      releaseUrl: 'https://github.com/developer88/desktop-mail-and-calendar/releases/tag/v0.9.1',
      installerPath: 'C:/Users/test/AppData/Local/com.andrey.desktop-calendar/updates/desktop-calendar-setup-v0.9.1.exe'
    });

    const pill = document.getElementById('desktop-caption-update-pill');
    assert.strictEqual(pill.style.display, 'inline-flex', 'Titlebar update pill must be visible when ready');
    assert.strictEqual(pill.title, 'Restart to update (v0.9.1)', 'Pill title must indicate restart to update');
    pill.click();
    assert.strictEqual(
      invokedCalls.filter(c => c.cmd === 'restart_to_update').length,
      1,
      'Clicking titlebar update pill in ready state must directly invoke restart_to_update'
    );

    window.__desktop_ui.openSettings('about');
    const banner = document.getElementById('desktop-settings-update-banner');
    assert.strictEqual(banner, null, 'No extra Settings banner should be added; the titlebar pill is the update badge');

    const aboutBtn = document.querySelector('.desktop-update-btn');
    assert(aboutBtn && aboutBtn.textContent === 'Restart to update (v0.9.1)', 'About button must say "Restart to update (v0.9.1)"');
    aboutBtn.click();
    assert.strictEqual(
      invokedCalls.filter(c => c.cmd === 'restart_to_update').length,
      2,
      'Clicking About "Restart to update" button must invoke restart_to_update'
    );

    window.__desktop_ui.closeSettings();
    console.log('PASS: Titlebar pill and About button both trigger restart_to_update cleanly.');
  }

  // Test 8: README.md & LICENSE Cover Installer Legal & Privacy Terms
  console.log('\n[8/9] Testing README.md & LICENSE Coverage of Installer Disclaimer...');
  {
    const licenseText = fs.readFileSync(path.join(root, 'LICENSE'), 'utf8');
    const readmeText = fs.readFileSync(path.join(root, 'README.md'), 'utf8');

    for (const [label, text] of [['LICENSE', licenseText], ['README.md', readmeText]]) {
      assert(text.includes('MIT'), `${label} must include MIT License`);
      assert(text.toLowerCase().includes('no affiliation'), `${label} must state No Affiliation with Google`);
      assert(text.toLowerCase().includes('zero telemetry'), `${label} must state Zero Telemetry`);
      assert(text.includes('WITHOUT WARRANTY OF ANY KIND'), `${label} must include Limitation of Liability`);
      assert(text.toLowerCase().includes('independent'), `${label} must state Independent Third-Party Wrapper`);
    }
    console.log('PASS: LICENSE and README.md both cover all installer legal, privacy, and liability terms.');
  }

  // Test 9: Silent Auto-Update (/S /RELAUNCH) Configuration
  console.log('\n[9/9] Testing Silent Auto-Update (/S /RELAUNCH) Configuration...');
  {
    const updaterRs = fs.readFileSync(path.join(root, 'crates', 'core', 'src', 'updater.rs'), 'utf8');
    const buildInstallersJs = fs.readFileSync(path.join(root, 'scripts', 'build-installers.js'), 'utf8');
    assert(updaterRs.includes('"/S"') && updaterRs.includes('"/RELAUNCH"'), 'updater.rs must pass /S and /RELAUNCH to staged installer');
    assert(buildInstallersJs.includes('/RELAUNCH') && buildInstallersJs.includes('GetOptions'), 'NSIS installer must handle /RELAUNCH to relaunch after silent update');
    console.log('PASS: Silent update (/S /RELAUNCH) verified in both Rust updater and NSIS installer.');
  }

  console.log('\nALL 9 UPDATE NOTIFICATION & AUTO-UPDATER TESTS PASSED SUCCESSFULLY!');
  delete window.Element.prototype.innerHTML;
  process.exit(0);
}

main().catch((err) => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
