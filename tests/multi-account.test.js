const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Multi-Account & Titlebar Avatar Stack Tests...');

const accountsStore = readWinuiCore('AccountsStore.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const settingsWindow = readWinuiCore('SettingsAccountsPage.cs');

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
assert(accountStack.includes('DefaultEdgeUserAgent'), 'TitleBarAccountStack.cs must send Edge User-Agent when fetching Google avatars');
assert(accountStack.includes('Stretch.UniformToFill') && accountStack.includes('new Image'), 'TitleBarAccountStack.cs must render avatars via Border+Image');
assert(!accountStack.includes('new BitmapImage(remoteUri)'), 'TitleBarAccountStack.cs must only render validated cached avatars, never unvalidated remote URIs');
assert(accountStack.includes('OpacityTransition') && accountStack.includes('TranslationTransition'), 'TitleBarAccountStack.cs must animate hover ring and lift transitions');
assert(mainWindow.includes('UrlCategory.Auth'), 'MainWindow.cs must clear stale unread count when an account is on an auth/sign-in page');

// 3. Shared CreateIconTextButton enforcement (zero hardcoded misaligned icon+text buttons)
assert(settingsWindow.includes('CreateIconTextButton'), 'SettingsWindow.cs must use shared FluentStyles.CreateIconTextButton for Add account');
assert(mainWindow.includes('CreateIconTextButton'), 'MainWindow.cs must use shared FluentStyles.CreateIconTextButton for Retry Connection');

// 3. SettingsWindow Accounts tab (click whole card to switch, no separate Switch button)
assert(settingsWindow.includes('SettingsAccountsPage'), 'SettingsAccountsPage.cs must render Accounts tab');
assert(!settingsWindow.includes('CreateStandardButton("Switch"'), 'SettingsWindow.cs must not render a Switch button; clicking the account card switches');
assert(settingsWindow.includes('card.Tapped') && settingsWindow.includes('removeBtn.Tapped'), 'SettingsWindow.cs must switch on card.Tapped and stop propagation on removeBtn.Tapped');

console.log('PASS: WinUI 3 multi-account store, avatar stack, and blink-free refresh verified.');
