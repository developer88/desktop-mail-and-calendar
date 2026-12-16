const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 About Dialog & Support Button Tests...');

const settings = readWinuiCore('SettingsAboutPage.cs');

// 1. Legal disclaimer & non-affiliation notice
assert(settings.includes('Disclaimer & Legal Notice'), 'SettingsWindow.cs must render Disclaimer & Legal Notice');
assert(settings.includes('independent, unofficial wrapper'), 'SettingsWindow.cs must state unofficial wrapper status');
assert(settings.includes('Review Welcome & Privacy Notice'), 'SettingsWindow.cs must include Review Welcome & Privacy Notice link');

// 2. Native vector Ko-fi pill button (no broken raster badge)
assert(settings.includes('Buy me a coffee'), 'SettingsWindow.cs must render Buy me a coffee button');
assert(settings.includes('https://ko-fi.com/O5K12AQJGT'), 'SettingsWindow.cs must link to Ko-fi support page');
assert(settings.includes('cornerRadius: 18'), 'Buy me a coffee button must use crisp 18px pill radius via CreateAccentButton');

// 3. Debug Visual Preview links inside About dialog
assert(settings.includes('DesktopAppConfig.IsDebugPreviewMode'), 'SettingsWindow.cs must gate Debug Visual Preview on IsDebugPreviewMode');
assert(settings.includes('Startup / Welcome Page'), 'About debug preview must link to Startup / Welcome Page');
assert(settings.includes('Offline Error Page'), 'About debug preview must link to Offline Error Page');
assert(settings.includes('Timeout Error Page'), 'About debug preview must link to Timeout Error Page');

console.log('PASS: WinUI 3 About dialog, Ko-fi pill button, and Debug Visual Preview links verified.');
