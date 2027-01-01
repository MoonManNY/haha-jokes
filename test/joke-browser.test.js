const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { numberIn, findJokes, saveList, changeMany, MOST } = require('../joke-browser');

test('a joke number is understood the way people type it', () => {
  for (const q of ['440', '#440', ' 440 ', 'joke 440', 'Joke #440']) assert.strictEqual(numberIn(q), 440, q);
  for (const q of ['', '0', '4 40', '44 dwarfs', 'lighthouse', '12345678901']) assert.strictEqual(numberIn(q), null, q);
});

test('many jokes at once are checked before anything changes', async () => {
  for (const ids of [undefined, [], ['x'], [-1, 0], Array.from({ length: MOST + 1 }, (_, i) => i + 1)]) assert.match((await changeMany(ids, 'off')).error, /Tick 1 to/);
  assert.match((await saveList('  ', 'where=site')).error, /needs a name/);
  assert.deepStrictEqual(await findJokes('  '), []);
});

test('every link into the Jokes section uses filters that exist', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
  const page = read('admin-jokes.js'), known = [...page.matchAll(/^    (\w+): \['/gm)].map(m => m[1]).concat('vis', 'who', 'hum', 'src', 'form', 'media', 'len', 'rate', 'cat', 'where', 'q', 'sort', 'group', 'name');
  const links = [...(page + read('admin-dashboard.js')).matchAll(/jokes\/((?:\w+=\w+&?)+)/g)].map(m => m[1]);
  assert.ok(links.length >= 4);
  for (const l of links) for (const [k, v] of new URLSearchParams(l)) { assert.ok(known.includes(k), k); if (k === 'where') assert.match(page, new RegExp(`\\b${v}: \\[`), v); }
});
