// Which jokes stay off the site while a quality bar is set (see applyQuality in db.js)
const MIN_VOTES = 10;  // visitors' votes count once a joke has this many
const LIKED = 0.6, DISLIKED = 0.3;

// jokes: { id, external_id, quality, visible, same, yes, no }, where yes and no are visitors' votes and
// same lists the external_ids of other tellings. Returns the ids to hide.
function lowQuality(jokes, bar) {
  const score = j => {
    if (j.visible === 'shown') return Infinity; // put back on the admin page
    const votes = j.yes + j.no;
    if (votes >= MIN_VOTES && j.yes / votes >= LIKED) return 10 + j.yes / votes;
    if (votes >= MIN_VOTES && j.yes / votes <= DISLIKED) return -1;
    return j.quality ?? bar; // not read yet: stays
  };
  // Tellings of one joke form a group, also when A names B and B names C
  const byId = new Map(jokes.map(j => [j.external_id, j]));
  const parent = new Map(jokes.map(j => [j, j]));
  const top = j => { while (parent.get(j) !== j) j = parent.get(j); return j; };
  for (const j of jokes) for (const other of j.same || []) {
    if (byId.has(other)) parent.set(top(byId.get(other)), top(j));
  }
  const best = new Map();
  for (const j of jokes) {
    const g = top(j), b = best.get(g);
    if (!b || score(j) > score(b)) best.set(g, j);
  }
  return jokes.filter(j => score(j) < bar || (best.get(top(j)) !== j && score(j) !== Infinity)).map(j => j.id);
}

module.exports = { lowQuality, MIN_VOTES, LIKED };
