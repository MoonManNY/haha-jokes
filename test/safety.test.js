const test = require('node:test');
const assert = require('node:assert');
const express = require('express');
const { safeHeaders, ownPagesOnly, hideErrors, lastStop, keepFiles, OOPS } = require('../safety');

const seen = [];
const app = express();
app.set('trust proxy', 1);
app.use(safeHeaders, hideErrors, (_req, res, next) => { // stands in for watchAnswers
  const json = res.json;
  res.json = function (b) { seen.push(b.error); return json.call(this, b); };
  next();
});
app.use('/api/admin', ownPagesOnly);
app.use(express.json());
app.all('/api/admin/fail', (_req, res) => res.status(500).json({ error: 'relation x' }));
app.get('/api/fail', (_req, res) => res.status(500).json({ error: 'relation x' }));
app.get('/api/nice', (_req, res) => { res.locals.error = new Error('x'); res.status(500).json({ error: 'We lost it' }); });
app.post('/api/echo', (req, res) => res.json(req.body));
app.use(lastStop);

let server, url;
test.before(() => new Promise(go => { server = app.listen(0, () => { url = `http://127.0.0.1:${server.address().port}`; go(); }); }));
test.after(() => server.close());
const get = async (path, options) => { const r = await fetch(url + path, options); return [r.status, await r.json().catch(() => null), r.headers]; };

test('visitors get no internal error text, and our own report still sees it', async () => {
  assert.deepStrictEqual((await get('/api/fail')).slice(0, 2), [500, { error: OOPS }]);
  assert.strictEqual(seen.at(-1), 'relation x');
  assert.strictEqual((await get('/api/nice'))[1].error, 'We lost it');
  assert.strictEqual((await get('/api/admin/fail'))[1].error, 'relation x');
});

test('a request that is not JSON gets a plain answer', async () => {
  const r = await get('/api/echo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
  assert.deepStrictEqual(r.slice(0, 2), [400, { error: OOPS }]);
});

test('admin changes only work from our own pages', async () => {
  const post = async headers => (await get('/api/admin/fail', { method: 'POST', headers }))[0];
  assert.strictEqual(await post({ 'sec-fetch-site': 'cross-site' }), 403);
  assert.strictEqual(await post({ 'sec-fetch-site': 'same-site' }), 403);
  assert.strictEqual(await post({ origin: 'https://example.com' }), 403);
  assert.strictEqual(await post({ origin: 'null' }), 403);
  assert.strictEqual(await post({ 'sec-fetch-site': 'same-origin' }), 500);
  assert.strictEqual(await post({ origin: url }), 500);
  assert.strictEqual(await post({}), 500);
  assert.strictEqual((await get('/api/admin/fail', { headers: { 'sec-fetch-site': 'cross-site' } }))[0], 500); // only reads
});

test('every answer asks the browser for its protections', async () => {
  const h = (await get('/api/fail', { headers: { 'x-forwarded-proto': 'https' } }))[2];
  assert.strictEqual(h.get('x-content-type-options'), 'nosniff');
  assert.match(h.get('content-security-policy'), /frame-ancestors 'self'/);
  assert.match(h.get('strict-transport-security'), /max-age/);
  assert.strictEqual((await get('/api/fail'))[2].get('strict-transport-security'), null);
});

test('browsers keep recordings and pictures, and check pages and scripts again', () => {
  const kept = file => { let v = ''; keepFiles({ set: (_k, x) => v = x }, file); return v; };
  assert.match(kept('/app/public/audio/a.mp3'), /^public, max-age/);
  assert.match(kept('/app/public/video/a.mp4'), /^private, max-age/);
  assert.strictEqual(kept('/app/public/dad-files/dad.js'), '');
  assert.strictEqual(kept('/app/public/admin.html'), '');
});
