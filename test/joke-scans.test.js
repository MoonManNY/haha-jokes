const test = require('node:test');
const assert = require('node:assert');
const scans = require('../joke-scans.json');
const { cleanJoke } = require('../cleanup');

test('each scan is complete and listed once', () => {
  assert.strictEqual(new Set(scans.map(s => s.id)).size, scans.length);
  for (const s of scans) {
    assert.match(s.id, /^[a-z]+(_[xs])?_\w+$/);
    assert.match(s.was, /^[0-9a-f]{32}$/, s.id);
    assert.ok(['keep', 'review', 'hide'].includes(s.advice), s.id);
    assert.strictEqual(typeof s.adult, 'boolean', s.id);
    assert.strictEqual(Object.keys(s.ratings).length, 6, s.id);
    for (const r of Object.values(s.ratings)) assert.ok(r >= 1 && r <= 10, s.id);
    if (s.advice !== 'keep') assert.ok(s.why, s.id);
  }
});

test('a repair has both parts, and "Fix all" has nothing left to change in it', () => {
  for (const { id, story, punchline } of scans.filter(s => s.story || s.punchline)) {
    assert.ok(story && punchline, id);
    const c = cleanJoke({ title: '', story, punchline });
    assert.deepStrictEqual([c.story, c.punchline], [story, punchline], id);
  }
});
