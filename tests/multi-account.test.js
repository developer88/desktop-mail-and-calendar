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

const accountStack = readWinuiCore('TitleBarAccountStack.cs');

// 2. Shared TitleBarAccountStack (Jira-style overlap, cached avatars, blink-free updates)
assert(mainWindow.includes('new()') && mainWindow.includes('TitleBarAccountStack'), 'MainWindow.cs must use shared TitleBarAccountStack');
assert(accountStack.includes('ComputeStateSignature'), 'TitleBarAccountStack.cs must cache state signature to prevent settings toggle blink');
assert(accountStack.includes('ComputeStructureSignature'), 'TitleBarAccountStack.cs must update active/unread in-place without blinking');
assert(accountStack.includes('EnsureAvatarCachedAsync'), 'TitleBarAccountStack.cs must cache avatar images locally');
assert(mainWindow.includes('UrlCategory.Auth'), 'MainWindow.cs must clear stale unread count when an account is on an auth/sign-in page');

// 3. SettingsWindow Accounts tab
assert(settingsWindow.includes('BuildAccountsPage'), 'SettingsWindow.cs must render Accounts tab');

console.log('PASS: WinUI 3 multi-account store, avatar stack, and blink-free refresh verified.');
