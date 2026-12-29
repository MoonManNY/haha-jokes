// Repairs line breaks that came along when jokes were copied from old emails and web pages, where
// every line was cut at a fixed width. Breaks that belong to the joke (dialogue, lists, poems,
// paragraphs) stay. When it isn't clear, the break stays. Only spacing ever changes, never words.

const LIST_ITEM    = /^(?:[-*•·>~+=#_|%]|\(?\d{1,4}[.):-]|\(?[a-zA-Z][.)]\s|\d{1,2}:\d{2})/;
const SPEAKER      = /^["“']?[A-Z0-9][\w.'’#]*(?: [\w.'’#]+){0,3}\s?:/;   // "Doctor:", "1st Officer:"
const ANY_SPEAKER  = new RegExp(SPEAKER.source, 'i');
const CODE         = /[{};]\s*(?:\/\/.*)?$/gm;
const OPENS_QUOTE  = /^["“]/;
const LOWERCASE    = /^[a-z]/;
const SENTENCE_END = /[.!?:;…]["”'’)\]*]*$/;
// Nobody ends a line on one of these by choice
const DANGLING     = /(?:^|\s)(?:an?|the|of|to|in|on|at|by|for|from|with|and|or|but|as|if|than|that|which|who|whose|because|is|are|was|were|be|been|am|has|have|had|will|would|could|should|can|his|her|their|my|your|our|its|he|she|they|we|i|into|about|so|very|not|this|these|those|mrs?\.|dr\.|ms\.)$/i;

const firstWord = line => line.split(/\s+/)[0];
const lastWord  = line => line.split(/\s+/).pop().toLowerCase().replace(/[^a-z]/g, '');

// "Night" and "light" rhyme. "Walked" and "played" only share an ending, so those need more letters.
function rhymes(a, b) {
  if (!a || !b || a === b || a.length < 2 || b.length < 2) return false;
  const letters = /(?:ed|er|es|en|ly|ng)$/.test(a) ? 4 : 2;
  return a.slice(-letters) === b.slice(-letters);
}

// Poems and songs: short lines that rhyme with a line next to them, or that all start with a capital
function isVerse(lines, minLines = 4) {
  if (lines.length < minLines || lines.some(l => l.length > 70)) return false;
  const ends = lines.map(lastWord);
  const rhyming = ends.filter((e, i) => [-2, -1, 1, 2].some(d => rhymes(e, ends[i + d])));
  const capitals = lines.filter(l => /^["“'(]*[A-Z]/.test(l));
  return rhyming.length / lines.length > 0.5 || capitals.length / lines.length >= 0.9;
}

// Cut at a fixed width: many of the lines are long and run on into the next one mid-sentence
function isCutToWidth(lines) {
  const runsOn = lines.filter((l, i) => i < lines.length - 1 && l.length >= 35
    && !SENTENCE_END.test(l) && LOWERCASE.test(lines[i + 1]));
  return runsOn.length > 0 && runsOn.length / (lines.length - 1) >= 0.3;
}

// Decides about the break between line and next, both without spaces around them.
// width is where this joke's lines were cut, or 0 if there is no sign of that.
function isStray(line, next, lines, width) {
  if (!/[a-z]{2}/i.test(line) || /^\d{1,2}:\d{2}.{0,4}$/.test(line)) return false; // a rule or a time
  if (LIST_ITEM.test(next) || SPEAKER.test(next) || /^\S+@\S/.test(next)) return false;
  if (ANY_SPEAKER.test(line) && ANY_SPEAKER.test(next)) return false;
  if (/^\d+\s/.test(line) && /^\d+\s/.test(next)) return false;
  // The line is full: the next word would not have fitted on it
  const full = width >= 45 && width <= 90 && line.length >= 40
    && line.length + 1 + firstWord(next).length >= width - 3;
  if (DANGLING.test(line)) return line.length >= 25 || width > 0 || LOWERCASE.test(next);
  if (SENTENCE_END.test(line)) return full && !line.endsWith('?') && !OPENS_QUOTE.test(next) && isCutToWidth(lines);
  if (LOWERCASE.test(next)) {
    if (line.length >= 45 || width > 0) return true;
    return lines.length < 4 && line.length >= 12 && !line.endsWith(',')
      && firstWord(line).toLowerCase() !== firstWord(next);
  }
  return full;
}

function cleanOnce(text) {
  const paragraphs = text.split('\n\n').map(p => p.split('\n'));
  // Mostly short verses, such as haiku: leave all of it, including the verses that look different
  const verses = paragraphs.filter(p => isVerse(p.map(l => l.trim()), 3));
  if (verses.length >= 2 && verses.length >= paragraphs.length / 2) return text;
  const cut = paragraphs.filter(isCutToWidth);
  const cutWidth = Math.max(0, ...cut.flat().map(l => l.trim().length));

  const cleaned = paragraphs.map(lines => {
    const trimmed = lines.map(l => l.trim());
    if (lines.length < 2 || isVerse(trimmed)) return lines.join('\n');
    const width = cut.length >= 2 || cut.includes(lines) ? Math.min(cutWidth, Math.max(...trimmed.map(l => l.length))) : 0;
    return lines.slice(1).reduce((out, line, i) =>
      out + (!(/^\s{8}/.test(line) && trimmed[i].length < 25) // words arranged like a picture
        && isStray(trimmed[i], trimmed[i + 1], trimmed, width) ? ' ' + trimmed[i + 1] : '\n' + line),
    lines[0]);
  });

  // An empty line in the middle of a sentence ("a lot of", empty line, "heat")
  return cleaned.reduce((out, p) => {
    const line = out.split('\n').pop().trim();
    const cutOff = DANGLING.test(line) && LOWERCASE.test(p) && !LIST_ITEM.test(line) && !LIST_ITEM.test(p);
    return out + (cutOff ? ' ' : '\n\n') + p;
  });
}

// One kind of line break, no spaces at the end of a line, never more than one empty line
function tidy(text) {
  return String(text || '').replace(/\r\n?/g, '\n').replace(/[ \t\u00a0]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n').replace(/^\n+|\s+$/g, '');
}

function fixLineBreaks(text) {
  let result = tidy(text);
  if ((result.match(CODE) || []).length >= 3) return result; // jokes written as computer code
  for (let i = 0; i < 5; i++) { // joining two lines can show that the next break is stray too
    const next = cleanOnce(result);
    if (next === result) break;
    result = next;
  }
  return result;
}

function fixJoke({ title, story, punchline }) {
  return {
    title:     String(title || '').replace(/\s+/g, ' ').trim(),
    story:     fixLineBreaks(story),
    punchline: fixLineBreaks(punchline)
  };
}

// True if the joke has breaks in the wrong place, not just untidy spaces nobody can see
function hasStrayBreaks(joke) {
  return ['story', 'punchline'].some(f => tidy(joke[f]) !== fixLineBreaks(joke[f]));
}

module.exports = { fixJoke, fixLineBreaks, hasStrayBreaks };
