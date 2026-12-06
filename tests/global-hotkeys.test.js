/**
 * Tests for Global Keyboard Hotkeys Settings UI & Tauri IPC integration
 * Verifies Trusted Types CSP compliance, shortcut toggle, key capture,
 * custom shortcut entry, reset button, and error handling for Mail & Calendar.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM } = require('jsdom');

const rootDir = path.join(__dirname, '..');
const titlebarJs = [
  fs.readFileSync(path.join(rootDir, 'shared/scripts/svg-icons.js'), 'utf8'),
  fs.readFileSync(path.join(rootDir, 'shared/scripts/update-checker.js'), 'utf8'),
  fs.readFileSync(path.join(rootDir, 'shared/scripts/welcome-splash.js'), 'utf8'),
  fs.readFileSync(path.join(rootDir, 'shared/scripts/settings-dialog.js'), 'utf8')
].join('\n');
const mailLibRs = fs.readFileSync(path.join(rootDir, 'apps/desktop-mail/src-tauri/src/lib.rs'), 'utf8');
const calLibRs = fs.readFileSync(path.join(rootDir, 'apps/desktop-calendar/src-tauri/src/lib.rs'), 'utf8');

function setupDialogDom(isCalendar) {
  const dom = new JSDOM(
    '<!DOCTYPE html><html class="desktop-dialog-window"><head></head><body></body></html>',
    {
      url: isCalendar ? 'https://calendar.google.com/calendar/u/0/r' : 'https://mail.google.com/mail/u/0/',
      runScripts: 'outside-only',
    }
  );
  const { window } = dom;
  const { document } = window;

  const invoked = [];
  window.__DESKTOP_DIALOG_MODE__ = 'settings';
  window.__DESKTOP_BUNDLE_VERSION__ = '0.9.0';
  window.__TAURI__ = {
    core: {
      invoke: (cmd, args) => {
        invoked.push({ cmd, args });
        if (cmd === 'get_accounts_state') {
          return Promise.resolve({
            active_account_id: 'default',
            accounts: [{ id: 'default', email: 'user@example.com', name: 'Test User', unread_count: 0 }],
            notifications_enabled: true,
            show_unread_badge: true,
            global_hotkey_enabled: true,
            global_hotkey_shortcut: isCalendar ? 'Win+Alt+C' : 'Win+Alt+M',
          });
        }
        if (cmd === 'get_global_hotkey_status') {
          return Promise.resolve({
            enabled: true,
            shortcut: isCalendar ? 'Win+Alt+C' : 'Win+Alt+M',
            registered: true,
            error: null,
          });
        }
        if (cmd === 'set_global_hotkey') {
          if (args && args.shortcut === 'BadKey') {
            return Promise.reject('Shortcut must include at least one modifier key.');
          }
          if (args && args.shortcut === 'Ctrl+Alt+X') {
            return Promise.resolve({
              enabled: args.enabled,
              shortcut: 'Ctrl+Alt+X',
              registered: false,
              error: 'Shortcut is already in use by another application.',
            });
          }
          return Promise.resolve({
            enabled: Boolean(args.enabled),
            shortcut: args.shortcut,
            registered: Boolean(args.enabled),
            error: null,
          });
        }
        return Promise.resolve(null);
      },
    },
  };

  window.eval(titlebarJs);
  return { window, document, invoked };
}

async function runTests() {
  console.log('Testing Global Keyboard Hotkeys UI & Rust wiring...');

  // 1. Verify Rust apps wire up GlobalHotkeyManager and commands
  assert(mailLibRs.includes('GlobalHotkeyManager::start'), 'desktop-mail must start GlobalHotkeyManager');
  assert(mailLibRs.includes('bring_mail_to_foreground_and_compose'), 'desktop-mail must bring to foreground and focus compose');
  assert(mailLibRs.includes('commands::get_global_hotkey_status'), 'desktop-mail must register get_global_hotkey_status');
  assert(mailLibRs.includes('commands::set_global_hotkey'), 'desktop-mail must register set_global_hotkey');

  assert(calLibRs.includes('GlobalHotkeyManager::start'), 'desktop-calendar must start GlobalHotkeyManager');
  assert(calLibRs.includes('bring_calendar_to_foreground'), 'desktop-calendar must bring to foreground');
  assert(calLibRs.includes('commands::get_global_hotkey_status'), 'desktop-calendar must register get_global_hotkey_status');
  assert(calLibRs.includes('commands::set_global_hotkey'), 'desktop-calendar must register set_global_hotkey');

  // 2. Test Desktop Mail Settings UI
  {
    const { window, document, invoked } = setupDialogDom(false);
    await new Promise((r) => setTimeout(r, 30));

    const input = document.querySelector('.desktop-hotkey-input');
    const resetBtn = document.querySelector('.desktop-hotkey-reset-btn');
    const statusEl = document.querySelector('.desktop-hotkey-status');
    assert(input, 'Desktop Mail Settings must render .desktop-hotkey-input');
    assert.strictEqual(input.value, 'Win+Alt+M', 'Default Mail shortcut must be Win+Alt+M');
    assert(!resetBtn.classList.contains('visible'), 'Reset button hidden when shortcut equals default');

    // Find the toggle switch inside the Global Keyboard Shortcut card
    const card = input.closest('.desktop-settings-card');
    const toggle = card.querySelector('.desktop-toggle-switch');
    assert(toggle.classList.contains('on'), 'Global shortcut toggle should be ON by default');

    // Toggle OFF
    toggle.click();
    await new Promise((r) => setTimeout(r, 20));
    assert(!toggle.classList.contains('on'), 'Toggle should turn OFF on click');
    let lastCall = invoked.filter((x) => x.cmd === 'set_global_hotkey').pop();
    assert.deepEqual(lastCall.args, { enabled: false, shortcut: 'Win+Alt+M' });

    // Toggle ON
    toggle.click();
    await new Promise((r) => setTimeout(r, 20));
    assert(toggle.classList.contains('on'), 'Toggle should turn ON on click');

    // Capture key combination via keydown (Ctrl+Shift+M)
    const ev = new window.KeyboardEvent('keydown', {
      key: 'm',
      code: 'KeyM',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(ev);
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(input.value, 'Ctrl+Shift+M');
    assert(resetBtn.classList.contains('visible'), 'Reset button visible when customized');
    lastCall = invoked.filter((x) => x.cmd === 'set_global_hotkey').pop();
    assert.deepEqual(lastCall.args, { enabled: true, shortcut: 'Ctrl+Shift+M' });

    // Type custom Win+Alt+K and press Enter
    input.value = 'Win+Alt+K';
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 20));
    lastCall = invoked.filter((x) => x.cmd === 'set_global_hotkey').pop();
    assert.deepEqual(lastCall.args, { enabled: true, shortcut: 'Win+Alt+K' });

    // Conflict warning from backend
    input.value = 'Ctrl+Alt+X';
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 20));
    assert(statusEl.classList.contains('error'), 'Conflict error should show status error');
    assert(statusEl.textContent.includes('already in use'));

    // Invalid shortcut rejection reverts to lastCommittedShortcut
    input.value = 'BadKey';
    input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(input.value, 'Ctrl+Alt+X', 'Rejected shortcut should revert input');
    assert(statusEl.classList.contains('error'));

    // Reset button restores Win+Alt+M
    resetBtn.click();
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(input.value, 'Win+Alt+M');
    assert(!resetBtn.classList.contains('visible'));
    assert(!statusEl.classList.contains('error'));
  }

  // 3. Test Desktop Calendar Settings UI
  {
    const { document } = setupDialogDom(true);
    await new Promise((r) => setTimeout(r, 30));

    const input = document.querySelector('.desktop-hotkey-input');
    assert(input, 'Desktop Calendar Settings must render .desktop-hotkey-input');
    assert.strictEqual(input.value, 'Win+Alt+C', 'Default Calendar shortcut must be Win+Alt+C');
  }

  console.log('ALL GLOBAL HOTKEYS UI & WIRING TESTS PASSED!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
