// The dad jokes site, /dad: Dad stands in his garage, tells a joke, and waits for you to groan.
// It shows the jokes from the category Dad Jokes that were checked (see topics.js), best first, so a new dad
// joke turns up by itself. Its looks are in public/dad-files/dad.css, and what moves is in dad-files/dad.js.
// A video from another category joins in with "dad": true in joke-video.json.
const { asShown } = require('./whole');
const { safeTitle } = require('./titles');
const { audioFor, clips } = require('./joke-audio');
const { videoFor, isDadVideo } = require('./joke-video');
const { plain } = require('./share-image');
const { DAD, MOM, SOCKET, TOOLS } = require('./dad-drawings');

// The levels of the gauge that climbs while you hold the groan button. What they count as: dad.js in dad-files
const GROANS = ['Funny', 'Pretty funny', 'Really funny', 'Super funny', 'Peak dad'];

const esc = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonForScript = o => JSON.stringify(o).replace(/</g, '\\u003c');

// Mom tells these
const WOMEN = new Set(['Quinn', 'Delia', 'Remy', 'Kayla', 'Nora']);
const voiceOf = new Map(clips.map(c => [`/audio/${c.file}`, c.voice]));
const toldByMom = audio => WOMEN.has(voiceOf.get(audio.url));

const FAVORITES = 20;
const MIN_DRAWER = 8; // a subject with fewer jokes goes in the last drawer
// The drawers of the tool chest. A joke goes in the first one that fits.
const DRAWERS = [
  { id: 'animals', name: 'Animals', title: 'Dad jokes about animals', of: ['Animals'] },
  { id: 'food', name: 'Food', title: 'Dad jokes about food', of: ['Food', 'Hotels & Restaurants', 'Bars & Drinking'] },
  { id: 'doctors', name: 'Doctors', title: 'Dad jokes about doctors', of: ['Doctors'] },
  { id: 'family', name: 'Family', title: 'Dad jokes about family', of: ['Family', 'Marriage', 'Growing Old', 'Dating'] },
  { id: 'work', name: 'Work and school', title: 'Dad jokes about work and school', of: ['Work', 'Kids & School', 'College', 'Money', 'Lawyers'] },
  { id: 'holidays', name: 'Holidays', title: 'Halloween and Christmas dad jokes', of: ['Halloween', 'Christmas', 'Ghosts & Scary'] },
  { id: 'science', name: 'Science and computers', title: 'Science and computer dad jokes', of: ['Science & Math', 'Computers & Tech', 'Engineers'] },
  { id: 'fun', name: 'Music, movies, sports', title: 'Dad jokes about music, movies and sports', of: ['Music', 'Movies & TV', 'Sports', 'Golf'] },
  { id: 'words', name: 'Words', title: 'Dad jokes about words', of: ['Accents & Language', 'Funny Names'] }
];
const REST = { id: 'misc', name: 'Misc. screws', title: 'More dad jokes' };

// The jokes that greet everybody: nothing about death and the like there. Those wait in their drawers.
const mild = j => j.scan.edge <= 2;

// jokes come best first and keep that order in every drawer
function fillDrawers(jokes) {
  const favorites = { id: 'favorites', name: "Dad's favorites", title: `The ${FAVORITES} best dad jokes`, jokes: jokes.filter(mild).slice(0, FAVORITES) };
  const rest = jokes.filter(j => !favorites.jokes.includes(j));
  const first = j => DRAWERS.find(d => d.of.some(c => j.scan.categories.includes(c)));
  const drawers = DRAWERS.map(d => ({ ...d, jokes: rest.filter(j => first(j) === d) })).filter(d => d.jokes.length >= MIN_DRAWER);
  const placed = new Set(drawers.flatMap(d => d.jokes));
  const left = rest.filter(j => !placed.has(j));
  return [favorites, ...drawers, ...(left.length ? [{ ...REST, jokes: left }] : [])].filter(d => d.jokes.length);
}

// A new one every day in New York, the same one for everybody
function todaysJoke(jokes, now = new Date()) {
  const day = Date.parse(now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' })) / 864e5;
  const best = jokes.filter(mild).slice(0, 60);
  return best[(day * 7) % best.length]; // 7 steps at a time, so two days in a row are not neighbors on the page
}

// A note for the lunch box. Folded in half, Dad is on the front and the punchline on the back, which is why
// that half is upside down. The page shows one, and dad-files/dad.js makes the printed sheet out of copies of it.
const LOGO = '<b class="logo"><span>😂</span> HaHa.com</b>';
const noteDad = DAD.replaceAll('flannel', 'flannel-note').replace('viewBox="0 0 320 420"', 'viewBox="62 42 196 236"');
const lunchNote = (story, punch) => `<div class="slip">
<div class="half front"><i class="plaid"></i><div class="peek">${noteDad}</div><p class="ask">${story}</p>${LOGO}</div>
<div class="half back"><i class="plaid"></i><p class="answer">${punch}</p><p class="from">Packed with love. You may groan now.</p>${LOGO}</div>
</div>`;

// Goes in a lunch box without a second look
const forKids = j => j.scan.age === 'all' && j.scan.tone === 'clean' && j.scan.edge <= 1 && !j.scan.sensitive.length && !j.scan.needs;

const videosFor = jokes => jokes.filter(j => j.category === 'Dad Jokes' || isDadVideo(j))
  .map(j => ({ joke: j, video: videoFor(j) })).filter(v => v.video);

const note = (explained, rank) => j => `<li class="note" id="j${j.id}" data-joke="${j.id}" data-rank="${rank.get(j)}"${forKids(j) ? ' data-kid' : ''}${explained(j.id) ? ' data-why' : ''}>
<p class="story">${esc(j.story)}</p>${j.punchline ? `
<details class="reveal"><summary>Punchline</summary><p class="punch">${esc(j.punchline)}</p></details>` : ''}
</li>`;

// dad: the jokes, best first. all: every checked joke, for the videos. wanted: the joke somebody was sent.
function dadPage({ dad, all, site, explained = () => false, wanted = null, now = new Date() }) {
  const jokes = dad.map(asShown);
  const rank = new Map(jokes.map((j, i) => [j, i + 1]));
  const sent = jokes.find(j => j.id === wanted);
  const first = sent || todaysJoke(jokes, now);
  const drawers = fillDrawers(jokes);
  const videos = videosFor(all.filter(j => j.scan.edge <= 2));
  const sounds = Object.fromEntries(dad.map(j => [j.id, audioFor(j)]).filter(([, a]) => a)
    .map(([id, a]) => [id, toldByMom(a) ? { ...a, woman: true } : a]));
  const title = 'The Best Dad Jokes, Told by Dad | HaHa.com';
  const about = `The best dad jokes on the internet, and a dad to tell them. Press for the punchline, groan as long as it deserves, hear them read aloud, or print a few for a lunch box.`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(about)}"/>
<link rel="canonical" href="${site}/dad"/>
<link rel="icon" href="/icon.svg" type="image/svg+xml"/>
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"/>
<meta property="og:title" content="${sent ? 'Somebody sent you a dad joke. Sorry.' : 'The best dad jokes, told by Dad'}"/>
<meta property="og:description" content="${sent ? 'Dad has the punchline. Tap to hear him out.' : 'He knows them all by heart.'}"/>
<meta property="og:url" content="${site}/dad${sent ? `?joke=${sent.id}` : ''}"/>
<meta property="og:site_name" content="HaHa.com"/>
<meta property="og:type" content="website"/>
<meta property="og:image" content="${site}${sent ? `/api/jokes/${sent.id}/og-image?v=2` : '/dad-files/share.png'}"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="theme-color" content="#1f4c52"/>
<link rel="preload" href="/dad-files/zilla.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="preload" href="/dad-files/alfa.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="stylesheet" href="/dad-files/dad.css"/>
<script src="/keep.js"></script>
<script src="/oops.js"></script>
</head>
<body>
<header class="top">
<a class="home" href="/">HaHa.com</a>
<button id="drum" class="switch" aria-pressed="false">Ba-dum-tss: <b>off</b></button>
</header>
<main>
<section id="stage" data-joke="${first.id}" data-first="${first.id}" data-phase="setup" aria-label="Dad tells a joke">
<div class="wall" aria-hidden="true">${TOOLS}${SOCKET}</div>
<div class="sign">
<h1>The best dad jokes</h1>
<p>He knows them all by heart.</p>
</div>
<div class="bubble">
<span class="label" id="tag">${sent ? 'Somebody sent you this' : "Today's dad joke"}</span>
<div class="said" aria-live="polite"><p class="story">${esc(first.story)}</p><p class="punch" hidden></p></div>
<div class="why" id="whyBox" hidden></div>
</div>
<div class="dad" id="dad" data-mood="tell" aria-hidden="true">${DAD}${MOM}<p class="mutter" id="mutter"></p></div>
<div class="controls">
<div class="row setup-row"><button id="reply" class="big"><span id="answer">Go on...</span> Show the punchline</button><button id="listen" class="plain" hidden>Say it out loud</button></div>
<div class="gauge" role="group" aria-label="How funny was it?">${GROANS.map((name, i) => `<button data-level="${i + 1}"><i></i><span>${name}</span></button>`).join('')}</div>
<div class="row punch-row"><button class="stone plain">Not funny</button><button class="groan big"><small>Longer means funnier</small><span class="word">Hold if it's funny</span></button></div>
<div class="row done-row"><button id="again" class="big">Tell me another</button></div>
<div class="row small-row"><button id="send">Send it to your dad</button><button id="why">I don't get it</button></div>
</div>
<div class="measure">
<div class="case" aria-hidden="true"><b id="heard">0</b></div>
<div class="track" aria-hidden="true"><div class="tape" id="tape"></div></div>
<p id="level" role="status"></p>
</div>
</section>
<p class="nonstop"><a href="/dad/nonstop">Let him tell all of them, one after another</a> He won't stop by himself.</p>
${videos.length ? `
<section class="videos" aria-labelledby="videosTitle">
<h2 id="videosTitle"><span class="label red">Dad joke videos</span></h2>
<p class="lead">Dad filmed these with the phone upright. He has been told.</p>
<ul class="reel">
${videos.map(({ joke, video }) => `<li data-joke="${joke.id}"><video src="${esc(video.url)}" poster="${esc(video.poster)}" preload="none" playsinline controls aria-label="${esc(safeTitle(joke))}"></video><p>${esc(safeTitle(joke))}</p></li>`).join('\n')}
</ul>
</section>` : ''}
<section class="chest-wrap" aria-labelledby="chestTitle">
<h2 id="chestTitle"><span class="label red">All the dad jokes</span></h2>
<p class="lead">Sorted by subject, in the one tool chest nobody else may open. Go ahead.</p>
<div class="chest">
${drawers.map((d, i) => `<details class="drawer" id="${d.id}"${i ? '' : ' open'}>
<summary><span class="label">${esc(d.name)}</span><span class="handle" aria-hidden="true"></span></summary>
<h3>${esc(d.title)}</h3>
<ol class="notes">
${d.jokes.map(note(explained, rank)).join('\n')}
</ol>
</details>`).join('\n')}
</div>
</section>
<section class="lunch" aria-labelledby="lunchTitle">
<div>
<h2 id="lunchTitle"><span class="label red">Lunch box notes</span></h2>
<p class="lead">Six jokes on one sheet: one for every school day, and a spare. Cut them out, fold them in half, and the punchline ends up on the back. Pack, and deny everything.</p>
<button id="print" class="big">Print 6 notes</button>
</div>
<div class="sample" aria-hidden="true">${lunchNote('Your child reads this part out loud...', '...and the whole table groans here.')}</div>
</section>
<section class="manual" aria-labelledby="manualTitle">
<h2 id="manualTitle"><span class="label red">How to tell a dad joke</span></h2>
<ol>
<li><b>Wait until everybody is comfortable.</b> Dinner is good. A long car ride is better, because the doors are locked.</li>
<li><b>Ask the question as if you need the answer.</b> Look worried. Let somebody really think about it.</li>
<li><b>Count to two before the punchline.</b> One is too quick. At three, your daughter has guessed it.</li>
<li><b>Say nothing afterwards.</b> Just look at them, one at a time. The groan will come.</li>
</ol>
<h3>What makes it a dad joke?</h3>
<p>It is short, it is clean, and it usually turns on one word that means two things. You see it coming and you can't get out of the way. A laugh is nice, but the groan is the point.</p>
</section>
</main>
<footer>
<p>Had enough of Dad? <a href="/">Every other joke on HaHa.com</a>, or <a href="/jokes">pick a subject</a>.</p>
<p><a href="/jokes/puns">Puns</a> <a href="/jokes/jokes-for-kids">Jokes for kids</a> <a href="/jokes/one-liners">One-liners</a> <a href="/privacy">Privacy</a></p>
</footer>
<div id="sheet" aria-hidden="true"></div>
<div id="toast" role="status"></div>
<script type="application/json" id="sounds">${jsonForScript(sounds)}</script>
<script src="/dad-files/dad.js"></script>
<script src="/counter.js"></script>
</body>
</html>`;
}

module.exports = { dadPage, fillDrawers, todaysJoke, videosFor, forKids, toldByMom };
