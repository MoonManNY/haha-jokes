const test = require('node:test');
const assert = require('node:assert');
const fixes = require('../joke-fixes.json');
const { cleanJoke } = require('../cleanup');

test('each answer belongs to one note, and says something or has a whole new text', () => {
  assert.strictEqual(new Set(fixes.map(f => `${f.id} ${f.asked}`)).size, fixes.length);
  for (const f of fixes) {
    assert.ok(Number.isInteger(f.id) && !isNaN(Date.parse(f.asked)), String(f.id));
    assert.match(f.was, /^[0-9a-f]{32}$/);
    assert.strictEqual(!!f.story, !!f.punchline, String(f.id));
    assert.ok(f.story || f.answer, String(f.id));
    if (f.story) {
      const { story, punchline } = cleanJoke({ title: 'x', story: f.story, punchline: f.punchline });
      assert.deepStrictEqual({ story, punchline }, { story: f.story, punchline: f.punchline }); // "Fix all" has nothing to change
    }
  }
});
