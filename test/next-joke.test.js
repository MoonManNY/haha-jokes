const test = require('node:test');
const assert = require('node:assert');
const { JokePool, favorites } = require('../next-joke');

const joke = (id, more = {}) => ({ id, external_id: `x_${id}`, category: 'Misc', is_nsfw: 0, is_hot: 0, quality: 8, humor: ['pun'], ...more });
const none = { seen: new Set() };

test('better jokes come up more often: quality 9 about e times as often as 8', () => {
  const pool = new JokePool([joke(1, { quality: 9 }), joke(2, { quality: 8 })]);
  let nine = 0;
  for (let i = 0; i < 40000; i++) if (pool.pick(none) === 1) nine++;
  assert.ok(Math.abs(nine / 40000 - Math.E / (Math.E + 1)) < 0.015, `${nine}`);
});

test('jokes nobody has checked come last, the hot ones first', () => {
  const pool = new JokePool([joke(1, { quality: null }), joke(2, { quality: null, is_hot: 1 }), joke(3, { quality: 1 })]);
  const seen = new Set(), order = [];
  for (let id; (id = pool.pick({ seen })) !== null; seen.add(id)) order.push(id);
  assert.deepStrictEqual(order, [3, 2, 1]);
});

test('only unseen jokes of the section, category and humor asked for', () => {
  const pool = new JokePool([joke(1, { is_nsfw: 1 }), joke(2, { category: 'Dad Jokes' }), joke(3, { humor: ['twist', 'irony'] }), joke(4, { humor: null })]);
  const all = asked => {
    const seen = new Set(asked.seen);
    for (let id; (id = pool.pick({ ...asked, seen })) !== null;) seen.add(id);
    return [...seen].sort();
  };
  assert.deepStrictEqual(all({}), [2, 3, 4]);
  assert.deepStrictEqual(all({ adult: true }), [1]);
  assert.deepStrictEqual(all({ categories: ['Dad Jokes'] }), [2]);
  assert.deepStrictEqual(all({ humor: ['irony'] }), [3]);
  assert.deepStrictEqual(all({ humor: [] }), []);
  assert.deepStrictEqual(all({ only: new Set(['x_1', 'x_4']) }), [4]);
  assert.strictEqual(pool.pick({ seen: new Set([2, 3, 4]) }), null);
});

test('favorites are the three categories liked most', () => {
  assert.deepStrictEqual(favorites(['a', 'b', 'b', 'c', 'd', 'd', 'd', 'c', 'c', 'c']), ['c', 'd', 'b']);
});
