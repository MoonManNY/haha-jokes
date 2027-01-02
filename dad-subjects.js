// Dad jokes about one subject, each on a page of its own, for people who search Google for "Christmas dad jokes" or
// "dad jokes for kids": /dad/christmas-dad-jokes here, /christmas-dad-jokes on LaughDad.com. The jokes are the ones of
// the dad page (dad.js). A page opens by itself once MIN_JOKES fit it, and only open pages are linked and in the sitemap.
//
// Keep this list short. Google holds masses of pages made for searches against a site, and two nearly equal pages
// against both. So every page is about something people look for, and has words of its own. No punchline may be in
// a title, an address or a description, and nothing may say how many jokes there are (John).
// Its looks are in public/dad-files/subject.css on top of dad.css, and what moves is in subject.js there.
const { asShown } = require('./whole');
const { audioFor } = require('./joke-audio');
const { plain } = require('./share-image');
const { forKids, toldByMom } = require('./dad');
const { DAD } = require('./dad-drawings');
const { HAHA, LAUGHDAD } = require('./brands');

const MIN_JOKES = 15; // fewer is a thin page
const MAX_JOKES = 40;

const about = (...names) => j => names.some(n => j.scan.categories?.includes(n));

// Clean isn't enough for a page that says "for kids": nothing about being married, dating or a job either. They wouldn't get it.
const GROWN_UP = /\b(wife|husband|girlfriend|boyfriend|ex|married|marriage|divorce\w*|pregnan\w*|dat(?:ed?|ing)|boss|fired|beer|wine|bar|bartender|drunk|drink\w*|whiskey|vodka|funeral|died|dead|kill\w*|taxes|mortgage|therap\w*|sexy?)\b/i;
const childs = j => forKids(j) && j.scan.words <= 30 && !about('Marriage', 'Dating', 'Bars & Drinking', 'Growing Old', 'Work', 'Dark', 'Money')(j) && !GROWN_UP.test(`${j.story} ${j.punchline}`);

// name: on links. h1: what people type into Google. about: for Google. intro and tip: on the page.
// leftovers: these would fit half of all jokes, so they get the ones that no page above them shows.
const SUBJECTS = [
  { slug: 'dad-jokes-for-kids', name: 'For kids', h1: 'Dad jokes for kids', fits: childs, leftovers: true,
    about: 'Clean dad jokes for kids, easy to remember and safe to repeat at school. Press for the punchline, or let Dad say them out loud.',
    intro: 'Clean enough for school, short enough to remember until lunch. Dad checked them all. Twice, because he was laughing.',
    tip: 'Let the kid read the question and you do the guessing. Guess wrong, slowly, several times. That is the whole game, and it costs nothing.' },
  { slug: 'short-dad-jokes', name: 'Short ones', h1: 'Short dad jokes', fits: j => j.scan.words <= 14, leftovers: true,
    about: 'Short dad jokes you can tell before anybody leaves the room. One line, one punchline, one groan.',
    intro: 'For elevators, red lights and teenagers who are already walking away.',
    tip: 'A short joke needs a long pause. Say the first half, look at the ceiling, and let them suffer for two seconds.' },
  { slug: 'animal-dad-jokes', name: 'Animals', h1: 'Animal dad jokes', fits: about('Animals'),
    about: 'Animal dad jokes about cows, dogs, fish and everything else Dad stops the car for. Press for the punchline.',
    intro: 'Dad says hello to every dog and points at every cow. These are for the rest of the drive.',
    tip: 'Best told at the zoo, right in front of the animal. It has heard worse, and it can\'t leave either.' },
  { slug: 'food-dad-jokes', name: 'Food', h1: 'Food dad jokes', fits: about('Food', 'Hotels & Restaurants'),
    about: 'Food dad jokes for the dinner table, the barbecue and the poor waiter. Press for the punchline.',
    intro: 'For the table, the grill, and the waiter who only came to ask if everything is all right.',
    tip: 'Wait until they have just taken a bite. Nobody can interrupt you with a full mouth.' },
  { slug: 'christmas-dad-jokes', name: 'Christmas', h1: 'Christmas dad jokes', fits: about('Christmas'),
    about: 'Christmas dad jokes about Santa, snowmen and presents, for the dinner table, the cards and the crackers.',
    intro: 'Dad wore the sweater, so he gets to tell these. Good for cards, crackers and the long wait for the turkey.',
    tip: 'Write one inside each present, without the punchline. They will have to come and ask you for it.' },
  { slug: 'halloween-dad-jokes', name: 'Halloween', h1: 'Halloween dad jokes', fits: about('Halloween', 'Ghosts & Scary'),
    about: 'Halloween dad jokes about skeletons, ghosts and vampires. Not scary at all, except for how bad they are.',
    intro: 'Skeletons, ghosts and vampires. The only scary part is that Dad knows them by heart.',
    tip: 'Keep the candy behind your back at the door. First the joke, then the groan, then the candy.' },
  { slug: 'science-dad-jokes', name: 'Science', h1: 'Science dad jokes', fits: about('Science & Math', 'Engineers'),
    about: 'Science and math dad jokes for teachers, students and anybody who owns a calculator watch.',
    intro: 'Chemistry, physics and math, explained by a man who fixes everything with tape.',
    tip: 'They work on teachers. Write one on top of your homework. It won\'t help your grade, but it will be read.' },
  { slug: 'computer-dad-jokes', name: 'Computers', h1: 'Computer dad jokes', fits: about('Computers & Tech'),
    about: 'Computer dad jokes for programmers, the office and everybody who is the family\'s tech support.',
    intro: 'From the man who still prints his emails. You may send these to the whole office. He would.',
    tip: 'Tell one while the computer restarts. You have time, and nobody can look anything up.' },
  { slug: 'school-dad-jokes', name: 'School', h1: 'School dad jokes', fits: about('Kids & School', 'College'),
    about: 'School dad jokes about teachers, homework and tests, for the way there or a note in the lunch box.',
    intro: 'For the way to school, when nobody says a word, and nobody can get out yet either.',
    tip: 'One every morning at the same corner. After a week they start to wait for it. They will never admit that.' },
  { slug: 'work-dad-jokes', name: 'Work', h1: 'Work dad jokes', fits: about('Work', 'Money', 'Lawyers'),
    about: 'Work dad jokes that are safe for the office, about bosses, jobs and paychecks. Press for the punchline.',
    intro: 'For the first minutes of a meeting, when everybody is there except the one who called it.',
    tip: 'Tell it to the person by the coffee machine. They will carry it to every desk, and take the blame.' },
  { slug: 'music-dad-jokes', name: 'Music', h1: 'Music dad jokes', fits: about('Music'),
    about: 'Music dad jokes about bands, drummers and the song Dad always gets wrong. Press for the punchline.',
    intro: 'Dad had a band once. They practiced in this garage, until the neighbors asked nicely.',
    tip: 'Turn the radio down first. Everybody thinks you have something important to say.' },
  { slug: 'doctor-dad-jokes', name: 'Doctors', h1: 'Doctor dad jokes', fits: about('Doctors'),
    about: 'Doctor dad jokes for the waiting room, for nurses, and as a get well soon message. Press for the punchline.',
    intro: 'Dad won\'t go to the doctor. He says it will go away by itself. He does have jokes about it.',
    tip: 'Send one to somebody who is ill in bed. It doesn\'t cure anything, but they can\'t run.' }
];
const isSubject = slug => SUBJECTS.some(s => s.slug === slug);

// dad: the jokes of the dad page, best first. Answers the subjects that are open, each with its jokes. Jokes with a
// recording come first, as on the dad page.
let last = {};
function openSubjects(dad) {
  if (last.dad === dad) return last.open;
  const good = dad.filter(j => j.scan.edge <= 2 && j.punchline && !j.no_punch);
  const jokes = [...good.filter(j => audioFor(j)), ...good.filter(j => !audioFor(j))], shown = new Set(), got = new Map();
  for (const s of [...SUBJECTS].sort((a, b) => !!a.leftovers - !!b.leftovers)) {
    const mine = jokes.filter(j => s.fits(j) && !(s.leftovers && shown.has(j))).slice(0, MAX_JOKES);
    if (mine.length < MIN_JOKES) continue;
    got.set(s, mine);
    for (const j of mine) shown.add(j);
  }
  last = { dad, open: SUBJECTS.filter(s => got.has(s)).map(s => ({ ...s, jokes: got.get(s) })) };
  return last.open;
}

const pathOf = (brand, slug) => (brand === HAHA ? '/dad/' : '/') + slug;
const esc = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dataForGoogle = o => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', ...o }).replace(/</g, '\\u003c')}</script>`;

const subjectLinks = (subjects, brand) => subjects.map(s => `<a href="${pathOf(brand, s.slug)}">${s.name}</a>`).join('\n');

const note = j => {
  const a = audioFor(j);
  return `<li class="note" id="j${j.id}" data-joke="${j.id}"${a ? ` data-sound="${esc(a.url)}"` : ''}>
<p class="story">${esc(j.story)}</p>${a ? `
<button class="hear">${toldByMom(a) ? 'Let Mom tell it' : 'Let Dad tell it'}</button>` : ''}
<details class="reveal"><summary>Punchline</summary><p class="punch">${esc(j.punchline)}</p></details>
</li>`;
};

function subjectPage({ subject, subjects, site, brand = HAHA }) {
  const title = `${subject.h1}, told by Dad | ${brand.name}`, here = pathOf(brand, subject.slug), original = `${LAUGHDAD.site}/${subject.slug}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(subject.about)}"/>
<link rel="canonical" href="${original}"/>
<link rel="icon" href="${brand.icon}" type="image/svg+xml"/>
<link rel="apple-touch-icon" href="${brand.touchIcon}"/>
<meta property="og:title" content="${esc(subject.h1)}, told by Dad"/>
<meta property="og:description" content="${esc(subject.about)}"/>
<meta property="og:url" content="${site}${here}"/>
<meta property="og:site_name" content="${brand.name}"/>
<meta property="og:type" content="website"/>
<meta property="og:image" content="${site}${brand.sharePicture}"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="theme-color" content="#1f4c52"/>
<link rel="preload" href="/dad-files/zilla.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="preload" href="/dad-files/alfa.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="stylesheet" href="/dad-files/dad.css"/>
<link rel="stylesheet" href="/dad-files/subject.css"/>
<script src="/keep.js"></script>
<script src="/oops.js"></script>${brand === LAUGHDAD ? `
${dataForGoogle({ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Dad jokes', item: `${LAUGHDAD.site}/` }, { '@type': 'ListItem', position: 2, name: subject.h1, item: original }] })}` : ''}
</head>
<body class="subject" data-name="${brand.name}" data-dad="${brand.dad}" data-slug="${subject.slug}">
<header class="top"><a class="home" href="${brand.dad}">${brand.name}</a><a class="garage" href="${brand.dad}">Back to the garage</a></header>
<main>
<section class="hello">
<div class="face" aria-hidden="true">${DAD.replace('viewBox="0 0 320 420"', 'viewBox="82 42 176 236"')}</div>
<div><h1>${esc(subject.h1)}</h1>
<p>${esc(subject.intro)}</p></div>
</section>
<section aria-label="${esc(subject.h1)}">
<ol class="notes">
${subject.jokes.map(asShown).map(note).join('\n')}
</ol>
</section>
<section class="manual">
<h2><span class="label red">How Dad does it</span></h2>
<p>${esc(subject.tip)}</p>
</section>
<section>
<h2><span class="label red">Dad has more</span></h2>
<nav class="kinds" aria-label="More dad jokes">
${subjectLinks(subjects.filter(s => s.slug !== subject.slug), brand)}
</nav>
<p class="next"><a class="big" href="${brand.dad}">Let Dad pick one for you</a></p>
</section>
</main>
<footer><p><a href="${brand.car}">Dad jokes for the car</a> <a href="${brand.game}">First to laugh loses</a> <a href="/privacy">Privacy</a> <a href="/privacy#fine-print">Fine print</a> <button class="leave-comment" style="padding:10px 0;text-decoration:underline">Leave a comment</button></p></footer>
<div id="toast" role="status"></div>
<script src="/dad-files/heard.js"></script>
<script src="/dad-files/subject.js"></script>
<script src="/comment.js" data-voice="dad"></script>
<script src="/counter.js"></script>
</body>
</html>`;
}

module.exports = { SUBJECTS, MIN_JOKES, MAX_JOKES, isSubject, openSubjects, subjectPage, subjectLinks, pathOf, dataForGoogle };
