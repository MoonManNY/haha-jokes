// The dad jokes site, /dad: Dad stands in his garage, tells a joke, and waits for you to groan.
// It shows the checked jokes from the category Dad Jokes and the picks from other categories (dad-list.js),
// best first, so a new dad joke turns up by itself. The best IN_PAGE are in the page, and the browser gets the
// rest right after (dadMore), so the page opens as quickly with thousands. Its looks are in public/dad-files/dad.css, and what moves is in dad-files/dad.js.
// A video from another category joins in with "dad": true in joke-video.json.
const fs = require('fs');
const path = require('path');
const { asShown } = require('./whole');
const { safeTitle } = require('./titles');
const { audioFor, clips } = require('./joke-audio');
const { videoFor, isDadVideo } = require('./joke-video');
const { plain } = require('./share-image');
const { DAD, MOM, SOCKET, TOOLS } = require('./dad-drawings');
const { HAHA, LAUGHDAD } = require('./brands');

// What Google shows as the name of the site, with its logo
const SITE_DATA = JSON.stringify({ '@context': 'https://schema.org', '@graph': [
  { '@type': 'WebSite', '@id': `${LAUGHDAD.site}/#site`, name: LAUGHDAD.name, alternateName: ['LaughDad', 'Laugh Dad'], url: `${LAUGHDAD.site}/`, inLanguage: 'en', publisher: { '@id': `${LAUGHDAD.site}/#us` } },
  { '@type': 'Organization', '@id': `${LAUGHDAD.site}/#us`, name: LAUGHDAD.name, url: `${LAUGHDAD.site}/`, logo: `${LAUGHDAD.site}${LAUGHDAD.touchIcon}` }] });

// The levels of the gauge that climbs while you hold the groan button. What they count as: dad.js in dad-files
const GROANS = ['Funny', 'Pretty funny', 'Really funny', 'Super funny', 'Peak dad'];

const esc = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonForScript = o => JSON.stringify(o).replace(/</g, '\\u003c');

// Mom tells these
const WOMEN = new Set(['Quinn', 'Delia', 'Remy', 'Kayla', 'Nora']);
const voiceOf = new Map(clips.map(c => [`/audio/${c.file}`, c.voice]));
const toldByMom = audio => WOMEN.has(voiceOf.get(audio.url));

const IN_PAGE = 300;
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

// The subject of a joke, also if it lies with Dad's favorites: what somebody likes goes by subject (dad-learn.js)
const subjectOf = j => DRAWERS.find(d => d.of.some(c => j.scan.categories?.includes(c)))?.id;
const SUBJECTS = Object.fromEntries(DRAWERS.map(d => [d.id, d.name]));

// jokes come best first and keep that order in every drawer
function fillDrawers(jokes) {
  const favorites = { id: 'favorites', name: "Dad's favorites", title: `The ${FAVORITES} best dad jokes`, jokes: jokes.filter(mild).slice(0, FAVORITES) };
  const rest = jokes.filter(j => !favorites.jokes.includes(j));
  const drawers = DRAWERS.map(d => ({ ...d, jokes: rest.filter(j => subjectOf(j) === d.id) })).filter(d => d.jokes.length >= MIN_DRAWER);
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
const logo = brand => `<b class="logo">${brand === HAHA ? '<span>😂</span> ' : ''}${brand.name}</b>`;
const noteDad = DAD.replaceAll('flannel', 'flannel-note').replace('viewBox="0 0 320 420"', 'viewBox="62 42 196 236"');
// Lines and not a CSS gradient, which an iPhone prints as black squares
const PLAID = `<svg class="plaid" viewBox="0 0 24.5 1.1" aria-hidden="true"><path fill="var(--a)" d="M0 0h24.5v1.1H0z"/><path fill="var(--b)" d="M0 .55h24.5v.55H0z"/><path stroke="var(--b)" stroke-width="1.1" stroke-dasharray=".5 .6" d="M0 .55h24.5"/><path stroke="#fff" stroke-opacity=".4" stroke-width="1.1" stroke-dasharray=".08 1.02" d="M.62 .55h23.88"/></svg>`;
const lunchNote = (story, punch, brand) => `<div class="slip">
<div class="half front">${PLAID}<div class="peek">${noteDad}</div><p class="ask">${story}</p>${logo(brand)}</div>
<div class="half back">${PLAID}<p class="answer">${punch}</p><p class="from">Packed with love. You may groan now.</p>${logo(brand)}</div>
</div>`;

// Goes in a lunch box without a second look
const forKids = j => j.scan.age === 'all' && j.scan.tone === 'clean' && j.scan.edge <= 1 && !j.scan.sensitive.length && !j.scan.needs;

// A lunch box note is read by a child, at school, with no grown-up beside it. So these stay off the notes, printed
// and PDF, and on the rest of the site. Strict on purpose: there are far more jokes than anybody can pack.
const NOT_FOR_LUNCH = new RegExp(`\\b(?:${[
  // Swearing and insults
  "damn\\w*|dammit|hell|crap\\w*|arse\\w*|ass(?:es|hole)?|bastards?|bitch\\w*|piss\\w*|suck(?:s|ed)?|idiots?|stupid|ugly|fat|butts?|boobs?|turds?|hillbill(?:y|ies)|deaf|blind person",
  // Drinking, smoking, drugs
  "(?:in|into|at|the) (?:a |the )?bar|bar fight|bar ?tend\\w*|pubs?|drunk\\w*|(?<!root )beers?|wine|whiske?y|vodka|rum|gin|tequila|martinis?|booze|alcohol\\w*|hangovers?|hippies?|hippie's|smoking|cigar\\w*|tobacco|vap(?:e|ing)|cocaine|heroin|marijuana|stoned|drugs?|some drinks|serve spirits|crow bar",
  // Killing and weapons
  "kill(?:s|ed|ing)?|killer(?! whales?)|murder\\w*|suicid\\w*|died?|dying|drown\\w*|funerals?|guns?|snipers?|shot (?:from|my|in|the)|shoot(?:s|ing)?|stab(?:s|bed|bing)?|execut\\w*|bombs?|grenades?|terroris\\w*|kidnap\\w*",
  // For grown-ups
  "sex\\w*|naked|nude\\w*|strip(?:per|club)\\w*|condoms?|viagra|pregnan\\w*|in labor|divorc\\w*|cheat(?:ing|ed)|affairs?|ex(?:es)?|(?:left|leaving|kicked) me|(?:split|broke|break) up|relationship is over|dating|hot singles|in bed|peepholes?|period I was|massage|lingerie|(?<!-)bra"
].join('|')})\\b`, 'i');
const forLunch = j => forKids(j) && !NOT_FOR_LUNCH.test(plain(`${j.story} ${j.punchline}`));

// Most videos end with the words "More jokes at HaHa.com". LaughDad.com shows its own copies of those (tools/laughdad.js),
// and the ones without these words. A new video stays off LaughDad.com until it is one or the other.
const copies = new Set(fs.readdirSync(path.join(__dirname, 'public/video/laughdad')));
const WITHOUT_WORDS = new Set(['the-people-i-lost.mp4', 'two-fish.mp4', 'a-stranger-in-the-saloon.mp4']);
function videoOn(brand, video) {
  const file = path.basename(video.url.split('?')[0]);
  if (brand === HAHA || WITHOUT_WORDS.has(file)) return video;
  return copies.has(file) ? { ...video, url: video.url.replace('/video/', '/video/laughdad/') } : null;
}

const videosFor = jokes => jokes.filter(j => j.category === 'Dad Jokes' || isDadVideo(j))
  .map(j => ({ joke: j, video: videoFor(j) })).filter(v => v.video);

const note = (explained, rank) => j => `<li class="note" id="j${j.id}" data-joke="${j.id}" data-rank="${rank.get(j)}"${subjectOf(j) ? ` data-about="${subjectOf(j)}"` : ''}${forLunch(j) ? ' data-kid' : ''}${explained(j.id) ? ' data-why' : ''}>
<p class="story">${esc(j.story)}</p>${j.punchline ? `
<details class="reveal"><summary>Punchline</summary><p class="punch">${esc(j.punchline)}</p></details>` : ''}
</li>`;

// What the page needs to know about the recordings of these jokes
const soundsOf = jokes => Object.fromEntries(jokes.map(j => [j.id, audioFor(j)]).filter(([, a]) => a)
  .map(([id, a]) => [id, toldByMom(a) ? { ...a, woman: true } : a]));

// The jokes after the first IN_PAGE: their notes for every drawer, and their recordings. Null if all are in the page.
function dadMore({ dad, explained = () => false }) {
  if (dad.length <= IN_PAGE) return null;
  const jokes = dad.map(asShown);
  const rank = new Map(jokes.map((j, i) => [j, i + 1]));
  return { sounds: soundsOf(dad.slice(IN_PAGE)), drawers: Object.fromEntries(fillDrawers(jokes)
    .map(d => [d.id, d.jokes.filter(j => rank.get(j) > IN_PAGE).map(note(explained, rank)).join('')]).filter(([, notes]) => notes)) };
}

// dad: the jokes, best first. all: every checked joke, for the videos. wanted: the joke somebody was sent.
// kinds: the links to the pages about one subject (dad-subjects.js).
// more: the address of the jokes that are not in the page. today: the joke of the day (dad-daily.js), which the daily
// email links to (byEmail)
function dadPage({ dad, all, site, explained = () => false, wanted = null, byEmail = false, second = false, today = null, more = null, now = new Date(), brand = HAHA, kinds = '' }) {
  const jokes = dad.map(asShown);
  const rank = new Map(jokes.map((j, i) => [j, i + 1]));
  const sent = jokes.find(j => j.id === wanted);
  const first = sent || jokes.find(j => j.id === today) || todaysJoke(jokes, now);
  const inPage = j => !more || rank.get(j) <= IN_PAGE || j === first;
  const drawers = fillDrawers(jokes);
  const videos = videosFor(all.filter(j => j.scan.edge <= 2)).map(v => ({ ...v, video: videoOn(brand, v.video) })).filter(v => v.video);
  const sounds = soundsOf(dad.filter((j, i) => inPage(jokes[i])));
  const title = `The Best Dad Jokes, Told by Dad | ${brand.name}`;
  const about = `The best dad jokes on the internet, and a dad to tell them. Press for the punchline, groan as long as it deserves, hear them read aloud, or print a few for a lunch box.`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>${esc(title)}</title>
<meta name="description" content="${esc(about)}"/>
<link rel="canonical" href="${LAUGHDAD.site}/"/>
<link rel="icon" href="${brand.icon}" type="image/svg+xml"/>
<link rel="apple-touch-icon" href="${brand.touchIcon}"/>
<meta property="og:title" content="${sent ? 'Somebody sent you a dad joke. Sorry.' : 'The best dad jokes, told by Dad'}"/>
<meta property="og:description" content="${sent ? 'Dad has the punchline. Tap to hear him out.' : 'He knows them all by heart.'}"/>
<meta property="og:url" content="${site}${brand.dad}${sent ? `?joke=${sent.id}` : ''}"/>
<meta property="og:site_name" content="${brand.name}"/>
<meta property="og:type" content="website"/>
<meta property="og:image" content="${site}${sent ? `/api/jokes/${sent.id}/og-image?v=2` : brand.sharePicture}"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="theme-color" content="#1f4c52"/>
<link rel="preload" href="/dad-files/zilla.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="preload" href="/dad-files/alfa.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="stylesheet" href="/dad-files/dad.css"/>
<script src="/keep.js"></script>
<script src="/oops.js"></script>${brand === LAUGHDAD ? `
<script type="application/ld+json">${SITE_DATA}</script>` : ''}
</head>
<body data-name="${brand.name}" data-dad="${brand.dad}"${more ? ` data-more="${esc(more)}"` : ''}>
<header class="top">
<a class="home" href="/">${brand.name}</a>
<div class="top-right"><button id="drum" class="switch" aria-pressed="false" aria-label="Ba-dum-tss after the punchline"><span>Ba-dum-tss: </span><i aria-hidden="true">🥁 </i><b>off</b></button>
<button id="club" class="club">Join the club</button></div>
</header>
<main>
<section id="stage" data-joke="${first.id}" data-first="${first.id}" data-phase="setup" aria-label="Dad tells a joke">
<div class="wall" aria-hidden="true">${TOOLS}${SOCKET}</div>
<div class="sign">
<h1>The best dad jokes</h1>
<p>He knows them all by heart.</p>
<nav class="quick" aria-label="Choose a page"><a href="${brand.car}">Car ride</a><a href="${brand.game}">Game</a><a href="#lunchTitle">Lunch box</a><a class="to-nonstop" href="${brand.nonstop}">Nonstop</a></nav>
</div>
<div class="bubble">
<span class="label" id="tag">${!sent ? "Today's dad joke" : byEmail ? second ? 'One more from Dad' : 'Your daily dad joke' : 'Somebody sent you this'}</span>
<button class="mail-me" id="mailMe">Email me one a day</button>
<div class="said" aria-live="polite"><p class="story">${esc(first.story)}</p><p class="punch" hidden></p></div>
<div class="why" id="whyBox" hidden></div>
</div>
<div class="dad" id="dad" data-mood="tell" aria-hidden="true">${DAD}${MOM}<p class="mutter" id="mutter"></p></div>
<div class="controls">
<div class="row setup-row"><button id="reply" class="big"><span id="answer">Go on...</span> Show the punchline</button><button id="listen" class="plain" hidden>Say it out loud</button></div>
<div class="gauge" role="group" aria-label="How funny was it?">${GROANS.map((name, i) => `<button data-level="${i + 1}"><i></i><span>${name}</span></button>`).join('')}</div>
<div class="tip" id="tip" role="status" hidden><p></p><div><button class="go"></button><button class="no">No thanks</button></div></div>
<div class="row punch-row"><button class="stone plain">Not funny</button><button class="groan big"><small>Longer means funnier</small><span class="word">Hold if it's funny</span></button></div>
<div class="row done-row"><button id="again" class="big">Tell me another</button></div>
<div class="row small-row"><button id="send">Send it to your dad</button><button id="why">I don't get it</button></div>
</div>
</section>
<section class="need" aria-labelledby="needTitle">
<h2 id="needTitle">What do you need a joke for?</h2>
<nav class="needs" aria-labelledby="needTitle">
<a href="${brand.car}"><b>A car ride</b><span>Dad talks, you drive</span><i class="handle"></i></a>
<a href="${brand.game}"><b>The dinner table</b><span>First to laugh loses</span><i class="handle"></i></a>
<a href="#lunchTitle"><b>A lunch box</b><span>Six notes to print</span><i class="handle"></i></a>
<button id="forMornings"><b>Every morning</b><span>One dad joke, by email</span><i class="handle"></i></button>
<button id="forSomebody"><b>Somebody who needs one</b><span>Send them this joke</span><i class="handle"></i></button>
<a class="to-nonstop" href="${brand.nonstop}"><b>Dad Won't Stop</b><span>Make my life easy. Tell me dad jokes forever.</span><i class="handle"></i></a>
</nav>
<p class="none"><a href="#chestTitle">Nothing special. I just like dad jokes.</a></p>
</section>
<section class="level" aria-label="Your dad level">
<div class="measure">
<div class="case" aria-hidden="true"><b id="heard">0</b></div>
<div class="track" aria-hidden="true"><div class="tape" id="tape"></div></div>
<p id="level" role="status"></p>
<div class="days"><p id="row" role="status"></p><ol id="week" aria-hidden="true">${'<li></li>'.repeat(7)}</ol><p id="rowMore"></p></div>
<p id="keep"><button id="keepBtn">Join the Dad Joke Club</button> <span>and Dad remembers which ones you've heard, on any device.</span></p>
<p id="know">Know one he doesn't? <a href="#yoursTitle">Tell Dad a joke</a></p>
</div>
</section>
${videos.length ? `
<section class="videos" aria-labelledby="videosTitle">
<h2 id="videosTitle"><span class="label red">Dad joke videos</span></h2>
<p class="lead">Dad filmed these with the phone upright. He has been told.</p>
<ul class="reel">
${videos.map(({ joke, video }) => `<li data-joke="${joke.id}"><video src="${esc(video.url)}" data-poster="${esc(video.poster)}" preload="none" playsinline controls aria-label="${esc(safeTitle(joke))}"></video><p>${esc(safeTitle(joke))}</p></li>`).join('\n')}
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
${d.jokes.filter(inPage).map(note(explained, rank)).join('\n')}
</ol>
</details>`).join('\n')}
</div>${kinds && `
<p class="kinds-lead">Need a whole page of one kind?</p>
<nav class="kinds" aria-label="Dad jokes by subject">
${kinds}
</nav>`}
</section>
<section class="lunch" aria-labelledby="lunchTitle">
<div>
<h2 id="lunchTitle"><span class="label red">Lunch box notes</span></h2>
<p class="lead">Six jokes on one sheet: one for every school day, and a spare. Cut them out, fold them in half, and the punchline ends up on the back. Pack, and deny everything.</p>
<div class="lunch-ways"><button id="print" class="big">Print 6 notes</button>
<a id="savePdf" class="big paper" href="/api/dad/lunch-notes.pdf" rel="nofollow">Save as PDF</a></div>
</div>
<div class="sample" aria-hidden="true">${lunchNote('Your child reads this part out loud...', '...and the whole table groans here.', brand)}</div>
</section>
<section class="yours" aria-labelledby="yoursTitle">
<h2 id="yoursTitle"><span class="label red">Tell Dad a joke</span></h2>
<p class="lead">Got one he doesn't know? He'll say he does. New ones go on the site once we've read them.</p>
<form id="yours" novalidate>
<label>How it starts<textarea id="yourStory" rows="2" maxlength="600" placeholder="Dad, why did the..."></textarea></label>
<label>The punchline<textarea id="yourPunch" rows="1" maxlength="300" placeholder="Don't laugh while you type it"></textarea></label>
<button class="big">Tell Dad</button>
</form>
<div id="verdict" role="status"></div>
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
${brand === HAHA ? `<p>Had enough of Dad? <a href="/">Every other joke on HaHa.com</a>, or <a href="/jokes">pick a subject</a>.</p>
<p><a href="/jokes/puns">Puns</a> <a href="/jokes/jokes-for-kids">Jokes for kids</a> <a href="/jokes/one-liners">One-liners</a> <a href="/privacy">Privacy</a> <a href="/privacy#fine-print">Fine print</a></p>`
    : `<p>Had enough of Dad? He's heard that before.</p>
<p><a href="/privacy">Privacy</a> <a href="/privacy#fine-print">Fine print</a></p>`}
</footer>
<div id="sheet" aria-hidden="true"></div>
<dialog id="box" aria-labelledby="boxTitle">
<button class="shut" aria-label="Close">✕</button>
<h2 id="boxTitle" tabindex="-1"></h2>
<div data-part="pick">
<button class="way" id="byEmail"><b>Email it</b> A proper email, with Dad in it</button>
<button class="way" id="byApp"><b>Text it</b> Or use another app</button>
<button class="way" id="byLink"><b>Copy the link</b> And paste it where he'll see it</button>
</div>
<div data-part="noprint">
<p>If nothing happened, you're probably inside an app, like Instagram or Facebook. They don't let Dad near a printer.</p>
<p>Open this page in your normal browser, such as Safari or Chrome. The three dots in the corner usually have a button for that. Then press Print 6 notes again.</p>
<a class="way" id="pdfInstead" href="/api/dad/lunch-notes.pdf?show=1" rel="nofollow"><b>Get the notes as a PDF</b> To save and print later</a>
<button class="way" id="printLink"><b>Copy the link</b> And paste it in your browser</button>
</div>
<form data-part="mail" novalidate>
<label>Dad's email, or anybody's<textarea id="mailTo" rows="1" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="send" autocomplete="off"></textarea></label>
<div class="friends" id="friends" hidden></div>
<label>Your name on ${brand.name}<input id="mailName" maxlength="20" autocomplete="off"/></label>
<p class="small">They see this name, never your email address. We remember their address for you only, and don't sign them up for anything.</p>
<button class="big">Send the joke</button>
<p class="say" role="status"></p>
</form>
<form data-part="login" novalidate>
<p id="loginWhy"></p>
<label>Your email<textarea id="loginEmail" rows="1" inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="send" autocomplete="email"></textarea></label>
<button class="big">Email me a link</button>
<p class="say" role="status"></p>
<p class="small">It's free. There's no password. Dad would only forget it.</p>
</form>
<div data-part="daily">
<p id="dailyText"></p>
<button class="big" id="dailyOn">Start the daily joke</button>
<p class="say" role="status"></p>
<p class="ends"><button id="dailyOff">Stop the daily joke</button></p>
</div>
<div data-part="sent">
<p>We sent a link to <b id="sentTo"></b>. <span id="sentWhat"></span></p>
<p>Dad is holding the door, and letting all the heat out.</p>
</div>
<div data-part="card">
<div class="card">
<p class="label red">Dad Joke Club</p>
<div class="face" aria-hidden="true">${DAD.replaceAll('flannel', 'flannel-card').replace('viewBox="0 0 320 420"', 'viewBox="62 42 196 236"')}</div>
<p class="who" id="cardName"></p>
<p id="cardLevel"></p>
<p class="small" id="cardSince"></p>
<dl><div><dd id="cardHeard"></dd><dt>heard</dt></div><div><dd id="cardGroans"></dd><dt>groans</dt></div><div><dd id="cardPeak"></dd><dt>peak dad</dt></div></dl>
</div>
<div class="about-you"><h3>Dad's notes about you</h3><ul id="aboutYou"></ul><p class="small">He guesses from your ratings and from what you press, to tell you more of what you like. <a href="/privacy">What we keep</a></p></div>
<form id="nameForm" novalidate>
<label>What should Dad call you?<input id="nickname" maxlength="20" autocomplete="off"/></label>
<button class="plain">Save</button>
<p class="say" role="status"></p>
</form>
<p class="ends"><button id="rename">Change my name</button><button id="dailyBtn">Daily joke by email</button><button id="logout">Log out</button></p>
</div>
</dialog>
<div id="toast" role="status"></div>
<script type="application/json" id="sounds">${jsonForScript(sounds)}</script>
<script src="/dad-files/heard.js"></script>
<script src="/dad-files/mouth.js"></script>
<script src="/dad-files/dad.js"></script>
<script src="/dad-files/to-nonstop.js"></script>
<script src="/counter.js"></script>
</body>
</html>`;
}

module.exports = { subjectOf, SUBJECTS, IN_PAGE, dadPage, dadMore, fillDrawers, todaysJoke, videosFor, forKids, forLunch, toldByMom };
