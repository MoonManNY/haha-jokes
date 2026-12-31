const test = require('node:test');
const assert = require('node:assert');
const { recommend } = require('../recommend');

const joke = (id, more = {}) => ({ id, title: 'T', story: 'A man walks into a bar.', punchline: 'Ouch.', yes: 0, no: 0, quality: null, ...more });
const pick = (a, b, verdict) => {
  const one = recommend(joke(1, a), joke(2, b), verdict), other = recommend(joke(2, b), joke(1, a), verdict);
  assert.deepStrictEqual([one.both, one.keep?.id, one.why], [other.both, other.keep?.id, other.why]); // the order doesn't matter
  assert.ok(one.why.length >= 1 && one.why.length <= 3);
  return one;
};
const keeps = (id, why, a, b) => {
  const r = pick(a, b);
  assert.strictEqual(r.keep?.id, id);
  assert.match(r.why[0], why);
};
const LONG = 'A man walks into a bar with a duck under his arm and the bartender looks at him for a while. "Where did you get that pig?" he asks. "This is a duck," says the man.';

test('keeps the better of two copies and says why', () => {
  keeps(1, /older/, {}, {});
  keeps(2, /slightly longer/, {}, { story: 'A tall man walks into a bar.' });
  keeps(2, /^More complete: \d+ words, the other one \d+$/, {}, { story: 'A very tall man walks into a bar on a Monday.' });
  keeps(2, /^Already checked and rated 7.5$/, { yes: 5 }, { quality: 7.5 });
  keeps(2, /^Better rating: 7.5, the other one 7.4$/, { quality: 7.4 }, { quality: 7.5 });
  keeps(2, /funny votes/, {}, { yes: 1 });
  keeps(2, /Visitors like/, { quality: 9 }, { yes: 9, no: 1 });
  keeps(2, /You put/, { quality: 9 }, { visible: 'shown' });
  keeps(2, /held back/, { quality: 9, is_held: 1 }, {});
});

test('good writing beats a slightly better rating, but not a much better one', () => {
  keeps(2, /^Better written: .*stuck together \(“intoa”\)/, { story: 'A man walks intoa bar.', quality: 8.2 }, { quality: 8 });
  keeps(1, /^Better rating/, { story: 'A man walks intoa bar.', quality: 9 }, { quality: 7.5 });
  keeps(2, /“Q:” and “A:” labels/, { story: 'Q: A man walks into a bar?' }, { story: 'A man walks into a bar?' });
  keeps(2, /ALL CAPITALS/, { story: 'A MAN WALKS INTO A BAR.', punchline: 'OUCH.' }, {});
});

test('notices a copy that stops before the end', () => {
  keeps(2, /^Complete: the other one leaves out “I was talking to the duck\.”$/, { story: LONG, punchline: 'The bartender says nothing.' },
    { story: `${LONG} The bartender says nothing.`, punchline: '"I was talking to the duck."' });
});

test('says every reason that agrees, and one of each kind', () => {
  const { why } = pick({ story: 'a man walks into a bar.', quality: 7 }, { quality: 9 });
  assert.deepStrictEqual(why, ['Better rating: 9, the other one 7', 'Better written: the other one has no capital letter at the start']);
});

test('riddles with the same question and another answer are two jokes', () => {
  const bulb = who => `How many ${who} does it take to change a light bulb?`;
  const a = { story: bulb('magicians'), punchline: 'Into what?' }, b = { story: bulb('Existentialists'), punchline: 'What light bulb?' };
  assert.strictEqual(pick(a, b).both, true);
  assert.ok(pick(a, b, 'duplicate').keep); // unless somebody already said they are the same
  assert.strictEqual(pick({}, {}, 'different').both, true);
  assert.strictEqual(pick({ story: "Knock-knock\nWho's there?\nBoo!", punchline: 'Boo who?' }, { story: "Knock knock\nWho's there?", punchline: 'July\n\nJuly who?' }).both, true);
  assert.ok(pick({ story: "Why couldn't the skeleton cross the road?", punchline: "He didn't have the guts." }, { story: "Q: Why didn't the skull cross the road?", punchline: "A: Because he didn`t have the guts!" }).keep);
});
