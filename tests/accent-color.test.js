const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Fluent Styles & Theme Integration Tests...');

const fluentStyles = readWinuiCore('FluentStyles.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const titleBarEffects = readWinuiCore('TitleBarEffectsController.cs');
const win32 = readWinuiCore('Win32InteropHelper.cs');

assert(fluentStyles.includes('Win11Blue'), 'FluentStyles.cs must define Windows 11 Fluent blue (#0078D4)');
assert(fluentStyles.includes('CreateToggleSwitch'), 'FluentStyles.cs must style ToggleSwitch controls');
assert(fluentStyles.includes('ApplyButtonStateBrushes'), 'FluentStyles.cs must apply PointerOver/Pressed button brushes');
assert(titleBarEffects.includes('ApplyColors'), 'TitleBarEffectsController.cs must adapt titlebar foreground/background to light/dark theme');
assert(titleBarEffects.includes('GetFixedColor'), 'TitleBarEffectsController.cs must define fixed light/dark colors per app');
assert(!titleBarEffects.includes('SetLoading'), 'TitleBarEffectsController.cs must not include loading shimmer');
assert(!titleBarEffects.includes('PlaySplashWave'), 'TitleBarEffectsController.cs must not include splash wave animation');
assert(!mainWindow.includes('SampleTopLineAverageColor'), 'MainWindow.cs must not sample top pixel line for Mail titlebar');
assert(!mainWindow.includes('CapturePreviewAsync'), 'MainWindow.cs must not call CapturePreviewAsync for Mail titlebar');
assert(win32.includes('GetDpiScale') && win32.includes('SetTaskbarOverlayIcon'), 'Win32InteropHelper.cs must provide DPI scaling and taskbar overlay interop');

console.log('PASS: WinUI 3 Fluent styles, fixed light/dark titlebar theme, and Win32 DWM integration verified.');
