const assert = require('assert');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Taskbar Jump Lists Verification...');

const jumplist = readWinuiCore('JumpListHelper.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const proto = readWinuiCore('ProtocolHandler.cs');

// 1. Desktop Mail Jump List tasks
assert(jumplist.includes('New Message') && jumplist.includes('--compose'), 'JumpListHelper.cs must define Mail New Message task');
assert(jumplist.includes('Inbox') && jumplist.includes('Starred') && jumplist.includes('Sent'), 'JumpListHelper.cs must define Mail view tasks');

// 2. Desktop Calendar Jump List tasks
assert(jumplist.includes('New Event') && jumplist.includes('--new-event') && jumplist.includes('Go to Today'), 'JumpListHelper.cs must define Calendar tasks with --new-event');
assert(jumplist.includes('Day View') && jumplist.includes('Week View'), 'JumpListHelper.cs must define Calendar Day/Week View tasks');

// 3. COM ICustomDestinationList registration & CLI routing
assert(jumplist.includes('ConfigureJumpList'), 'JumpListHelper.cs must expose ConfigureJumpList');
assert(mainWindow.includes('JumpListHelper.ConfigureJumpList'), 'MainWindow.cs must configure Jump List at startup');
assert(proto.includes('ResolveActivationUrl') && proto.includes('IsNewEventRequest'), 'ProtocolHandler.cs must route Jump List CLI arguments');
assert(mainWindow.includes('TriggerCalendarNewEventDialogAsync'), 'MainWindow.cs must trigger Calendar quick-create dialog on --new-event');

console.log('PASS: WinUI 3 Taskbar Jump Lists verified.');
