// LaughDad.com, the second front door: only the dad pages, and no word about HaHa.com
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { HAHA, LAUGHDAD, brandOf, laughDadOnly } = require('../brands');
const { dadPage } = require('../dad');
const { nonstopPage } = require('../nonstop');
const { dadEmail } = require('../dad-email');

const pub = f => path.join(__dirname, '../public', f);
const videos = require('../joke-video.json');
const joke = (id, more) => ({ id, external_id: 'x' + id, category: 'Dad Jokes', title: 'T', story: `Setup ${id}?`, punchline: `Answer ${id}.`, ...more,
  scan: { categories: ['Animals'], format: 'question', tone: 'clean', age: 'all', words: 12, sensitive: [], needs: '', edge: 1 } });
const dad = Array.from({ length: 30 }, (_, i) => joke(i + 1));
// What a visitor can read. The names of things in the browser's storage start with haha_, and nobody sees those.
const named = s => /ha-?ha\.com|\bHaHa\b/i.test(s);

// What the door does with an address: the address the app gets, where it sends people, or 404
function at(url, { host = 'www.laughdad.com', method = 'GET' } = {}) {
  const req = { hostname: host, method, url, get path() { return this.url.split('?')[0]; } };
  let out;
  const res = { redirect: (a, b) => { out = '-> ' + (b || a); }, status: code => { out = code; return res; }, type: () => res, send: () => res };
  laughDadOnly(req, res, () => { out = req.url; });
  return out;
}

test('only laughdad.com is LaughDad.com', () => {
  for (const host of ['laughdad.com', 'www.laughdad.com', 'WWW.LaughDad.com']) assert.strictEqual(brandOf({ hostname: host }), LAUGHDAD);
  for (const host of ['haha.com', 'test.haha.com', 'notlaughdad.com', 'laughdad.com.example.com', undefined]) assert.strictEqual(brandOf({ hostname: host }), HAHA);
});

test('LaughDad.com opens the dad pages and nothing else', () => {
  assert.strictEqual(at('/?joke=5'), '/dad?joke=5');
  assert.strictEqual(at('/nonstop'), '/dad/nonstop');
  assert.strictEqual(at('/privacy'), '/dad-files/privacy.html');
  for (const url of ['/googlef2f77c27d53d8e64.html', '/dad-files/dad.css', '/login/abc?to=dad', '/unsubscribe/friend/abc', '/api/dad/me', '/api/dad/lunch-notes.pdf', '/api/jokes/5/rate', '/video/laughdad/x.mp4', '/privacy.js', '/robots.txt']) assert.strictEqual(at(url), url);
  assert.strictEqual(at('/dad?joke=5'), '-> /?joke=5');
  assert.strictEqual(at('/dad/nonstop'), '-> /nonstop');
  for (const room of ['/car', '/game']) { assert.strictEqual(at(room + '?a=1'), `/dad${room}?a=1`); assert.strictEqual(at('/dad' + room), `-> ${room}`); }
  for (const url of ['/daily', '/share/5', '/members', '/top', '/nope']) assert.strictEqual(at(url), 404, url); // Google counts a redirect to the front page as an error
  for (const url of ['/jokes', '/dad-jokes']) assert.strictEqual(at(url), '-> /', url);
  for (const page of ['/animal-dad-jokes', '/dad-jokes-for-kids']) { assert.strictEqual(at(page + '?a=1'), `/dad${page}?a=1`); assert.strictEqual(at('/dad' + page), `-> ${page}`); }
  for (const url of ['/admin.html', '/index.html', '/icon.svg', '/manifest.json', '/api/admin/jokes', '/api/jokes/next']) assert.strictEqual(at(url), 404, url);
  assert.strictEqual(at('/api/admin/jokes', { method: 'POST' }), 404);
  assert.strictEqual(at('/?joke=5', { host: 'laughdad.com' }), '-> https://www.laughdad.com/?joke=5');
});

test('HaHa.com stays as it is', () => {
  for (const url of ['/', '/dad', '/daily', '/admin.html', '/api/jokes/next']) assert.strictEqual(at(url, { host: 'haha.com' }), url);
  assert.match(dadPage({ dad, all: dad, site: 'https://x.test' }), /Every other joke on HaHa\.com/);
});

test('nothing on LaughDad.com mentions HaHa.com', () => {
  const all = [...dad, ...videos.map((v, i) => joke(1000 + i, { external_id: v.id }))];
  const page = dadPage({ dad, all, site: LAUGHDAD.site, brand: LAUGHDAD }), email = dadEmail('Sam', dad[0], LAUGHDAD.site, 'tok', LAUGHDAD);
  const things = { page, sent: dadPage({ dad, all, wanted: 7, site: LAUGHDAD.site, brand: LAUGHDAD }), nonstop: nonstopPage({ dad, site: LAUGHDAD.site, brand: LAUGHDAD }),
    privacy: fs.readFileSync(pub('dad-files/privacy.html'), 'utf8'), email: JSON.stringify(email), icon: fs.readFileSync(pub(LAUGHDAD.icon), 'utf8') };
  for (const [name, text] of Object.entries(things)) assert.ok(!named(text), name);
  assert.ok(!/href="\/(dad|jokes|daily)?[/"]/.test(page.replaceAll('href="/"', '')), 'no link leads out');
  assert.match(email.html, /https:\/\/www\.laughdad\.com\/\?felt=funny/);
  // Of all the videos only the ones without HaHa.com at the end, and the copies with the other name
  const shown = [...page.matchAll(/<video src="([^"]+)"/g)].map(m => m[1]);
  assert.strictEqual(shown.length, 8);
  for (const url of shown) assert.ok(url.startsWith('/video/laughdad/') ? fs.existsSync(pub(url)) : /the-people-i-lost|two-fish|a-stranger-in-the-saloon/.test(url), url);
  for (const picture of [LAUGHDAD.touchIcon, LAUGHDAD.sharePicture, LAUGHDAD.nonstopPicture]) assert.ok(fs.existsSync(pub(picture)), picture);
});

test('both front doors tell Google that the dad page belongs to LaughDad.com', () => {
  for (const brand of [HAHA, LAUGHDAD]) assert.match(dadPage({ dad, all: dad, site: 'https://x.test', brand }), /rel="canonical" href="https:\/\/www\.laughdad\.com\/"/);
});
