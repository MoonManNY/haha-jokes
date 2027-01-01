const test = require('node:test');
const assert = require('node:assert');
const { reorder, tasteOf, chooseTip, draw, inGroup, compare, MIN_VOTERS, FEATURES } = require('../dad-learn');

const jokes = Array.from({ length: 100 }, (_, i) => ({ id: i + 1 }));
const place = (list, id) => list.findIndex(j => j.id === id);

test('votes move a joke, a few votes do not, and no joke gets lost', () => {
  const votes = new Map([[50, { n: 20, liked: 1 }], [10, { n: 20, liked: 0 }], [60, { n: MIN_VOTERS - 1, liked: 1 }], [70, { n: 40, liked: .6 }]]);
  const after = reorder(jokes, votes);
  assert.ok(place(after, 50) < 35 && place(after, 10) > 25);
  assert.ok(Math.abs(place(after, 60) - 59) <= 2);
  assert.deepStrictEqual(after.map(j => j.id).sort((a, b) => a - b), jokes.map(j => j.id));
  assert.strictEqual(reorder(jokes, new Map()), jokes);
});

test('a visitor gets more of what they like, within limits, and only after enough ratings', () => {
  const rate = (subject, ...values) => values.map(value => ({ subject, value }));
  const t = tasteOf([...rate('animals', 1, 1, 1, 1, 1, 1), ...rate('food', 0, 0, 0, 0, 0, 0), ...rate('work', 1, 1)]);
  assert.ok(t.animals > 1.5 && t.animals <= 2 && t.food >= .5 && t.food < .7 && !t.work);
  assert.deepStrictEqual(tasteOf(rate('animals', 1, 1, 1, 1)), {}); // laughs at everything: nothing to choose
  assert.deepStrictEqual(tasteOf([]), {});
});

test('a suggestion is new to them, not refused, and not repeated too soon', () => {
  const nobody = { used: new Set(), shown: new Map(), no: 0 }, tips = FEATURES.filter(f => f.tip).map(f => f.id);
  assert.ok(tips.includes(chooseTip(nobody, new Map()).id));
  const left = tips.at(-1), mine = { used: new Set(tips.slice(3)), shown: new Map([[tips[0], { n: 1, days: 1 }], [tips[1], { n: 3, days: 30 }], [tips[2], { n: 1, days: 30, refused: true }]]), no: 1 };
  assert.strictEqual(chooseTip(mine, new Map()), null);
  mine.used.delete(left);
  assert.strictEqual(chooseTip(mine, new Map()).id, left);
  assert.strictEqual(chooseTip({ ...mine, no: 3 }, new Map()), null);
});

test('what people take up is suggested more, and the others still get a chance', () => {
  const all = new Map(FEATURES.map(f => [f.id, { shown: 60, took: f.id === 'game' ? 20 : 6 }])), n = {};
  for (let i = 0; i < 2000; i++) { const t = chooseTip({ used: new Set(), shown: new Map(), no: 0 }, all); n[t.id] = (n[t.id] || 0) + 1; }
  assert.ok(n.game > 1500 && Object.keys(n).length > 2, JSON.stringify(n));
  const many = Array.from({ length: 300 }, () => draw(3001, 7001)); // stays quick and right with many people
  assert.ok(Math.abs(many.reduce((a, b) => a + b) / 300 - .3) < .02);
});

test('one in five gets no suggestions, and always the same ones', () => {
  const ids = Array.from({ length: 5000 }, () => crypto.randomUUID()), none = ids.filter(i => inGroup(i) === 'none').length / 5000;
  assert.ok(none > .17 && none < .23, String(none));
  assert.strictEqual(inGroup(ids[0]), inGroup(ids[0]));
});

test('the report only calls something better with enough people', () => {
  assert.strictEqual(compare(10, 10, 0, 500), 'early');
  assert.strictEqual(compare(30, 60, 50, 400), 'more');
  assert.strictEqual(compare(8, 60, 50, 400), 'same');
  assert.strictEqual(compare(2, 100, 120, 400), 'fewer');
});

test('Dad tells more of a subject somebody likes, and still some of the others', () => {
  const store = {}, window = {};
  new Function('window', 'localStorage', 'document', require('fs').readFileSync(require('path').join(__dirname, '../public/dad-files/heard.js'), 'utf8'))(window, { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }, {});
  const list = Array.from({ length: 300 }, (_, i) => ({ id: i + 1, about: ['animals', 'food', undefined][i % 3] }));
  const count = taste => { window.dadHeard.start([], false, taste); const n = { animals: 0, food: 0, undefined: 0 }; for (let i = 0; i < 6000; i++) n[window.dadHeard.mix(list).about]++; return n; };
  const even = count({}), mine = count({ animals: 2, food: .5 });
  assert.ok(Math.abs(even.animals - 2000) < 250, JSON.stringify(even));
  assert.ok(mine.animals > 3000 && mine.food > 300 && mine.food < 1200, JSON.stringify(mine));
});
