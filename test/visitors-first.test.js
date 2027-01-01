const test = require('node:test');
const assert = require('node:assert');
const { visitorsFirst, watchWaiting } = require('../visitors-first');

const work = ms => { for (const end = Date.now() + ms; Date.now() < end;); };

test('long work lets others in between', async () => {
  const pause = visitorsFirst(5);
  let answered = 0;
  const visitor = setInterval(() => answered++, 1);
  for (let i = 0; i < 30; i++) { work(3); await pause(); }
  clearInterval(visitor);
  assert.ok(answered >= 5, `${answered}`);
});

test('a long wait is written in the log, a short one is not', async () => {
  const lines = [], watch = watchWaiting(line => lines.push(line), 120, 200);
  await new Promise(r => setTimeout(r, 180));
  assert.deepStrictEqual(lines, []);
  work(350);
  await new Promise(r => setTimeout(r, 200));
  clearInterval(watch);
  assert.match(lines[0], /^\[Waiting\] Visitors waited up to \d+ ms/);
});
