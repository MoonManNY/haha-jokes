const test = require('node:test');
const assert = require('node:assert');
const { makeReading, makeVotes, isSearchEngine } = require('../limits');

const now = 1e12, MINUTE = 60 * 1000;

test('counts different jokes for each address, for a day', () => {
  const reading = makeReading(3);
  assert.ok(!reading.full('a', now));
  reading.note('a', [1, 2, 2, 1, undefined]);
  assert.ok(!reading.full('a', now));
  reading.note('a', [3]);
  assert.ok(reading.full('a', now) && !reading.full('b', now));
  assert.ok(!reading.full('a', now + 25 * 60 * MINUTE));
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
