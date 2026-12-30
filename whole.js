// Some jokes have no real punchline: they are lists, signs, laws or poems, and what is stored as the punchline
// is only the last item. Those (jokes.no_punch) are shown to visitors as one text, with an empty punchline.
// The two stored parts stay as they are, so repairs, Undo and the search for duplicates still work.
const { safeTitle } = require('./titles');
const { joined } = require('./public/whole-text');

// What a visitor gets to see of a joke
function asShown(joke) {
  if (!joke) return joke;
  const { no_punch, ...rest } = joke;
  if (!no_punch || !joke.punchline) return rest;
  const { safe_title, ...j } = rest;
  return { ...j, title: safeTitle(joke), story: joined(joke.story, joke.punchline), punchline: '' };
}

module.exports = { asShown, joined };
