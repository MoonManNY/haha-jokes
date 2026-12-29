const test = require('node:test');
const assert = require('node:assert');
const { fixJoke, fixLineBreaks } = require('../linebreaks');
const { cleanJoke, isVisible } = require('../cleanup');
const classics = require('../classics');

const same = text => assert.strictEqual(fixLineBreaks(text), text);

test('joins lines cut in the middle of a sentence and keeps paragraphs', () => {
  assert.strictEqual(fixLineBreaks(
    'Calling in sick to work makes me uncomfortable because\nno matter how legitimate my illness, because I always sense my boss thinks I am\nlying.\n\n' +
    'On one occasion, I had a valid reason but lied anyway\nbecause the truth was to humiliating to reveal. I simply mentioned that\nI had sustained a head injury.'),
    'Calling in sick to work makes me uncomfortable because no matter how legitimate my illness, because I always sense my boss thinks I am lying.\n\n' +
    'On one occasion, I had a valid reason but lied anyway because the truth was to humiliating to reveal. I simply mentioned that I had sustained a head injury.');
});

test('handles Windows line breaks', () => {
  assert.strictEqual(fixLineBreaks('First part.\r\n\r\nSecond part \r\n'), 'First part.\n\nSecond part');
});

test('keeps dialogue', () => {
  same('"Is this the Golden Saloon?" she asks when the bartender answers the phone.\n"Yes it is," bartender answers.\n"Do you have huge golden doors?"\n"Sure do."');
  same('Q: How many efficiency experts does it take to replace a light bulb?\nA: None.');
  same('Knock knock\n\nwho\'s there?');
});

test('keeps lists', () => {
  same('a) Mom\nb) Dad\nc) Love of my life\nd) Teacher');
  same('1. Bring a pillow and fall asleep until the last fifteen minutes\n2. Get a copy of the exam and run out screaming');
  same('How many does it take?\none to unscrew it\none to buy a new lightbulb');
});

test('keeps poems', () => {
  same('Twas the night before Christmas,\nwhen all through the abode\nOnly one creature was stirring,\nand she was cleaning the commode.');
  same('The Web site you seek\ncannot be located but\ncountless others exist\n\nEverything is gone;\nYour life\'s work has been destroyed.\nSqueeze trigger (yes/no)?\n\nWindows NT crashed.\nI am the Blue Screen of Death.\nNo one hears your screams.');
});

test('keeps setup and punchline apart', () => {
  same('What do you call a donkey with one leg and one eye?\nA winky wonky donkey');
});

test('cleans the title too, and notices which jokes need it', () => {
  const joke = { title: 'Calling in sick because\nno…', story: 'I had just come home from work and sat down in the\nkitchen.', punchline: 'So I left.' };
  assert.strictEqual(fixJoke(joke).title, 'Calling in sick because no…');
  assert.ok(isVisible(joke, cleanJoke(joke)));
  assert.ok(!isVisible(cleanJoke(joke), cleanJoke(cleanJoke(joke))));
});

test('leaves our own classics alone', () => {
  for (const j of classics) assert.ok(!isVisible(j, cleanJoke(j)), j.title);
});
