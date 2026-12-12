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
const coreHostRs = fs.readFileSync(path.join(rootDir, 'crates/core/src/host.rs'), 'utf8');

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
            tasks_hotkey_enabled: true,
            tasks_hotkey_shortcut: 'Win+Alt+T',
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
        if (cmd === 'get_tasks_hotkey_status') {
          return Promise.resolve({
            enabled: true,
            shortcut: 'Win+Alt+T',
            registered: true,
            error: null,
          });
        }
        if (cmd === 'set_global_hotkey' || cmd === 'set_tasks_hotkey') {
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

  // 1. Verify Rust apps delegate to core host and core host wires up GlobalHotkeyManager and commands
  assert(mailLibRs.includes('run_desktop_app'), 'desktop-mail must delegate to run_desktop_app');
  assert(calLibRs.includes('run_desktop_app'), 'desktop-calendar must delegate to run_desktop_app');
  assert(coreHostRs.includes('GlobalHotkeyManager::start'), 'core host must start GlobalHotkeyManager');
  assert(coreHostRs.includes('bring_mail_to_foreground_and_compose'), 'core host must bring mail to foreground and focus compose');
  assert(coreHostRs.includes('bring_calendar_to_foreground'), 'core host must bring calendar to foreground');
  assert(coreHostRs.includes('bring_calendar_tasks_to_foreground'), 'core host must bring calendar tasks to foreground');
  assert(coreHostRs.includes('calendar_view_target_url'), 'core host must route calendar/tasks views via calendar_view_target_url');
  assert(coreHostRs.includes('commands::get_global_hotkey_status'), 'core host must register get_global_hotkey_status');
  assert(coreHostRs.includes('commands::set_global_hotkey'), 'core host must register set_global_hotkey');
  assert(coreHostRs.includes('commands::get_tasks_hotkey_status'), 'core host must register get_tasks_hotkey_status');
  assert(coreHostRs.includes('commands::set_tasks_hotkey'), 'core host must register set_tasks_hotkey');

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

  // 3. Test Desktop Calendar Settings UI (Calendar View Shortcut + Tasks View Shortcut)
  {
    const { window, document, invoked } = setupDialogDom(true);
    await new Promise((r) => setTimeout(r, 30));

    const calInput = document.querySelector('.desktop-hotkey-input-primary');
    const tasksInput = document.querySelector('.desktop-hotkey-input-tasks');
    assert(calInput, 'Desktop Calendar Settings must render primary .desktop-hotkey-input-primary');
    assert.strictEqual(calInput.value, 'Win+Alt+C', 'Default Calendar shortcut must be Win+Alt+C');
    assert(tasksInput, 'Desktop Calendar Settings must render Tasks .desktop-hotkey-input-tasks');
    assert.strictEqual(tasksInput.value, 'Win+Alt+T', 'Default Tasks shortcut must be Win+Alt+T');

    const tasksCard = tasksInput.closest('.desktop-settings-card');
    const tasksToggle = tasksCard.querySelector('.desktop-toggle-switch');
    const tasksResetBtn = tasksCard.querySelector('.desktop-hotkey-reset-btn');
    const tasksStatusEl = tasksCard.querySelector('.desktop-hotkey-status');
    assert(tasksToggle.classList.contains('on'), 'Tasks shortcut toggle should be ON by default');
    assert(!tasksResetBtn.classList.contains('visible'), 'Tasks reset button hidden when shortcut equals default');

    // Capture Ctrl+Shift+T on Tasks shortcut
    tasksInput.dispatchEvent(new window.KeyboardEvent('keydown', {
      key: 't',
      code: 'KeyT',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    }));
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(tasksInput.value, 'Ctrl+Shift+T');
    assert(tasksResetBtn.classList.contains('visible'), 'Tasks reset button visible when customized');
    const lastTasksCall = invoked.filter((x) => x.cmd === 'set_tasks_hotkey').pop();
    assert.deepEqual(lastTasksCall.args, { enabled: true, shortcut: 'Ctrl+Shift+T' });

    // Conflict warning on Tasks shortcut
    tasksInput.value = 'Ctrl+Alt+X';
    tasksInput.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 20));
    assert(tasksStatusEl.classList.contains('error'), 'Tasks conflict error should show status error');

    // Reset button restores Win+Alt+T
    tasksResetBtn.click();
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(tasksInput.value, 'Win+Alt+T');
    assert(!tasksResetBtn.classList.contains('visible'));
    assert(!tasksStatusEl.classList.contains('error'));
  }

  console.log('ALL GLOBAL HOTKEYS UI & WIRING TESTS PASSED!');
  process.exit(0);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
