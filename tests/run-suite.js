const path = require('path');

const ROOT = path.resolve(__dirname, '..');

const testFiles = process.argv.slice(2);
if (testFiles.length === 0) {
  console.error('Usage: node tests/run-suite.js <test-file-1> [test-file-2 ...]');
  process.exit(1);
}

const origExit = process.exit.bind(process);
const origSetTimeout = global.setTimeout;
const origClearTimeout = global.clearTimeout;
const origSetInterval = global.setInterval;
const origClearInterval = global.clearInterval;

// Track JSDOM instances created during each test so we can close their windows
// (clearing any lingering setTimeout/setInterval handles from titlebar.js/observers)
let activeDoms = [];
try {
  const jsdomMod = require('jsdom');
  const OrigJSDOM = jsdomMod.JSDOM;
  jsdomMod.JSDOM = class TrackedJSDOM extends OrigJSDOM {
    constructor(...args) {
      super(...args);
      activeDoms.push(this);
    }
  };
} catch (_) {
  // jsdom not needed if not installed
}

async function runSingleTest(relPath) {
  const absPath = path.resolve(ROOT, relPath);
  const start = Date.now();
  activeDoms = [];
  const activeTimeouts = new Set();
  const activeIntervals = new Set();

  global.setTimeout = (fn, delay, ...args) => {
    const id = origSetTimeout((...cbArgs) => {
      activeTimeouts.delete(id);
      fn(...cbArgs);
    }, delay, ...args);
    activeTimeouts.add(id);
    return id;
  };
  global.clearTimeout = (id) => {
    activeTimeouts.delete(id);
    return origClearTimeout(id);
  };
  global.setInterval = (fn, delay, ...args) => {
    const id = origSetInterval(fn, delay, ...args);
    activeIntervals.add(id);
    return id;
  };
  global.clearInterval = (id) => {
    activeIntervals.delete(id);
    return origClearInterval(id);
  };

  // Clear repo-local modules from require.cache while keeping node_modules (like jsdom) cached
  for (const key of Object.keys(require.cache)) {
    if (!key.includes(`${path.sep}node_modules${path.sep}`) && !key.includes('/node_modules/')) {
      delete require.cache[key];
    }
  }

  let exitCode = null;
  let resolveDone;
  const donePromise = new Promise((resolve) => {
    resolveDone = resolve;
  });

  const onBeforeExit = () => {
    if (exitCode === null) {
      exitCode = 0;
    }
    resolveDone(exitCode);
  };

  const onUnhandledRejection = (err) => {
    console.error(`Unhandled rejection in ${relPath}:`, err);
    exitCode = 1;
    resolveDone(1);
  };

  process.exit = (code = 0) => {
    exitCode = code;
    resolveDone(code);
  };

  process.once('beforeExit', onBeforeExit);
  process.once('unhandledRejection', onUnhandledRejection);

  try {
    require(absPath);
    // Ensure at least one event-loop turn so `beforeExit` fires even for purely synchronous tests
    if (exitCode === null) {
      setImmediate(() => {});
    }
    const code = await donePromise;
    const elapsedMs = Date.now() - start;
    if (code !== 0) {
      throw new Error(`Test ${relPath} exited with code ${code}`);
    }
    console.log(`[suite] PASS ${relPath} (${elapsedMs}ms)\n`);
  } finally {
    process.removeListener('beforeExit', onBeforeExit);
    process.removeListener('unhandledRejection', onUnhandledRejection);
    process.exit = origExit;
    global.setTimeout = origSetTimeout;
    global.clearTimeout = origClearTimeout;
    global.setInterval = origSetInterval;
    global.clearInterval = origClearInterval;
    for (const id of activeTimeouts) {
      origClearTimeout(id);
    }
    for (const id of activeIntervals) {
      origClearInterval(id);
    }
    for (const dom of activeDoms) {
      try {
        dom.window.close();
      } catch (_) {}
    }
    activeDoms = [];
  }
}

async function main() {
  const suiteStart = Date.now();
  for (const file of testFiles) {
    await runSingleTest(file);
  }
  const totalSec = ((Date.now() - suiteStart) / 1000).toFixed(2);
  console.log(`[suite] All ${testFiles.length} test files passed in ${totalSec}s.`);
  origExit(0);
}

main().catch((err) => {
  console.error('[suite] FAILED:', err && err.stack ? err.stack : err);
  origExit(1);
});
