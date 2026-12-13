const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Global Hotkeys & Shortcut Input Tests...');

const hotkeyParser = readWinuiCore('HotkeyParser.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const settingsWindow = readWinuiCore('SettingsWindow.cs');

// 1. HotkeyParser defaults & validation
assert(hotkeyParser.includes('DefaultForApp'), 'HotkeyParser.cs must define DefaultForApp');
assert(hotkeyParser.includes('DefaultCalendarTasksHotkey'), 'HotkeyParser.cs must define DefaultCalendarTasksHotkey');
assert(hotkeyParser.includes('TryParse'), 'HotkeyParser.cs must validate and canonicalize shortcuts');
assert(hotkeyParser.includes('CalendarViewTargetUrl'), 'HotkeyParser.cs must resolve Calendar/Tasks view URLs');

// 2. MainWindow Win32 RegisterHotKey / UnregisterHotKey lifecycle
assert(mainWindow.includes('ApplyGlobalHotkeys'), 'MainWindow.cs must register global hotkeys');
assert(mainWindow.includes('UnregisterGlobalHotkeys'), 'MainWindow.cs must unregister global hotkeys on close');

// 3. SettingsWindow keycap shortcut input pill
assert(settingsWindow.includes('BuildHotkeyCard'), 'SettingsWindow.cs must render BuildHotkeyCard');
assert(settingsWindow.includes('TextControlBorderThickness'), 'SettingsWindow.cs must strip default TextBox underline in favor of keycap pill Border');
assert(settingsWindow.includes('TryCaptureKeyCombo'), 'SettingsWindow.cs must capture live key combinations');

console.log('PASS: WinUI 3 global hotkeys and keycap shortcut inputs verified.');
