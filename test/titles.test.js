const test = require('node:test');
const assert = require('node:assert');
const { safeTitle, withSafeTitle } = require('../titles');

const shown = (title, story, punchline) => safeTitle({ title, story, punchline });

test('a title that has the punchline becomes the first words of the joke', () => {
  assert.strictEqual(shown('Yodeling Lessons', "Knock, knock.\nWho's there?\nA little old lady.\nA little old lady who?",
    "Wow, I didn't know you could yodel!"), "Knock, knock. Who's there? A little old lady. A…");
  assert.strictEqual(shown('Peer Pressure?', 'What is the best thing about being 104?', 'No peer pressure.'),
    'What is the best thing about being 104?');
  assert.strictEqual(shown('Now What', 'One hunter collapses. "Make sure he is dead."', '"Okay," he said. "Now what?"'),
    'One hunter collapses. "Make sure he is dead."');
});

test('a title found by reading is replaced too', () => {
  assert.strictEqual(shown('Rap Star', 'What do you call an elf who sings?', 'A wrapper.'), 'What do you call an elf who sings?');
});

test('other titles stay', () => {
  assert.strictEqual(shown('The Talking Dog', 'A man sees a sign: "Talking dog for sale."', "Because he's a liar. That dog never did any of it."), 'The Talking Dog');
  assert.strictEqual(shown('The Magician\'s Name', 'What do you call a magician who has lost their magic?', 'Ian.'), "The Magician's Name");
  assert.strictEqual(shown('Why did the bar…', 'Why did the bar close?', 'The bar ran dry.'), 'Why did the bar…');
  assert.strictEqual(shown('', 'A story', 'An end'), '');
  assert.strictEqual(withSafeTitle(null), null);
});
