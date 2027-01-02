// The quiet "Leave a comment" button on both sites, and what arrives on the admin page
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { cleanComment, LONGEST } = require('../comments');
const { HAHA, LAUGHDAD, laughDadOnly } = require('../brands');
const { dadPage } = require('../dad');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const from = { site: 'laughdad', agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile Safari/604.1' };

test('keeps what somebody wrote, and only answers we offer', () => {
  const c = cleanComment({ said: '  One\r\n\n\n\nTwo\u0007 ', kind: 'idea', page: '/car' }, from);
  assert.deepStrictEqual(c, { site: 'laughdad', said: 'One\n\nTwo', kind: 'idea', page: '/car', device: 'phone, iOS, Safari' });
  const odd = cleanComment({ said: 'x'.repeat(LONGEST + 50), kind: '<b>', page: '/login/a?token=1' }, from);
  assert.deepStrictEqual([odd.said.length, odd.kind, odd.page], [LONGEST, null, null]);
  for (const body of [null, {}, { said: ' \n ' }, { said: ['x'] }, { said: 5 }]) assert.strictEqual(cleanComment(body, from), null);
});

test('every page with the button can open the pop-up, in the right voice', () => {
  const joke = i => ({ id: i, external_id: 'x' + i, category: 'Dad Jokes', title: 'T', story: `Setup ${i}?`, punchline: 'Yes.', scan: { categories: ['Animals'], format: 'question', tone: 'clean', age: 'all', words: 5, sensitive: [], needs: '', edge: 1 } });
  const dad = Array.from({ length: 30 }, (_, i) => joke(i + 1));
  for (const brand of [HAHA, LAUGHDAD]) assert.match(dadPage({ dad, all: dad, site: 'https://x.test', brand }), /class="leave-comment"[\s\S]*src="\/comment\.js" data-voice="dad"/);
  for (const f of ['public/dad-files/privacy.html', 'dad-subjects.js']) assert.match(read(f), /class="leave-comment"[\s\S]*src="\/comment\.js" data-voice="dad"/, f);
  for (const f of ['public/index.html', 'public/privacy.html', 'topics.js']) assert.match(read(f), /leave-comment"[\s\S]*src="\/comment\.js"><\/script>/, f);
});

test('LaughDad.com loads it, and it never names a site', () => {
  assert.doesNotMatch(read('public/comment.js'), /haha|laughdad/i);
  for (const url of ['/comment.js', '/api/comment']) {
    let open = false;
    laughDadOnly({ hostname: 'www.laughdad.com', method: 'POST', url, path: url }, { status: () => ({ type: () => ({ send() {} }) }) }, () => { open = true; });
    assert.ok(open, url);
  }
});

test('both privacy pages say what we keep of a comment', () => {
  for (const f of ['public/privacy.html', 'public/dad-files/privacy.html']) assert.match(read(f), /<b>A comment<\/b>.*device and browser.*email address/, f);
});
