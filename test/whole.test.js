const test = require('node:test');
const assert = require('node:assert');
const { asShown, joined } = require('../whole');
const { withSafeTitle } = require('../titles');
const ids = require('../whole-jokes.json');
const scans = new Map(require('../joke-scans.json').map(s => [s.id, s]));

test('a joke without a real punchline is shown as one text', () => {
  const list = { id: 1, title: 'Bad inventions', story: 'Bad inventions:\nA lead balloon', punchline: 'A glass baseball bat', no_punch: true };
  assert.deepEqual(asShown(list), { id: 1, title: 'Bad inventions', story: 'Bad inventions:\nA lead balloon\nA glass baseball bat', punchline: '' });
  assert.deepEqual(asShown(asShown(list)), asShown(list));
  assert.equal(asShown({ ...list, no_punch: null }).punchline, 'A glass baseball bat');
  assert.equal(asShown(null), null);
});

test('the last item goes where the text itself would have it', () => {
  assert.equal(joined('1. One.\n\n2. Two.\n\n3.', 'Three.'), '1. One.\n\n2. Two.\n\n3. Three.');
  assert.equal(joined('1. One.\n\n2. Two.', '3. Three.\n\n4.'), '1. One.\n\n2. Two.\n\n3. Three.');
  assert.equal(joined('Sign: "Shut.', '"\nSign: "Open."'), 'Sign: "Shut."\nSign: "Open."');
  assert.equal(joined('One line. Two.', 'Three.'), 'One line. Two. Three.');
});

test('a title that gives the last item away is still replaced', () => {
  const j = { title: 'Glass Bat', story: 'Bad inventions:\nA lead balloon', punchline: 'A glass baseball bat', no_punch: true };
  assert.equal(withSafeTitle(asShown(j)).title, 'Bad inventions: A lead balloon');
});

test('every marked joke has been read, once', () => {
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.filter(id => !scans.has(id)), []);
});
