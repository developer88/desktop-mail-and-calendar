const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Fluent Styles & Theme Integration Tests...');

const fluentStyles = readWinuiCore('FluentStyles.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const win32 = readWinuiCore('Win32InteropHelper.cs');

assert(fluentStyles.includes('Win11Blue'), 'FluentStyles.cs must define Windows 11 Fluent blue (#0078D4)');
assert(fluentStyles.includes('CreateToggleSwitch'), 'FluentStyles.cs must style ToggleSwitch controls');
assert(fluentStyles.includes('ApplyButtonStateBrushes'), 'FluentStyles.cs must apply PointerOver/Pressed button brushes');
assert(mainWindow.includes('ApplyTitleBarColors'), 'MainWindow.cs must adapt titlebar foreground/background to page theme');
assert(mainWindow.includes('SetTitleBarLoading'), 'MainWindow.cs must display loading shimmer while Mail loads');
assert(mainWindow.includes('PlayTitleBarSplashWave'), 'MainWindow.cs must play center-dot splash wave on sampled Mail color');
assert(mainWindow.includes('SampleTopLineAverageColor'), 'MainWindow.cs must sample top pixel line for Mail titlebar');
assert(win32.includes('GetDpiScale') && win32.includes('SetTaskbarOverlayIcon'), 'Win32InteropHelper.cs must provide DPI scaling and taskbar overlay interop');

console.log('PASS: WinUI 3 Fluent styles, adaptive titlebar theme, and Win32 DWM integration verified.');
