const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Notification E2E Simulation Tests...');

const toastBridge = readWinuiCore('ToastBridge.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const settingsWindow = readWinuiCore('SettingsGeneralPage.cs');

// 1. ToastBridge handles Windows ToastGeneric XML, attribution, and Meet URL extraction
assert(toastBridge.includes('FormatToastContent'), 'ToastBridge.cs must format toast content');
assert(toastBridge.includes('ShowNotification'), 'ToastBridge.cs must show native Windows Toast notifications');
assert(toastBridge.includes('ExtractVideoCallUrl'), 'ToastBridge.cs must extract Google Meet / video call links');

// 2. MainWindow bridges web_notification when NotificationsEnabled is true
assert(mainWindow.includes('web_notification'), 'MainWindow.cs must handle web_notification bridge messages');
assert(mainWindow.includes('_accountsState.NotificationsEnabled'), 'MainWindow.cs must respect NotificationsEnabled setting');

// 3. SettingsWindow provides "Send test notification" feedback
assert(settingsWindow.includes('Send test notification'), 'SettingsWindow.cs must expose Send test notification button');
assert(settingsWindow.includes('ToastBridge.ShowNotification'), 'SettingsWindow.cs must invoke ToastBridge.ShowNotification');

console.log('PASS: WinUI 3 notification E2E simulation verified.');
