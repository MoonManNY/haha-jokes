// Some jokes have no real punchline: they are lists, signs, laws or poems, and what is stored as the punchline
// is only the last item. Those (jokes.no_punch) are shown to visitors as one text, with an empty punchline.
// The two stored parts stay as they are, so repairs, Undo and the search for duplicates still work.
const { safeTitle } = require('./titles');

function joined(story, punchline) {
  story = String(story).trimEnd();
  let last = String(punchline).trim().replace(/\n\s*\d{1,2}[.)]?$/, ''); // a number left over from the next item
  const open = /^['"\u201d]+(?:\s|$)/.test(last); // the closing quote of the item before it
  if (open) return story + last;
  // "7." and "Q:" belong in front of the last item, and a text without line breaks goes on in the same line
  if (/(?:^|\s)(?:\d{1,3}\s?[.):]|#\d+:?|[QA]\s?[.:])$/.test(story) || !story.includes('\n')) return `${story} ${last}`;
  if (/[a-z0-9,]$/.test(story) && /^[a-z]/.test(last)) return `${story} ${last}`; // the middle of a sentence
  const blank = (story.match(/\n\s*\n/g) || []).length, all = (story.match(/\n\s*(?=\S)/g) || []).length;
  return story + (blank > all / 2 ? '\n\n' : '\n') + last;
}

// What a visitor gets to see of a joke
function asShown(joke) {
  if (!joke) return joke;
  const { no_punch, ...rest } = joke;
  if (!no_punch || !joke.punchline) return rest;
  const { safe_title, ...j } = rest;
  return { ...j, title: safeTitle(joke), story: joined(joke.story, joke.punchline), punchline: '' };
}

module.exports = { asShown, joined };
