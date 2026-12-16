const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Auto-Updater & Update Pill Tests...');

const updater = readWinuiCore('UpdateChecker.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const settingsWindow = readWinuiCore('SettingsAboutPage.cs');
const appConfig = readWinuiCore('AppConfig.cs');

// 1. UpdateChecker version comparison, SHA-256 verification, and silent relaunch
assert(updater.includes('IsNewerVersion'), 'UpdateChecker.cs must implement IsNewerVersion');
assert(updater.includes('SHA256SUMS.txt'), 'UpdateChecker.cs must verify SHA256SUMS.txt');
assert(updater.includes('LaunchStagedUpdateInstaller'), 'UpdateChecker.cs must support silent installer launch');
assert(updater.includes('/S /RELAUNCH'), 'UpdateChecker.cs must pass /S /RELAUNCH to NSIS installer');

// 2. MainWindow background check & always-on debug preview badge
assert(mainWindow.includes('CheckBackgroundUpdateAsync'), 'MainWindow.cs must run background update check');
assert(mainWindow.includes('SetUpdatePillPreview'), 'MainWindow.cs must expose SetUpdatePillPreview');
assert(mainWindow.includes('DesktopAppConfig.IsDebugPreviewMode'), 'MainWindow.cs must pin update badge in Debug Preview mode');
assert(appConfig.includes('ConfigureDebugPreviewFromArgs'), 'AppConfig.cs must parse --debug-preview flag');

// 3. SettingsWindow About tab manual Check for Updates button
assert(settingsWindow.includes('Check for Updates'), 'SettingsWindow.cs must expose Check for Updates button');
assert(settingsWindow.includes('Checking for updates...'), 'SettingsWindow.cs must show progress feedback');

console.log('PASS: WinUI 3 update checker, titlebar Update pill, and debug preview verified.');
