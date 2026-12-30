// Joins the two stored parts of a joke without a real punchline. Used by whole.js and by the admin page.
function joined(story, punchline) {
  story = String(story).trimEnd();
  let last = String(punchline).trim().replace(/\n\s*\d{1,2}[.)]?$/, ''); // a number left over from the next item
  const open = /^['"\u201d]+(?:\s|$)/.test(last); // the closing quote of the item before it
  if (open) return story + last;
  // "7." and "Q:" belong in front of the last item, and a text without line breaks goes on in the same line
  if (/(?:^|\s)(?:\d{1,3}\s?[.):]|#\d+:?|[QA]\s?[.:])$/.test(story) || !story.includes('\n')) return `${story} ${last}`;
  if (/[a-z0-9,]$/.test(story) && /^[a-z]/.test(last)) return `${story} ${last}`; // the middle of a sentence
  const blank = (story.match(/\n\s*\n/g) || []).length, all = (story.match(/\n\s*(?=\S)/g) || []).length;
  return story + (blank > all / 2 ? '\n\n' : '\n') + last;
}
if (typeof module !== 'undefined') module.exports = { joined };
