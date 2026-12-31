// Which jokes the site may choose for an email. John's rule (2026-12-31): emails should be funny, but not as
// offensive as some of the jokes on the site. Only jokes that Claude has read can be judged, so the others
// never get in. Jokes that visitors send to a friend are their own choice and are not checked here.
const NOT_ABOUT = new Set(['sex', 'sexuality', 'race', 'nationality', 'religion', 'politics', 'real person', 'disability',
  'cheating', 'drugs', 'swearing', 'gender', 'violence']);
const NOT_THIS_HUMOR = new Set(['stereotype', 'innuendo', 'insult', 'dark', 'gross']);
// Mild ones that the reading run let through, but that don't belong in somebody's inbox
const NOT_THESE_WORDS = /\b(?:blondes?|rednecks?|hillbill(?:y|ies)|polacks?|retard\w*|hell|damn\w*|ass(?:es)?|suicide)\b/i;
const MAX_EDGE = 2;     // of 10
const MIN_QUALITY = 8;  // of 10

// scan: what the reading run noted about a joke (joke-scans.json)
function isMild(joke, scan) {
  return !!scan && scan.advice === 'keep' && !scan.adult && scan.tone === 'clean' && scan.age === 'all' &&
    scan.ratings?.edge <= MAX_EDGE &&
    !(scan.sensitive || []).some(s => NOT_ABOUT.has(s)) &&
    !(scan.humor || []).some(h => NOT_THIS_HUMOR.has(h)) &&
    !NOT_THESE_WORDS.test(`${joke.title} ${joke.category} ${joke.story} ${joke.punchline}`);
}

// What visitors say counts for more than Claude's rating, once a few of them have answered.
// null: they don't like it.
function emailScore({ quality, liked, not_count }) {
  const votes = liked + not_count;
  if (votes < 3) return quality;
  return liked > not_count ? quality + liked / votes : null;
}

module.exports = { isMild, emailScore, MIN_QUALITY };
