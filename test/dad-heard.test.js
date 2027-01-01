const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '../public/dad-files/heard.js'), 'utf8');
function browser(stored = {}) {
  const sent = [], box = { ...stored };
  const window = {};
  vm.runInNewContext(code, { window, localStorage: { getItem: k => box[k] ?? null, setItem: (k, v) => { box[k] = v; } },
    fetch: (url, o) => { sent.push([url, JSON.parse(o.body).jokes, o.headers['X-Session-ID']]); return Promise.resolve(); } });
  return { box, sent, heard: window.dadHeard };
}

test('two pages add to the same list without losing what the other one added', () => {
  const b = browser({ haha_dad: '1,2' });
  b.heard.start([], false);
  b.box.haha_dad += ',3'; // another tab
  b.heard.add(4);
  assert.strictEqual(b.box.haha_dad, '1,2,3,4');
  assert.deepStrictEqual(b.sent, []); // nobody is logged in
});

test('a login puts both lists together, in both places', () => {
  const b = browser({ haha_dad: '1,2', haha_sid: 'somebody-1' });
  assert.deepStrictEqual([...b.heard.start([2, 9], true)].sort(), [1, 2, 9]);
  b.heard.add(5);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(b.sent.filter(([url]) => url === '/api/dad/heard'))), [['/api/dad/heard', [1], 'somebody-1'], ['/api/dad/heard', [5], 'somebody-1']]);
});

test('two fresh visits share few jokes, and better ones still come more often', () => {
  const list = [...Array(400).keys()], { mix } = browser().heard;
  const visit = () => { const left = [...list], out = []; while (out.length < 20) { const x = mix(left); left.splice(left.indexOf(x), 1); out.push(x); } return out; };
  let same = 0, top = 0;
  for (let i = 0; i < 300; i++) { const a = visit(), b = new Set(visit()); same += a.filter(x => b.has(x)).length; top += a.filter(x => x < 200).length; }
  assert.ok(same / 300 < 3, `${same / 300} of 20 the same`);
  assert.ok(top / 6000 > .6 && top / 6000 < .8);
});
