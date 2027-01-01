// The car ride, /dad/car, and First to laugh loses, /dad/game
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { carPage, gamePage, carJokes, gameJokes } = require('../dad-rooms');
const { HAHA, LAUGHDAD } = require('../brands');
const { clips } = require('../joke-audio');

const clean = { age: 'all', tone: 'clean', edge: 1, sensitive: [], categories: [] };
const joke = (id, clip, scan = {}, more = {}) => ({ id, external_id: clip ? clip.id : 'none' + id, category: 'Dad Jokes', title: 'T', story: 'The setup <b>', punchline: 'The secret end', scan: { ...clean, ...scan }, ...more });
const some = clips.slice(-30).map((c, i) => joke(i + 1, c));
const visible = html => html.replace(/<script type="application\/json"[\s\S]*?<\/script>/, '');
const data = html => JSON.parse(/id="jokes">(.*?)<\/script>/.exec(html)[1]);

test('children may be in the car and at the table, and every joke works out loud', () => {
  const dad = [joke(100, clips[0], { edge: 2 }), joke(101, clips[1], { age: 'teen' }), joke(102, clips[2], { sensitive: ['x'] }), joke(103), ...some];
  for (const list of [carJokes(dad), gameJokes(dad)]) assert.deepStrictEqual(list.map(j => j.id), some.map(j => j.id));
});

test('the game skips jokes that are too long to read out, or have no punchline of their own', () => {
  const dad = [joke(100, clips[0], {}, { story: 'word '.repeat(80) }), joke(101, clips[1], {}, { no_punch: true }), ...some];
  assert.strictEqual(gameJokes(dad).length, 30);
});

test('no punchline shows before somebody asks, and no page says how many jokes there are', () => {
  for (const make of [carPage, gamePage]) {
    const html = visible(make({ dad: some, site: '' }));
    assert.ok(!html.includes('secret end'));
    assert.ok(!/\b30\b/.test(html.replace(/<[^>]*>/g, ' ')));
  }
});

test('jokes somebody heard before come along, but no others', () => {
  for (const make of [carPage, gamePage]) assert.deepStrictEqual(data(make({ dad: some, site: '', heard: [3, 999] })).heard, [3]);
});

test('each front door has its own addresses and name, and the files are there', () => {
  for (const brand of [HAHA, LAUGHDAD]) for (const [page, make] of [['car', carPage], ['game', gamePage]]) {
    const html = make({ dad: some, site: 'https://x.test', brand });
    assert.ok(html.includes(`content="https://x.test${brand[page]}"`));
    assert.ok(html.includes(`rel="canonical" href="https://www.laughdad.com/${page}"`));
    if (brand === LAUGHDAD) assert.ok(!/haha\.com/i.test(html) && !/href="\/dad["/?]/.test(html));
    for (const [, f] of html.matchAll(/(?:src|href)="(\/[\w-]+\/[\w.-]+\.\w+)"/g)) assert.ok(fs.existsSync(path.join(__dirname, '../public', f)), f);
  }
});

test('Dad opens his mouth with the sound, not at a fixed speed', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '../public/dad-files', f), 'utf8');
  for (const css of ['dad.css', 'nonstop.css']) assert.ok(!/@keyframes talk/.test(read(css)), css);
  for (const js of ['dad.js', 'car.js', 'nonstop.js']) assert.match(read(js), /dadMouth\(dad, /, js);
  assert.match(carPage({ dad: some, site: '' }), /mouth\.js[\s\S]*car\.js/);
  // Web Audio on the playing sound would silence a locked iPhone
  assert.ok(!/createMediaElementSource\(/.test(read('mouth.js')));
});
