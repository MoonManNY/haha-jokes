const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { adminName, rateAsAdmin } = require('../admin-ratings');
const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

test('the admin is the name typed beside the password', () => {
  const as = login => adminName({ headers: login === undefined ? {} : { authorization: 'Basic ' + Buffer.from(login).toString('base64') } });
  assert.strictEqual(as('John:secret:with:colons'), 'John');
  assert.strictEqual(as(' Zoë :x'), 'Zoë');
  for (const nobody of [undefined, ':secret', '']) assert.strictEqual(as(nobody), 'admin');
  assert.strictEqual(as('a'.repeat(99) + ':x').length, 40);
});

test('only the three ratings of the site can be given', async () => {
  for (const r of ['great', '', 5, 'skip']) assert.match((await rateAsAdmin(1, 'John', r)).error, /Unknown rating/);
});

test('everything the play window replaces still exists on the main page', () => {
  const page = read('index.html'), names = [...read('stage.js').matchAll(/(\w+) = (?=\w+ = |\(\) =>)/g)].map(m => m[1]).filter(n => !/^current/.test(n));
  assert.ok(names.includes('loadNextJoke') && names.includes('countListen') && names.includes('rate') && names.length >= 7);
  for (const n of names) assert.match(page, new RegExp(`function ${n}\\(`), n);
  for (const c of ['listen-btn', 'watch-btn']) assert.ok(page.includes(`class="${c}"`), c);
  assert.ok(page.includes('<!--look-->'));
});
