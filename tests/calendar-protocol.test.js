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

console.log('PASS: WinUI 3 Calendar protocol & .ics file association checks passed.');
