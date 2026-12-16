const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Taskbar Jump Lists Verification...');

const jumplist = readWinuiCore('JumpListHelper.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const proto = readWinuiCore('ProtocolHandler.cs');
const contentLoader = readWinuiCore('ContentScriptLoader.cs');

// 1. Desktop Mail Jump List tasks
assert(jumplist.includes('New Message') && jumplist.includes('--compose'), 'JumpListHelper.cs must define Mail New Message task');
assert(jumplist.includes('Inbox') && jumplist.includes('Starred') && jumplist.includes('Sent'), 'JumpListHelper.cs must define Mail view tasks');

// 2. Desktop Calendar Jump List tasks (no New Event shortcut)
assert(!jumplist.includes('New Event') && !jumplist.includes('--new-event'), 'JumpListHelper.cs must not define Calendar New Event task');
assert(jumplist.includes('Go to Today') && jumplist.includes('Day View') && jumplist.includes('5-Days Week') && jumplist.includes('Week View') && jumplist.includes('Tasks'), 'JumpListHelper.cs must define Calendar view tasks');

// 3. COM ICustomDestinationList registration & CLI routing
assert(jumplist.includes('ConfigureJumpList'), 'JumpListHelper.cs must expose ConfigureJumpList');
assert(mainWindow.includes('JumpListHelper.ConfigureJumpList'), 'MainWindow.cs must configure Jump List at startup');
assert(proto.includes('ResolveActivationUrl') && !proto.includes('IsNewEventRequest'), 'ProtocolHandler.cs must route Jump List CLI arguments without New Event');
assert(!mainWindow.includes('TriggerCalendarNewEventDialogAsync') && !contentLoader.includes('BuildCalendarNewEventScript'), 'Calendar New Event DOM automation must be removed');

console.log('PASS: WinUI 3 Taskbar Jump Lists verified.');
