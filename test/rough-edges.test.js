// What a first visitor should never run into: an old iPhone, blocked cookies, odd requests (January 1, 2027)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('nothing a visitor loads breaks an iPhone from before iOS 16.4', () => {
  const files = fs.readdirSync(path.join(__dirname, '..', 'public'), { recursive: true }).map(String)
    .filter(f => /\.(js|html)$/.test(f) && !/^(admin|dashboard)/.test(f));
  assert.ok(files.includes('index.html') && files.includes(path.join('dad-files', 'dad.js')));
  for (const f of files) {
    const code = read(path.join('public', f));
    // One of the first two stops the whole script before it starts
    assert.ok(!/\(\?<[=!]/.test(code), `${f} has a lookbehind in a regular expression`);
    assert.ok(!/\.(findLast|findLastIndex|at|toSorted|toReversed)\(/.test(code), `${f} uses something iOS 15 doesn't have`);
  }
});

test('with cookies blocked, a page still has a memory', () => {
  const blocked = { configurable: true, get() { throw new Error('denied'); } };
  const window = {};
  Object.defineProperty(window, 'localStorage', blocked);
  Object.defineProperty(window, 'sessionStorage', blocked);
  vm.runInNewContext(read('public/keep.js'), { window, document: { cookie: '' }, location: { protocol: 'https:' } });
  window.localStorage.setItem('a', 5);
  assert.equal(window.localStorage.getItem('a'), '5');
  assert.equal(window.sessionStorage.getItem('a'), null);
});

test('pages that need a memory load keep.js before anything else', () => {
  for (const f of ['public/index.html', 'public/members.html']) assert.match(read(f), /^[\s\S]*?<script src="\/keep\.js">/, f);
  for (const f of ['public/index.html', 'public/members.html']) assert.equal(/<script[^>]*>/.exec(read(f))[0], '<script src="/keep.js">', f);
});

test('the jokes that move to 18+ are each named once', () => {
  const list = require('../strong-jokes');
  assert.equal(new Set(list.map(j => j.id)).size, list.length);
  for (const j of list) assert.ok(Number.isInteger(j.id) && j.title, JSON.stringify(j));
});
