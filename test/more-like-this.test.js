const test = require('node:test');
const assert = require('node:assert');
const { HUMOR, humorNotes, JokeFinder } = require('../more-like-this');
const scans = require('../joke-scans.json');

const joke = (id, scan, more = {}) => ({ id, external_id: `x_${id}`, category: 'Misc', ...more,
  scan: { topics: [], categories: ['Misc'], humor: ['twist'], format: 'dialogue', tone: 'clean', age: 'all', ...scan } });
const others = Array.from({ length: 40 }, (_, i) => joke(100 + i, { topics: [`subject ${i}`], humor: ['pun'], format: 'list' }));
const ids = (jokes, picked = jokes[0]) => new JokeFinder([...jokes, ...others]).alike(picked).map(j => j.id);

test('the same subject and humor come first, whether it says dog or dogs', () => {
  assert.deepStrictEqual(ids([
    joke(1, { topics: ['dog'], humor: ['pun'] }),
    joke(2, { topics: ['cat'], humor: ['pun'] }),
    joke(3, { topics: ['Dogs'], humor: ['pun'] })
  ]).slice(0, 2), [3, 2]);
});

test('another telling of the same joke is not a joke like it', () => {
  const found = ids([joke(1, { topics: ['dog'], same: ['x_2'] }), joke(2, { topics: ['dog'] }),
    joke(3, { topics: ['dog'], same: ['x_1'] }), joke(4, { topics: ['dog'] })]);
  assert.strictEqual(found[0], 4);
  assert.ok(!found.includes(1) && !found.includes(2) && !found.includes(3));
});

test('a joke nobody has read yet is matched by its words', () => {
  const unread = { id: 9, external_id: 'x_9', category: 'Misc', scan: null, title: 'Untitled', story: 'Two parrots sit in a bar.', punchline: 'Cheers.' };
  assert.strictEqual(ids([joke(1, { topics: ['cat'] }), joke(2, { topics: ['parrot'] }), joke(3, { topics: ['parrots'] })], unread)[0], 2);
});

test('every type of humor has notes that the scans use, and an unknown one has none', () => {
  const used = new Set(scans.flatMap(s => s.humor || []));
  for (const h of HUMOR) assert.ok(h.notes.length && h.notes.every(n => used.has(n)), h.id);
  assert.strictEqual(humorNotes('nonsense'), null);
});
