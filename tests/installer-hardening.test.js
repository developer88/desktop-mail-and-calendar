const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, readWinuiCore } = require('./winui-test-helpers');

console.log('Running Distribution, Packaging & Installer Hardening Tests...');

const distScript = fs.readFileSync(path.join(ROOT, 'scripts', 'build-winui-dist.js'), 'utf8');
const registrar = readWinuiCore('AumidAndProtocolRegistrar.cs');
const screenshotHarness = readWinuiCore('ScreenshotHarness.cs');
const mailApp = fs.readFileSync(path.join(ROOT, 'winui', 'DesktopMail', 'App.xaml.cs'), 'utf8');
const calApp = fs.readFileSync(path.join(ROOT, 'winui', 'DesktopCalendar', 'App.xaml.cs'), 'utf8');

// 1. NSIS runtime prerequisite checks (.NET 8 Desktop Runtime + Windows App Runtime 1.8)
assert(distScript.includes('IfSilent skip_prereq_check 0'), 'NSIS .onInit must skip prerequisite prompts in silent mode');
assert(distScript.includes('Microsoft.WindowsDesktop.App'), 'NSIS .onInit must check for .NET 8 Desktop Runtime');
assert(distScript.includes('Microsoft.WindowsAppRuntime.1.8'), 'NSIS .onInit must check for Windows App Runtime 1.8');
assert(distScript.includes('https://dotnet.microsoft.com/en-us/download/dotnet/8.0'), 'NSIS must link to official .NET 8 download page');
assert(distScript.includes('https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/downloads'), 'NSIS must link to official Windows App SDK download page');
assert(distScript.includes('$$env:ProgramFiles'), 'NSIS PowerShell check must escape $env:ProgramFiles as $$env:ProgramFiles');
assert(distScript.includes('$$_.Architecture'), 'NSIS PowerShell check must escape $_.Architecture as $$_.Architecture');
console.log('PASS: NSIS runtime prerequisite detection verified.');

// 2. Registry metadata consistency between C# and NSIS
for (const desc of [
  'Independent Windows 11 Desktop Client for Mail',
  'Independent Windows 11 Desktop Client for Calendar',
]) {
  assert(registrar.includes(desc), `AumidAndProtocolRegistrar.cs missing "${desc}"`);
  assert(distScript.includes(desc), `scripts/build-winui-dist.js missing "${desc}"`);
}
assert(!distScript.includes('Native-feeling Windows 11 desktop wrapper for Mail'), 'NSIS must not drift with old Mail description');
assert(!distScript.includes('Native-feeling Windows 11 desktop wrapper for Calendar'), 'NSIS must not drift with old Calendar description');

for (const progDesc of ['URL:MailTo Protocol', 'URL:WebCal Protocol', 'iCalendar File']) {
  assert(registrar.includes(progDesc), `AumidAndProtocolRegistrar.cs missing ProgId description "${progDesc}"`);
  assert(distScript.includes(progDesc), `scripts/build-winui-dist.js missing ProgId description "${progDesc}"`);
}

assert(registrar.includes('key.SetValue("IconUri", iconUri'), 'AumidAndProtocolRegistrar.cs must set IconUri to PNG');
assert(registrar.includes('key.SetValue("IconPath", iconPath'), 'AumidAndProtocolRegistrar.cs must set IconPath to ICO');
assert(registrar.includes('EnsureAppIcoPath(config)'), 'AumidAndProtocolRegistrar.cs must resolve .ico for IconPath');
assert(distScript.includes('"IconUri" "$INSTDIR\\\\app.png"'), 'NSIS must set IconUri to app.png');
assert(distScript.includes('"IconPath" "$INSTDIR\\\\app.ico"'), 'NSIS must set IconPath to app.ico');
assert(distScript.includes('Clients\\\\Mail\\\\Desktop Mail" "Capabilities" "Software\\\\DesktopMail\\\\Capabilities"'), 'NSIS must register Clients\\Mail Capabilities value matching C#');
console.log('PASS: Registry metadata consistency between C# and NSIS verified.');

// 3. Uninstaller safety guard before RMDir /r "$INSTDIR"
const rmdirIdx = distScript.indexOf('RMDir /r "$INSTDIR"');
assert(rmdirIdx > 0, 'Uninstaller must still remove $INSTDIR');
const beforeRmdir = distScript.slice(Math.max(0, rmdirIdx - 700), rmdirIdx);
assert(beforeRmdir.includes('StrLen $R9 "$INSTDIR"') && beforeRmdir.includes('$R9 <= 3'), 'Uninstaller must guard against deleting root directories');
assert(beforeRmdir.includes('${FileExists} "$INSTDIR\\\\${config.binaryName}"'), 'Uninstaller must verify marker binary exists before RMDir /r');
console.log('PASS: Uninstaller RMDir /r safety guard verified.');

// 4. ScreenshotHarness gated behind #if DEBUG
assert(screenshotHarness.trimStart().startsWith('#if DEBUG'), 'ScreenshotHarness.cs must start with #if DEBUG');
assert(screenshotHarness.trimEnd().endsWith('#endif'), 'ScreenshotHarness.cs must end with #endif');
for (const [name, src] of [['DesktopMail/App.xaml.cs', mailApp], ['DesktopCalendar/App.xaml.cs', calApp]]) {
  const ifDebugIdx = src.indexOf('#if DEBUG');
  const harnessIdx = src.indexOf('ScreenshotHarness.');
  const elseIdx = src.indexOf('#else');
  assert(ifDebugIdx >= 0 && harnessIdx > ifDebugIdx && elseIdx > harnessIdx, `${name} must gate ScreenshotHarness behind #if DEBUG`);
}
console.log('PASS: ScreenshotHarness is gated behind #if DEBUG.');
