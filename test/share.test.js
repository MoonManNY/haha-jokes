const test = require('node:test');
const assert = require('node:assert');
// Sending an email counts it in the database. An open connection would keep this test from ending
test.after(() => require('../db').pool.end());
const http = require('node:http');
const { layOut, shareImage } = require('../share-image');
const { sendJokeToFriend } = require('../mailer');

test('the preview picture makes any setup fit', () => {
  assert.strictEqual(layOut('Why?').size, 72);
  const long = layOut('A man walks into a bar. '.repeat(60));
  assert.strictEqual(long.lines.length, 7);
  assert.ok(long.lines[6].endsWith('…'));
  assert.strictEqual(shareImage({ story: 'He said &quot;hi&quot; & <left>' }).subarray(1, 4).toString(), 'PNG');
});

test('the email to a friend has the joke, safely, and a way to stop', async () => {
  let sent;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', d => { body += d; }).on('end', () => { sent = JSON.parse(body); res.end('{}'); });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  process.env.RESEND_API_KEY = 'x';
  process.env.RESEND_API_URL = `http://127.0.0.1:${server.address().port}`;
  await sendJokeToFriend('friend@example.com', 'Sam', { id: 7, story: 'He said &quot;hi&quot;\n\n<b>', punchline: 'Bye & out' }, 'https://x.test', 'tok');
  server.close();
  assert.deepStrictEqual(sent.to, ['friend@example.com']);
  assert.match(sent.subject, /^Sam sent you a joke/);
  assert.match(sent.html, /He said &quot;hi&quot;<br><br>&lt;b&gt;/);
  assert.match(sent.html, /Bye &amp; out/);
  assert.match(sent.text, /He said "hi"/);
  for (const link of ['/?felt=funny', '/?felt=not', '/?join=1', '/unsubscribe/friend/tok']) {
    assert.ok(sent.html.includes(`https://x.test${link}`) && sent.text.includes(`https://x.test${link}`), link);
  }
});
