// Puts back spaces that went missing between words in imported jokes, without AI ("andexhaustive",
// "Doyou", "be80", "sailing,ballooning"). A word is only taken apart when it isn't in the English
// dictionary and is exactly a small everyday word stuck to another word. Letters never change.
const dictionary = new Set(require('an-array-of-english-words'));
const lists  = require('./common-words.json');          // counted in the site's own imported jokes
const common = new Set(lists.common.split(' '));        // words many jokes use
const slang  = new Set(lists.slang.split(' '));         // names and slang the dictionary doesn't have
const SMALL  = new Set(('a and the of to in on at by for from with or but as if than that is are was were be you ' +
  'he she it we they i my your his her their our do did not this have had has said when what who would could ' +
  'will into out up').split(' '));
// Real misspellings and slang that happen to look like two words
const NOT_GLUED = new Set(('youself forstall orgin impersonator inpersonator inpenetrable inprisonment beepilepsy herlo ' +
  'herass atta thatta inya onya eaton brandon barton testor breston ladas baras heheh isee whoee kidsloud hoare wallis lois aldo avery orland andover armand awile islams arther yankit ' +
  'shhe youre becauses myst mais bandwith forhead notis afer thoughout helens ormy orale witout hiscock enis befire bushit dosent youtube').split(' '));

function splitGlued(word, offset, text) {
  const w = word.toLowerCase();
  // A capital inside a sentence is a name, often a made-up one that is the joke
  if (word[0] !== w[0] && !/(?:^|[.!?…:"“]["”']*)\s*$/.test(text.slice(0, offset))) return word;
  if (dictionary.has(w) || slang.has(w) || NOT_GLUED.has(w)) return word;
  let best = null;
  for (let i = 1; i < w.length - 1; i++) {
    const a = w.slice(0, i), b = w.slice(i);
    if (!SMALL.has(a) && !SMALL.has(b)) continue;
    if (a.length === 1 && !(a === 'a' && b.length >= 3 || word[0] === 'I' && b.length >= 4)) continue;
    if (!dictionary.has(b) || !(a.length === 1 || dictionary.has(a))) continue;
    if (['in', 'on', 'as', 'up', 'er', 'or'].includes(b)) continue; // fightin, Brandon, whatsup
    const bothCommon = (a.length === 1 || common.has(a)) && common.has(b);
    if (!bothCommon && !(SMALL.has(a) && a.length > 2 && b.length > 7)) continue;
    const score = (bothCommon ? 100 : 0) + Math.min(a.length, b.length);
    if (!best || score > best.score) best = { score, i };
  }
  return best ? word.slice(0, best.i) + ' ' + word.slice(best.i) : word;
}

function fixText(text) {
  return String(text || '')
    .replace(/(?<![\w'’@.\/&#-])[A-Za-z][a-z]{3,}(?![\w'’@\/-]|\.\w)/g, splitGlued)
    .replace(/\b(and|the|of|to|be|is|was|for|at|with|are|only|about|than)(\d{1,3})\b(?![.\w])/g, '$1 $2')
    .replace(/(?<=[a-z]{2}),(?=[A-Za-z][a-z'’])/g, ', ')
    .replace(/(?<=\w) +([?!,])(?=["\s]|$)/g, '$1');
}

function fixSpaces({ title, story, punchline }) {
  return { title, story: fixText(story), punchline: fixText(punchline) };
}

module.exports = { fixSpaces };
