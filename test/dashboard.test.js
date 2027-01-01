const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { voices, characters, videos } = require('../performers');

const pub = path.join(__dirname, '../public');
const read = f => fs.readFileSync(path.join(pub, f), 'utf8');

test('every video says who acts in it, who speaks and the words, and its character is on the list', () => {
  const names = new Set(characters.map(c => c.name));
  for (const v of require('../joke-video.json')) {
    assert.ok(v.character && names.has(v.character), `${v.file}: add its character to characters.json`);
    assert.ok(v.words, `${v.file} needs the words spoken in it`);
  }
});

test('voices and characters are on their lists once, with a picture that exists', () => {
  for (const names of [voices, characters].map(l => l.map(x => x.name || x))) assert.strictEqual(new Set(names).size, names.length);
  for (const c of characters) if (c.pic) assert.ok(fs.existsSync(path.join(pub, c.pic)), `${c.name}: ${c.pic} is missing`);
  assert.ok(videos.length >= 12);
});

test('the admin page and its dashboard script do not use the same name twice', () => {
  const html = read('admin.html');
  const main = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  // One scope, as in the browser: a name declared twice stops the whole dashboard.
  new vm.Script(`${main}\n${read('admin-weekly.js')}\n${read('admin-jokes.js')}\n${read('admin-dashboard.js')}`);
});

test('the comparison marks only words that differ', () => {
  const src = read('admin-dashboard.js');
  const at = src.indexOf('function compare('), end = src.indexOf('\n}', at) + 2;
  const compare = vm.runInNewContext(`const esc = s => s; ${src.slice(at, end)}; compare`);
  const [written, spoken, n] = compare('The bear says: "Hello there!"', 'So the bear says hello');
  assert.strictEqual(written, 'The bear says: "Hello <del>there!"</del>');
  assert.strictEqual(spoken, '<ins>So</ins> the bear says hello');
  assert.deepStrictEqual({ ...n }, { written: 5, spoken: 5, same: 4 });
});

test('a joke can only be put on the list for a kind that exists', async () => {
  const { wish } = require('../performers');
  for (const [kind, style] of [['song', null], ['constructor', null], ['video', null], ['video', 'cartoon'], ['recording', 'filmed']]) assert.ok((await wish(1, kind, style, true)).error, `${kind} ${style}`);
});
