const test = require('node:test');
const assert = require('node:assert');
const notes = require('../joke-notes.json');
const { withSafeTitle } = require('../titles');

test('each note has an explainer, and a new title says which title it replaces', () => {
  assert.strictEqual(new Set(notes.map(n => n.id)).size, notes.length);
  for (const n of notes) {
    assert.match(n.id, /^[a-z]+(_[xs])?_\w+$/);
    assert.ok(n.explain.length >= 20 && n.explain.length <= 600, n.id);
    assert.strictEqual(!!n.title, !!n.from, n.id);
    if (n.title) assert.notStrictEqual(n.title, n.from, n.id);
    if (!n.ages) continue;
    assert.ok(n.ages.length === 5 && n.ages.every(a => a === null || (Number.isInteger(a) && a >= 1 && a <= 10)), n.id);
    assert.ok([1, 2, 3].includes(n.laugh), n.id);
    assert.strictEqual(typeof n.email, 'boolean', n.id);
  }
});

test('every kept Chuck Norris joke has a note', () => {
  const ids = new Set(notes.map(n => n.id));
  for (const j of require('../chuck-norris')) assert.ok(ids.has(`chucknorris_${j.hash}`), j.story);
});

test('visitors get the safe title under its usual name', () => {
  assert.deepStrictEqual(withSafeTitle({ id: 1, title: 'The Answer', safe_title: 'At the Bar', story: 'A man walks in.', punchline: 'Ouch.' }),
    { id: 1, title: 'At the Bar', story: 'A man walks in.', punchline: 'Ouch.' });
  assert.ok(!('safe_title' in withSafeTitle({ title: 'A Dog', safe_title: null, story: 'x', punchline: 'y' })));
});
