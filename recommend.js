// What to do with two jokes that look alike: which copy stays, or both when they are different jokes, and why.
// Only fixed rules, no AI, so it costs nothing and gives the same answer every time.
const { cleanJoke, isVisible } = require('./cleanup');
const { pieces } = require('./similar');
const { LIKED, MIN_VOTES } = require('./quality');

const whole = j => `${j.story} ${j.punchline || ''}`;
const words = text => text.toLowerCase().replace(/[’'`]/g, '').match(/[\p{L}\p{N}]+/gu) || [];
const count = j => words(whole(j)).length;
const cut = (text, n = 60) => { const t = text.replace(/\s+/g, ' ').trim().replace(/^["“”'\s]+|["“”'\s]+$/g, ''); return t.length > n ? t.slice(0, n).trim() + '…' : t; };

// How much of a text (its three-letter pieces) also is in another one, from 0 to 1
function share(text, other) {
  const p = pieces(text), q = pieces(other);
  return p.size ? [...p].filter(x => q.has(x)).length / p.size : 1;
}

// The last words of a joke. The punchline can start at another place in each copy, so this looks at both parts.
const ending = j => j.punchline || j.story.split(/\n+/).pop();

// How much of the other copy's ending is in this one, by its words or, when those are spelled in another way, their pieces
function hasEnding(j, other) {
  const mine = new Set(words(whole(j))), end = words(ending(other));
  return Math.min(end.length ? end.filter(w => mine.has(w)).length / end.length : 1, share(ending(other), whole(j)));
}

// Riddles often share the question and have another answer: those are two jokes. A long story that is
// told nearly the same way is one joke, also when its last line is worded differently.
// Only the words in the answer that aren't in the question count, so "a light bulb" says nothing in a light bulb joke.
const SHORT = 40, SAME_ANSWER = 0.75;
const LITTLE = new Set('a an the and to of in on is it was he she his her you i that with for at as my not but are they one because so do does did q what who'.split(' '));
function answerIn(j, other) {
  const asked = new Set(words(j.story)), end = words(ending(j));
  const news = end.filter(w => !LITTLE.has(w) && !asked.has(w));
  return news.length ? share(news.join(' '), whole(other)) : share(end.join(' '), ending(other));
}
function differentJokes(a, b) {
  if (Math.min(count(a), count(b)) >= SHORT) return false;
  return Math.max(answerIn(a, b), answerIn(b, a)) < SAME_ANSWER;
}

// Words that are stuck together in this text and apart in the other one, like "theking"
function stuck(j, other) {
  const theirs = words(whole(other)), known = new Set(theirs), apart = new Set();
  for (let i = 1; i < theirs.length; i++) if (LITTLE.has(theirs[i - 1]) || LITTLE.has(theirs[i])) apart.add(theirs[i - 1] + theirs[i]);
  return words(whole(j)).find(w => !known.has(w) && apart.has(w));
}

// What is wrong with how a joke is written, in words for the admin page
function flaws(j, other) {
  const text = whole(j), letters = text.match(/\p{L}/gu) || [], found = [];
  const glued = stuck(j, other);
  if (glued) found.push(`words stuck together (“${glued}”)`);
  if (isVisible(j, cleanJoke(j))) found.push('stray line breaks, spaces or quotation marks');
  if (letters.length > 20 && letters.filter(c => c !== c.toLowerCase()).length > letters.length * 0.6) found.push('ALL CAPITALS');
  if (/^[^\p{L}\p{N}]*\p{Ll}/u.test(j.story)) found.push('no capital letter at the start');
  if (/^\s*(q|a)\s*[:.]/im.test(j.story) || /^\s*a\s*[:.]\s/i.test(j.punchline || '')) found.push('“Q:” and “A:” labels');
  if (/''|``|==+>|&\w+;|<\/?\w+>|\uFFFD|â[^\sa-z]/.test(text)) found.push('odd characters');
  if (/\.{4,}|[!?]{3,}/.test(text)) found.push('too many dots or marks');
  if ((text.match(/["“”]/g) || []).length % 2) found.push('a missing quotation mark');
  if ((text.match(/\(/g) || []).length > (text.match(/\)/g) || []).length) found.push('a missing bracket');
  if (!/[.!?…"”'’)\]*]\s*$/.test(ending(j))) found.push('no full stop at the end');
  return found;
}

const liked = j => (j.yes + j.no >= MIN_VOTES ? j.yes / (j.yes + j.no) : 0);

// The first rule that sees a difference decides, so the order is what matters most. Each gives a number for a copy
// (more is better), looks at the other copy too, and may ask for a minimum difference. The later rules that agree
// are named as well, except the last ones and a second one of the same kind.
const rated = (k, r) => r.quality ? `Better rating: ${k.quality}, the other one ${r.quality}` : `Already checked and rated ${k.quality}`;
const longer = (k, r) => `More complete: ${count(k)} words, the other one ${count(r)}`;
const EXTRA = /^[^\p{L}]*(moral|send (this|it)? ?to|only in|this is a true|and (those of )?you)\b/iu; // added after the joke is over
const LEAD_IN = 30; // a punchline with more words than this still has a part of the story in it
const RULES = [
  { score: j => j.is_held ? 0 : 1, why: () => 'The other one is held back from the site' },
  { score: j => j.visible === 'shown' ? 1 : 0, why: () => 'You put this one back on the site before' },
  { score: j => j.media ? 1 : 0, why: () => 'This one has a recording or a video' },
  { score: j => liked(j) >= LIKED ? 1 : 0, why: () => 'Visitors like this one' },
  { kind: 'rating', score: j => j.quality ?? NaN, min: 1, why: rated },
  { kind: 'length', score: (j, o) => hasEnding(j, o) < 0.5 && hasEnding(o, j) >= 0.5 && !EXTRA.test(ending(o)) ? 0 : 1,
    why: k => `Complete: the other one leaves out “${cut(ending(k))}”` },
  { kind: 'length', score: count, min: (k, r) => Math.max(5, count(r) * 0.15), why: longer },
  { score: (j, o) => -flaws(j, o).length, why: (k, r) => {
    const mine = flaws(k, r);
    return `Better written: the other one has ${flaws(r, k).filter(f => !mine.includes(f)).slice(0, 2).join(' and ')}`;
  } },
  { kind: 'length', score: count, min: (k, r) => Math.max(3, count(r) * 0.05), why: longer },
  { score: j => words(j.punchline || '').length > LEAD_IN ? 0 : 1, why: () => 'Better laid out: the other one has part of the story in its punchline' },
  { score: j => j.repair === 'applied' ? 1 : 0, why: () => 'Its text is already repaired' },
  { kind: 'rating', score: j => j.quality ?? 0, why: rated },
  { score: j => j.yes, why: (k, r) => `More funny votes: ${k.yes}, the other one ${r.yes}` },
  { last: true, score: j => whole(j).replace(/[^\p{L}\p{N}]/gu, '').length, why: () => 'Nearly the same, and this text is slightly longer' },
  { last: true, score: j => -j.id, why: () => 'Equally good, so the older one stays' }
];

// a, b: { id, story, punchline, is_held, quality, yes, no, visible, repair, media }. verdict: 'duplicate' or 'different' when
// somebody (or the reading) already said so. Returns { keep, remove, why } or, for two different jokes,
// { both: true, why }, where why is a list of sentences and the first one decided.
function recommend(a, b, verdict = null) {
  if (verdict === 'different') return { both: true, why: ['Already marked as two different jokes'] };
  if (verdict !== 'duplicate' && differentJokes(a, b)) return { both: true, why: ['Different jokes: they start alike, but the endings are not the same'] };
  let keep = null, remove = null;
  const why = [], kinds = new Set();
  for (const rule of RULES) {
    if (keep && (rule.last || kinds.has(rule.kind) || why.length === 3)) continue;
    const x = rule.score(a, b), y = rule.score(b, a);
    if (Number.isNaN(x - y) || x === y) continue;
    const [k, r] = x > y ? [a, b] : [b, a];
    const min = typeof rule.min === 'function' ? rule.min(k, r) : rule.min || 0;
    if (Math.abs(x - y) < min || (keep && k !== keep)) continue;
    keep = k; remove = r;
    why.push(rule.why(k, r));
    if (rule.kind) kinds.add(rule.kind);
  }
  return { keep, remove, why };
}

module.exports = { recommend, flaws, differentJokes };
