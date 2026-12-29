const test = require('node:test');
const assert = require('node:assert');
const { findSimilarPairs, KnownJokes } = require('../similar');

test('finds nearly identical jokes and nothing else', async () => {
  const pairs = await findSimilarPairs([
    { id: 7, text: 'Why did the chicken cross the road? To get to the other side!' },
    { id: 3, text: 'why did the chicken cross the road?  To get to the other side' },
    { id: 5, text: 'I told my wife she was drawing her eyebrows too high. She looked surprised.' },
    { id: 9, text: '...' }
  ]);
  assert.deepStrictEqual(pairs, [{ a: 3, b: 7, similarity: 1 }]);
});

test('recognizes a joke it has seen in other words', () => {
  const known = new KnownJokes();
  known.add(1, 'What do you call a fish with no eyes? A fsh.');
  known.add(2, 'A Illinois man left the snowy streets of Chicago for a vacation in Florida. His wife was on a business trip and planned to meet him there the next day.');
  const like = text => known.closest(text, 0.5);
  const copy = like('An Illinois man left the snow-filled streets of Chicago for a vacation in Florida, his wife was on a business trip and was planning to meet him there the next day.');
  assert.strictEqual(copy.id, 2);
  assert.ok(copy.similarity >= 0.7);
  assert.strictEqual(like('Why did the scarecrow win an award? He was outstanding in his field.'), null);
  assert.strictEqual(like('what do you call a FISH with no eyes?  a fsh').similarity, 1);
});

test('gives the same score as the duplicates list', async () => {
  const a = 'Why did the chicken cross the road? To get to the other side!', b = 'Why did the chicken cross the playground? To get to the other slide!';
  const [pair] = await findSimilarPairs([{ id: 1, text: a }, { id: 2, text: b }], 0.5);
  const known = new KnownJokes();
  known.add(1, a);
  assert.strictEqual(known.closest(b, 0.5).similarity, pair.similarity);
});
