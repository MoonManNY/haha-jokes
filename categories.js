// One name for each kind of joke. The collections we import from use different names for the
// same thing ("Animal" and "Animals"), so every name goes through categoryName().

// Name to keep: other names that mean the same
const SAME = {
  'Animals':         [],
  'At Work':         ['Office Jokes', 'Work'],
  'Bar':             [],
  'Blonde':          ['Blond'],
  'Computers':       ['Tech', 'Technology'],
  'Dad Jokes':       [],
  'Family':          ['Family, Parents'],
  'Knock-Knock':     [],
  'Lawyers':         [],
  'Light Bulbs':     [],
  'Misc':            ['Miscellaneous', 'Other / Misc', 'Other', 'General'],
  'News / Politics': ['Political', 'Politics'],
  'Puns':            [],
  'Relationships':   ['Love & Romance'],
  'Religion':        ['Religious', 'Faith'],
  'Yo Mama':         ['Yo Momma']
};
// Names with no double today. Listed so that a new "Sport" or "Police" joins them.
const SINGLE = ['Anti-Jokes', 'Aviation', 'Blind Jokes', 'Business', 'Children', 'Christmas', 'Chuck Norris',
  'Classic', 'Clean', 'College', 'Crazy Jokes', 'Dark', 'Deep Thoughts', 'English', 'Ethnic Jokes', 'Farmers',
  'Food Jokes', 'Gross', 'Heaven and Hell', 'Holidays', 'Idiots', 'Insults', 'Marriage', 'Medical', 'Men',
  'Men / Women', 'Military', 'Money', 'Music', 'Old Age', 'One Liners', 'Police Jokes', 'Programming', 'Reddit',
  'Redneck', 'Riddles', 'School', 'Science', 'Sex', 'Spooky', 'Sports', 'State Jokes', 'Women'];

// Ignores capitals, spaces, punctuation, a final "jokes" and a plural s
const key = name => name.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/(.)jokes?$/, '$1').replace(/s$/, '');

const NAMES = new Map();
for (const name of SINGLE) NAMES.set(key(name), name);
for (const [name, others] of Object.entries(SAME)) for (const n of [name, ...others]) NAMES.set(key(n), name);

// The name to store. A name we don't know stays as it is.
function categoryName(name) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  return NAMES.get(key(clean)) || clean || 'Misc';
}

module.exports = { categoryName };
