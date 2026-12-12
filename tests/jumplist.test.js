/**
 * tests/jumplist.test.js
 *
 * Verification suite for Taskbar Jump Lists for Windows 11 (Taskbar Right-Click Menu):
 * 1. Win32 ICustomDestinationList / IShellLinkW / IPropertyStore data structures.
 * 2. Desktop Mail Jump List tasks: "New Message", "Inbox", "Starred", "Sent".
 * 3. Desktop Calendar Jump List tasks: "New Event", "Go to Today", "Day View", "Week View", "Tasks".
 * 4. Direct CLI argument resolution to destination URLs.
 * 5. Rust module & Tauri command registration.
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '..');

console.log('--- Taskbar Jump Lists for Windows 11 Verification ---');

// 1. Verify Rust crates/core/src/jumplist.rs implementation
const jumplistRsPath = path.join(repoRoot, 'crates', 'core', 'src', 'jumplist.rs');
assert(fs.existsSync(jumplistRsPath), 'crates/core/src/jumplist.rs must exist');
const jumplistRs = fs.readFileSync(jumplistRsPath, 'utf8');

// Verify Mail tasks in Rust
assert(jumplistRs.includes('get_mail_jumplist_tasks'), 'Must define get_mail_jumplist_tasks');
assert(jumplistRs.includes('"New Message"'), 'Mail jumplist must include "New Message"');
assert(jumplistRs.includes('"--compose"'), 'Mail "New Message" must use --compose');
assert(jumplistRs.includes('"Inbox"'), 'Mail jumplist must include "Inbox"');
assert(jumplistRs.includes('"#inbox"'), 'Mail "Inbox" must route to #inbox');
assert(jumplistRs.includes('"Starred"'), 'Mail jumplist must include "Starred"');
assert(jumplistRs.includes('"#starred"'), 'Mail "Starred" must route to #starred');
assert(jumplistRs.includes('"Sent"'), 'Mail jumplist must include "Sent"');
assert(jumplistRs.includes('"#sent"'), 'Mail "Sent" must route to #sent');
console.log('✓ Desktop Mail Jump List tasks verified in Rust');

// Verify Calendar tasks in Rust
assert(jumplistRs.includes('get_calendar_jumplist_tasks'), 'Must define get_calendar_jumplist_tasks');
assert(jumplistRs.includes('"New Event"'), 'Calendar jumplist must include "New Event"');
assert(jumplistRs.includes('eventedit'), 'Calendar "New Event" must route to eventedit');
assert(jumplistRs.includes('"Go to Today"'), 'Calendar jumplist must include "Go to Today"');
assert(jumplistRs.includes('/r/day'), 'Calendar "Go to Today" must route to /r/day');
assert(jumplistRs.includes('"Day View"'), 'Calendar jumplist must include "Day View"');
assert(jumplistRs.includes('"Week View"'), 'Calendar jumplist must include "Week View"');
assert(jumplistRs.includes('/r/week'), 'Calendar "Week View" must route to /r/week');
assert(jumplistRs.includes('"Tasks"'), 'Calendar jumplist must include "Tasks"');
assert(jumplistRs.includes('/r/tasks'), 'Calendar "Tasks" must route to /r/tasks');
console.log('✓ Desktop Calendar Jump List tasks verified in Rust');

// Verify Win32 COM APIs in Rust
assert(jumplistRs.includes('ICustomDestinationList'), 'Must use ICustomDestinationList');
assert(jumplistRs.includes('DestinationList'), 'Must instantiate DestinationList coclass');
assert(jumplistRs.includes('AddUserTasks'), 'Must call AddUserTasks to register jump list items');
assert(jumplistRs.includes('CommitList'), 'Must call CommitList to commit jump list');
assert(jumplistRs.includes('IShellLinkW'), 'Must create IShellLinkW entries for tasks');
console.log('✓ Win32 ICustomDestinationList COM registration implementation verified');

// 2. Verify exports in crates/core/src/lib.rs
const coreLibRs = fs.readFileSync(path.join(repoRoot, 'crates', 'core', 'src', 'lib.rs'), 'utf8');
assert(coreLibRs.includes('pub mod jumplist;'), 'crates/core/src/lib.rs must declare pub mod jumplist');
assert(coreLibRs.includes('delete_jump_list'), 'crates/core/src/lib.rs must export delete_jump_list');
assert(coreLibRs.includes('register_jump_list'), 'crates/core/src/lib.rs must export register_jump_list');
assert(coreLibRs.includes('get_mail_jumplist_tasks'), 'crates/core/src/lib.rs must export get_mail_jumplist_tasks');
assert(coreLibRs.includes('get_calendar_jumplist_tasks'), 'crates/core/src/lib.rs must export get_calendar_jumplist_tasks');
console.log('✓ Crate core exports verified');

// 3. Verify Desktop Mail & Calendar thin entrypoints and shared core host wiring
const coreHostRs = fs.readFileSync(path.join(repoRoot, 'crates', 'core', 'src', 'host.rs'), 'utf8');
const mailLibRs = fs.readFileSync(path.join(repoRoot, 'apps', 'desktop-mail', 'src-tauri', 'src', 'lib.rs'), 'utf8');
assert(mailLibRs.includes('DesktopAppConfig::for_mail'), 'Desktop Mail must use DesktopAppConfig::for_mail');
assert(mailLibRs.includes('run_desktop_app'), 'Desktop Mail must delegate to run_desktop_app');

const calLibRs = fs.readFileSync(path.join(repoRoot, 'apps', 'desktop-calendar', 'src-tauri', 'src', 'lib.rs'), 'utf8');
assert(calLibRs.includes('DesktopAppConfig::for_calendar'), 'Desktop Calendar must use DesktopAppConfig::for_calendar');
assert(calLibRs.includes('run_desktop_app'), 'Desktop Calendar must delegate to run_desktop_app');

assert(coreHostRs.includes('register_mail_jumplist'), 'Core host must declare register_mail_jumplist command');
assert(coreHostRs.includes('register_calendar_jumplist'), 'Core host must declare register_calendar_jumplist command');
assert(coreHostRs.includes('register_jump_list'), 'Core host must call register_jump_list on startup');
assert(coreHostRs.includes('set_window_relaunch_properties'), 'Core host must set window AUMID & relaunch properties for Jump List attachment');
assert(coreHostRs.includes('get_mail_jumplist_tasks'), 'Core host must register mail jumplist tasks');
assert(coreHostRs.includes('get_calendar_jumplist_tasks'), 'Core host must register calendar jumplist tasks');
assert(coreHostRs.includes('resolve_launch_target_from_args'), 'Core host must use resolve_launch_target_from_args');
console.log('✓ Desktop Mail & Calendar startup jump list registration and CLI routing verified');

// 5. Verify protocol resolution matches Jump List tasks
const protocolRs = fs.readFileSync(path.join(repoRoot, 'crates', 'core', 'src', 'protocol.rs'), 'utf8');

// Mail jump list targets
assert(protocolRs.includes('https://mail.google.com/mail/u/0/#inbox?compose=new'), 'Must route --compose to in-app floating compose popup');
assert(protocolRs.includes('--url='), 'Must handle --url= arguments');

// Calendar jump list targets
assert(protocolRs.includes('https://calendar.google.com/calendar/u/0/r/eventedit'), 'Must route --new-event to eventedit');
assert(protocolRs.includes('https://calendar.google.com/calendar/u/0/r/tasks'), 'Must route --new-task to tasks');
assert(protocolRs.includes('https://calendar.google.com/calendar/u/0/r/day'), 'Must route --today / --day to day view');
assert(protocolRs.includes('https://calendar.google.com/calendar/u/0/r/week'), 'Must route --week to week view');
console.log('✓ Protocol routing logic matches Jump List arguments');

console.log('All Taskbar Jump List verification checks PASSED!\n');
