const assert = require('assert');
const { JSDOM } = require('jsdom');
const { readWinuiCore } = require('./winui-test-helpers');

console.log('Running WinUI 3 Taskbar Jump Lists Verification...');

const jumplist = readWinuiCore('JumpListHelper.cs');
const mainWindow = readWinuiCore('MainWindow.cs');
const proto = readWinuiCore('ProtocolHandler.cs');
const contentLoader = readWinuiCore('ContentScriptLoader.cs');

// 1. Desktop Mail Jump List tasks
assert(jumplist.includes('New Message') && jumplist.includes('--compose'), 'JumpListHelper.cs must define Mail New Message task');
assert(jumplist.includes('Inbox') && jumplist.includes('Starred') && jumplist.includes('Sent'), 'JumpListHelper.cs must define Mail view tasks');

// 2. Desktop Calendar Jump List tasks
assert(jumplist.includes('New Event') && jumplist.includes('--new-event') && jumplist.includes('Go to Today'), 'JumpListHelper.cs must define Calendar tasks with --new-event');
assert(jumplist.includes('Day View') && jumplist.includes('5-Days Week') && jumplist.includes('Week View'), 'JumpListHelper.cs must define Calendar Day/5-Days Week/Week View tasks');

// 3. COM ICustomDestinationList registration & CLI routing
assert(jumplist.includes('ConfigureJumpList'), 'JumpListHelper.cs must expose ConfigureJumpList');
assert(mainWindow.includes('JumpListHelper.ConfigureJumpList'), 'MainWindow.cs must configure Jump List at startup');
assert(proto.includes('ResolveActivationUrl') && proto.includes('IsNewEventRequest') && proto.includes('NeedsCalendarGridRedirectForNewEvent'), 'ProtocolHandler.cs must route Jump List CLI arguments');
assert(mainWindow.includes('TriggerCalendarNewEventDialogAsync'), 'MainWindow.cs must trigger Calendar quick-create dialog on --new-event');

// 4. JSDOM verification of BuildCalendarNewEventScript (ignores hidden [role="dialog"], clicks Create -> Event)
const match = contentLoader.match(/public static string BuildCalendarNewEventScript\(\)\s*\{\s*return """\r?\n([\s\S]*?)\r?\n\s*""";/);
assert(match, 'ContentScriptLoader.cs must define BuildCalendarNewEventScript');
const script = match[1];

(async () => {
  // Case A: Real Google Calendar Create button (with ligature icons, no aria-label) + hidden [role="dialog"]
  const dom = new JSDOM(
    `<!doctype html><html><body>
       <div role="dialog" style="display: none;"><input aria-label="Add title" /></div>
       <button aria-label="Create appointment schedule">Create appointment schedule</button>
       <button type="button" jsname="todz4c" aria-haspopup="menu"><i>add</i>Create<i>arrow_drop_down</i></button>
       <ul role="menu">
         <li role="menuitem" data-key="event"><span>Event</span></li>
         <li role="menuitem" data-key="task_time_block"><span>Task</span></li>
         <li role="menuitem" aria-label="Appointment schedule"><span>Appointment schedule</span></li>
       </ul>
     </body></html>`,
    { url: 'https://calendar.google.com/calendar/u/0/r/week', runScripts: 'outside-only' }
  );
  let createClicks = 0;
  let apptCreateClicks = 0;
  let eventClicks = 0;
  dom.window.document.querySelector('button[jsname="todz4c"]').addEventListener('click', () => { createClicks++; });
  dom.window.document.querySelector('button[aria-label="Create appointment schedule"]').addEventListener('click', () => { apptCreateClicks++; });
  dom.window.document.querySelector('[role="menuitem"][data-key="event"]').addEventListener('click', () => { eventClicks++; });

  const result = dom.window.eval(script);
  assert.strictEqual(result, 'clicked_create');
  await new Promise((r) => setTimeout(r, 150));
  assert.strictEqual(createClicks, 1, 'Exact Create button must be clicked even when a hidden [role="dialog"] exists');
  assert.strictEqual(apptCreateClicks, 0, 'Must never click Create appointment schedule');
  assert.strictEqual(eventClicks, 1, 'Event menuitem must be clicked after Create');
  dom.window.close();

  // Case B: Visible quick-create dialog already open -> focuses input without clicking Create
  const domOpen = new JSDOM(
    `<!doctype html><html><body>
       <div role="dialog"><input aria-label="Add title" /></div>
       <button aria-label="Create">Create</button>
     </body></html>`,
    { url: 'https://calendar.google.com/calendar/u/0/r/week', runScripts: 'outside-only' }
  );
  let openCreateClicks = 0;
  domOpen.window.document.querySelector('button[aria-label="Create"]').addEventListener('click', () => { openCreateClicks++; });
  const resultOpen = domOpen.window.eval(script);
  assert.strictEqual(resultOpen, 'focused');
  assert.strictEqual(openCreateClicks, 0, 'Must not click Create when dialog is already visible');
  domOpen.window.close();

  console.log('PASS: WinUI 3 Taskbar Jump Lists verified.');
})();
