const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const read = f => fs.readFileSync(require.resolve('../' + f), 'utf8');

// dgi.js runs in the browser, so the two functions that decide something get their surroundings here
const { dgiButton, dgiTooEarly } = new Function(`${read('public/dgi.js')}; return { dgiButton, dgiTooEarly };`)();
const card = (classes, has) => ({
  matches: s => classes.includes(s.slice(1)),
  querySelector: s => has.includes(s) ? {} : null
});

test('only jokes with an explanation get the DGI button, in every look', () => {
  assert.strictEqual(dgiButton({ id: 5 }), '');
  assert.match(dgiButton({ id: 5, why: true }), /data-id="5"/);
  for (const f of ['public/index.html', 'public/looks/club.js', 'public/looks/chat.js']) assert.ok(read(f).includes('${dgiButton(joke)}'), f);
});

test('nothing is explained before the punchline is out', () => {
  assert.match(dgiTooEarly(card(['listen-only'], ['.covered'])), /Listen first/);
  assert.match(dgiTooEarly(card(['has-video'], ['.covered'])), /Watch it/);
  assert.match(dgiTooEarly(card([], ['.covered'])), /punchline/);
  assert.match(dgiTooEarly(card([], ['.booth:not(.open)'])), /curtain/);
  assert.strictEqual(dgiTooEarly(card([], [])), '');
});

test('the explanation is never sent along with the joke', () => {
  assert.ok(!/getExplainer/.test(read('server.js').match(/function publicJoke[\s\S]*?\n}/)[0]));
});
