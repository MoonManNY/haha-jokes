// The pages with dad jokes about one subject, and what the dad pages tell Google
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { SUBJECTS, MIN_JOKES, MAX_JOKES, openSubjects, subjectPage, subjectLinks } = require('../dad-subjects');
const { dadPage } = require('../dad');
const { HAHA, LAUGHDAD, laughDadOnly } = require('../brands');
const { clips } = require('../joke-audio');

const joke = (id, categories, scan = {}, more = {}) => ({ id, external_id: 'x' + id, category: 'Dad Jokes', title: 'T', story: `Setup ${id} <b>?`, punchline: `Secret ${id}.`, ...more,
  scan: { categories, format: 'question', tone: 'clean', age: 'teen', words: 30, sensitive: [], needs: '', edge: 1, ...scan } });
const some = (from, n, ...args) => Array.from({ length: n }, (_, i) => joke(from + i, ...args));
const open = dad => Object.fromEntries(openSubjects(dad).map(s => [s.slug, s.jokes.map(j => j.id)]));
const visible = html => html.replace(/<details class="reveal">[\s\S]*?<\/details>/g, '');

test('a page opens when enough jokes fit, and stays a readable length', () => {
  const got = open([...some(1, 100, ['Animals']), ...some(200, MIN_JOKES, ['Christmas']), ...some(300, MIN_JOKES - 1, ['Music'])]);
  assert.deepStrictEqual(Object.keys(got), ['animal-dad-jokes', 'christmas-dad-jokes']);
  assert.strictEqual(got['animal-dad-jokes'].length, MAX_JOKES);
});

test('only mild jokes with a punchline, and the recorded ones first', () => {
  const rough = joke(900, ['Animals'], { edge: 3 }), list = joke(901, ['Animals'], {}, { no_punch: true }), said = joke(902, ['Animals'], {}, { external_id: clips[0].id });
  const ids = open([rough, list, ...some(1, 20, ['Animals']), said])['animal-dad-jokes'];
  assert.strictEqual(ids[0], 902);
  assert.ok(!ids.includes(900) && !ids.includes(901));
});

test('the pages for kids and short jokes do not repeat the other pages, and the one for kids is clean', () => {
  const kid = { age: 'all', words: 10 };
  const got = open([...some(1, 20, ['Animals'], kid), ...some(100, 20, ['Puns'], kid), ...some(200, 20, ['Puns'], { words: 10 })]);
  assert.ok(got['dad-jokes-for-kids'].every(id => id >= 100 && id < 200));
  const wife = openSubjects([...some(100, 20, ['Puns'], kid), joke(500, ['Puns'], kid, { story: 'My wife left?' })]).find(s => s.slug === 'dad-jokes-for-kids');
  assert.ok(wife.jokes.every(j => j.id !== 500));
  assert.ok(got['short-dad-jokes'].every(id => id >= 200));
});

test('every page is its own, and says neither a punchline nor how many jokes there are', () => {
  const dad = some(1, 23, ['Animals', 'Christmas', 'Food', 'Music']), subjects = openSubjects(dad), seen = new Set();
  for (const brand of [HAHA, LAUGHDAD]) for (const subject of subjects) {
    const html = subjectPage({ subject, subjects, site: 'https://x.test', brand });
    assert.match(html, /Secret 5\./);
    assert.ok(!visible(html).includes('Secret'));
    assert.ok(!/\b23\b/.test(visible(html).replace(/<li[\s\S]*?<\/li>|<[^>]*>/g, ' ')));
    assert.ok(html.includes(`<link rel="canonical" href="https://www.laughdad.com/${subject.slug}"/>`));
    assert.match(html, /Setup 5 &lt;b&gt;/);
    if (brand === LAUGHDAD) assert.ok(!/haha\.com/i.test(html) && !/href="\/dad["/?]/.test(html));
    for (const [, f] of html.matchAll(/(?:src|href)="(\/[\w-]+\/[\w.-]+\.\w+)"/g)) assert.ok(fs.existsSync(path.join(__dirname, '../public', f)), f);
  }
  for (const s of SUBJECTS) for (const words of [s.h1, s.about, s.intro, s.tip]) { assert.ok(!seen.has(words), words); seen.add(words); assert.ok(!/\d/.test(words), words); }
  for (const s of SUBJECTS) assert.ok(s.about.length >= 70 && s.about.length <= 160, `${s.slug} ${s.about.length}`);
});

test('LaughDad.com opens every one of them', () => {
  for (const { slug } of SUBJECTS) {
    const req = { hostname: 'www.laughdad.com', method: 'GET', url: '/' + slug, get path() { return this.url.split('?')[0]; } };
    let went = false;
    laughDadOnly(req, {}, () => { went = true; });
    assert.ok(went && req.url === '/dad/' + slug, slug);
  }
});

test('the dad page links to them, and tells Google its name', () => {
  const dad = some(1, 30, ['Animals']), make = brand => dadPage({ dad, all: dad, site: 'https://x.test', brand, kinds: subjectLinks(openSubjects(dad), brand) });
  assert.match(make(LAUGHDAD), /<a href="\/animal-dad-jokes">Animals<\/a>/);
  assert.match(make(HAHA), /<a href="\/dad\/animal-dad-jokes">Animals<\/a>/);
  const data = JSON.parse(/ld\+json">(.*?)<\/script>/.exec(make(LAUGHDAD))[1]);
  assert.strictEqual(data['@graph'][0].name, 'LaughDad.com');
  assert.ok(!make(HAHA).includes('ld+json')); // the page there is a copy
});
