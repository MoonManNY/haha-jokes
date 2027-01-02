// Pages with the best jokes about one subject (/jokes/dad-jokes, ...), made for people who search on Google.
// Only checked jokes with finished text are used (getCheckedJokes in db.js). A page opens by itself
// once enough jokes fit it, so a subject can be listed here before it has any.
const { asShown } = require('./whole');
const { plain } = require('./share-image');
const { KnownJokes } = require('./similar');
const { isDad } = require('./dad-list');
const { visitorsFirst } = require('./visitors-first');

const MIN_JOKES = 20;  // fewer is a thin page, which Google holds against a site
const MAX_JOKES = 60;
const MAX_EDGE  = 4;   // 1 = for everybody, 10 = hurtful
const ALIKE     = 0.5; // texts this much alike are one joke told twice (see insertJoke in db.js)

const pathOf = t => t.path || `/jokes/${t.slug}`;
const about = (...names) => j => names.some(n => j.scan.categories.includes(n));
const words = j => j.scan.words;
const dad   = j => j.category === 'Dad Jokes';
const kids  = j => !dad(j) && j.scan.age === 'all' && j.scan.tone === 'clean' && j.scan.edge <= 1 && words(j) <= 100 &&
  j.scan.sensitive.every(s => s === 'child') && !j.scan.needs;

// name is what people type into Google. The intro is the text under the heading.
const TOPICS = [
  // This one has a site of its own (dad.js)
  { slug: 'dad-jokes', path: '/dad', name: 'Dad Jokes', emoji: '👨', max: 4000, fits: isDad,
    intro: 'Clean, short and proudly terrible. Every one was picked by hand, so you get the groans without the duds.' },
  { slug: 'jokes-for-kids', name: 'Jokes for Kids', emoji: '🧒', fits: kids,
    intro: 'Short, clean jokes that are easy to remember and safe to repeat at the dinner table, in class or in the car.' },
  { slug: 'knock-knock-jokes', name: 'Knock-Knock Jokes', emoji: '🚪', fits: j => j.scan.format === 'knock-knock' || about('Knock-Knock')(j),
    intro: 'You know how these start. These are the ones worth answering the door for.' },
  { slug: 'short-jokes', name: 'Short Jokes', emoji: '⚡', fits: j => !dad(j) && words(j) <= 35,
    intro: 'Under 15 seconds each. Good for a toast, a text message or an awkward elevator.' },
  { slug: 'one-liners', name: 'One-Liners', emoji: '☝️', fits: j => j.scan.format === 'one-liner',
    intro: 'One sentence, one laugh, no setup to remember.' },
  { slug: 'puns', name: 'Puns', emoji: '🥁', fits: j => !dad(j) && (j.category === 'Puns' || about('Puns')(j)),
    intro: 'Wordplay for people who enjoy hearing other people groan.' },
  { slug: 'work-jokes', name: 'Work Jokes', emoji: '💼', fits: about('Work'),
    intro: 'Bosses, job interviews and coworkers. Read them before the meeting, not during it.' },
  { slug: 'marriage-jokes', name: 'Marriage Jokes', emoji: '💍', fits: about('Marriage'),
    intro: 'Husbands, wives and the things they really meant to say. Handy for an anniversary or a wedding speech.' },
  { slug: 'animal-jokes', name: 'Animal Jokes', emoji: '🐶', fits: about('Animals'),
    intro: 'Talking dogs, rude parrots and a few animals who are smarter than their owners.' },
  { slug: 'doctor-jokes', name: 'Doctor Jokes', emoji: '🩺', fits: about('Doctors'),
    intro: 'Good news, bad news and second opinions, from the waiting room to the operating table.' },
  { slug: 'bar-jokes', name: 'Bar Jokes', emoji: '🍺', fits: about('Bars & Drinking'),
    intro: 'A man walks into a bar, and so does nearly everybody else.' },
  { slug: 'school-jokes', name: 'School Jokes', emoji: '🏫', fits: about('Kids & School', 'College'),
    intro: 'Teachers, students, homework and answers that are wrong in the right way.' },
  { slug: 'church-jokes', name: 'Church Jokes', emoji: '⛪', fits: about('Religion', 'Heaven'),
    intro: 'Priests, rabbis, sermons and long lines at the Pearly Gates.' },
  { slug: 'old-age-jokes', name: 'Jokes About Getting Old', emoji: '🎂', fits: about('Growing Old'),
    intro: 'For birthday cards, retirement parties and anybody who has walked into a room and forgotten why.' },
  { slug: 'food-jokes', name: 'Food Jokes', emoji: '🍕', fits: about('Food', 'Hotels & Restaurants'),
    intro: 'Waiters, cooks and leftovers.' },
  { slug: 'money-jokes', name: 'Money Jokes', emoji: '💰', fits: about('Money'),
    intro: 'Banks, bets, bills and the people who hate paying them.' },
  { slug: 'lawyer-jokes', name: 'Lawyer Jokes', emoji: '⚖️', fits: about('Lawyers'),
    intro: 'The jokes lawyers have already heard, limited to the ones they laughed at.' },
  { slug: 'blonde-jokes', name: 'Blonde Jokes', emoji: '👱', fits: about('Blondes'),
    intro: 'The classics, including the ones where the blonde wins.' },
  { slug: 'police-jokes', name: 'Police Jokes', emoji: '🚓', fits: about('Police & Traffic'),
    intro: 'Traffic stops, bad excuses and drivers who should have kept quiet.' },
  { slug: 'travel-jokes', name: 'Travel Jokes', emoji: '✈️', fits: about('Travel & Flying'),
    intro: 'Pilots, passengers and vacations that went slightly wrong.' },
  { slug: 'computer-jokes', name: 'Computer Jokes', emoji: '💻', fits: about('Computers & Tech'),
    intro: 'Tech support calls, programmers and machines that do exactly what you told them to.' },
  { slug: 'science-jokes', name: 'Science and Math Jokes', emoji: '🔬', fits: about('Science & Math', 'Engineers'),
    intro: 'For anyone who has ever explained why a joke is technically incorrect.' },
  { slug: 'sports-jokes', name: 'Sports Jokes', emoji: '🏈', fits: about('Sports', 'Golf', 'Hunting & Fishing'),
    intro: 'Golfers, fans, coaches and the fish that got away.' },
  { slug: 'redneck-jokes', name: 'Redneck Jokes', emoji: '🛻', fits: about('Rednecks & Southern'),
    intro: 'Trucks, cousins and plans that began with the words "watch this".' },
  { slug: 'yo-mama-jokes', name: 'Yo Mama Jokes', emoji: '👵', fits: about('Yo Mama'),
    intro: 'The schoolyard classics. Use them on friends only.' },
  { slug: 'christmas-jokes', name: 'Christmas Jokes', emoji: '🎄', fits: about('Christmas'),
    intro: 'Santa, reindeer and family dinners.' },
  { slug: 'halloween-jokes', name: 'Halloween Jokes', emoji: '🎃', fits: about('Halloween', 'Ghosts & Scary'),
    intro: 'Ghosts, skeletons and vampires, for trick-or-treaters of any age.' }
];

// Knock-knock jokes share most of their words, so only the rest is compared
const ownWords = j => {
  const text = `${j.story} ${j.punchline}`;
  return j.scan.format === 'knock-knock' ? text.replace(/knock|who['’]s there|\bwho\?/gi, '') : text;
};

const sameAnswer = (a, b) => { const k = new KnownJokes(); k.add(1, a.punchline); return !!k.closest(b.punchline, 0.4); };

// Jokes for these pages: strangers come in here, so nothing about sex, and no joke told twice.
// It stops after every joke, so that whoever runs it can let the site answer visitors in between.
function* presentable(jokes) {
  const seen = new KnownJokes(), byId = new Map(), usable = [];
  for (const j of jokes) {
    yield;
    if (j.scan.edge > MAX_EDGE || j.scan.sensitive.includes('sex')) continue;
    const text = ownWords(j), twin = seen.closest(text, ALIKE);
    // "What do you call a fish with ...?": short dad jokes share a question, so there the answer decides.
    // A dad joke also stays when its twin is no dad joke, or neither of them would be on the dad page
    if (twin && !(isDad(j) && (!isDad(byId.get(twin.id)) || !sameAnswer(j, byId.get(twin.id))))) continue;
    seen.add(j.id, text);
    byId.set(j.id, j);
    usable.push(j);
  }
  return usable;
}

// The subjects with enough jokes, each with its jokes. jokes come best first and keep that order.
const bySubject = usable => TOPICS.map(t => ({ ...t, jokes: usable.filter(t.fits).slice(0, t.max || MAX_JOKES) }))
  .filter(t => t.jokes.length >= MIN_JOKES);

function openTopics(jokes) {
  const work = presentable(jokes);
  for (;;) { const { done, value } = work.next(); if (done) return bySubject(value); }
}

// The same, in small bites. With thousands of jokes it takes seconds, and visitors are answered meanwhile.
async function openTopicsInBackground(jokes) {
  const work = presentable(jokes), pause = visitorsFirst();
  for (;;) {
    const { done, value } = work.next();
    if (done) return bySubject(value);
    await pause();
  }
}

// ── The pages ─────────────────────────────────────────────────
// Everything about how they look is in STYLE and page(), so a new site design only changes those.
const esc = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const STYLE = `
*{box-sizing:border-box;margin:0;padding:0}
body{background:#08080f;color:#f0f0f8;font:1.05rem/1.6 system-ui,sans-serif;padding:20px 16px 48px}
main{max-width:680px;margin:0 auto}
a{color:#c3aef0}
.home{font-weight:900;font-size:1.2rem;color:#fff;text-decoration:none}
nav.path{margin:18px 0 0;font-size:.95rem}
h1{font-size:clamp(1.7rem,6vw,2.3rem);line-height:1.2;margin:22px 0 8px}
h2{font-size:1.25rem;margin:36px 0 14px}
.intro{color:#c8c8dc;margin-bottom:24px}
ol{list-style:none}
ol li{background:#15152a;border:1px solid rgba(255,255,255,.1);border-radius:18px;padding:20px 20px 8px;margin-bottom:14px;overflow-wrap:anywhere}
.story{white-space:pre-line}
.punch{white-space:pre-line;color:#ffb347;font-weight:700;margin-top:10px}
details summary{display:flex;align-items:center;justify-content:center;min-height:48px;margin-top:12px;border:1px dashed rgba(255,179,71,.6);border-radius:12px;color:#ffb347;font-weight:700;cursor:pointer;list-style:none}
details summary::-webkit-details-marker{display:none}
details[open] summary{display:none}
.links a{display:inline-block;padding:10px 18px 10px 0;font-size:.95rem}
.topics{display:flex;flex-wrap:wrap;gap:10px;list-style:none}
.topics a{display:block;min-height:44px;padding:9px 16px;border:1px solid rgba(255,255,255,.18);border-radius:50px;color:#fff;text-decoration:none;background:#15152a}
.topics small{color:#b8b8cc}
.cta{display:inline-block;margin-top:32px;padding:12px 30px;border-radius:50px;background:#ff3c6e;color:#fff;font-weight:800;text-decoration:none}
`;

function page({ site, path, title, description, image, body }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}"/>
<link rel="canonical" href="${site}${path}"/>
<link rel="icon" href="/icon.svg"/>
<meta property="og:title" content="${esc(title)}"/>
<meta property="og:description" content="${esc(description)}"/>
<meta property="og:url" content="${site}${path}"/>
<meta property="og:site_name" content="HaHa.com"/>
<meta property="og:type" content="website"/>${image ? `
<meta property="og:image" content="${site}${image}"/>
<meta name="twitter:card" content="summary_large_image"/>` : ''}
<meta name="theme-color" content="#ff3c6e"/>
<style>${STYLE}</style>
</head>
<body>
<main>
<a class="home" href="/">😂 HaHa.com</a>
${body}
<a class="cta" href="/">Get a random joke</a>
<p style="text-align:center;font-size:.9rem"><a href="/privacy#fine-print">The fine print</a> <button class="leave-comment" style="margin-left:14px;padding:12px 0;border:0;background:none;color:#b39ddb;font:inherit;text-decoration:underline;cursor:pointer">Leave a comment</button></p>
</main>
<script src="/comment.js"></script>
<script src="/counter.js"></script>
</body>
</html>`;
}

const topicLinks = (topics, counts) => `<ul class="topics">${topics.map(t =>
  `<li><a href="${pathOf(t)}">${t.emoji} ${esc(t.name)}${counts && t.slug !== 'dad-jokes' ? ` <small>${t.jokes.length}</small>` : ''}</a></li>`).join('')}</ul>`;

function topicPage(topic, topics, site) {
  const n = topic.jokes.length;
  return page({
    site, path: `/jokes/${topic.slug}`,
    title: `${n} Best ${topic.name} | HaHa.com`,
    description: topic.intro,
    image: `/api/jokes/${topic.jokes[0].id}/og-image?v=2`,
    body: `<nav class="path"><a href="/jokes">All topics</a></nav>
<h1>${topic.emoji} The ${n} Best ${esc(topic.name)}</h1>
<p class="intro">${esc(topic.intro)}</p>
<ol>
${topic.jokes.map(asShown).map(j => `<li>
<p class="story">${esc(j.story)}</p>${j.punchline ? `
<details><summary>Show the punchline</summary><p class="punch">${esc(j.punchline)}</p></details>` : ''}
<p class="links"><a href="/?joke=${j.id}">Rate it</a><a href="/share/${j.id}">Share it</a></p>
</li>`).join('\n')}
</ol>
<h2>More jokes by topic</h2>
${topicLinks(topics.filter(t => t !== topic))}`
  });
}

function topicList(topics, site) {
  return page({
    site, path: '/jokes',
    title: 'Jokes by Topic | HaHa.com',
    description: 'The best jokes on HaHa.com, sorted by topic. Every joke on these pages was read and rated first.',
    body: `<h1>Jokes by topic</h1>
<p class="intro">Every joke on these pages was read and rated first, and only the good ones got in.</p>
${topicLinks(topics, true)}`
  });
}

module.exports = { TOPICS, pathOf, MIN_JOKES, openTopics, openTopicsInBackground, topicPage, topicList };
