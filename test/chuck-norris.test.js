const test = require('node:test');
const assert = require('node:assert');
const jokes = require('../chuck-norris');

test('100 different Chuck Norris jokes, each with a setup and a punchline', () => {
  assert.strictEqual(jokes.length, 100);
  assert.strictEqual(new Set(jokes.map(j => j.hash)).size, 100);
  for (const j of jokes) {
    assert.match(j.hash, /^[0-9a-f]{64}$/);
    assert.ok(j.story.length > 10 && j.punchline.length > 5, j.story);
    assert.match(j.story, /[.!?…"]$/);
    assert.match(j.punchline, /[.!?"]$/);
  }
});
