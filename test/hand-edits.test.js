const test = require('node:test');
const assert = require('node:assert');
const edits = require('../hand-edits');
const { cleanJoke } = require('../cleanup');

test('each joke is listed once and is either hidden or translated', () => {
  assert.strictEqual(new Set(edits.map(e => e.id)).size, edits.length);
  for (const e of edits) {
    assert.match(e.id, /^(wocka|stupid)_\d+$/);
    if (e.hide) assert.deepStrictEqual(Object.keys(e), ['id', 'hide']);
    else assert.ok(e.title && e.story && e.punchline, e.id);
  }
});

test('"Fix all" has nothing to change in the translations', () => {
  for (const { title, story, punchline } of edits.filter(e => !e.hide)) {
    assert.deepStrictEqual(cleanJoke({ title, story, punchline }), { title, story, punchline });
  }
});
