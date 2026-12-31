const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { cleanEvents, device } = require('../counter');

const body = events => ({ sid: 'abcdefgh-1234', page: 'page00000001', visit: 'visit0000001', events });

test('keeps what happened, at the time it happened', () => {
  const now = Date.now();
  const [e] = cleanEvents(body([{ n: 3, kind: 'audio_pause', joke: 7, place: 'play', item: 'a.mp3', ms: 12.4, ago: 5000, extra: { at: 2.8, on: true } }]), now);
  assert.deepStrictEqual(e, {
    page: 'page00000001', n: 3, at: new Date(now - 5000), session: 'abcdefgh-1234', visit: 'visit0000001', kind: 'audio_pause',
    joke: 7, place: 'play', item: 'a.mp3', ms: 12, extra: { at: 2.8, on: true }
  });
});

test('never keeps an email address or a phone number', () => {
  const extra = q => cleanEvents(body([{ n: 0, kind: 'search', item: 'x me@you.com', extra: { q } }]))[0];
  assert.strictEqual(extra('Doctor').extra.q, 'doctor');
  assert.strictEqual(extra('ask john@haha.com').extra.q, 'ask [email]');
  assert.strictEqual(extra('ask john%40haha.com').extra.q, 'ask [email]');
  assert.strictEqual(extra('call 212 555-1234').extra.q, '[number]');
  assert.strictEqual(extra('x').item, 'x [email]');
});

test('drops what does not look like a line from our own page', () => {
  assert.deepStrictEqual(cleanEvents(null), []);
  assert.deepStrictEqual(cleanEvents({ ...body([{ n: 0, kind: 'joke' }]), sid: 'x' }), []);
  assert.deepStrictEqual(cleanEvents(body([null, { n: 0, kind: 'DROP TABLE' }, { n: -1, kind: 'joke' }, { n: 'a', kind: 'joke' }])), []);
  const [e] = cleanEvents(body([{ n: 0, kind: 'joke', joke: 1e12, ms: -5, extra: { 'Bad key': 1, list: [1], ok: 2 } }]));
  assert.deepStrictEqual([e.joke, e.ms, e.extra], [null, null, { ok: 2 }]);
  assert.strictEqual(cleanEvents(body(Array.from({ length: 999 }, (_, n) => ({ n, kind: 'joke' })))).length, 200);
});

test('names the device in plain words', () => {
  assert.deepStrictEqual(device('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18.0 Mobile/15E148 Safari/604.1'), { device: 'phone', system: 'iOS', browser: 'Safari' });
  assert.deepStrictEqual(device('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537 Chrome/140 Safari/537 Edg/140'), { device: 'computer', system: 'Windows', browser: 'Edge' });
  assert.deepStrictEqual(device(''), { device: 'computer', system: 'other', browser: 'other' });
});

// counter.js puts itself around these functions of the page, and quietly counts nothing if one is renamed
test('the page still has every function the counter listens to', () => {
  const page = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const counter = fs.readFileSync(path.join(__dirname, '../public/counter.js'), 'utf8');
  const names = [...counter.matchAll(/around\('(\w+)'/g)].map(m => m[1])
    .concat(['send', 'setCategory', 'setHumor', 'toggleAudio', 'toggleVideo', 'showSection', 'leaveLike', 'shareInApp', 'copyShareLink', 'emailJoke']);
  assert.ok(names.length > 20);
  for (const name of names) assert.match(page, new RegExp(`function ${name}\\(`), name);
  assert.ok(page.indexOf('/counter.js') > page.indexOf('<!--look-->') && page.indexOf('/counter.js') < page.indexOf('// BOOT'));
});
