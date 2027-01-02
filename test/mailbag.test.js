const test = require('node:test');
const assert = require('node:assert');
const { mayGo, nearlyFull, isFull, FOR_WAITING } = require('../mailbag');
const { LEFT_OUT } = require('../backup');

test('login links have emails kept for them', () => {
  const others = 100 - FOR_WAITING;
  assert.ok(mayGo('other', { all: others - 1, others: others - 1 }, 100));
  assert.ok(!mayGo('other', { all: others, others }, 100), 'the daily joke and the like stop here');
  for (const kind of ['login', 'welcome']) {
    assert.ok(mayGo(kind, { all: others, others }, 100));
    assert.ok(mayGo(kind, { all: 99, others: 10 }, 100), 'logins may use what the others leave');
    assert.ok(!mayGo(kind, { all: 100, others: 10 }, 100));
  }
  assert.ok(!mayGo('other', { all: 100, others: 0 }, 100));
});

test('John hears about it before the emails run out', () => {
  assert.ok(!nearlyFull(69, 100) && nearlyFull(70, 100) && !nearlyFull(100, 50000));
  assert.ok(isFull({ code: 'daily_quota_exceeded' }) && !isFull(new Error('no')) && !isFull());
  assert.ok(LEFT_OUT.includes('emails_sent'), 'not in the backups');
});
