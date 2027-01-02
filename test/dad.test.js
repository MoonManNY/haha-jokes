// The dad jokes site, /dad
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { IN_PAGE, dadPage, dadMore, fillDrawers, todaysJoke, videosFor, forKids, forLunch } = require('../dad');
const { lunchPdf, sheetOf } = require('../lunch-pdf');
const { LAUGHDAD } = require('../brands');
const { openTopics, pathOf } = require('../topics');
const { picks } = require('../dad-list');
const { clips } = require('../joke-audio');

const joke = (id, scan = {}, more = {}) => ({ id, external_id: 'x' + id, category: 'Dad Jokes', title: 'T', story: `Setup ${id}?`, punchline: `Answer ${id}.`, ...more,
  scan: { categories: ['Animals'], format: 'question', tone: 'clean', age: 'all', words: 12, sensitive: [], needs: '', edge: 1, ...scan } });
const many = (n, ...args) => Array.from({ length: n }, (_, i) => joke(i + 1, ...args));
const page = (dad, more) => dadPage({ dad, all: dad, site: 'https://x.test', ...more });

test('every joke is in one drawer, and a new dad joke gets there by itself', () => {
  const jokes = [...many(40), ...Array.from({ length: 9 }, (_, i) => joke(100 + i, { categories: ['Food', 'Animals'] })), joke(200, { categories: ['Pirates'] })];
  const drawers = fillDrawers(jokes);
  assert.deepStrictEqual(drawers.flatMap(d => d.jokes.map(j => j.id)).sort((a, b) => a - b), jokes.map(j => j.id).sort((a, b) => a - b));
  assert.deepStrictEqual(drawers.map(d => d.id), ['favorites', 'animals', 'misc']);
});

test('no punchline shows before somebody asks for it', () => {
  const html = page(many(30), { wanted: 7 });
  const visible = html.replace(/<details class="reveal">[\s\S]*?<\/details>/g, '').replace(/<script[\s\S]*?<\/script>/g, '');
  assert.match(html, /Answer 7\./);
  assert.ok(!visible.includes('Answer '));
  assert.match(html, /<button id="reply"[^>]*>.*Show the punchline<\/button>/); // and the way to ask for it is plain to see
});

test('a joke somebody was sent comes first, and its text is safe', () => {
  const html = page([...many(25), joke(99, {}, { story: 'He said &quot;hi&quot; <b>' })], { wanted: 99 });
  assert.match(html, /data-first="99"/);
  assert.match(html, /Somebody sent you this/);
  assert.match(html, /He said &quot;hi&quot; &lt;b&gt;/);
  assert.match(html, /rel="canonical" href="https:\/\/www\.laughdad\.com\/"/);
  assert.match(page(many(25), { wanted: 12345 }), /Today's dad joke/);
});

test('today\'s joke changes at midnight in New York', () => {
  const jokes = many(80), at = t => todaysJoke(jokes, new Date(t)).id;
  assert.strictEqual(at('2027-01-02T04:59:00Z'), at('2027-01-01T05:01:00Z'));
  assert.notStrictEqual(at('2027-01-02T05:01:00Z'), at('2027-01-02T04:59:00Z'));
});

test('recordings come along, and Mom tells the ones with a woman\'s voice', () => {
  const by = name => clips.find(c => c.voice === name).id;
  const html = page([...many(20), joke(50, {}, { external_id: by('Nora') }), joke(51, {}, { external_id: by('Grady') })]);
  const sounds = JSON.parse(/id="sounds">(.*?)<\/script>/.exec(html)[1]);
  assert.strictEqual(sounds[50].woman, true);
  assert.strictEqual(sounds[51].woman, undefined);
});

test('the videos are of dad jokes, or marked for this page', () => {
  const got = videosFor([joke(1, {}, { external_id: 'dadjoke_NRfxXvkbFtc' }), joke(2, {}, { external_id: 'wocka_10620', category: 'Puns' }), joke(3, {}, { external_id: 'stupid_768', category: 'Misc' }), joke(4)]);
  assert.deepStrictEqual(got.map(v => v.joke.id), [1, 2]);
});

test('lunch box notes only get jokes for everybody', () => {
  assert.ok(forKids(joke(1)));
  for (const no of [{ edge: 2 }, { age: 'teen' }, { sensitive: ['alcohol'] }, { tone: 'edgy' }]) assert.ok(!forKids(joke(1, no)));
  const say = (story, punchline) => joke(1, {}, { story, punchline });
  for (const no of [say('There was a coin in its place.', 'Damn that Bluetooth fairy.'), say('A horse walks into a bar.', 'Hey.'), say('I buy all my guns from T-Rex.', 'A small arms dealer.')]) {
    assert.ok(forKids(no) && !forLunch(no));
    assert.ok(!page([...many(25), { ...no, id: 99 }]).match(/data-joke="99"[^>]*data-kid/));
  }
  // Words that only look like them
  for (const yes of [say('Hello, glass classes!', 'Assume the grass.'), say('What do you call killer whales with instruments?', 'An orca-stra.'), say('My stable job?', 'Algae-bra, and a root beer.'), say('How did the candy bar appear?', 'Lots of Twix up his sleeve, Father.')]) assert.ok(forLunch(yes));
});

test('six lunch box notes fit on one page, also from an iPhone and on A4', () => {
  const css = fs.readFileSync(path.join(__dirname, '../public/dad-files/dad.css'), 'utf8');
  const [, wide, high] = /\.slip\{[^}]*width:([\d.]+)em;height:([\d.]+)em/.exec(css).map(Number);
  const size = s => Number(new RegExp(`notes-only ${s}\\{[^}]*font-size:([\\d.]+)mm`).exec(css)[1]);
  // What they leave of the paper, in the page's own mm (see dad.css): the narrower of Letter and A4, and the shorter
  for (const [mm, width, height] of [[size('#sheet'), 167, 216], [size('#sheet\\.roomy'), 190, 259]]) {
    assert.ok(2 * wide * mm < width, `${2 * wide * mm} mm wide`);
    assert.ok(3 * high * mm < height, `${3 * high * mm} mm high`);
  }
  assert.match(css, /#sheet \.slip\{[^}]*break-inside:avoid/);
});

test('the lunch box notes as a PDF: the asked jokes if they may be there, always six, on one page', async () => {
  const pool = [...many(20), joke(30, {}, { punchline: 'x'.repeat(71) }), joke(31, {}, { story: 'A 🦆?' })];
  const six = sheetOf(pool, [5, 30, 31, 99, NaN, 5, 7]);
  assert.deepStrictEqual(six.slice(0, 2).map(j => j.id), [5, 7]);
  assert.strictEqual(new Set(six.map(j => j.id)).size, 6);
  assert.ok(!six.some(j => j.id > 20));
  const pdf = (await lunchPdf(six, LAUGHDAD)).toString('latin1');
  assert.ok(pdf.startsWith('%PDF-'));
  assert.strictEqual(pdf.match(/\/Type \/Page\b/g).length, 1);
  assert.ok(pdf.length < 250000, `${pdf.length} bytes`);
});

test('the subject list and the sitemap lead to /dad', () => {
  const [topic] = openTopics(Array.from({ length: 30 }, (_, i) => joke(i + 1, {}, { story: ((i + 2) ** 9).toString(36) + ' ' + ((i + 3) ** 8).toString(36) })));
  assert.strictEqual(pathOf(topic), '/dad');
});

test('the files the page asks for are there', () => {
  const html = page(many(25));
  for (const [, f] of html.matchAll(/(?:src|href)="(\/[\w-]+\/[\w.-]+\.\w+)"/g)) assert.ok(fs.existsSync(path.join(__dirname, '../public', f)), f);
  assert.ok(fs.existsSync(path.join(__dirname, '../public/dad-files/share.png')));
});

test('the tap that ends a groan does not also ask for the next joke', () => {
  const js = fs.readFileSync(path.join(__dirname, '../public/dad-files/dad.js'), 'utf8');
  assert.match(js, /\$\('again'\)\.onclick = \(\) => \{ if \(performance\.now\(\) - groaned < 400\) return;/);
});

test('a joke about death is on the page, but is not a favorite or the joke of the day', () => {
  const jokes = [joke(1, { edge: 3, sensitive: ['death'] }), ...many(70).map(j => ({ ...j, id: j.id + 10 }))];
  const [favorites, ...rest] = fillDrawers(jokes);
  assert.ok(!favorites.jokes.includes(jokes[0]));
  assert.ok(rest.some(d => d.jokes.includes(jokes[0])));
  for (let d = 1; d < 29; d++) assert.notStrictEqual(todaysJoke(jokes, new Date(Date.UTC(2027, 1, d, 17))).id, 1);
});

test('the gauge has five levels, and the page does not say how many jokes there are', () => {
  const html = page(many(37));
  assert.deepEqual([...html.matchAll(/data-level="(\d)"><i><\/i><span>([^<]+)</g)].map(m => m[1] + m[2]), ['1Funny', '2Pretty funny', '3Really funny', '4Super funny', '5Peak dad']);
  assert.doesNotMatch(html, /\b37 (of|best|dad)|class=\"count\"/i);
});

test('the dad joke email has Dad, the joke, links back, and keeps the punchline out of the inbox', () => {
  const { dadEmail } = require('../dad-email');
  const { subject, html, text } = dadEmail('Sam', joke(7, {}, { story: 'He said &quot;hi&quot; <b>', punchline: 'Bye & out' }), 'https://x.test', 'tok');
  assert.strictEqual(subject, 'Sam sent you a dad joke');
  assert.match(html, /He said &quot;hi&quot; &lt;b&gt;/);
  assert.ok(html.indexOf('He said') < html.indexOf('/email/dad.png') && html.indexOf('/email/dad.png') < html.indexOf('Bye &amp; out'));
  assert.ok(fs.existsSync(path.join(__dirname, '../public/email/dad.png')));
  assert.ok((html.split('</div>')[0].match(/&nbsp;/g) || []).length >= 100);
  for (const link of ['/dad?felt=funny', '/dad?felt=not', '/dad', '/unsubscribe/friend/tok']) {
    assert.ok(html.includes(`"https://x.test${link}`) && text.includes(`https://x.test${link}`), link);
  }
});

test('the login link asked for on /dad leads back there', () => {
  const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  assert.match(server, /get\('to'\) === 'dad' \? '\$\{brand\.dad\}' : '\/'/); // never to an address from the link itself
  const html = page(many(25));
  for (const id of ['club', 'box', 'yours', 'logout']) assert.match(html, new RegExp(`id="${id}"`));
});

test('the page holds the best jokes, and the rest come right after', () => {
  const jokes = many(700);
  const html = page(jokes, { more: '/api/dad/more?v=1', wanted: 650 }), rest = dadMore({ dad: jokes });
  const ids = text => [...text.matchAll(/<li class="note" id="j(\d+)"/g)].map(m => Number(m[1]));
  assert.match(html, /data-more="\/api\/dad\/more\?v=1"/);
  assert.deepStrictEqual(ids(html).sort((a, b) => a - b), [...Array.from({ length: IN_PAGE }, (_, i) => i + 1), 650]); // with the one somebody was sent
  const late = ids(Object.values(rest.drawers).join(''));
  assert.deepStrictEqual(late.sort((a, b) => a - b), Array.from({ length: 700 - IN_PAGE }, (_, i) => IN_PAGE + 1 + i));
  for (const id of Object.keys(rest.drawers)) assert.ok(html.includes(`id="${id}"`), id);
  assert.strictEqual(dadMore({ dad: many(IN_PAGE) }), null);
});

test('a pick from another category is on the dad page, and stays in its own category', () => {
  const pick = { external_id: picks[0], category: 'Puns' };
  const text = i => ((i + 2) ** 9).toString(36) + ' ' + ((i + 3) ** 8).toString(36);
  const topics = openTopics(Array.from({ length: 30 }, (_, i) => joke(i + 1, { words: 12 }, { story: text(i), ...(i ? {} : pick) })).concat(
    Array.from({ length: 30 }, (_, i) => joke(i + 101, {}, { story: text(i + 40), category: 'Puns' }))));
  const has = slug => topics.find(t => t.slug === slug).jokes.some(j => j.id === 1);
  assert.ok(has('dad-jokes') && has('puns'));
  assert.strictEqual(new Set(picks).size, picks.length);
});

test('A video on a full screen shows the whole picture', () => {
  const css = require('fs').readFileSync(require('path').join(__dirname, '../public/dad-files/dad.css'), 'utf8');
  assert.match(css, /\.reel video:fullscreen\{object-fit:contain/);
});
