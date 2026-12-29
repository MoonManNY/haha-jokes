const test = require('node:test');
const assert = require('node:assert');
const jokes = require('../dad-jokes.json');
const scans = require('../joke-scans.json');
const { cleanJoke } = require('../cleanup');
const { checkAdult } = require('../adult');

test('each dad joke is complete, clean and listed once', () => {
  assert.strictEqual(new Set([...jokes, ...scans].map(j => j.id)).size, jokes.length + scans.length);
  for (const j of jokes) {
    assert.match(j.id, /^dadjoke_\w+$/);
    assert.strictEqual(j.source, 'icanhazdadjoke.com', j.id);
    assert.ok(j.title && j.idea && j.categories.length, j.id);
    assert.deepStrictEqual([j.advice, j.adult], ['keep', false], j.id);
    assert.ok(Object.values(j.ratings).length === 6 && Object.values(j.ratings).every(r => r >= 1 && r <= 10), j.id);
    const { adult, held } = checkAdult(j);
    assert.ok(!adult && !held, j.id);
  }
});

test('"Fix all" has nothing to change in a dad joke', () => {
  for (const { id, title, story, punchline } of jokes) {
    const c = cleanJoke({ title, story, punchline });
    assert.deepStrictEqual([c.title, c.story, c.punchline], [title, story, punchline], id);
  }
});
