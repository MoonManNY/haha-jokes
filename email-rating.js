// The page behind the rating buttons in the weekly email: the rating is filled in, the other jokes from that
// email wait for theirs, and after those there is always one more. Ratings go to the reader's own history.
//
// Mail scanners open links on their own, often all of them at once, and some even run the page. So opening a link
// saves nothing by itself: the page saves once somebody touches, scrolls or types, or after a few seconds in
// front of them, and then only when this reader didn't open several links at the same moment (onlyOneOpened).
const { asShown } = require('./whole');
const { safeTitle } = require('./titles');
const { audioFor } = require('./joke-audio');
const { plain } = require('./share-image');

const RATINGS = { not: ['😑', 'Not funny'], funny: ['😄', 'Funny'], really: ['🤣', 'Really funny'] };
const PREVIEW = 'preview'; // instead of a reader's key, in test emails: everything works and nothing is saved

const opened = new Map(); // key -> [[link, time]]
const MOMENT = 20 * 1000;
function noteOpened(token, link, now = Date.now()) {
  if (opened.size > 5000) for (const [k, list] of opened) if (list.every(([, at]) => now - at > MOMENT)) opened.delete(k);
  opened.set(token, [...(opened.get(token) || []).filter(([, at]) => now - at <= MOMENT), [link, now]].slice(-10));
}
const onlyOneOpened = (token, now = Date.now()) =>
  new Set((opened.get(token) || []).filter(([, at]) => now - at <= MOMENT).map(([link]) => link)).size === 1;

// What the page needs to know about a joke. Plain text: the page never puts it in as HTML.
function forPage(joke, rating = null) {
  const j = asShown(joke), clip = audioFor(joke);
  return { id: j.id, title: plain(safeTitle(joke) || joke.category), story: plain(j.story).trim(), punchline: plain(j.punchline || '').trim(),
    audio: clip?.url || null, seconds: clip ? Math.round(clip.seconds) : null, rating,
    unheard: joke.part === 'spoken' || joke.part === 'video' }; // its punchline was not in the email
}

const inScript = data => JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, ' ');

// jokes: the one that was rated first, then the others from the same email. rating: what the button said.
function ratingPage({ token, rating, jokes, campaign }) {
  const more = `/?utm_source=weekly-email${campaign ? `&utm_campaign=${campaign}` : ''}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="robots" content="noindex"/><meta name="referrer" content="no-referrer"/><meta name="color-scheme" content="dark"/>
<title>Your verdict, HaHa.com</title>
<link rel="stylesheet" href="/email-rating.css"/>
</head>
<body>
<header><a href="${more}">HaHa.com</a></header>
<main>
  <noscript><p>Please switch on JavaScript to rate jokes, or <a href="${more}">go to HaHa.com</a>.</p></noscript>
  <section id="verdict" aria-live="polite"></section>
  <section id="rest"></section>
  <section id="end"></section>
  <p class="out"><a href="${more}">See all jokes on HaHa.com</a></p>
</main>
<script>window.SHOW = ${inScript({ token, rating, jokes, preview: token === PREVIEW })};</script>
<script src="/email-rating.js"></script>
</body>
</html>`;
}

module.exports = { RATINGS, PREVIEW, noteOpened, onlyOneOpened, forPage, ratingPage };
