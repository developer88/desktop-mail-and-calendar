const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { ROOT, readWinuiCore } = require('./winui-test-helpers');

console.log('Running Icon Assets & Brand Visual Verification...');

const mailIconDir = path.join(ROOT, 'shared', 'icons', 'mail');
const calIconDir = path.join(ROOT, 'shared', 'icons', 'calendar');
const wizardMail = path.join(ROOT, 'shared', 'installer', 'wizard_mail.bmp');
const wizardCal = path.join(ROOT, 'shared', 'installer', 'wizard_cal.bmp');

for (const file of ['icon.ico', '32x32.png', '128x128.png', '512x512.png', 'icon_1024.png']) {
  const mp = path.join(mailIconDir, file);
  const cp = path.join(calIconDir, file);
  assert(fs.existsSync(mp) && fs.statSync(mp).size > 200, `Missing or empty Mail icon: ${mp}`);
  assert(fs.existsSync(cp) && fs.statSync(cp).size > 200, `Missing or empty Calendar icon: ${cp}`);
}

for (const bmp of [wizardMail, wizardCal]) {
  assert(fs.existsSync(bmp), `Missing High-DPI NSIS wizard bitmap: ${bmp}`);
  const header = fs.readFileSync(bmp).subarray(0, 2).toString('ascii');
  assert.strictEqual(header, 'BM', `${bmp} must be a valid BMP file`);
}

const brandAssets = readWinuiCore('BrandAssets.cs');
assert(brandAssets.includes('RenderMailLogoBitmap'), 'BrandAssets.cs must implement RenderMailLogoBitmap');
assert(brandAssets.includes('RenderCalendarLogoBitmap'), 'BrandAssets.cs must implement RenderCalendarLogoBitmap');
assert(!brandAssets.toLowerCase().includes('#1a73e8'), 'BrandAssets.cs must never use Google blue (#1a73e8)');

const themeHelper = readWinuiCore('ThemeAndBadgeHelper.cs');
assert(themeHelper.includes('CreateMailUnreadOverlayHIcon'), 'ThemeAndBadgeHelper.cs must render Mail unread overlay icon');
assert(themeHelper.includes('CreateCalendarDayHIcon'), 'ThemeAndBadgeHelper.cs must render dynamic Calendar day icon');

console.log('PASS: All Mail & Calendar icons, wizard bitmaps, and WinUI BrandAssets verified.');
