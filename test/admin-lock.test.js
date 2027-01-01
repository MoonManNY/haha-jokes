const test = require('node:test');
const assert = require('node:assert');
const { makeLock, addressOf, waitText } = require('../admin-lock');

const MINUTE = 60 * 1000;
const guess = (lock, address, n, now) => { for (let i = 0; i < n; i++) lock.wrong(address, `guess ${now} ${i}`, now); };

test('five wrong passwords close the admin page for 15 minutes, and longer each time', () => {
  const lock = makeLock();
  let now = 1e12;
  guess(lock, 'a', 4, now);
  assert.strictEqual(lock.wait('a', now), 0);
  lock.wrong('a', 'the fifth', now);
  for (const minutes of [15, 60, 240, 1440, 1440]) {
    assert.strictEqual(lock.wait('a', now), minutes * MINUTE);
    assert.strictEqual(lock.wait('b', now), 0);
    now += minutes * MINUTE;
    assert.strictEqual(lock.wait('a', now), 0);
    guess(lock, 'a', 5, now);
  }
});

test('the same wrong password counts once, and the right one starts over', () => {
  const lock = makeLock(), now = 1e12;
  for (let i = 0; i < 50; i++) lock.wrong('a', 'old password', now);
  assert.strictEqual(lock.wait('a', now), 0);
  guess(lock, 'a', 3, now);
  lock.right('a');
  guess(lock, 'a', 4, now);
  assert.strictEqual(lock.wait('a', now), 0);
});

test('a day without mistakes is forgiven', () => {
  const lock = makeLock(), now = 1e12, later = now + 25 * 60 * MINUTE;
  guess(lock, 'a', 4, now);
  guess(lock, 'a', 4, later);
  assert.strictEqual(lock.wait('a', later), 0);
});

test('notices guessing from many addresses, for an hour', () => {
  const lock = makeLock(), now = 1e12;
  for (let i = 0; i < 99; i++) lock.wrong(`address ${i}`, 'x', now);
  assert.ok(!lock.busy(now));
  lock.wrong('one more', 'x', now);
  assert.ok(lock.busy(now) && !lock.busy(now + 61 * MINUTE));
});

test('knows one IPv6 connection by the start of its address', () => {
  assert.strictEqual(addressOf('::ffff:1.2.3.4'), '1.2.3.4');
  assert.strictEqual(addressOf('1.2.3.4'), '1.2.3.4');
  assert.strictEqual(addressOf('2600:1700:0ab:cd::1'), addressOf('2600:1700:ab:cd:9:8:7:6'));
  assert.notStrictEqual(addressOf('2600:1700:ab:cd::1'), addressOf('2600:1700:ab:ce::1'));
  assert.strictEqual(addressOf('::1'), '0:0:0:0');
});

test('the wait reads well', () => {
  assert.deepStrictEqual([30e3, 15 * MINUTE, 60 * MINUTE, 240 * MINUTE].map(waitText), ['a minute', '15 minutes', '60 minutes', '4 hours']);
});
