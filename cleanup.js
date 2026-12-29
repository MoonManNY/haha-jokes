// Cleans up a joke's text: stray line breaks, quotation marks and lost paragraphs, missing spaces.
// Only spacing and quotation marks change. Used for every new joke and for "Fix all" on the admin page.
const { fixJoke } = require('./linebreaks');
const { fixQuotes } = require('./quotes');
const { fixSpaces } = require('./spelling');

const oneLine = text => String(text || '').replace(/\s+/g, ' ').trim();
const letters = joke => (joke.story + joke.punchline).replace(/[\s"]/g, '');

function cleanOnce(joke) {
  const before = fixJoke(joke);
  const after  = fixSpaces(fixQuotes(before));
  if (letters(after) !== letters(before)) return before; // never lose words, even if a rule is wrong

  // Most titles are the first words of the story, so they get the repaired words
  const start = before.title.replace(/\s*…$/, '');
  if (start !== before.title && oneLine(before.story).startsWith(start)) {
    after.title = oneLine(after.story).split(' ').slice(0, 9).join(' ') + '…';
  }
  return after;
}

// One repair can make the next one possible, so it runs until nothing changes
function cleanJoke(joke) {
  let result = cleanOnce(joke);
  for (let i = 0; i < 3; i++) {
    const next = cleanOnce(result);
    if (['title', 'story', 'punchline'].every(f => next[f] === result[f])) break;
    result = next;
  }
  return result;
}

// True if a reader can see the difference, not just spaces at the end of a line
function isVisible(before, after) {
  const seen = text => String(text || '').replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return ['story', 'punchline'].some(f => seen(before[f]) !== seen(after[f]));
}

module.exports = { cleanJoke, isVisible };
