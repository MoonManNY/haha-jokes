// Titles must not give the punchline away. Many imported jokes came with a title that names the
// answer ("Yodeling Lessons"). Those show the first words of the joke instead. The stored title stays
// as it is, so the admin page, search and every Undo still work with it.
const COMMON = new Set(`a an the and or but nor so if then than as of at by for from in into on onto off out over
under up down to with without about after again all also always any anybody anyone anything are aren't be because
been before being both can can't cannot could couldn't did didn't do does doesn't doing don't done each else even
ever every everybody everyone everything few get gets getting go goes going gone got had has hasn't have haven't
having he he'd he'll he's her here here's hers herself him himself his how i i'd i'll i'm i've is isn't it it'll it's
its itself just let let's like made make makes many may maybe me might mine more most much must my myself never no
nobody none not nothing now oh ok okay once one only other our ours own put really same say says said see she she'd
she'll she's should shouldn't some somebody someone something still such take tell that that's their them themselves
there there's these they they'd they'll they're they've thing things think this those through too two us very was
wasn't way we we'd we'll we're we've well were weren't what what's when where which while who who's whose why will
won't would wouldn't yes yet you you'd you'll you're you've your yours yourself
joke jokes funny good new old great best little big first last`.split(/\s+/));

const plain = s => String(s || '').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|[\u2018\u2019]/g, "'").replace(/&amp;/g, '&');
const wordsOf = s => plain(s).toLowerCase().match(/[a-z0-9]+(?:'[a-z]+)*/g) || [];
// "Yodeling", "yodels" and "yodel" count as the same word
const stem = w => {
  const s = w.replace(/'s?$/, '').replace(/'/g, '');
  return s.length < 5 ? s.replace(/([^s])s$/, '$1')
    : s.replace(/(?:ings?|ed|er|ers|ies|es|s|y|e)$/, '').replace(/([^aeiou])\1$/, '$1');
};
const same = (a, b) => a === b || (Math.min(a.length, b.length) >= 5 && (a.startsWith(b) || b.startsWith(a)));

// Found by reading: titles that give the punchline away in other words, or with a pun
const READ_BY_HAND = new Set([
  'Lone Bones', 'Screw Her Self', 'Time for the Wedding', 'An Eternity Is Just A Second', 'Calming Your Son',
  'Too Much Noise', 'False Teeth', "I Didn't Get Any Money This Time", 'Not Sticking!!', 'Stakes', 'Mee-ow!',
  "Marble, Stone, They're All the Same!", 'Agua, Porfavor.', 'Gulp, Gulp', "Don't Touch Me!",
  'Hard Math Problem', 'Be Bolder', 'Lollypop', 'Shakespeare', 'Be Quiet or Else', 'Mosquito', 'Bygones',
  "Women's Underwear", 'Oops', 'See Helen', 'Tick-Tock', 'The Biter Bit', "He Didn't Take Off", 'A Good Egg',
  'Mail Your Order', 'The Grammar Teacher', 'Search Engine', 'Once and Only Once', 'Bad Memory',
  'Mind the Cord', 'On the Move', 'Free Parking', 'Cold-Blooded', 'Rap Star', 'The Missing Letter',
  'Unbeatable', 'All Ears', 'Plant the Potatoes Now', 'I Could Never Before', 'Six More Months',
  'I Wish the Others Were Back'
]);

// True if the title was found by hand, or has a telling word that the punchline has too and the setup does not
function givesAway({ title, story, punchline }) {
  if (READ_BY_HAND.has(title)) return true;
  const oneLine = s => ` ${wordsOf(s).join(' ')} `;
  if (oneLine(title).trim() && oneLine(story).startsWith(oneLine(title))) return false; // the joke's own first words
  if (wordsOf(title).length > 1 && oneLine(punchline).includes(oneLine(title)) && !oneLine(story).includes(oneLine(title))) return true;
  const setup = wordsOf(story).map(stem), punch = wordsOf(punchline).map(stem);
  return wordsOf(title).filter(w => !COMMON.has(w)).map(stem)
    .some(t => t && punch.some(p => same(t, p)) && !setup.some(s => same(t, s)));
}

// The first words of the joke, as the importer writes them
function opening(story) {
  const w = String(story || '').split(/\s+/).filter(Boolean);
  return w.slice(0, 9).join(' ') + (w.length > 9 ? '…' : '');
}

// safe_title is one Claude wrote after reading the joke (joke-notes.json)
const safeTitle = joke => joke.safe_title || (joke.title && givesAway(joke) ? opening(joke.story) : joke.title);
const withSafeTitle = joke => {
  if (!joke) return joke;
  const { safe_title, ...rest } = joke;
  return { ...rest, title: safeTitle(joke) };
};

module.exports = { givesAway, safeTitle, withSafeTitle };
