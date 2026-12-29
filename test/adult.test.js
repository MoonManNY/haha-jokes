const test = require('node:test');
const assert = require('node:assert');
const { checkAdult } = require('../adult');
const check = (story, punchline = 'The end.', category = 'Misc') => checkAdult({ title: '', story, punchline, category });

test('sexual jokes are 18+', () => {
  assert.deepStrictEqual(check('A man and his wife have not had sex in years.'), { adult: true, held: false });
  assert.strictEqual(check('Why did the man buy condoms?').adult, true);
  assert.strictEqual(check('Two men walk into a bar.', 'Ouch.', 'Sex').adult, true);
});

test('ordinary words that look like it are not', () => {
  for (const s of ['Dick Cheney walks into the Oval Office.', 'The rooster cocks his head at the cocktail.', 'Pussy willows are blooming.',
    'She was treated for breast cancer.', 'He met a member of the opposite sex.', 'She made an analysis of the class.', 'He sat on his butt.']) {
    assert.deepStrictEqual(check(s), { adult: false, held: false }, s);
  }
});

test('sexual jokes with a child in them are held back', () => {
  assert.strictEqual(check('Little Johnny asks his teacher about sex.').held, true);
  assert.strictEqual(check('A 7-year-old hears his parents having sex.').held, true);
  assert.strictEqual(check('An altar boy talks to the priest.').held, true);
  assert.strictEqual(check('Little Johnny forgot his homework.').held, false);
});

test('a child mentioned in passing, far from the sexual part, does not hold a joke back', () => {
  assert.strictEqual(check('They had three children. ' + 'They lived in a big house by the sea. '.repeat(8) + 'They had sex.').held, false);
});
