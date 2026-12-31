// Claude's answers to John's notes and to reported jokes. The daily run saves them in joke-fixes.json on
// its own branch, and the site reads that file from there, so an answer needs no new version of the site.
// Everything in it is only shown on the admin page: a new text waits there until John approves it.
const { applyFixes } = require('./db');
const { cleanJoke } = require('./cleanup');

const BRANCH = 'claude/project-thread-zlok6n';
const SOURCE = `https://raw.githubusercontent.com/MoonManNY/haha-jokes/${BRANCH}/joke-fixes.json`;
const VERDICTS = ['fine', 'repair', 'remove'];
const words = (x, max) => typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : undefined;

// One answer as the database wants it, or null when it isn't one
function checked(f) {
  if (!f || !Number.isInteger(f.id) || typeof f.asked !== 'string' || isNaN(Date.parse(f.asked)) || !/^[0-9a-f]{32}$/.test(f.was)) return null;
  const answer = words(f.answer, 3000), verdict = VERDICTS.includes(f.verdict) ? f.verdict : undefined;
  let story = words(f.story, 5000), punchline = words(f.punchline, 1000);
  if (story && punchline) ({ story, punchline } = cleanJoke({ title: 'x', story, punchline }));
  else story = punchline = undefined;
  return answer || story ? { id: f.id, asked: f.asked, was: f.was, story, punchline, answer, verdict } : null;
}

let failed = false;
async function readAnswers() {
  try {
    const res = await fetch(SOURCE, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`GitHub said ${res.status}`);
    const list = await res.json();
    if (!Array.isArray(list)) throw new Error('not a list');
    const n = await applyFixes(list.map(checked).filter(Boolean));
    if (n) console.log(`[Answers] Stored ${n} new answers from Claude`);
    failed = false;
  } catch (e) {
    if (!failed) console.warn('[Answers] Could not read them, trying again every 10 minutes:', e.message);
    failed = true;
  }
}

module.exports = { readAnswers, checked };
