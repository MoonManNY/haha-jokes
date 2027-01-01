// Which jokes stay off the site while a quality bar is set (see applyQuality in db.js)
const MIN_VOTES = 10;  // visitors' votes count once a joke has this many
const { isPicked } = require('./dad-list');
const LIKED = 0.6, DISLIKED = 0.3;

// jokes: { id, external_id, quality, visible, same, yes, no }, where yes and no are visitors' votes and
// same lists the external_ids of other tellings. Returns the ids to hide.
// gone: true marks a joke a person took off the site. It never comes back here, but it still counts as a telling:
// one that isn't better than it stays hidden too, instead of taking its place.
// pairs: the decided duplicates, { a, b, kept }, with joke ids. The copy that was kept wins from the other tellings.
function lowQuality(jokes, bar, pairs = []) {
  const score = j => {
    if (j.visible === 'shown') return Infinity; // put back on the admin page
    const votes = j.yes + j.no;
    if (votes >= MIN_VOTES && j.yes / votes >= LIKED) return 10 + j.yes / votes;
    if (votes >= MIN_VOTES && j.yes / votes <= DISLIKED) return -1;
    const quality = j.quality ?? bar; // not read yet: stays
    return isPicked(j) ? Math.max(quality, bar) : quality;
  };
  // Tellings of one joke form a group, also when A names B and B names C
  const byId = new Map(jokes.map(j => [j.external_id, j]));
  const parent = new Map(jokes.map(j => [j, j]));
  const top = j => { while (parent.get(j) !== j) j = parent.get(j); return j; };
  for (const j of jokes) for (const other of j.same || []) {
    if (byId.has(other)) parent.set(top(byId.get(other)), top(j));
  }
  const byNumber = new Map(jokes.map(j => [j.id, j])), kept = new Set();
  for (const { a, b, kept: k } of pairs) {
    if (byNumber.has(a) && byNumber.has(b)) parent.set(top(byNumber.get(a)), top(byNumber.get(b)));
    if (k) kept.add(k);
  }
  const wins = (j, b) => kept.has(j.id) !== kept.has(b.id) ? kept.has(j.id) : score(j) > score(b);
  const best = new Map(), lost = new Map(); // of each joke: the best telling on the site, and the best score taken off it
  for (const j of jokes) {
    const g = top(j), b = best.get(g);
    if (j.gone) lost.set(g, Math.max(lost.get(g) ?? -1, score(j)));
    else if (!b || wins(j, b)) best.set(g, j);
  }
  return jokes.filter(j => !j.gone && (score(j) < bar || (score(j) !== Infinity
    && (best.get(top(j)) !== j || (!kept.has(j.id) && score(j) <= (lost.get(top(j)) ?? -Infinity)))))).map(j => j.id);
}

module.exports = { lowQuality, MIN_VOTES, LIKED };
