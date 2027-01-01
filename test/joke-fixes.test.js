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
    assert.ok([undefined, 'fine', 'repair', 'remove'].includes(f.verdict), String(f.id));
    if (f.story) {
      const { story, punchline } = cleanJoke({ title: 'x', story: f.story, punchline: f.punchline });
      assert.deepStrictEqual({ story, punchline }, { story: f.story, punchline: f.punchline }); // "Fix all" has nothing to change
    }
  }
});

test('answers sent to the site are checked before they are used', () => {
  const { checked } = require('../answers');
  const good = { id: 5, asked: '2027-01-01T08:43:00.000Z', was: 'a'.repeat(32), answer: ' It is fine. ', verdict: 'fine' };
  assert.deepStrictEqual(checked(good), { ...good, answer: 'It is fine.', story: undefined, punchline: undefined });
  assert.strictEqual(checked({ ...good, verdict: 'delete' }).verdict, undefined);
  assert.strictEqual(checked({ ...good, story: 'Only a story' }).story, undefined);
  assert.strictEqual(checked({ ...good, answer: 'x'.repeat(9999) }).answer.length, 3000);
  for (const bad of [null, 'x', {}, { ...good, id: '5' }, { ...good, asked: 'soon' }, { ...good, was: "'" }, { ...good, answer: { a: 1 } }]) assert.strictEqual(checked(bad), null);
});
