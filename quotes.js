// Repairs quotation marks and lost paragraphs in imported jokes, without AI. In one of the old
// collections a space slipped in before closing quotes (80? "), and where a new line was lost the
// next speaker is stuck to the closing quote (80? "He asked). Only spacing and the place of a
// quotation mark change, never words. If the quotes don't pair up, the text stays as it is.

// One paragraph, or null if its quotes can't be paired up with certainty
function pairQuotes(text) {
  const parts = text.split('"');
  if (parts.length % 2 === 0) return null;
  for (let i = 0; i < parts.length - 1; i++) {
    const before = parts[i], after = parts[i + 1], opening = i % 2 === 0;
    // word" and then a space can only be a closing quote; said, "Word can only be an opening one
    if (opening && /\S$/.test(before) && !/[(\[\-—:,'.!?…*]$/.test(before) && /^(\s|$)/.test(after)) return null;
    if (!opening && /[^.!?…\s]\s+$/.test(before)) return null;
    if (opening && /\d$/.test(before)) return null; // inches
    if (opening && /[,.!?]$/.test(before) && /^[a-z]/.test(after)) return null; // hard,"said: the opening quote is missing
    if (!opening && !before.trim()) return null;
  }
  return parts.map((part, i) => {
    if (i % 2) return '"' + part.trim() + '"';
    if (i === 0) return part;
    // Straight after a closing quote: a letter, or the next opening quote, means a lost new line
    const stuck = /^[A-Z]/.test(part) || (part === '' && i < parts.length - 1);
    return stuck && (part === '' || /[.!?…]\s*$/.test(parts[i - 1])) ? '\n\n' + part : part;
  }).join('');
}

// The quotes in the last paragraph
const last  = text => text.slice(text.lastIndexOf('\n') + 1);
const isOdd = text => (last(text).match(/"/g) || []).length % 2 === 1;
const pairs = text => pairQuotes(last(text));

const fixText = text => text.split(/(\n+)/).map(p => p.includes('"') ? pairQuotes(p) ?? p : p).join('');

// Cut at the wrong full stop: "Mrs. | Coolidge", "10. | 53 am"
const SPLIT_NAME = /(\b[A-Z]|\b(Mrs?|Ms|Dr|St|Jr)|\d)\.$/;
// The punchline is told, not spoken
const NARRATION = /^(Then|So|And|But|The|At|With|As|When|After|Just)?\s*(\w+\s+){0,3}(said|says|replie[sd]|asked|asks|answer(s|ed)|shout(s|ed)|yell(s|ed)|exclaim(s|ed)|respond(s|ed)|whisper(s|ed))\b/i;

function fixQuotes({ title, story, punchline }) {
  let s = String(story || ''), p = String(punchline || '');
  // The story was split from its punchline just before a closing quote, which belongs to the story
  if (p[0] === '"' && isOdd(s)) {
    const rest = p.slice(1).trimStart();
    const mustMove = /^"\s/.test(p) || (pairs(p) === null && pairs(p + '"') === null);
    if (mustMove && rest && (pairs(rest) !== null || pairs(rest + '"') !== null)) {
      s += '"';
      p = rest;
    }
  }
  // Someone is still speaking when the story ends, and the punchline is the rest of what they say
  if (isOdd(s) && !SPLIT_NAME.test(s) && /^[A-Za-z\d]/.test(p) && !NARRATION.test(p) && !/\n\s*\n/.test(p)
      && /[.!?…]$/.test(s) && /^[^"]*[\w.!?…,')*]"?[.!?]?$/.test(p) && pairs(s + '"') !== null) {
    s += '"';
    p = '"' + p + (p.includes('"') ? '' : '"');
  }
  // The end quote of the punchline is often cut off
  if (isOdd(p) && !isOdd(s) && /[.!?…]$/.test(p) && pairs(p + '"') !== null) p += '"';
  return { title, story: fixText(s), punchline: fixText(p) };
}

module.exports = { fixQuotes };
