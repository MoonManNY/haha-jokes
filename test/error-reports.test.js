const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const express = require('express');
const { report, watchAnswers, browserError, scrub, frames } = require('../error-reports');
const { addResult, isDigestMissed } = require('../digest');

test('reports leave out who the visitor is', () => {
  assert.strictEqual(scrub('Key (email)=(jo.smith@example.com) exists'), 'Key (email)=([email]) exists');
  assert.strictEqual(scrub('GET https://haha.com/login?token=abc#x failed'), 'GET https://haha.com/login failed');
  assert.strictEqual(scrub('/confirm/9f8e7d6c5b4a39281706f5e4d3c2b1a0'), '/confirm/[id]');
  assert.strictEqual(scrub('sid 3b241101-e2bb-4255-8caf-4136c566a962'), 'sid [id]');
  assert.strictEqual(scrub("Cannot read properties of null (reading 'style')"), "Cannot read properties of null (reading 'style')");
});

test('reads where an error happened from every browser', () => {
  const chrome = frames('TypeError: x\n    at openShare (https://haha.com/?joke=5:12:7)\n    at https://haha.com/looks/club.js:3:1');
  assert.deepStrictEqual(chrome.map(f => [f.function, f.filename, f.lineno]), [['?', 'https://haha.com/looks/club.js', 3], ['openShare', 'https://haha.com/', 12]]);
  assert.strictEqual(frames('openShare@https://haha.com/:12:7')[0].function, 'openShare');
});

test('skips browser noise that is not our fault', () => {
  const skipped = [{ message: 'Failed to fetch' }, { message: 'Load failed' }, { message: 'Script error.' }, {}, null,
    { name: 'NotAllowedError', message: 'play' }, { message: 'x', stack: 'at a (chrome-extension://abc/x.js:1:1)' }];
  for (const body of skipped) assert.strictEqual(browserError(body), null);
  const [error, where] = browserError({ name: 'TypeError', message: 'x is null', stack: '', page: '/daily', look: 'club' }, 'iPhone Safari');
  assert.strictEqual(error.message, 'x is null');
  assert.deepStrictEqual(where.tags, { side: 'browser', device: 'iPhone or iPad', browser: 'Safari', look: 'club' });
});

test('a failed answer reaches Better Stack, a good one does not', async () => {
  const got = [];
  const app = express();
  app.use(watchAnswers);
  app.get('/ok', (_req, res) => res.json({}));
  app.get('/jokes/:id', (_req, res) => res.status(500).json({ error: 'database is gone' }));
  app.get('/friendly', (_req, res) => { res.locals.error = new TypeError('real cause'); res.status(500).json({ error: 'Something went wrong' }); });
  app.post('/api/1/envelope/', express.text({ type: '*/*' }), (req, res) => { got.push([req.get('x-sentry-auth'), ...req.body.trim().split('\n').map(JSON.parse)]); res.json({}); });
  const server = http.createServer(app);
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const base = `127.0.0.1:${server.address().port}`;
  assert.strictEqual(await report(new Error('off')), false); // no DSN set
  process.env.BETTERSTACK_ERRORS_DSN = `http://key@${base}/1`;
  for (const path of ['/ok', '/jokes/5', '/friendly']) await (await fetch(`http://${base}${path}`)).text();
  for (let i = 0; i < 100 && got.length < 2; i++) await new Promise(r => setTimeout(r, 20));
  for (let i = 0; i < 12; i++) await report(new Error('again'));
  delete process.env.BETTERSTACK_ERRORS_DSN;
  server.close();
  assert.match(got[0][0], /sentry_key=key/);
  const shown = got.map(g => g[3].exception.values[0]);
  assert.strictEqual(shown[0].value, 'GET /jokes/:id: database is gone');
  assert.strictEqual(shown[1].type, 'TypeError');
  assert.ok(shown[1].stacktrace.frames.at(-1).filename.endsWith('error-reports.test.js'));
  assert.strictEqual(got.length, 2 + 10); // the same error at most 10 times an hour
});

test('notices a Monday email that did not go out', () => {
  const slot = new Date('2027-01-04T14:00:00Z'), noon = new Date('2027-01-04T17:00:00Z');
  const missed = (result, now = noon, due = true) => isDigestMissed({ slot, now, due, result });
  const ok = { ok: true }, no = { ok: false }, later = { ok: false, later: true };
  const lastWeek = addResult(null, new Date('2026-12-28T14:00:00Z'), [ok]);
  assert.ok(missed(null));
  assert.ok(missed(lastWeek));
  assert.ok(!missed(null, new Date('2027-01-04T14:30:00Z'))); // still time
  assert.ok(!missed(null, noon, false));                      // schedule is off
  assert.ok(!missed(addResult(lastWeek, slot, [])));          // no subscribers
  assert.ok(!missed(addResult(lastWeek, slot, [ok, no])));    // one bad address
  assert.ok(missed(addResult(null, slot, [no, no])));
  const some = addResult(null, slot, [ok, later]);
  assert.ok(missed(some));
  assert.ok(!missed(addResult(some, slot, [ok])));
  assert.ok(missed(addResult(addResult(null, slot, [no]), slot, []))); // the next, empty try hides nothing
  assert.ok(!missed(addResult(null, noon, [ok])));            // sent by hand later that day
});
