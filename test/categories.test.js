const test = require('node:test');
const assert = require('node:assert');
const { categoryName } = require('../categories');
const classics = require('../classics');

// Every category on the live site on 2026-12-29
const LIVE = ["Animal","Animals","At Work","Aviation","Bar","Bar Jokes","Blind Jokes","Blond","Blonde","Blonde Jokes","Business","Children","Christmas","Chuck Norris","Classic","College","Computers","Crazy Jokes","Dad Jokes","Dark","Deep Thoughts","English","Ethnic Jokes","Faith","Family","Family, Parents","Farmers","Food Jokes","Gross","Heaven and Hell","Holidays","Idiots","Insults","Knock-Knock","Lawyer","Lawyers","Lightbulb","Light Bulbs","Love & Romance","Marriage","Medical","Men","Men / Women","Military","Misc","Miscellaneous","Money","Music","News / Politics","Office Jokes","Old Age","One Liners","Other / Misc","Police Jokes","Political","Programming","Pun","Puns","Redneck","Relationships","Religion","Religious","School","Science","Sex","Spooky","Sports","State Jokes","Tech","Women","Yo Mama","Yo Momma"];

test('combines exactly the doubles on the live site', () => {
  const groups = {};
  for (const c of LIVE) (groups[categoryName(c)] ||= []).push(c);
  assert.deepStrictEqual(Object.fromEntries(Object.entries(groups).filter(([to, from]) => from.join() !== to)), {
    'Animals': ['Animal', 'Animals'],
    'At Work': ['At Work', 'Office Jokes'],
    'Bar': ['Bar', 'Bar Jokes'],
    'Blonde': ['Blond', 'Blonde', 'Blonde Jokes'],
    'Computers': ['Computers', 'Tech'],
    'Family': ['Family', 'Family, Parents'],
    'Lawyers': ['Lawyer', 'Lawyers'],
    'Light Bulbs': ['Lightbulb', 'Light Bulbs'],
    'Misc': ['Misc', 'Miscellaneous', 'Other / Misc'],
    'News / Politics': ['News / Politics', 'Political'],
    'Puns': ['Pun', 'Puns'],
    'Relationships': ['Love & Romance', 'Relationships'],
    'Religion': ['Faith', 'Religion', 'Religious'],
    'Yo Mama': ['Yo Mama', 'Yo Momma']
  });
  assert.strictEqual(Object.keys(groups).length, 55);
});

test('catches spellings that have not come up yet', () => {
  for (const [from, to] of [['animals ', 'Animals'], ['Lawyer Jokes', 'Lawyers'], ['Knock-knock', 'Knock-Knock'],
    ['Dad', 'Dad Jokes'], ['General', 'Misc'], ['Sport', 'Sports'], ['', 'Misc'], [null, 'Misc']]) {
    assert.strictEqual(categoryName(from), to);
  }
});

test('keeps new categories and does not change a name twice', () => {
  assert.strictEqual(categoryName('Space Travel'), 'Space Travel');
  assert.strictEqual(categoryName('Jokes'), 'Jokes');
  for (const c of [...LIVE, ...classics.map(j => j.category)]) assert.strictEqual(categoryName(categoryName(c)), categoryName(c));
});
