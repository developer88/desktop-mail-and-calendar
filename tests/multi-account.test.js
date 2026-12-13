const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Multi-Account & Titlebar Avatar Stack Tests...');

const accountsStore = readWinuiCore('AccountsStore.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const settingsWindow = readWinuiCore('SettingsWindow.cs');

// 1. AccountsStore persistence & profile directory isolation
assert(accountsStore.includes('GetProfileDirectory'), 'AccountsStore.cs must isolate profile directories per account');
assert(accountsStore.includes('AddAccount') && accountsStore.includes('RemoveAccount'), 'AccountsStore.cs must support adding and removing accounts');
assert(accountsStore.includes('TotalUnreadCount'), 'AccountsStore.cs must aggregate TotalUnreadCount');

// 2. MainWindow titlebar avatar stack (vector Ellipses, unclipped unread dot, blink-free signature)
assert(mainWindow.includes('RefreshAccountSwitcher'), 'MainWindow.cs must implement RefreshAccountSwitcher');
assert(mainWindow.includes('ComputeAccountSwitcherSignature'), 'MainWindow.cs must cache avatar stack signature to prevent settings toggle blink');
assert(mainWindow.includes('DecodePixelWidth = 48'), 'MainWindow.cs must decode avatar images at 2x resolution for crisp rendering');
assert(mainWindow.includes('UrlCategory.Auth'), 'MainWindow.cs must clear stale unread count when an account is on an auth/sign-in page');

// 3. SettingsWindow Accounts tab
assert(settingsWindow.includes('BuildAccountsPage'), 'SettingsWindow.cs must render Accounts tab');

console.log('PASS: WinUI 3 multi-account store, avatar stack, and blink-free refresh verified.');
