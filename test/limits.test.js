const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { makeReading, makeVotes, isSearchEngine, HEAVY } = require('../limits');
const { guess, DAYS } = require('../heavy-readers');
const { LEFT_OUT } = require('../backup');

const now = 1e12, MINUTE = 60 * 1000;

test('counts different jokes for each address, until midnight in New York', () => {
  const reading = makeReading(3), noon = Date.parse('2027-01-01T12:00:00-05:00');
  assert.ok(!reading.full('a', noon));
  reading.note('a', [1, 2, 2, 1, undefined], { now: noon });
  assert.ok(!reading.full('a', noon));
  reading.note('a', [3], { now: noon });
  assert.ok(reading.full('a', noon) && !reading.full('b', noon));
  assert.ok(!reading.full('a', noon, 2) && reading.full('a', noon, 4), 'a joke read before stays open');
  assert.ok(reading.full('a', Date.parse('2027-01-01T23:59:00-05:00')));
  assert.ok(!reading.full('a', Date.parse('2027-01-02T00:01:00-05:00')));
});

test('remembers who read a lot today, and nobody else', () => {
  const reading = makeReading(), ids = (n, from = 0) => Array.from({ length: n }, (_, i) => from + i);
  reading.note('small', ids(HEAVY - 1), { visitor: 'x', now });
  for (const visitor of ['one', 'two']) reading.note('school', ids(HEAVY), { visitor, ip: '1.2.3.4', now });
  reading.refuse('school', now);
  const [only, ...others] = reading.heavy(now);
  assert.deepStrictEqual([others.length, only.address, only.ip, only.jokes, only.visitors, only.refused], [0, 'school', '1.2.3.4', HEAVY, 2, 1]);
  assert.strictEqual(reading.heavy(now + 48 * 60 * MINUTE).length, 0);
});

test('guesses what an address is', () => {
  for (const [name, visitors, says] of [['proxy.cs.stanford.edu', 9, /school/], ['gw.leeds.ac.uk', 9, /school/], ['www.lincoln.k12.or.us', 0, /school/],
    ['ec2-1-2-3-4.compute-1.amazonaws.com', 1, /rented/], ['crawl-1.googlebot.com', 0, /search engine/], [null, 0, /program/], [null, 9, /Several/], ['c-1.comcast.net', 1, /few browsers/]])
    assert.match(guess(name, visitors), says, String(name));
});

test('both privacy pages say what is written down, and have the fine print', () => {
  for (const page of ['privacy.html', 'dad-files/privacy.html']) {
    const text = fs.readFileSync(path.join(__dirname, '../public', page), 'utf8');
    assert.match(text, new RegExp(`${HEAVY} or more jokes in a day.*after ${DAYS} days`), page);
    assert.match(text, /id="fine-print"[\s\S]*written permission[\s\S]*train or build AI/, page);
  }
  assert.ok(LEFT_OUT.includes('heavy_readers'), 'not in the backups');
});

test('an eager person and a family always count', () => {
  const counts = makeVotes();
  for (let i = 0; i < 300; i++) assert.ok(counts('home', 'me', i, now + i * 3000)); // a vote every 3 seconds
  for (const who of ['mom', 'dad', 'kid']) assert.ok(counts('house', who, 7, now));
  assert.ok(counts('house', 'mom', 7, now)); // changed her mind
});

test('many visitors from one address cannot decide about a joke', () => {
  const counts = makeVotes();
  const good = Array.from({ length: 50 }, (_, i) => counts('bot', `visitor ${i}`, 7, now + i * 5000)).filter(Boolean);
  assert.strictEqual(good.length, 3);
  assert.ok(counts('somebody else', 'x', 7, now));
});

test('votes that come too fast do not count, and later ones do', () => {
  const counts = makeVotes();
  const fast = Array.from({ length: 60 }, (_, i) => counts('a', 'me', i, now + i * 100)).filter(Boolean);
  assert.strictEqual(fast.length, 25);
  assert.ok(counts('a', 'me', 999, now + 2 * MINUTE));
  const many = Array.from({ length: 300 }, (_, i) => counts('b', `visitor ${i}`, i, now + i)).filter(Boolean);
  assert.strictEqual(many.length, 100);
});

test('believes a search engine only when its address is really theirs', async () => {
  const lookUp = (name, back) => ({ reverse: async () => [name], resolve4: async () => [back], resolve6: async () => [back] });
  assert.ok(await isSearchEngine('66.249.66.1', lookUp('crawl-66-249-66-1.googlebot.com', '66.249.66.1')));
  assert.ok(!await isSearchEngine('1.1.1.2', lookUp('crawl.googlebot.com', '66.249.66.1')));
  assert.ok(!await isSearchEngine('1.1.1.3', lookUp('googlebot.com.evil.test', '1.1.1.3')));
  assert.ok(!await isSearchEngine('1.1.1.4', { reverse: async () => { throw new Error('unknown'); } }));
});
