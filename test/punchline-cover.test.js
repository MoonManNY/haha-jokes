// The play page keeps every punchline covered until somebody asks for it, with or without a recording.
const test = require('node:test');
const assert = require('node:assert');
const page = require('fs').readFileSync(require('path').join(__dirname, '../public/index.html'), 'utf8');

test('every joke on the play page starts with its punchline covered', () => {
  const card = page.slice(page.indexOf('function buildCard('));
  const body = card.slice(0, card.indexOf('\nfunction ', 10));
  assert.ok(body.includes("${joke.punchline ? coveredPunch(joke) : ''}"));
  assert.ok(!body.includes('punchHtml('));
});
