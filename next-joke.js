// Picks the next joke from a short note about every joke on the site, kept in memory, so the database
// doesn't have to sort all of them for every visitor.
class JokePool {
  // rows: { id, external_id, category, is_nsfw, is_hot, quality, humor }
  constructor(rows) {
    this.jokes = rows.map(r => ({ ...r, humor: [].concat(r.humor || []) }));
  }

  // The id of a joke the visitor hasn't seen, or null. categories and humor are lists of names, or null for all.
  // only is a Set of external_ids to choose from.
  // Jokes Claude has checked come before the others, and the better a joke, the more often it comes up:
  // one with quality 9 about 3 times as often as one with 8. Among the others the hot ones come first.
  pick({ seen, adult = false, categories = null, humor = null, only = null }, random = Math.random) {
    let best = null, bestTier = -1, bestKey = 0;
    for (const j of this.jokes) {
      if (j.is_nsfw !== (adult ? 1 : 0) || seen.has(j.id)) continue;
      if (categories && !categories.includes(j.category)) continue;
      if (humor && !j.humor.some(h => humor.includes(h))) continue;
      if (only && !only.has(j.external_id)) continue;
      const checked = j.quality !== null;
      const tier = checked ? 2 : j.is_hot ? 1 : 0;
      if (tier < bestTier) continue;
      // The highest key wins, and a joke's chance is in proportion to e^quality
      const key = Math.log(1 - random()) * (checked ? Math.exp(7 - j.quality) : 1);
      if (tier > bestTier || key > bestKey) { best = j; bestTier = tier; bestKey = key; }
    }
    return best && best.id;
  }
}

// Up to 3 of the categories a visitor liked most. names has one entry for each joke they liked.
function favorites(names) {
  const count = new Map();
  for (const n of names) count.set(n, (count.get(n) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);
}

module.exports = { JokePool, favorites };
