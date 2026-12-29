const test = require('node:test');
const assert = require('node:assert');
const { cleanJoke } = require('../cleanup');

const clean = (story, punchline = 'The end.') => cleanJoke({ title: 'T', story, punchline });

test('repairs quotes, lost paragraphs and missing spaces', () => {
  const j = clean(
    'After two visits andexhaustive lab tests, he said I was fine.  Alittle concerned, I asked him, "Doyou think I\'ll live to be 80? "He asked, "Do you like sailing,ballooning, or rock climbing ? ""No," I said.  "I\'ve never done any of those things.',
    '"He looked at me and said, "Then why do you give a damn if you live to be80?');
  assert.strictEqual(j.story,
    'After two visits and exhaustive lab tests, he said I was fine.  A little concerned, I asked him, "Do you think I\'ll live to be 80?"\n\n' +
    'He asked, "Do you like sailing, ballooning, or rock climbing?"\n\n"No," I said.  "I\'ve never done any of those things."');
  assert.strictEqual(j.punchline, 'He looked at me and said, "Then why do you give a damn if you live to be 80?"');
});

test('moves a closing quote from the punchline to the story', () => {
  const j = clean('The farmer said, "That is my business!', '"\r\n\r\n"Sorry," said the guy.');
  assert.deepStrictEqual([j.story, j.punchline], ['The farmer said, "That is my business!"', '"Sorry," said the guy.']);
});

test('leaves quotes alone when they do not pair up', () => {
  const story = 'He is 6\'2" tall and said "No way.';
  assert.strictEqual(clean(story).story, story);
});

test('leaves names, slang and puns alone', () => {
  const story = 'Author Ivana Tinkle met Seymour Hiscock in Andover. They were fightin over youtube.';
  assert.strictEqual(clean(story).story, story);
});

test('takes the title from the repaired story', () => {
  const j = cleanJoke({ title: 'My wife andI went…', story: 'My wife went to the store andthe bank to get some money for us.', punchline: 'Ha ha.' });
  assert.strictEqual(j.title, 'My wife andI went…');
  assert.strictEqual(cleanJoke({ title: 'My wife went to the store andthe…', story: j.story.replace('and the', 'andthe'), punchline: 'Ha.' }).title,
    'My wife went to the store and the bank…');
});
