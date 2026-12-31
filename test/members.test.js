const test = require('node:test');
const assert = require('node:assert');
const { verdict, firstHalf, hint } = require('../members');
const { checkNickname } = require('../leaderboard');
const fs = require('node:fs');
const path = require('node:path');

const half = (people, back, gone = 0) => ({ settled: people, gone, week_over: people, back });

test('says that the invitation helps or hurts only when that is hardly luck', () => {
  assert.strictEqual(verdict(half(50, 20), half(50, 5)).state, 'early');
  assert.strictEqual(verdict(half(1200, 300), half(1200, 240)).state, 'helps');
  assert.strictEqual(verdict(half(1200, 240), half(1200, 300)).state, 'hurts');
  assert.strictEqual(verdict(half(1200, 250), half(1200, 245)).state, 'same');
  assert.strictEqual(verdict(half(1200, 0), half(1200, 0)).state, 'same');
});

test('warns early when people leave at the invitation', () => {
  assert.strictEqual(verdict(half(200, 0, 50), half(200, 0, 20)).state, 'hurts');
  assert.strictEqual(verdict(half(200, 0, 30), half(200, 0, 20)).state, 'early');
  assert.strictEqual(verdict(half(150, 0, 80), half(150, 0, 10)).state, 'early');
});

test('splits visitors in two halves, and always the same way', () => {
  const ids = Array.from({ length: 4000 }, (_, i) => `visitor-${i}`);
  const n = ids.filter(firstHalf).length;
  assert.ok(n > 1850 && n < 2150, String(n));
  assert.strictEqual(firstHalf('abc'), firstHalf('abc'));
});

test('a hint for the vote is the start of the story', () => {
  assert.strictEqual(hint('A man walks\n\ninto a bar.'), 'A man walks into a bar.');
  const long = hint('word '.repeat(60));
  assert.ok(long.length <= 91 && long.endsWith('word…'));
});

test('every made-up nickname on the welcome screen is allowed', () => {
  const page = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const list = name => eval(new RegExp(`const ${name} = (\\[.*?\\]);`).exec(page)[1]);
  const names = list('NAME_START').flatMap(a => list('NAME_END').map(b => `${a} ${b}`)).filter(n => n.length <= 20);
  assert.ok(names.length > 80);
  for (const n of names) assert.strictEqual(checkNickname(n).name, n);
});
