const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Calendar Dynamic Date Icon & Clean Taskbar E2E Tests...');

const brandAssets = readWinuiCore('BrandAssets.cs');
const themeHelper = readWinuiCore('ThemeAndBadgeHelper.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const aumid = readWinuiCore('AumidAndProtocolRegistrar.cs');

// 1. BrandAssets & ThemeAndBadgeHelper render dynamic day of month in emerald green (never Google blue)
assert(brandAssets.includes('RenderCalendarLogoBitmap'), 'BrandAssets.cs must render dynamic calendar day logo');
assert(themeHelper.includes('CreateCalendarDayHIcon'), 'ThemeAndBadgeHelper.cs must render dynamic WM_SETICON day HICON');
assert(!brandAssets.toLowerCase().includes('#1a73e8') && !themeHelper.toLowerCase().includes('#1a73e8'), 'Must never use Google blue (#1a73e8)');

// 2. MainWindow refreshes calendar icon at startup & midnight without setting taskbar overlay dots
assert(mainWindow.includes('StartMidnightIconTimer'), 'MainWindow.cs must schedule midnight calendar icon refresh');
assert(mainWindow.includes('if (_config.Kind != AppKind.Mail) return;'), 'UpdateUnreadBadge must never set overlay dots on Desktop Calendar');

// 3. Never set PKEY_APP_USER_MODEL_RELAUNCH_ICON_RESOURCE so dynamic WM_SETICON works on Windows 11
const aumidCodeOnly = aumid.replace(/\/\/.*$/gm, '');
assert(!aumidCodeOnly.includes('RELAUNCH_ICON_RESOURCE'), 'AumidAndProtocolRegistrar.cs must not lock taskbar icon with RELAUNCH_ICON_RESOURCE');

// 4. Verify compiled dist/desktop-calendar/desktop-calendar.exe exists
const calExe = path.join(ROOT, 'dist', 'desktop-calendar', 'desktop-calendar.exe');
assert(fs.existsSync(calExe), `Compiled WinUI 3 Calendar binary must exist at ${calExe}`);

console.log('PASS: WinUI 3 Calendar dynamic date icon & clean taskbar verified.');
