// Two pages around the dad jokes site (dad.js), each for a moment when somebody needs a dad joke:
//   /dad/car   a car ride. Press once, and Dad tells one after another with time to groan in between.
//   /dad/game  First to laugh loses, for two people and one phone.
// Both use only jokes a child may hear, and only ones that work out loud, which are the recorded ones. Their
// looks are in public/dad-files/rooms.css on top of dad.css, and what moves is in car.js and game.js there.
const { asShown } = require('./whole');
const { audioFor } = require('./joke-audio');
const { plain } = require('./share-image');
const { forKids, toldByMom, subjectOf } = require('./dad');
const { GARAGE, lookHead } = require('./dad-looks');
const { HAHA, LAUGHDAD } = require('./brands');

const jsonForScript = o => JSON.stringify(o).replace(/</g, '\\u003c');

const MAX_LETTERS = 260; // longer than this, and the other one falls asleep instead of laughing

// dad: the jokes of /dad, best first
const carJokes = dad => dad.filter(forKids).flatMap(j => {
  const a = audioFor(j);
  return a ? [{ id: j.id, about: subjectOf(j), url: a.url, seconds: a.seconds, ...(toldByMom(a) && { mom: true }) }] : [];
});
const gameJokes = dad => dad.filter(j => forKids(j) && audioFor(j)).map(asShown)
  .filter(j => j.punchline && (j.story + j.punchline).length <= MAX_LETTERS).map(j => ({ id: j.id, about: subjectOf(j), story: plain(j.story).trim(), punch: plain(j.punchline).trim() }));

function room({ page, title, about, jokes, heard, member, taste, site, brand, body, look }) {
  const known = new Set(jokes.map(j => j.id));
  return `<!DOCTYPE html>
<html lang="en"${look.attrs || ''}>
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>${title} | ${brand.name}</title>
<meta name="description" content="${about}"/>
<link rel="canonical" href="${LAUGHDAD.site}${LAUGHDAD[page]}"/>
<link rel="icon" href="${brand.icon}" type="image/svg+xml"/>
<link rel="apple-touch-icon" href="${brand.touchIcon}"/>
<meta property="og:title" content="${title}"/>
<meta property="og:description" content="${about}"/>
<meta property="og:url" content="${site}${brand[page]}"/>
<meta property="og:site_name" content="${brand.name}"/>
<meta property="og:type" content="website"/>
<meta property="og:image" content="${site}${brand.sharePicture}"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="theme-color" content="${look.color}"/>
<link rel="preload" href="/dad-files/${look.fonts.at(-1)}.woff2" as="font" type="font/woff2" crossorigin/>
<link rel="stylesheet" href="/dad-files/dad.css"/>
<link rel="stylesheet" href="/dad-files/rooms.css"/>${lookHead(look)}
<script src="/keep.js"></script>
<script src="/oops.js"></script>
</head>
<body class="room" data-name="${brand.name}" data-here="${brand[page]}">
<header class="top"><a class="home" href="${brand.dad}">${brand.name}</a><a class="garage" href="${brand.dad}">${look.back}</a></header>
<main id="room" data-phase="ask">
${body}
</main>
<div id="toast" role="status"></div>
<script type="application/json" id="jokes">${jsonForScript({ jokes, heard: heard.filter(id => known.has(id)), member, taste })}</script>
<script src="/dad-files/heard.js"></script>
${page === 'car' ? '<script src="/dad-files/mouth.js"></script>\n' : ''}<script src="/dad-files/${page}.js"></script>
<script src="/counter.js"></script>
</body>
</html>`;
}

const face = (look, mood) => `<div class="dad" id="dad" data-mood="${mood}" aria-hidden="true">${look.DAD}${look.MOM}</div>`;

// heard: the jokes this visitor heard before, as far as the server knows
const carPage = ({ dad, site, heard = [], member = false, taste = {}, brand = HAHA, look = GARAGE }) => room({ look, member, taste, page: 'car', site, brand, heard, jokes: carJokes(dad),
  title: 'Dad jokes for the car', about: 'Press once and put the phone away. Dad tells clean jokes out loud for the whole drive, and waits for the groans.',
  body: `<h1 id="say" tabindex="-1">Dad jokes for the car</h1>
<p class="sub" id="sub">Dad tells one joke after another, out loud. Press once, put the phone away, and groan when you have to.</p>
${face(look, 'tell')}
<div class="foot">
<div data-on="ask">
<p class="q" id="q">How long is the drive?</p>
<div class="picks" role="group" aria-labelledby="q"><button data-minutes="10" aria-pressed="false">10 minutes</button><button data-minutes="20" aria-pressed="true">20 minutes</button><button data-minutes="0" aria-pressed="false">Are we there yet?</button></div>
<button class="big huge" id="start">Start the jokes</button>
<p class="hint">If you're driving, let somebody else press the buttons.</p>
</div>
<div data-on="drive">
<button class="big huge" id="pause">Hold on, Dad</button>
<div class="row"><button class="plain" id="skip">Next joke</button><button class="plain" id="drum" aria-pressed="true">Drum: on</button></div>
<button class="end" id="stop">We're here</button>
</div>
<div data-on="end">
<button class="big huge" id="more">Once more around the block</button>
<a class="end" href="${brand.game}">Play First to laugh loses at the table</a>
</div>
</div>
<noscript><p>Dad can't talk without JavaScript. <a href="${brand.dad}">You can read his jokes here.</a></p></noscript>` });

const gamePage = ({ dad, site, heard = [], member = false, taste = {}, brand = HAHA, look = GARAGE }) => room({ look, member, taste, page: 'game', site, brand, heard, jokes: gameJokes(dad),
  title: 'First to laugh loses', about: 'A dad joke game for two people and one phone. Take turns reading jokes out loud. Whoever laughs gives away a point.',
  body: `<section data-on="ask">
<h1>First to laugh loses</h1>
${face(look, 'flat')}
<ol class="rules"><li>Sit face to face. One phone is enough.</li><li>Take turns reading a joke out loud.</li><li>If the other one laughs, you get a point.</li></ol>
<div class="names"><label>First player<input id="name0" maxlength="12" value="Dad" autocomplete="off"/></label><label>Second player<input id="name1" maxlength="12" value="The kid" autocomplete="off"/></label></div>
<button class="big huge" id="start">Start. No smiling.</button>
<p class="hint">First to 5 points wins. Snorting counts as laughing.</p>
</section>
<section data-on="pass">
<div class="score" aria-label="Score"></div>
<p class="remark" id="remark" role="status"></p>
<h2 class="turn" id="passTo" tabindex="-1"></h2>
<p class="sub">Keep the screen to yourself. They only get to hear it.</p>
<button class="big huge" id="ready">I have the phone</button>
</section>
<section data-on="joke">
<div class="score" aria-label="Score"></div>
<div class="bubble"><span class="label" id="tag">Read this out loud</span><div class="said"><p class="story" id="story" tabindex="-1"></p><p class="punch" id="punch" hidden></p></div></div>
<div class="foot">
<button class="big huge" id="show">Show me the punchline</button>
<div id="verdict" hidden>
<p class="q" id="q" tabindex="-1"></p>
<div class="row"><button class="big" id="laughed">They laughed!</button><button class="plain" id="stone">Stone face</button></div>
<button class="end" id="self">I laughed at my own joke</button>
</div>
<button class="end" id="other">Give me a different joke</button>
</div>
</section>
<section data-on="end">
<h1 id="won" tabindex="-1"></h1>
<div class="dad" data-mood="grin" aria-hidden="true">${look.DAD.replaceAll('flannel', 'flannel-end')}</div>
<div class="score" aria-label="Score"></div>
<p class="sub" id="prize"></p>
<button class="big huge" id="again">I want a rematch</button>
<div class="row"><button class="plain" id="send">Dare somebody else</button></div>
</section>
<noscript><p>The game needs JavaScript. <a href="${brand.dad}">The jokes work without it.</a></p></noscript>` });

module.exports = { carPage, gamePage, carJokes, gameJokes };
