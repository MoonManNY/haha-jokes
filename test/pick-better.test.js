const test = require('node:test');
const assert = require('node:assert');
const { pickBetter } = require('../quality');

const joke = (id, more = {}) => ({ id, title: 'T', story: 'A man walks into a bar.', punchline: 'Ouch.', yes: 0, no: 0, quality: null, ...more });
const kept = (a, b) => {
  const one = pickBetter(joke(1, a), joke(2, b)), other = pickBetter(joke(2, b), joke(1, a));
  assert.deepStrictEqual([one.keep.id, one.why], [other.keep.id, other.why]); // the order doesn't matter
  return one.keep.id;
};

test('keeps the better of two copies', () => {
  assert.strictEqual(kept({}, {}), 1);
  assert.strictEqual(kept({}, { story: 'A tall man walks into a bar.' }), 2);
  assert.strictEqual(kept({ story: 'A very tall man walks into abar and' }, { yes: 1 }), 2);
  assert.strictEqual(kept({ yes: 5 }, { quality: 7.5 }), 2);
  assert.strictEqual(kept({ quality: 7.4 }, { quality: 7.5 }), 2);
  assert.strictEqual(kept({ quality: 9 }, { yes: 9, no: 1 }), 2);
  assert.strictEqual(kept({ quality: 9 }, { visible: 'shown' }), 2);
  assert.strictEqual(kept({ quality: 9, is_held: 1 }, {}), 2);
});
