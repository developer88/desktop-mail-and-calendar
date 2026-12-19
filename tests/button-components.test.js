const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running Shared Button Components & Alignment Tests...');

const fluent = readWinuiCore('FluentStyles.cs');
const settings = [
  readWinuiCore('SettingsWindow.cs'),
  readWinuiCore('SettingsGeneralPage.cs'),
  readWinuiCore('SettingsAccountsPage.cs'),
  readWinuiCore('SettingsPrivacyPage.cs'),
  readWinuiCore('SettingsAboutPage.cs'),
  readWinuiCore('HotkeyRecorderControl.cs'),
].join('\n');
const welcome = readWinuiCore('WelcomeWindow.cs');
const mainWindow = readWinuiCore('MainWindow.cs');

// 1. Three shared button components + CreateIconTextButton & CreateButtonLabel in FluentStyles.cs
assert(fluent.includes('public static Button CreateStandardButton('), 'FluentStyles.cs must expose CreateStandardButton');
assert(fluent.includes('public static Button CreateDangerOutlineButton('), 'FluentStyles.cs must expose CreateDangerOutlineButton');
assert(fluent.includes('public static Button CreateAccentButton('), 'FluentStyles.cs must expose CreateAccentButton');
assert(fluent.includes('public static Button CreateIconTextButton('), 'FluentStyles.cs must expose CreateIconTextButton');
assert(fluent.includes('public static TextBlock CreateButtonLabel('), 'FluentStyles.cs must expose CreateButtonLabel for optical vertical centering');
assert(fluent.includes('public static void SetButtonText('), 'FluentStyles.cs must expose SetButtonText');

// 2. Optical vertical centering & Fluent 2 InnerBorderEdge sizing
const innerBorderMatches = fluent.match(/BackgroundSizing\.InnerBorderEdge/g) || [];
assert(innerBorderMatches.length >= 3, 'All 3 shared button factories must use BackgroundSizing.InnerBorderEdge');
const vCenterMatches = fluent.match(/VerticalContentAlignment\s*=\s*VerticalAlignment\.Center/g) || [];
assert(vCenterMatches.length >= 3, 'All 3 shared button factories must set VerticalContentAlignment = VerticalAlignment.Center');
assert(fluent.includes('Margin = new Thickness(0, 0, 0, bottomOffset)'), 'CreateButtonLabel must apply optical bottom margin');

// 3. Re-use across shared UI windows (no per-app button duplication)
assert(welcome.includes('FluentStyles.CreateAccentButton('), 'WelcomeWindow must use FluentStyles.CreateAccentButton');
assert(mainWindow.includes('FluentStyles.CreateIconTextButton('), 'MainWindow must use FluentStyles.CreateIconTextButton');
assert(settings.includes('FluentStyles.CreateStandardButton('), 'SettingsWindow must use FluentStyles.CreateStandardButton');
assert(settings.includes('FluentStyles.CreateDangerOutlineButton('), 'SettingsWindow must use FluentStyles.CreateDangerOutlineButton');
assert(settings.includes('FluentStyles.CreateIconTextButton('), 'SettingsWindow must use FluentStyles.CreateIconTextButton');
assert(settings.includes('FluentStyles.CreateAccentButton('), 'SettingsWindow must use FluentStyles.CreateAccentButton for Ko-fi pill');
assert(!settings.includes('var kofiBtn = new Button'), 'SettingsWindow must not bypass CreateAccentButton with a raw new Button for kofiBtn');

// 4. Verify DesktopMail and DesktopCalendar do not define per-app custom Button instances
for (const appDir of ['DesktopMail', 'DesktopCalendar']) {
  const dirPath = path.join(__dirname, '..', 'winui', appDir);
  for (const file of fs.readdirSync(dirPath)) {
    if (!file.endsWith('.cs')) continue;
    const src = fs.readFileSync(path.join(dirPath, file), 'utf8');
    assert(!/\bnew\s+Button\b/.test(src), `${appDir}/${file} must not create per-app Button instances; reuse DesktopApps.Core shared components`);
  }
}

// 5. Verify popup windows center over the main app window
assert(welcome.includes('Win32InteropHelper.CenterOverOwner(appWindow, ownerHwnd)'), 'WelcomeWindow must center over the owner window');
assert(settings.includes('Win32InteropHelper.CenterOverOwner(appWindow, ownerHwnd)'), 'SettingsWindow must center over the owner window');
const ownerPassCount = (mainWindow.match(/ownerHwnd:\s*_hwnd/g) || []).length;
assert(ownerPassCount >= 3, `MainWindow must pass ownerHwnd: _hwnd to OpenMandatoryTermsWindow, OpenWelcomeWindow, and OpenSettings (found ${ownerPassCount})`);

console.log('PASS: Shared button components, optical vertical alignment, and cross-app reuse verified.');
