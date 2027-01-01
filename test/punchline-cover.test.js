// Every punchline stays covered until somebody asks for it, or hears it, or has rated the joke.
const test = require('node:test');
const assert = require('node:assert');
const read = file => require('fs').readFileSync(require('path').join(__dirname, '..', file), 'utf8').replace(/\r/g, '');
const page = read('public/index.html'), server = read('server.js');
const part = name => { const from = page.slice(page.indexOf(`function ${name}(`)); return from.slice(0, from.indexOf('\n}')); };

test('every joke on the play page starts with its punchline covered', () => {
  assert.ok(part('buildCard').includes("${joke.punchline ? coveredPunch(joke) : ''}"));
  assert.ok(!part('buildCard').includes('punchHtml('));
});

test('Top and Following cover them too, and Search does until the joke is rated', () => {
  assert.match(page, /const punchHtml = j => j\.punchline \? coveredPunch\(j\) : '';/);
  for (const list of ['renderTop', 'renderFollowing']) assert.ok(part(list).includes('${punchHtml(j)}'), list);
  assert.ok(part('showSearchPage').includes("ur && ur !== 'skip' ? `<div class=\"scard-punch\">"));
  assert.ok(part('showSearchPage').includes("coveredPunch(j, 'scard-punch'"));
});

test('shared jokes, the joke of the day and /likes cover them, and no description tells them', () => {
  assert.strictEqual((server.match(/\$\{coveredPunch\((joke|j)\.punchline\)\}/g) || []).length, 3);
  assert.strictEqual((server.match(/^\$\{COVER\}$/gm) || []).length, 3); // the style and script that open them
  assert.ok(!server.includes('<div class="punch">$'));
  for (const line of server.split('\n').filter(l => /const desc\s*=/.test(l))) assert.ok(!line.split('//')[0].includes('punchline'), line);
});
