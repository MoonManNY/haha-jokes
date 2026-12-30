const test = require('node:test');
const assert = require('node:assert');
const dadJokes = require('../dad-jokes.json');
const pickedJokes = require('../picked-jokes.json');
const jokes = [...dadJokes, ...pickedJokes];
const scans = require('../joke-scans.json');
const { cleanJoke } = require('../cleanup');
const { checkAdult } = require('../adult');

const SOURCES = { dadjoke: 'icanhazdadjoke.com', wocka: 'wocka.com', stupid: 'stupidstuff.org', classic: 'classic' };

test('each picked joke is complete, clean and listed once', () => {
  assert.strictEqual(new Set([...jokes, ...scans].map(j => j.id)).size, jokes.length + scans.length);
  for (const j of jokes) {
    assert.strictEqual(j.source, SOURCES[j.id.split('_')[0]], j.id);
    assert.ok(j.title && j.idea && j.categories.length, j.id);
    assert.deepStrictEqual([j.advice, j.adult], ['keep', false], j.id);
    assert.ok(Object.values(j.ratings).length === 6 && Object.values(j.ratings).every(r => r >= 1 && r <= 10), j.id);
    const { adult, held } = checkAdult(j);
    assert.ok(!adult && !held, j.id);
  }
});

test('"Fix all" has nothing to change in a picked joke', () => {
  for (const { id, title, story, punchline } of jokes) {
    const c = cleanJoke({ title, story, punchline });
    assert.deepStrictEqual([c.title, c.story, c.punchline], [title, story, punchline], id);
  }
});

test('the picked jokes open the pages that had too few', () => {
  const { openTopics } = require('../topics');
  const checked = pickedJokes.map(({ story, punchline, category, id, ratings, ...scan }) =>
    ({ id, category, story, punchline, scan: { ...scan, edge: ratings.edge } }));
  const open = openTopics(checked).map(t => t.slug);
  for (const slug of ['knock-knock-jokes', 'yo-mama-jokes', 'redneck-jokes', 'christmas-jokes', 'halloween-jokes'])
    assert.ok(open.includes(slug), slug);
});
