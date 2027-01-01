const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { sign, isRun, runOnly, readKey } = require('../run-access');

const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
const key = readKey(publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
const body = { answers: [{ id: 5, answer: 'Fine 😂' }] };
const request = (header, change) => ({ method: 'POST', originalUrl: '/api/run/answers', body, headers: { 'x-haha-run': header }, ...change });
const signed = time => sign(privateKey, 'POST', '/api/run/answers', body, time);

test('a request signed by the run gets in, and a read without a body too', () => {
  assert.ok(isRun(request(signed()), key));
  assert.ok(isRun({ method: 'GET', originalUrl: '/x?a=1', body: {}, headers: { 'x-haha-run': sign(privateKey, 'GET', '/x?a=1') } }, key));
});

test('anything else stays out', () => {
  for (const header of [undefined, '', 'x', signed().slice(0, -1), signed(Date.now() - 6 * 60 * 1000), signed(Date.now() + 6 * 60 * 1000),
    signed().replace(/^\d+/, t => String(Number(t) + 1))]) assert.strictEqual(isRun(request(header), key), false, String(header));
  assert.strictEqual(isRun(request(signed(), { originalUrl: '/api/admin' }), key), false);
  assert.strictEqual(isRun(request(signed(), { method: 'GET' }), key), false);
  assert.strictEqual(isRun(request(signed(), { body: { answers: [] } }), key), false);
  assert.strictEqual(isRun(request(signed())), false); // another key than the site's own
});

test('the site refuses without a signature', () => {
  let status, next = false;
  const res = { set: () => res, status: s => { status = s; return res; }, json: () => res };
  runOnly(request(undefined), res, () => { next = true; });
  assert.deepStrictEqual([status, next], [403, false]);
});
