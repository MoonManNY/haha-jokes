// Which jokes stand on the dad pages: the category Dad Jokes, and the jokes in dad-picks.json, listed by their
// number at the source. The picks are dad jokes that sit in other categories. They keep their place there too.
// A pick also stays on the site when its rating is under the quality bar: that rating is half "how funny is it",
// and a good dad joke is supposed to get a groan (quality.js).
const picks = require('./dad-picks.json');
const picked = new Set(picks);
const isPicked = joke => picked.has(joke.external_id);
const isDad = joke => joke.category === 'Dad Jokes' || isPicked(joke);

module.exports = { picks, isPicked, isDad };
