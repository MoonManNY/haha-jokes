// Visitors come first. Node does one thing at a time, so long work makes everybody on the site wait.
// Anything that goes through many jokes calls a pause in its loop, and then visitors are answered in between.
const { monitorEventLoopDelay } = require('node:perf_hooks');

// const pause = visitorsFirst(); for (...) { await pause(); ... }
function visitorsFirst(ms = 15) {
  let last = Date.now();
  return async () => {
    if (Date.now() - last < ms) return;
    await new Promise(setImmediate);
    last = Date.now();
  };
}

// Says so in the log when visitors did have to wait, so that the daily check finds new slow work
function watchWaiting(log = console.warn, everyMs = 60 * 1000, limitMs = 500) {
  const delay = monitorEventLoopDelay({ resolution: 20 });
  delay.enable();
  return setInterval(() => {
    const longest = Math.round(delay.max / 1e6);
    delay.reset();
    if (longest >= limitMs) log(`[Waiting] Visitors waited up to ${longest} ms for the server in the last minute`);
  }, everyMs).unref();
}

module.exports = { visitorsFirst, watchWaiting };
