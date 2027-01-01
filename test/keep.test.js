const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
function open(cookie, stored = {}) {
  const document = { cookie };
  const localStorage = { getItem: k => stored[k] ?? null, setItem: (k, v) => { stored[k] = v; } };
  vm.runInNewContext(read('public/keep.js'), { document, localStorage, location: { protocol: 'https:' } });
  return { stored, document };
}

test('the visitor comes back from the cookie when the browser forgot the rest', () => {
  assert.strictEqual(open('haha_look=today; haha_sid=abcdefgh-1234; x=1').stored.haha_sid, 'abcdefgh-1234');
  assert.strictEqual(open('nothaha_sid=abcdefgh-1234').stored.haha_sid, undefined);
});

test('what the page already knows wins over the cookie', () => {
  assert.strictEqual(open('haha_sid=old-old-old', { haha_sid: 'new-new-new' }).stored.haha_sid, 'new-new-new');
});

test('whoever switched the counter off stays uncounted', () => {
  assert.strictEqual(open('haha_no_count=1').stored.haha_no_count, '1');
  assert.match(open('', { haha_no_count: '1' }).document.cookie, /^haha_no_count=1; .*secure/);
});

test('keep.js runs before anything that reads or makes the visitor id', () => {
  for (const [file, uses] of [['public/index.html', "const SID_KEY = 'haha_sid'"], ['public/members.html', '/members.js'], ['public/privacy.html', '/privacy.js'], ['public/dad-files/privacy.html', '/privacy.js']]) {
    const page = read(file);
    assert.ok(page.indexOf('/keep.js') > 0 && page.indexOf('/keep.js') < page.indexOf(uses), file);
  }
  const server = read('server.js');
  assert.strictEqual((server.match(/src="\/counter\.js"/g) || []).length, (server.match(/src="\/keep\.js"><\/script>\s*<script src="\/counter\.js"/g) || []).length);
});
