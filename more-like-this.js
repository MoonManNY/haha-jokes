// Finds jokes of the same kind, and the types of humor visitors can pick from. Both use what was noted
// while reading each joke (joke_scans in db.js), so a joke nobody has read yet is never suggested.

const MIN_ALIKE = 0.12; // below this, two jokes have too little in common
const MAX_ALIKE = 50;   // jokes suggested for one joke

// Every type visitors can pick, and the notes that belong to it (see the humor list in the scans).
// Stereotypes are left out on purpose: they count for "More like this", but are nothing to browse by.
const HUMOR = [
  { id: 'puns',       name: 'Puns',            emoji: '🥁', notes: ['pun'] },
  { id: 'twists',     name: 'Twists',          emoji: '😲', notes: ['twist'] },
  { id: 'mix-ups',    name: 'Mix-ups',         emoji: '🙃', notes: ['misunderstanding', 'literal'] },
  { id: 'irony',      name: 'Irony',           emoji: '😏', notes: ['irony'] },
  { id: 'burns',      name: 'Insults',         emoji: '🔥', notes: ['insult', 'sarcasm'] },
  { id: 'worse',      name: 'It gets worse',   emoji: '📈', notes: ['topper', 'exaggeration'] },
  { id: 'clever',     name: 'Clever logic',    emoji: '🧠', notes: ['logic'] },
  { id: 'silly',      name: 'Silly',           emoji: '🤪', notes: ['absurd', 'slapstick', 'prank'] },
  { id: 'satire',     name: 'Satire',          emoji: '🎩', notes: ['satire', 'parody'] },
  { id: 'true',       name: 'So true',         emoji: '🎯', notes: ['observation'] },
  { id: 'innuendo',   name: 'Innuendo',        emoji: '😉', notes: ['innuendo'] },
  { id: 'dark',       name: 'Dark',            emoji: '🌑', notes: ['dark'] },
  { id: 'gross',      name: 'Gross',           emoji: '🤢', notes: ['gross'] }
];
const humorNotes = id => HUMOR.find(h => h.id === id)?.notes || null;

// "dog" and "Dogs" are one subject, and so are "car crash" and "car crashes"
const single = w => w.length < 4 || /(?:ss|us|is)$/.test(w) ? w
  : w.replace(/([^aeiou])ies$/, '$1y').replace(/(ch|sh|x|ss)es$/, '$1').replace(/s$/, '');
const wordsOf = text => (String(text || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/'s\b/g, '')
  .match(/[\p{L}\p{N}]+/gu) || []).map(single);
const subject = topic => wordsOf(topic).join(' ');

// How much each kind of note says about a joke
const WEIGHT = { topic: 3, category: 2, humor: 2, site: 1, format: 1, tone: 0.5, age: 0.5 };
const TOO_WIDE = new Set(['Misc', 'Reddit', 'Classic', 'Crazy Jokes', 'Clean', 'English']);

function notesOf({ scan, category, title, story, punchline }, subjects) {
  const notes = [];
  if (scan) {
    for (const t of scan.topics || []) notes.push(`topic:${subject(t)}`);
    for (const c of scan.categories || []) if (!TOO_WIDE.has(c)) notes.push(`category:${c}`);
    for (const h of scan.humor || []) notes.push(`humor:${h}`);
    for (const k of ['format', 'tone', 'age']) if (scan[k]) notes.push(`${k}:${scan[k]}`);
  } else {
    // Nobody has read this one yet: look for the known subjects in its words
    const words = wordsOf(`${title} ${story} ${punchline}`);
    words.forEach((w, i) => { for (const s of [w, `${w} ${words[i + 1]}`]) if (subjects.has(s)) notes.push(`topic:${s}`); });
  }
  if (category && !TOO_WIDE.has(category)) notes.push(`site:${category}`);
  return new Set(notes);
}

class JokeFinder {
  // jokes: [{ id, external_id, category, scan }], all of them read
  constructor(jokes) {
    this.jokes = jokes.map(j => ({ id: j.id, external_id: j.external_id, same: j.scan.same || [], notes: notesOf(j) }));
    this.count = new Map();
    for (const { notes } of this.jokes) for (const n of notes) this.count.set(n, (this.count.get(n) || 0) + 1);
    this.subjects = new Set([...this.count].filter(([n, c]) => c > 1 && n.startsWith('topic:')).map(([n]) => n.slice(6)));
    for (const j of this.jokes) j.size = this.size(j.notes);
  }

  // The rarer a note, the more two jokes that share it have in common
  worth(note) {
    return WEIGHT[note.split(':', 1)[0]] * Math.log((this.jokes.length + 1) / (this.count.get(note) || 1));
  }
  size(notes) { let sum = 0; for (const n of notes) sum += this.worth(n); return sum; }

  // The ids of jokes like this one, most alike first. Other tellings of the same joke are left out.
  alike(joke) {
    const notes = notesOf(joke, this.subjects), size = this.size(notes), same = joke.scan?.same || [];
    const worth = new Map([...notes].map(n => [n, this.worth(n)]));
    const found = [];
    for (const j of this.jokes) {
      if (j.id === joke.id || same.includes(j.external_id) || j.same.includes(joke.external_id)) continue;
      let shared = 0;
      for (const n of j.notes) shared += worth.get(n) || 0;
      const score = shared / Math.sqrt(size * j.size || 1);
      if (score >= MIN_ALIKE) found.push({ id: j.id, score });
    }
    return found.sort((a, b) => b.score - a.score || a.id - b.id);
  }
}

module.exports = { HUMOR, humorNotes, JokeFinder, MAX_ALIKE };
