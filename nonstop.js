// Dad jokes without end, /dad/nonstop: a page to send to somebody as a prank. It starts telling the moment it
// opens and goes through every recorded dad joke, best first. Its looks are in public/dad-files/nonstop.css, and
// what moves is in nonstop.js there. The link preview promises one quick joke; that is the prank.
const fs = require('fs');
const path = require('path');
const { asShown } = require('./whole');
const { audioFor } = require('./joke-audio');
const { toldByMom, subjectOf } = require('./dad');
const { GARAGE, lookHead } = require('./dad-looks');
const { HAHA, LAUGHDAD } = require('./brands');

const jsonForScript = o => JSON.stringify(o).replace(/</g, '\\u003c');

// The drawings that stay sharp on a big screen. A new joke without one gets the small picture from /pics.
const sharp = new Set(fs.readdirSync(path.join(__dirname, 'public/dad-files/pics')));
const picture = p => sharp.has(`${p}.svg`) ? `/dad-files/pics/${p}.svg` : `/pics/${p}.webp`;

// dad: the jokes of /dad, best first. Somebody gets this page without asking for it, so the few about death and the like come last.
const playlist = dad => [...dad.filter(j => j.scan.edge <= 2), ...dad.filter(j => j.scan.edge > 2)].map(asShown).flatMap(j => {
  const a = audioFor(j);
  return a && a.times ? [{ id: j.id, about: subjectOf(j), url: a.url, seconds: a.seconds, punch: a.punch, setup: a.setup, last: a.last, times: a.times,
    ...(j.scan?.edge > 2 && { late: true }), ...(a.pics && { pics: a.pics.map(picture) }), ...(toldByMom(a) && { mom: true }) }] : [];
});

// heard: the jokes this visitor heard before, as far as the server knows
function nonstopPage({ dad, site, heard = [], member = false, taste = {}, brand = HAHA, look = GARAGE }) {
  const jokes = playlist(dad);
  const known = new Set(jokes.map(j => j.id));
  return `<!DOCTYPE html>
<html lang="en"${look.attrs || ''}>
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>One quick dad joke | ${brand.name}</title>
<meta name="description" content="Dad has a joke for you. It will only take a second."/>
<meta name="robots" content="noindex,follow"/>
<link rel="canonical" href="${LAUGHDAD.site}/nonstop"/>
<link rel="icon" href="${brand.icon}" type="image/svg+xml"/>
<link rel="apple-touch-icon" href="${brand.touchIcon}"/>
<meta property="og:title" content="Dad has one quick joke for you"/>
<meta property="og:description" content="Just one. It will only take a second."/>
<meta property="og:url" content="${site}${brand.nonstop}"/>
<meta property="og:site_name" content="${brand.name}"/>
<meta property="og:type" content="website"/>
<meta property="og:image" content="${site}${brand.nonstopPicture}"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="theme-color" content="#245a61"/>
${look.id === 'garage' ? '<link rel="preload" href="/dad-files/alfa.woff2" as="font" type="font/woff2" crossorigin/>\n<link rel="preload" href="/dad-files/zilla-bold.woff2" as="font" type="font/woff2" crossorigin/>\n' : look.fonts.map(f => `<link rel="preload" href="/dad-files/${f}.woff2" as="font" type="font/woff2" crossorigin/>\n`).join('')}<link rel="stylesheet" href="/dad-files/nonstop.css"/>${lookHead(look)}
<script src="/keep.js"></script>
<script src="/oops.js"></script>
</head>
<body data-name="${brand.name}" data-dad="${brand.dad}" data-nonstop="${brand.nonstop}">
<h1 class="unseen">Dad jokes without end</h1>
<main id="show" data-phase="setup" data-scene="0">
<div class="rays" aria-hidden="true"></div>
<header><a href="/">${brand.name}</a><p id="count"></p></header>
<div id="scene">
<div class="picture"><img id="pic" alt="" hidden/></div>
<div id="words"></div>
</div>
<div id="groans" aria-hidden="true"></div>
<div class="dad" id="dad" data-mood="talk" aria-hidden="true">${look.DAD}${look.MOM}</div>
<button id="sound" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l5 4V5L7 9z"/><path d="M15.5 8.5q3.5 3.5 0 7M18 6q6 6 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Dad is on mute. Tap him!</span></button>
<nav class="bench">
<button id="pause">Hold on, Dad</button>
<button id="skip">Heard it</button>
<button id="send" class="main">Do this to a friend</button>
</nav>
</main>
<div id="cover" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><p id="line"></p></div>
<div id="held" role="status" hidden><p id="heldText"></p><button id="goOn">Go on, Dad</button><a href="${brand.dad}">I'd rather read them</a></div>
<div id="toast" role="status"></div>
<noscript><p class="no-script">Dad can't talk without JavaScript. <a href="${brand.dad}">You can read his jokes here.</a></p></noscript>
<script type="application/json" id="jokes">${jsonForScript({ jokes, heard: heard.filter(id => known.has(id)), member, taste })}</script>
<script src="/dad-files/heard.js"></script>
<script src="/dad-files/mouth.js"></script>
<script src="/dad-files/nonstop.js"></script>
<script src="/counter.js"></script>
</body>
</html>`;
}

module.exports = { nonstopPage, playlist };
