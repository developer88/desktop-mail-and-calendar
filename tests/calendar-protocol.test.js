const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Calendar Protocol & File Association Tests...');

const proto = readWinuiCore('ProtocolHandler.cs');
const nav = readWinuiCore('NavigationPolicy.cs');
const installerScript = fs.readFileSync(path.join(ROOT, 'scripts', 'build-winui-dist.js'), 'utf8');

// 1. ProtocolHandler webcal://, webcals://, and .ics parsing
assert(proto.includes('ToCalendarSubscribeUrl'), 'ProtocolHandler.cs must convert webcal:// to Google Calendar subscribe URL');
assert(proto.includes('ParseIcsFile') || proto.includes('.ics'), 'ProtocolHandler.cs must parse .ics files');

// 2. NavigationPolicy webcal classification
assert(nav.includes('UrlCategory.Webcal'), 'NavigationPolicy.cs must classify webcal:// links');

// 3. NSIS installer protocol & file associations
assert(installerScript.includes('DesktopCalendar.Url.webcal'), 'build-winui-dist.js must register DesktopCalendar.Url.webcal');
assert(installerScript.includes('DesktopCalendar.Assoc.ics'), 'build-winui-dist.js must register DesktopCalendar.Assoc.ics');
assert(installerScript.includes('.ics\\\\OpenWithProgids'), 'build-winui-dist.js must register .ics OpenWithProgids');

// 4. ProgID consistency between AumidAndProtocolRegistrar.cs and NSIS installer
const registrar = readWinuiCore('AumidAndProtocolRegistrar.cs');
for (const progId of ['DesktopMail.Url.mailto', 'DesktopCalendar.Url.webcal', 'DesktopCalendar.Assoc.ics']) {
  assert(registrar.includes(progId), `AumidAndProtocolRegistrar.cs must use standardized ProgID ${progId}`);
}
assert(registrar.includes('"DesktopMail"') && registrar.includes('"DesktopCalendar"'),
  'AumidAndProtocolRegistrar.cs must register RegisteredApplications keys matching NSIS');

// 5. NSIS uninstaller cleanup & graceful close before force-kill
assert(installerScript.includes('DeleteRegValue HKCU "Software\\\\Microsoft\\\\Windows\\\\CurrentVersion\\\\Run" "${config.appId}"'),
  'NSIS Uninstall section must delete Run autostart registry value');
const onInitMatch = installerScript.match(/Function \.onInit[\s\S]*?FunctionEnd/);
assert(onInitMatch && !onInitMatch[0].includes('taskkill.exe') && !onInitMatch[0].includes('Stop-Process'),
  'NSIS .onInit must not abruptly kill running apps before user confirms install');
assert(!installerScript.includes('taskkill.exe'),
  'build-winui-dist.js must not use indiscriminate taskkill.exe /IM');
assert(installerScript.includes('CloseMainWindow()') && installerScript.includes('Stop-Process') && installerScript.includes('$INSTDIR'),
  'NSIS Install/Uninstall must scope shutdown to $INSTDIR and attempt graceful close before force-kill');

// 6. Zoom persistence across account WebViews and subview
const mainWindow = readWinuiCore('MainWindow.cs');
assert(mainWindow.includes('ApplyZoomToAllWebViews') && mainWindow.includes('ApplyZoomToWebView(_subviewWebView)'),
  'MainWindow.cs must apply zoom across all account WebViews and _subviewWebView');
assert(mainWindow.includes('NavigationPolicy.IsAuthFlow(core.Source)'),
  'MainWindow.cs must skip zoom script injection on auth flows');

// 7. Single-instance foreground activation & Win32 BringWindowToFront on .ics activation
const singleInstance = readWinuiCore('SingleInstanceManager.cs');
const win32 = readWinuiCore('Win32InteropHelper.cs');
assert(singleInstance.includes('AllowSetForegroundWindow'),
  'SingleInstanceManager.cs must grant foreground activation rights before forwarding args');
assert(win32.includes('BringWindowToFront') && win32.includes('SetForegroundWindow'),
  'Win32InteropHelper.cs must provide BringWindowToFront via SetForegroundWindow');
assert(mainWindow.includes('Win32InteropHelper.BringWindowToFront(_hwnd)'),
  'MainWindow.FocusMainWindow must call BringWindowToFront');

// 8. Auto-association & Default Apps integration
const autostart = readWinuiCore('AutostartAndAssociationHelper.cs');
const settingsGeneral = readWinuiCore('SettingsGeneralPage.cs');
assert(registrar.includes('GetAssociationStatus') && registrar.includes('DesktopCalendar.Assoc.ics'),
  'AumidAndProtocolRegistrar.cs must expose GetAssociationStatus and register .ics class default');
assert(autostart.includes('BuildDefaultAppsSettingsUri') && autostart.includes('registeredAppUser='),
  'AutostartAndAssociationHelper.cs must deep-link directly to the app in Windows Default Apps');
assert(settingsGeneral.includes('RunAutoAssociateAsync') && settingsGeneral.includes('GetAssociationStatus'),
  'SettingsGeneralPage.cs must automate registration + default status check + Windows Settings fallback');
assert(settingsGeneral.includes('ApplyDefaultAppButtonState') && settingsGeneral.includes('CheckIsDefaultApp'),
  'SettingsGeneralPage.cs must check default status on load and disable the button when already default');
assert(settingsGeneral.includes('Default \\u2713'),
  'SettingsGeneralPage.cs must label the disabled button "Default ✓" when already default');
const settingsWindow = readWinuiCore('SettingsWindow.cs');
assert(settingsWindow.includes('_refreshDefaultAppStatus') && settingsWindow.includes('WindowActivationState.Deactivated'),
  'SettingsWindow.cs must refresh default app status when the window regains focus');
assert(settingsGeneral.includes('Windows Settings will open if confirmation is needed.'),
  'SettingsGeneralPage.cs must accurately explain that Windows Settings opens when confirmation is needed');
assert(settingsGeneral.includes('"Set as Default"') && !settingsGeneral.includes('"Register Associations"'),
  'SettingsGeneralPage.cs must expose a single "Set as Default" button without a duplicate "Register Associations" button');

console.log('PASS: WinUI 3 Calendar protocol & .ics file association checks passed.');
