const test = require('node:test');
const assert = require('node:assert');
const { findSimilarPairs } = require('../similar');

test('finds nearly identical jokes and nothing else', async () => {
  const pairs = await findSimilarPairs([
    { id: 7, text: 'Why did the chicken cross the road? To get to the other side!' },
    { id: 3, text: 'why did the chicken cross the road?  To get to the other side' },
    { id: 5, text: 'I told my wife she was drawing her eyebrows too high. She looked surprised.' },
    { id: 9, text: '...' }
  ]);
  assert.deepStrictEqual(pairs, [{ a: 3, b: 7, similarity: 1 }]);
});
