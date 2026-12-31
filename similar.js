// Finds pairs of jokes with nearly the same text, with the same score as Postgres' similarity():
// the share of three-letter pieces two texts have in common. Comparing every joke with every other
// one inside the database took hours and kept the site from starting, so this runs here and only
// compares jokes that share some of their rarest pieces. No pair above the limit is missed.

function pieces(text) {
  const set = new Set();
  for (const word of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []) {
    const padded = `  ${word} `;
    for (let i = 0; i < padded.length - 2; i++) set.add(padded.slice(i, i + 3));
  }
  return set;
}

// jokes: [{ id, text }]. Returns [{ a, b, similarity }] with a < b, most alike first.
async function findSimilarPairs(jokes, limit = 0.65) {
  let last = Date.now();
  const pause = async () => { // lets the site answer visitors
    if (Date.now() - last < 25) return;
    await new Promise(setImmediate);
    last = Date.now();
  };
  const sets = [], count = new Map();
  for (let i = 0; i < jokes.length; i++) {
    sets.push(pieces(jokes[i].text));
    for (const p of sets[i]) count.set(p, (count.get(p) || 0) + 1);
    await pause();
  }
  // Number the pieces from rare to common
  const rank = new Map([...count].sort((x, y) => x[1] - y[1]).map(([p], i) => [p, i]));
  const items = [];
  for (let i = 0; i < jokes.length; i++) {
    if (sets[i].size) items.push({ id: jokes[i].id, p: Uint32Array.from(sets[i], x => rank.get(x)).sort() });
    await pause();
  }
  items.sort((x, y) => x.p.length - y.p.length);

  const byPiece = new Map(), pairs = [];
  for (let i = 0; i < items.length; i++) {
    const { id, p } = items[i];
    // Two texts above the limit always share one of these first, rarest pieces. Every text after
    // this one is at least as long, so fewer pieces are enough to be found by it.
    const first = p.length - Math.ceil(limit * p.length - 1e-9) + 1;
    const findable = p.length - Math.ceil(2 * limit / (1 + limit) * p.length - 1e-9) + 1;
    const seen = new Set();
    for (let k = 0; k < first; k++) {
      const list = byPiece.get(p[k]) || [];
      for (const j of list) if (items[j].p.length >= limit * p.length) seen.add(j);
      if (k < findable) {
        list.push(i);
        byPiece.set(p[k], list);
      }
    }
    for (const j of seen) {
      const q = items[j].p;
      const need = limit / (1 + limit) * (p.length + q.length);
      let x = 0, y = 0, same = 0;
      while (x < p.length && y < q.length && same + Math.min(p.length - x, q.length - y) >= need) {
        if (p[x] === q[y]) { same++; x++; y++; } else if (p[x] < q[y]) x++; else y++;
      }
      const similarity = same / (p.length + q.length - same);
      if (similarity > limit) pairs.push({ a: Math.min(id, items[j].id), b: Math.max(id, items[j].id), similarity });
    }
    await pause();
  }
  return pairs.sort((x, y) => y.similarity - x.similarity);
}

// Every joke the site has ever had, to compare a new one with. Keeps only numbers for the pieces, so
// thousands of jokes fit in a few MB, and one comparison with all of them takes milliseconds.
class KnownJokes {
  constructor() { this.jokes = []; this.numbers = new Map(); }

  // isNew: false leaves out pieces no known joke has, since they can't match anything
  toNumbers(text, isNew) {
    const list = [];
    let unknown = 0;
    for (const p of pieces(text)) {
      let n = this.numbers.get(p);
      if (n === undefined && isNew) this.numbers.set(p, n = this.numbers.size);
      if (n === undefined) unknown++; else list.push(n);
    }
    return { list: Uint32Array.from(list), size: list.length + unknown };
  }

  add(id, text) { this.jokes.push({ id, list: this.toNumbers(text, true).list }); }

  // The joke most like this text, as { id, similarity }, or null when none reaches the limit
  closest(text, limit) {
    const { list, size } = this.toNumbers(text, false);
    const mine = new Uint8Array(this.numbers.size);
    for (const n of list) mine[n] = 1;
    let best = null;
    for (const j of this.jokes) {
      const n = j.list.length;
      if (!n || Math.min(n, size) < limit * Math.max(n, size)) continue; // lengths too different
      let same = 0;
      for (let i = 0; i < n; i++) same += mine[j.list[i]];
      const similarity = same / (n + size - same);
      if (similarity >= limit && (!best || similarity > best.similarity)) best = { id: j.id, similarity };
    }
    return best;
  }
}

module.exports = { findSimilarPairs, KnownJokes, pieces };
