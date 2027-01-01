// Dad jokes without end, /dad/nonstop
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { nonstopPage, playlist } = require('../nonstop');
const { clips } = require('../joke-audio');

const joke = (id, clip, scan = {}) => ({ id, external_id: clip ? clip.id : 'none' + id, category: 'Dad Jokes', title: 'T', story: 'S', punchline: 'P', scan: { edge: 1, ...scan } });
const some = clips.slice(-30).map((c, i) => joke(i + 1, c));
const data = html => JSON.parse(/id="jokes">(.*?)<\/script>/.exec(html)[1]);

test('only jokes with a recording are told, and the darker ones come last', () => {
  const list = playlist([joke(100, clips[0], { edge: 3 }), joke(101), ...some]);
  assert.strictEqual(list.length, 31);
  assert.strictEqual(list.at(-1).id, 100);
});

test('the page says nothing of a joke before Dad does', () => {
  const html = nonstopPage({ dad: some, site: 'https://x.test' }).replace(/<script type="application\/json"[\s\S]*?<\/script>/, '');
  for (const j of playlist(some)) assert.ok(!html.includes(j.last));
});

test('jokes somebody heard before come along, but no others', () => {
  assert.deepStrictEqual(data(nonstopPage({ dad: some, site: '', heard: [3, 999] })).heard, [3]);
});

test('every word has its moment, and the files are there', () => {
  const at = f => fs.existsSync(path.join(__dirname, '../public', f));
  const html = nonstopPage({ dad: some, site: '' });
  for (const [, f] of html.matchAll(/(?:src|href)="(\/[\w-]+\/[\w.-]+\.\w+)"/g)) assert.ok(at(f), f);
  assert.ok(at('/dad-files/nonstop.png'));
  for (const j of playlist(clips.map((c, i) => joke(i + 1, c)))) {
    assert.strictEqual(j.times.length, `${j.setup} ${j.last}`.split(/\s+/).length, j.url);
    for (const p of j.pics || []) assert.ok(at(p), p);
  }
});

test('the dad page opens it in a way that Dad may talk at once', () => {
  const more = some.map(j => ({ ...j, scan: { ...j.scan, categories: ['Animals'], sensitive: [] } }));
  const html = require('../dad').dadPage({ dad: more, all: more, site: '' });
  assert.match(html, /<a class="to-nonstop" href="\/dad\/nonstop">/);
  assert.match(html, /to-nonstop\.js/);
});
