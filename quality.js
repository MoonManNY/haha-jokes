// Which jokes stay off the site while a quality bar is set (see applyQuality in db.js)
const { cleanJoke, isVisible } = require('./cleanup');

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

// Which of two copies of a joke stays, and why. The first thing that differs decides, so of several
// copies it is always the same one that wins.
const BETTER = [
  [j => j.is_held ? 0 : 1, () => 'The other one is held back from the site'],
  [j => j.visible === 'shown' ? 1 : 0, () => 'You put this one back on the site before'],
  [j => j.yes + j.no >= MIN_VOTES && j.yes / (j.yes + j.no) >= LIKED ? 1 : 0, () => 'Visitors like this one'],
  [j => j.quality ?? 0, (a, b) => b.quality ? `Better rating: ${a.quality} against ${b.quality}` : `Already checked and rated ${a.quality}`],
  [j => j.repair === 'applied' ? 1 : 0, () => 'Its text is already repaired'],
  [j => j.yes, (a, b) => `More funny votes: ${a.yes} against ${b.yes}`],
  [j => isVisible(j, cleanJoke(j)) ? 0 : 1, () => 'Cleaner text'],
  [j => (j.story + j.punchline).replace(/[^\p{L}\p{N}]/gu, '').length, () => 'More complete text'],
  [j => -j.id, () => 'Both are the same, so the older one stays']
];

function pickBetter(a, b) {
  for (const [score, why] of BETTER) {
    const x = score(a), y = score(b);
    if (x !== y) return x > y ? { keep: a, remove: b, why: why(a, b) } : { keep: b, remove: a, why: why(b, a) };
  }
}

module.exports = { lowQuality, pickBetter, MIN_VOTES };
