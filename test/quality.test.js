const test = require('node:test');
const assert = require('node:assert');
const { lowQuality } = require('../quality');
const j = (id, quality, more) => ({ id, external_id: `t_${id}`, quality, visible: null, same: null, yes: 0, no: 0, ...more });

test('jokes under the bar are hidden, and unread ones stay', () => {
  assert.deepStrictEqual(lowQuality([j(1, 7.24), j(2, 7.25), j(3, null)], 7.25), [1]);
});

test('visitors can rescue or sink a joke once enough of them have voted', () => {
  assert.deepStrictEqual(lowQuality([
    j(1, 4, { yes: 8, no: 2 }), j(2, 4, { yes: 7, no: 0 }), j(3, 9, { yes: 2, no: 8 }),
    j(4, 9, { yes: 2, no: 5 }), j(5, null, { yes: 1, no: 11 })
  ], 7), [2, 3, 5]);
});

test('only the best telling of a joke stays', () => {
  assert.deepStrictEqual(lowQuality([
    j(1, 8), j(2, 9, { same: ['t_1'] }), j(3, 8.5, { same: ['t_2'] }), j(4, 8, { same: ['t_99'] })
  ], 7), [1, 3]);
});

test('a joke put back by hand always stays', () => {
  assert.deepStrictEqual(lowQuality([j(1, 3, { visible: 'shown' }), j(2, 9, { same: ['t_1'] })], 7), [2]);
});

test('a hidden telling does not come back when a better one is taken off as a copy', () => {
  const same = { same: ['t_1'] };
  // 2 was the best, then the duplicates list kept 4 instead; 1 and 3 were hidden behind 2
  const jokes = [j(1, 8), j(2, 9, { ...same, gone: true }), j(3, 8.5, same), j(4, 7.5)];
  assert.deepStrictEqual(lowQuality(jokes, 7, [{ a: 2, b: 4, kept: 4 }]), [1, 3]);
});

test('a hidden telling does not replace a joke that was taken off', () => {
  assert.deepStrictEqual(lowQuality([j(1, 8), j(2, 9, { same: ['t_1'], gone: true }), j(3, 9.5, { same: ['t_1'] })], 7), [1]);
  assert.deepStrictEqual(lowQuality([j(1, 8), j(2, 9, { same: ['t_1'], gone: true })], 7), [1]);
  assert.deepStrictEqual(lowQuality([j(1, 8, { visible: 'shown' }), j(2, 9, { same: ['t_1'], gone: true })], 7), []);
});

test('a picked dad joke stays on the site under the bar, unless visitors dislike it', () => {
  const pick = { external_id: require('../dad-list').picks[0] };
  assert.deepStrictEqual(lowQuality([j(1, 5, pick)], 7.25), []);
  assert.deepStrictEqual(lowQuality([j(1, 5, { ...pick, yes: 1, no: 11 })], 7.25), [1]);
});
