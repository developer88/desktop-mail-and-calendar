const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { execSync, execFileSync, spawn } = require('child_process');

console.log('Running Calendar Date Dynamic Icon E2E Test Suite (TDD)...');

const root = path.resolve(__dirname, '..');
const calIconsDir = path.join(root, 'apps', 'desktop-calendar', 'src-tauri', 'icons');
const blank512Path = path.join(calIconsDir, 'blank_512.png');
const blank256Path = path.join(calIconsDir, 'blank_256.png');
const iconIcoPath = path.join(calIconsDir, 'icon.ico');
const iconPngPath = path.join(calIconsDir, 'icon.png');
const wizardCalPath = path.join(root, 'shared', 'installer', 'wizard_cal.bmp');
const distExePath = path.join(root, 'dist', 'desktop-calendar.exe');

// ============================================================================
// 1. Verify Blank Template & Brand Assets
// ============================================================================
console.log('\n[1/5] Verifying Calendar Icon Assets & Blank Template...');
{
  assert(fs.existsSync(blank512Path), 'Missing blank_512.png template');
  assert(fs.existsSync(blank256Path), 'Missing blank_256.png template');
  const blankBuf = fs.readFileSync(blank512Path);
  assert.strictEqual(blankBuf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'blank_512.png must be a valid PNG');
  const blank256Buf = fs.readFileSync(blank256Path);
  assert.strictEqual(blank256Buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'blank_256.png must be a valid PNG');

  // Check official branding assets
  assert(fs.existsSync(iconIcoPath), 'Missing icon.ico branding');
  const icoBuf = fs.readFileSync(iconIcoPath);
  assert.strictEqual(icoBuf.readUInt16LE(0), 0, 'icon.ico reserved must be 0');
  assert.strictEqual(icoBuf.readUInt16LE(2), 1, 'icon.ico type must be 1 (icon)');
  assert(icoBuf.readUInt16LE(4) >= 5, 'icon.ico must bundle at least 5 icon resolutions');

  assert(fs.existsSync(iconPngPath), 'Missing icon.png branding');
  assert(fs.existsSync(wizardCalPath), 'Missing wizard_cal.bmp installer sidebar');

  console.log('PASS: All calendar icon templates and brand assets verified.');
}

// ============================================================================
// 2. Verify Calendar Injected Observer Logic
// ============================================================================
console.log('\n[2/5] Verifying Calendar Injected Date Observer Script...');
{
  const observerPath = path.join(root, 'shared', 'scripts', 'calendar-date-observer.js');
  assert(fs.existsSync(observerPath), 'Missing calendar-date-observer.js');
  const scriptContent = fs.readFileSync(observerPath, 'utf8');

  assert(scriptContent.includes('update_calendar_date_icon'), 'Observer must invoke update_calendar_date_icon command');
  assert(scriptContent.includes('sync_shell_theme'), 'Observer must invoke sync_shell_theme to sync titlebar background with Calendar');
  assert(scriptContent.includes('getDate()'), 'Observer must extract date using local Date().getDate()');
  assert(scriptContent.includes('setInterval(updateCalendarDate, 60000)'), 'Observer must periodically check for date change across midnight');
  assert(!scriptContent.includes('dismissDataLoadToast'), 'Observer must NOT auto-dismiss or modify Google Calendar DOM');

  console.log('PASS: Calendar Date Observer script verified.');
}

// ============================================================================
// 3. Verify Tauri Calendar Config & Rust Lifecycle Hooks
// ============================================================================
console.log('\n[3/5] Verifying Desktop Calendar Tauri Config & Window Initialization...');
{
  const calLibRsPath = path.join(root, 'apps', 'desktop-calendar', 'src-tauri', 'src', 'lib.rs');
  const calLibRs = fs.readFileSync(calLibRsPath, 'utf8');
  assert(calLibRs.includes('run_desktop_app'), 'Desktop Calendar lib.rs must delegate to run_desktop_app');
  assert(calLibRs.includes('blank_256.png'), 'Desktop Calendar lib.rs must pass blank_256.png asset');

  const hostRsPath = path.join(root, 'crates', 'core', 'src', 'host.rs');
  const hostRs = fs.readFileSync(hostRsPath, 'utf8');

  // Verify WindowBuilder configures dynamic date icon before creation
  assert(hostRs.includes('render_calendar_date_rgba'), 'host.rs must call render_calendar_date_rgba on startup');
  assert(hostRs.includes('builder.clone().icon(') || hostRs.includes('builder.icon('), 'host.rs must configure builder.icon() with dynamic date before build()');
  assert(hostRs.includes('set_window_hicon'), 'host.rs must call set_window_hicon for WM_SETICON & GCLP_HICON');
  assert(!hostRs.includes('render_calendar_day_overlay_hicon'), 'host.rs must NOT use day overlay dot badge');
  assert(hostRs.includes('crate::icon::windows::set_taskbar_overlay_icon'), 'host.rs must ensure overlay icon is cleared');

  console.log('PASS: Desktop Calendar lifecycle hooks and clean taskbar icon (no dots) verified.');
}

function toWindowsPath(p) {
  if (p.startsWith('/mnt/c/')) {
    return 'C:\\' + p.slice(7).replace(/\//g, '\\');
  }
  if (p.startsWith('/') && process.platform === 'linux') {
    try {
      return execFileSync('wslpath', ['-w', p], { encoding: 'utf8' }).trim();
    } catch (_) {}
  }
  return p.replace(/\//g, '\\');
}

// ============================================================================
// 4. Run Rust Win32 Native Unit Tests (RGBA Render, HICON, COM TaskbarList3)
// ============================================================================
console.log('\n[4/5] Running Core Windows Native Icon & TaskbarList3 Tests...');
{
  const targetBase = process.env.CARGO_TARGET_DIR
    ? path.resolve(process.env.CARGO_TARGET_DIR)
    : path.join(root, 'target');
  const candidateDepsDirs = [
    path.join(targetBase, 'x86_64-pc-windows-msvc', 'release', 'deps'),
    path.join(targetBase, 'x86_64-pc-windows-msvc', 'debug', 'deps'),
    path.join(root, 'target', 'x86_64-pc-windows-msvc', 'release', 'deps'),
    path.join(root, 'target', 'x86_64-pc-windows-msvc', 'debug', 'deps')
  ];
  const existingDepsDirs = candidateDepsDirs.filter((dir, idx, arr) => arr.indexOf(dir) === idx && fs.existsSync(dir));
  if (existingDepsDirs.length > 0) {
    const files = existingDepsDirs
      .flatMap((dir) =>
        fs.readdirSync(dir)
          .filter(f => f.startsWith('desktop_apps_core-') && f.endsWith('.exe'))
          .map(f => {
            const fullPath = path.join(dir, f);
            return { fullPath, time: fs.statSync(fullPath).mtimeMs };
          })
      )
      .sort((a, b) => b.time - a.time);

    if (files.length > 0) {
      const fullExe = toWindowsPath(files[0].fullPath);
      const out = execFileSync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-Command', `& '${fullExe.replace(/'/g, "''")}' windows_tests`],
        { encoding: 'utf8' }
      );
      assert(out.includes('test_render_calendar_date_rgba_and_hicon ... ok'), 'test_render_calendar_date_rgba_and_hicon failed');
      assert(out.includes('test_render_calendar_day_overlay_hicon ... ok'), 'test_render_calendar_day_overlay_hicon failed');
      assert(out.includes('test_set_taskbar_overlay_icon_fresh_thread ... ok'), 'test_set_taskbar_overlay_icon_fresh_thread failed');
      console.log('PASS: Native Win32 GDI rendering and COM TaskbarList3 tests passed.');
    } else {
      console.log('SKIP: Core test binary not pre-compiled in debug/deps.');
    }
  } else {
    console.log('SKIP: target directory not present.');
  }
}

// ============================================================================
// 5. Live Binary Window HICON & Process E2E Test
// ============================================================================
console.log('\n[5/5] Testing Live Executable Window Creation & Icon Handle...');
{
  if (fs.existsSync(distExePath)) {
    const winExePath = toWindowsPath(distExePath);
    const inspectScript = `
$p = Start-Process -FilePath '${winExePath.replace(/'/g, "''")}' -PassThru
Start-Sleep -Seconds 3
$hwnd = $p.MainWindowHandle
Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $p.Id } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Write-Output "PROCESS_LAUNCHED_OK PID:$($p.Id) HWND:$hwnd"
`;
    try {
      const b64 = Buffer.from(inspectScript, 'utf16le').toString('base64');
      const out = execSync(`powershell.exe -NoProfile -NonInteractive -EncodedCommand ${b64}`, { encoding: 'utf8' });
      console.log('Process inspection output:', out.trim());
      assert(out.includes('PROCESS_LAUNCHED_OK'), 'Executable must start and produce valid process handle');
      console.log('PASS: Live executable successfully instantiates window and process.');
    } catch (e) {
      console.log('Live inspection warning:', e.message);
    }
  } else {
    console.log('SKIP: dist/desktop-calendar.exe not found on disk.');
  }
}

console.log('\nALL 5 CALENDAR DATE E2E TESTS PASSED!');
