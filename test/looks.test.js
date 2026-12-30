const test = require('node:test');
const assert = require('node:assert');
const { cameFrom, isLook } = require('../looks');

test('names the place a visitor came from', () => {
  assert.strictEqual(cameFrom('Instagram', '', 'haha.com'), 'instagram');
  assert.strictEqual(cameFrom('<b>x</b>', '', 'haha.com'), 'bxb');
  assert.strictEqual(cameFrom(null, 'https://www.google.com/search?q=jokes', 'haha.com'), 'google.com');
  assert.strictEqual(cameFrom(null, 'https://l.instagram.com/', 'haha.com'), 'instagram.com');
  assert.strictEqual(cameFrom(null, 'https://haha.com/share/5', 'haha.com'), 'A joke somebody shared');
  assert.strictEqual(cameFrom(null, 'https://haha.com/', 'haha.com'), null);
  assert.strictEqual(cameFrom(null, '', 'haha.com'), null);
  assert.strictEqual(cameFrom(null, 'javascript:alert(1)', 'haha.com'), null);
});

test('only finished looks can be shown', () => {
  assert.ok(isLook('today'));
  for (const id of ['nope', 'constructor', undefined]) assert.ok(!isLook(id));
});
