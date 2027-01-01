const test = require('node:test');
const assert = require('node:assert');
const details = require('../joke-details.json');
const { recommend } = require('../recommend');

test('the second reading has one complete entry for each joke', () => {
  const ids = new Set(details.map(d => d.id));
  assert.strictEqual(ids.size, details.length);
  for (const d of details) {
    assert.match(d.id, /^[a-z]+(_[xs])?_\w+$/);
    for (const k of ['score', 'lands', 'relate']) assert.ok(d[k] >= 1 && d[k] <= 10, `${d.id} ${k}`);
    assert.ok([1, 2, 3].includes(d.known), d.id);
    assert.strictEqual(!!d.pun, !!d.word, d.id);
    assert.ok(!(d.weak && d.same), `${d.id} is asked about twice`);
    for (const other of d.same || []) assert.ok(ids.has(other) && other !== d.id, d.id);
  }
});

test('of two copies, the one with a recording or video stays', () => {
  const joke = { story: 'A man walks into a bar.', punchline: 'Ouch.', yes: 0, no: 0 };
  const r = recommend({ ...joke, id: 1, quality: 9 }, { ...joke, id: 2, quality: 7, media: true }, 'duplicate');
  assert.strictEqual(r.keep.id, 2);
  assert.match(r.why[0], /recording/);
});
