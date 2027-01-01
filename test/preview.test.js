const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

// What an admin does on /admin/visit must not reach the real numbers
test('the preview keeps everything to itself', async () => {
  const sent = [], real = { getItem: () => 'my-real-session' };
  const window = { localStorage: real, sessionStorage: real, fetch: async (url, o) => { sent.push([url, o]); return new Response('{}'); } };
  const context = vm.createContext({ window, navigator: {}, location: { href: 'https://test.haha.com/admin/visit/haha?joke=5' }, document: { addEventListener() {} }, Response, URL, Math, Map, Object, String, JSON, Promise });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'quiet.js'), 'utf8'), context);
  assert.strictEqual(window.LOOK.preview, true);
  assert.match(window.localStorage.getItem('haha_sid'), /^preview-/);
  for (const url of ['/api/jokes/5/rate', '/api/jokes/5/listen']) assert.deepStrictEqual(await (await window.fetch(url, { method: 'POST' })).json(), { ok: true });
  assert.strictEqual((await window.fetch('/api/login', { method: 'POST' })).status, 403);
  assert.strictEqual(sent.length, 0);
  await window.fetch('/api/me', { headers: { 'X-Session-ID': 'x' } });
  assert.strictEqual(sent[0][1].credentials, 'omit');
});

test('the preview script comes before everything else on both pages', () => {
  for (const f of ['public/index.html', 'dad.js']) assert.strictEqual(fs.readFileSync(path.join(__dirname, '..', f), 'utf8').split('<head>').length, 2, f);
});
