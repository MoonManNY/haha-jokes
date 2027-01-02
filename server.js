const express   = require('express');
const fs        = require('fs');
const path      = require('path');
const crypto    = require('crypto');
const uuid      = crypto.randomUUID;
const expressLimit = require('express-rate-limit');
const {
  pool, initDb, insertJoke, getNextJoke, rateJoke,
  getRatedJokes, getTopJokes, getWelcomeJoke,
  getStats, getCategories, getTotalCount,
  searchJokes, getJokeById, getPublicJokeById, getExplainedIds, getExplainer, getDailyJoke,
  getAdminStats, updateJoke, archiveJoke, removeJokes, undoRemoveJokes, setAdult, deleteJoke,
  reportJoke, getReports, resolveReport,
  getTrendingJokes, getJokeLike, getHumor,
  requestDigest, allowConfirmResend, confirmByToken, rateByToken, getReader,
  getSubscribers, unsubscribeByToken, getDigestState,
  LEADERBOARD_GOAL, isLeaderboardOpen, getPlayer, getLeaderboard, setNickname, getNicknames, removeNickname,
  countListen, getListens,
  setPage, getPage, getPageJokes, getPageCounts, isFollowing, setFollow, getFollowing,
  saveFriend, getFriends, forgetFriend, getDadMember, hearDadJokes, setDailyDad, sameJoke,
  bookJokeEmail, getJokeSender, answerJokeEmail, takeNewLaughs, unbookJokeEmail, stopJokeEmails,
  createLoginLink, deleteLoginLink, redeemLoginLink, getWaitingLogin, approveWaitingLogin, collectWaitingLogin, getAccount, setWeeklyEmail, getStreak,
  getCheckedJokes, isChecked, purgeHatefulJokes,
  getLineBreakStatus, applyLineBreakFixes, undoLineBreakFixes,
  getCategoryStatus, combineCategories, undoCombineCategories,
  trimChuckNorris, undoTrimChuckNorris, getChuckNorrisStatus,
  getScans, getScanCounts, getWaitingJokes, getQualityBar, setQualityBar, applyQuality, approveRepairs, bulkScans, undoBulk, skipRepair, undoRepairs, decideScan, setPending, editScan, askAi, getOwnerJoke, getAiNotes, getHandEdits, undoHandEdit,
  scanForDuplicates, getPendingDuplicates, resolveDuplicate, undoDuplicate,
  getMatchStatus, acceptMatches, undoMatches
} = require('./db');
const { startScraper, scrapeOnce } = require('./scraper');
const { categoryName } = require('./categories');
const { shareImage, plain } = require('./share-image');
const { openTopicsInBackground, topicPage, topicList, pathOf } = require('./topics');
const { dadPage, dadMore, forKids, toldByMom, subjectOf, SUBJECTS } = require('./dad');
const { isDad } = require('./dad-list');
const daily = require('./dad-daily');
const learn = require('./dad-learn');
const { HAHA, LAUGHDAD, brandOf, laughDadOnly, lost } = require('./brands');
const { nonstopPage } = require('./nonstop');
const { carPage, gamePage } = require('./dad-rooms');
const { lunchPdf, sheetOf } = require('./lunch-pdf');
const { isSubject, openSubjects, subjectPage, subjectLinks } = require('./dad-subjects');
const { safeTitle, withSafeTitle } = require('./titles');
const { asShown, joined } = require('./whole');
const { audioFor, audioIds, clips, voiceTotals, ENOUGH } = require('./joke-audio');
const { videoFor, videoIds, mayWatch } = require('./joke-video');
const { sendWelcome, sendLoginLink, sendJokeToFriend, sendDadJoke, sendTestDigest, isEmailConfigured } = require('./mailer');
const { sendDigest, startDigestSchedule, isDigestMissed } = require('./digest');
const weekly = require('./weekly');
const emailRating = require('./email-rating');
const { weeklyEmail } = require('./weekly-email');
const { checkNickname } = require('./leaderboard');
const looks = require('./looks');
const members = require('./members');
const counter = require('./counter');
const dashboard = require('./dashboard');
const laughdad = require('./laughdad-numbers');
const browser = require('./joke-browser');
const adminRatings = require('./admin-ratings');
const performers = require('./performers');
const backup = require('./backup');
const { makeLock, addressOf, same, sign, initSecret, waitText } = require('./admin-lock');
const { makeReading, makeVotes, isSearchEngine, NO_TRAINING, JOKES_A_DAY, HEAVY } = require('./limits');
const heavyReaders = require('./heavy-readers');
const comments = require('./comments');
const { report, watchAnswers, browserError } = require('./error-reports');
const { storeAnswers } = require('./answers');
const { isRun, runOnly } = require('./run-access');
const { safeHeaders, ownPagesOnly, hideErrors, lastStop, keepFiles } = require('./safety');

const app  = express();
const PORT = process.env.PORT || 3000;

// Railway puts one proxy in front of the app. Trusting it gives rate limits the
// visitor's own IP and makes share links and preview images use https.
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(safeHeaders);

// ── Output helpers ─────────────────────────────────────────────
// Escapes joke text for HTML. Entities already in imported jokes (&quot; …) are kept.
function escHtml(s) {
  return String(s || '').replace(/&(?!#?\w+;)/g, '&amp;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// On the pages outside the main page too, a punchline waits until somebody asks for it (public/cover.js)
const coveredPunch = punchline => punchline ? `<div class="punch covered" role="button" tabindex="0" aria-label="Show the punchline">${escHtml(punchline)}</div>` : '';
const COVER = '<link rel="stylesheet" href="/cover.css"/><noscript><style>.covered{color:#ffb347!important;text-shadow:none!important}.covered::before{display:none!important}</style></noscript><script src="/cover.js" defer></script>';
// JSON that is safe inside a <script> tag
function jsonForScript(obj) { return JSON.stringify(obj).replace(/</g, '\\u003c'); }
// The jokes we can explain: they get the DGI button (public/dgi.js). Notes only change at a start, in initDb.
let explained = new Set();
// external_id of older submissions contains the submitter's session id — never send it out
function publicJoke(joke) {
  if (!joke) return joke;
  // and quality is our own rating, which visitors don't get to see
  const { external_id, quality, ...rest } = withSafeTitle(asShown(joke));
  const audio = audioFor(joke), video = videoFor(joke);
  return { ...rest, ...(audio && { audio }), ...(video && { video }), ...(explained.has(joke.id) && { why: true }) };
}

// Plain address only: Resend also accepts "Name <a@b.c>", which would let a stranger add their own text
function cleanEmail(value) {
  const email = String(value || '').toLowerCase().trim();
  return email.length <= 254 && /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]+$/.test(email) ? email : null;
}
// The site's address for links in emails. Railway sets RAILWAY_PUBLIC_DOMAIN itself.
// Without a request (scheduled emails) it is null when neither is set.
function siteUrl(req) {
  if (req && brandOf(req) === LAUGHDAD) return LAUGHDAD.site;
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (process.env.RAILWAY_PUBLIC_DOMAIN) return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  return req ? `${req.protocol}://${req.get('host')}` : null;
}
// A login belongs to the address it started on, and so does an icon on a phone. So a login link goes
// back to that address when it is one of ours, and otherwise to siteUrl.
const OUR_HOSTS = ['haha-jokes-production.up.railway.app', 'test.haha.com', 'haha.com', 'www.haha.com'];
function loginUrl(req) {
  const host = String(req.get('host') || '').toLowerCase();
  return OUR_HOSTS.includes(host) ? `https://${host}` : siteUrl(req);
}

const SUBMIT_CATEGORIES = ['Misc', 'Dad Jokes', 'Programming', 'Puns', 'Dark', 'Reddit'];

// ── Admin auth (HTTP Basic) ────────────────────────────────────
// Five wrong passwords close the admin page for a while (admin-lock.js)
const lock = makeLock();
function shutOut(req, res, text, seconds) {
  res.set({ 'Retry-After': String(seconds), 'Cache-Control': 'no-store' }).status(429);
  if (req.accepts(['json', 'html']) !== 'html') return res.json({ error: text, locked: true });
  res.send(emailLinkPage('The admin page is locked', `<h1>🔒 Nice try</h1><p>${text}</p><br/><a href="/">Read some jokes while you wait</a>`));
}
function adminAuth(req, res, next) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return next(); // no password set → open in dev
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Basic ')) {
    res.set('WWW-Authenticate', 'Basic realm="HaHa Admin"');
    return res.status(401).send('Admin access required');
  }
  const address = addressOf(req.ip);
  const locked = wait => shutOut(req, res, `Too many wrong passwords. Try again in ${waitText(wait)}.`, Math.ceil(wait / 1000));
  // Also for the right password: otherwise a guess would show that it was right
  if (lock.wait(address)) return locked(lock.wait(address));
  if (lock.busy() && !isAdmin(req)) return shutOut(req, res, 'Somebody is guessing passwords, so for now the admin page only opens in a browser that has been here before.', 3600);
  const decoded = Buffer.from(auth.slice(6), 'base64').toString();
  const pass = decoded.split(':').slice(1).join(':'); // support colons in password
  if (!same(pass, pw)) {
    lock.wrong(address, pass);
    if (lock.wait(address)) return locked(lock.wait(address));
    res.set('WWW-Authenticate', 'Basic realm="HaHa Admin"');
    return res.status(401).send('Invalid password');
  }
  lock.right(address);
  next();
}

// Opening the admin page also leaves a signed cookie, so the site itself knows the admin and can show
// a Remove button on jokes. A new admin password makes old cookies useless.
const ADMIN_COOKIE_DAYS = 90;
const signAdmin = until => sign(`haha-admin:${until}`);

function rememberAdmin(req, res, next) {
  const until = Date.now() + ADMIN_COOKIE_DAYS * 864e5;
  res.cookie('haha_admin', `${until}.${signAdmin(until)}`,
    { httpOnly: true, sameSite: 'strict', secure: req.secure, maxAge: ADMIN_COOKIE_DAYS * 864e5 });
  next();
}

function isAdmin(req) {
  if (!process.env.ADMIN_PASSWORD) return true; // no password set → open in dev, like adminAuth
  const [, until, mac] = /(?:^|;\s*)haha_admin=(\d+)\.([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '') || [];
  return !!mac && Number(until) > Date.now() && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(signAdmin(until)));
}

// Unlike adminAuth this never makes the browser ask for a password in the middle of the site
function adminOnly(req, res, next) {
  if (isAdmin(req)) return next();
  res.status(403).json({ error: 'Open the admin page once, then try again', admin: false });
}

// The twice-daily run with its signature, or the admin
function runOrAdmin(req, res, next) {
  res.set('Cache-Control', 'no-store');
  return isRun(req) ? next() : adminOnly(req, res, next);
}

// ── Rate limiters ─────────────────────────────────────────────
const rateLimit = options => expressLimit({ keyGenerator: req => addressOf(req.ip), ...options });
// Limits on reading and voting (limits.js). The admin has none, and neither do real search engines.
const isOurs = req => !!process.env.ADMIN_PASSWORD && isAdmin(req);
const TIRED = 'That was a lot of jokes at once. Give your face a rest and come back in a few minutes.';
async function tooMany(req, res, next, text, seconds) {
  if (await isSearchEngine(req.ip)) return next();
  if (seconds) res.set('Retry-After', String(seconds));
  res.status(429);
  if (req.originalUrl.startsWith('/api/')) return res.json({ error: text });
  res.send(emailLinkPage('Too many jokes', `<h1>😵 Too many jokes</h1><p>${text}</p>`, brandOf(req)));
}
const perTenMinutes = max => rateLimit({ windowMs: 10*60*1000, max, standardHeaders: true, legacyHeaders: false, skip: isOurs, handler: (req, res, next) => tooMany(req, res, next, TIRED) });
const apiLimiter    = perTenMinutes(3000);
const pageLimiter   = perTenMinutes(200);
const searchLimiter = perTenMinutes(150);
const rateLimiter   = perTenMinutes(900);
const reading = makeReading(), voteCounts = makeVotes();
const DAY_FULL = `That's ${JOKES_A_DAY} jokes in one day. We're impressed, and a little worried. Come back tomorrow.`;
// Whether this address has had its jokes for today. With a joke: whether that one would be too many.
async function hadEnough(req, joke) {
  const address = addressOf(req.ip);
  if (isOurs(req) || !reading.full(address, Date.now(), joke) || await isSearchEngine(req.ip)) return false;
  reading.refuse(address);
  return true;
}
const noteJokes = (req, ids) => {
  if (!isOurs(req)) reading.note(addressOf(req.ip), ids, { visitor: (req.headers['x-session-id'] || '').slice(0, 64), ip: req.ip });
};
// In front of everything that sends whole jokes
async function readsJokes(req, res, next) {
  const id = req.params.id && Number(req.params.id);
  if (await hadEnough(req, id)) return tooMany(req, res, next, DAY_FULL, 3600);
  if (id) res.on('finish', () => { if (res.statusCode === 200) noteJokes(req, [id]); });
  else {
    const json = res.json;
    res.json = body => { noteJokes(req, [body?.jokes || body].flat().map(j => j?.id)); return json.call(res, body); };
  }
  next();
}
const submitLimiter    = rateLimit({ windowMs: 60*60*1000, max: 5,  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many submissions — try again later' } });
const dadJokeLimiter   = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'That is a lot of jokes. Dad needs to sit down. Try again in an hour.' } });
const reportLimiter    = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many reports — try again later' } });
const subscribeLimiter = rateLimit({ windowMs: 60*60*1000, max: 5,  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });
const loginLimiter     = rateLimit({ windowMs: 60*60*1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });
const friendLimiter    = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many emails — try again later' } });
const commentLimiter   = rateLimit({ windowMs: 60*60*1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'That is a lot of comments in one hour. We love you too. Please send the next one later.' } });
const followLimiter    = rateLimit({ windowMs: 60*60*1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many changes — try again later' } });
const redeemLimiter    = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts — try again later' } });

const waitLimiter      = rateLimit({ windowMs: 60*60*1000, max: 1500, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });

const visitLimiter     = rateLimit({ windowMs: 60*60*1000, max: 300, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });
const listenLimiter    = rateLimit({ windowMs: 60*60*1000, max: 300, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });
const seenLimiter      = rateLimit({ windowMs: 60*60*1000, max: 1500, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });
const nicknameLimiter  = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many changes — try again later' } });
const backupLimiter    = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many backups — try again later' } });

const oopsLimiter      = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many reports' } });

app.use(hideErrors);
app.use(watchAnswers);
app.use(['/api/admin', '/api/owner'], ownPagesOnly);
app.use(counter.watchActions);
app.use(express.json());
// Requests no page of ours sends. Without this they end in the database as an error, and each one is reported to John.
const BIGGEST = 2 ** 31 - 1; // the highest id the database can hold
app.use((req, res, next) => {
  for (const k of Object.keys(req.query)) {
    if (Array.isArray(req.query[k])) req.query[k] = req.query[k].filter(v => typeof v === 'string').pop() || '';
    else if (typeof req.query[k] !== 'string') delete req.query[k];
  }
  if (/%00/.test(req.url) || JSON.stringify(req.body ?? null).includes('\\u0000')) return res.status(400).json({ error: 'Sorry, we didn\'t understand that.' });
  next();
});
app.param('id', (req, res, next, id) => /^\d+$/.test(id) && Number(id) > BIGGEST ? res.status(404).json({ error: 'Not found' }) : next());
app.use(laughDadOnly);
app.use('/admin.html', adminAuth, rememberAdmin);

// Google should only know haha.com, not the addresses the site is tested on (Railway's and test.haha.com). This stops by itself
// for visitors who come in through haha.com.
app.use((req, res, next) => {
  if (/\.railway\.app$|^test\./i.test(req.hostname)) res.set('X-Robots-Tag', 'noindex');
  // The fine print for programs: collecting our pages for AI or data mining needs permission (W3C's TDMRep)
  res.set({ 'TDM-Reservation': '1', 'TDM-Policy': `${siteUrl(req)}/privacy#fine-print` });
  next();
});
// The main page also opens as /?joke=5 and so on. This tells Google that it is all one page.
const INDEX = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const ROBOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp/i;
const lookCookie = req => (/(?:^|;\s*)haha_look=(\w+)/.exec(req.headers.cookie || '') || [])[1];
const keepLook = (req, res, look) => res.cookie('haha_look', look, { sameSite: 'lax', secure: req.secure, maxAge: 365 * 864e5 });

// The visitor's id lives in the page (public/keep.js says why it is in a cookie too). The page has to read
// it, so it isn't httpOnly, and the server never takes anybody's word for who they are from this cookie.
const keepSid = (req, res, sid) => { if (/^[\w-]{8,64}$/.test(sid || '')) res.cookie('haha_sid', sid, { sameSite: 'lax', secure: req.secure, maxAge: 365 * 864e5 }); };

const mainPage = (req, res) => {
  // ?look=club shows a finished look to whoever has the link, also while it is switched off. It isn't counted.
  const preview = looks.isLook(req.query.look) ? req.query.look : null;
  let look = preview || lookCookie(req);
  if (!preview && !(look && looks.isOpen(look))) {
    if (ROBOT.test(req.get('user-agent') || '')) look = looks.isOpen('today') ? 'today' : looks.openLooks()[0].id;
    else keepLook(req, res, look = looks.randomLook());
  }
  const page = { look, preview: !!preview, open: looks.openLooks() };
  res.set({ Link: `<${siteUrl(req)}/>; rel="canonical"`, 'Cache-Control': 'no-cache', Vary: 'Cookie' }).type('html').send(inLook(page));
};
function inLook(page) {
  const { look } = page, own = look !== 'today';
  return INDEX.replace('<html lang="en">', `<html lang="en" data-look="${look}">`)
    .replace('</head>', () => `${own ? `<link rel="stylesheet" href="/looks/${look}.css"/>` : ''}</head>`)
    .replace('<!--look-->', () => `<script>window.LOOK = ${jsonForScript(page)};</script>${own ? `<script src="/looks/${look}.js"></script>` : ''}`);
}
// What works on the dad pages (dad-learn.js)
app.get('/admin/laughdad/learn', adminAuth, rememberAdmin, (_req, res) => res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' })
  .sendFile(path.join(__dirname, 'admin', 'dad-learn.html'), { cacheControl: false }));
// LaughDad.com's own dashboard. Its numbers: /api/admin/laughdad
app.get('/admin/laughdad', adminAuth, rememberAdmin, (_req, res) => res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' })
  .sendFile(path.join(__dirname, 'admin', 'laughdad.html'), { cacheControl: false }));
// One joke as a visitor sees it, also one that is off the site, for the play window of the admin page
app.get('/admin/stage/:id(\\d+)', adminAuth, async (req, res) => {
  const joke = await getJokeById(Number(req.params.id)).catch(() => null);
  if (!joke) return res.status(404).send('This joke is no longer in the database.');
  const page = { look: 'today', preview: true, open: looks.openLooks(), stage: { joke: publicJoke(joke), play: req.query.play === 'video' ? 'video' : 'audio' } };
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).type('html')
    .send(INDEX.replace('<html lang="en">', '<html lang="en" data-look="today">').replace('</head>', () => '<link rel="stylesheet" href="/stage.css"/></head>')
      .replace('<!--look-->', () => `<script>window.LOOK = ${jsonForScript(page)};</script><script src="/stage.js"></script>`));
});
// The whole real page with one joke, as somebody new gets it: /admin/visit/haha?joke=5 or /admin/visit/laughdad?joke=5.
// public/quiet.js makes sure that it isn't counted and that nothing is saved.
app.get('/admin/visit/:site(haha|laughdad)', adminAuth, async (req, res) => {
  const id = Number(req.query.joke), quiet = '<head><script src="/quiet.js"></script>';
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }).type('html');
  try {
    if (!(await sitesOf(id))[req.params.site]) return res.status(404).send(emailLinkPage('Not on this site', `<h1>Not on this site</h1><p>Visitors of ${req.params.site === 'haha' ? HAHA.name : LAUGHDAD.name} can't see this joke now.</p>`));
    if (req.params.site === 'laughdad') return res.send((await dadFront(LAUGHDAD, LAUGHDAD.site, { wanted: id })).replace('<head>', quiet));
    const open = looks.openLooks(), look = looks.isOpen('today') ? 'today' : open[0].id;
    res.send(inLook({ look, preview: true, open }).replace('<head>', quiet));
  } catch (e) { res.status(500).send('That did not work. Please try again.'); console.warn('[Preview]', e.message); }
});
// Where visitors can see a joke now
async function sitesOf(id) {
  const [shown, { topics }] = await Promise.all([getPublicJokeById(id), checkedJokes()]);
  return { haha: !!shown, laughdad: !!shown && !!topics.find(t => t.path === '/dad')?.jokes.some(j => j.id === id) };
}
app.get('/', mainPage);
// The name as the file server will read it: a%2emp4 is a.mp4 too
const fileName = p => { try { return path.basename(decodeURIComponent(p)); } catch (e) { return ''; } };
// A video that is still for members only needs the key from the members' room
app.use('/video', (req, res, next) => mayWatch(fileName(req.path), req.query.m) || (process.env.ADMIN_PASSWORD && isAdmin(req)) ? next() : res.status(404).end());
// The fonts may be used from inside our emails too
app.use('/looks', (req, res, next) => { if (/\.woff2$/.test(req.path)) res.set('Access-Control-Allow-Origin', '*'); next(); });
app.use(express.static(path.join(__dirname, 'public'), { setHeaders: keepFiles }));

// ── Session middleware ─────────────────────────────────────────
app.use((req, _res, next) => {
  req.sid = req.headers['x-session-id'] || uuid();
  next();
});

// ── API ────────────────────────────────────────────────────────
app.use('/api', apiLimiter);
app.use(['/share', '/jokes', '/dad', '/likes'], pageLimiter);

// Something broke in a visitor's browser (public/oops.js)
app.post('/api/oops', oopsLimiter, (req, res) => {
  const found = browserError(req.body, req.get('user-agent'));
  if (found) report(...found);
  res.json({});
});

// Better Stack looks here every few minutes and emails John when the Monday email didn't go out
app.get('/api/weekly-email-check', async (_req, res) => {
  try {
    const missed = isDigestMissed(await getDigestState());
    // 424, not a 5xx: Better Stack already knows, so it needs no error report as well
    res.status(missed ? 424 : 200).json(missed ? { ok: false, error: 'The Monday email did not go out' } : { ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The visitor counter and the looks (looks.js). The admin and robots are not visitors.
app.post('/api/visit', visitLimiter, async (req, res) => {
  try {
    const { look, source, referrer } = req.body || {};
    const agent = req.get('user-agent') || '';
    if (!req.headers['x-session-id'] || ROBOT.test(agent) || (process.env.ADMIN_PASSWORD && isAdmin(req))) return res.json({});
    const mine = await looks.countVisit(req.sid, {
      served: look, phone: /Mobi|Android|iPhone/i.test(agent), cameFrom: looks.cameFrom(source, referrer, req.get('host'))
    });
    keepLook(req, res, mine);
    res.json({ look: mine });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// What visitors see, play and press (public/counter.js). The admin and robots are not visitors.
app.post('/api/seen', seenLimiter, async (req, res) => {
  try {
    const agent = req.get('user-agent') || '';
    if (ROBOT.test(agent) || (process.env.ADMIN_PASSWORD && isAdmin(req))) return res.json({});
    const events = counter.cleanEvents(req.body);
    for (const e of events) {
      if (e.kind !== 'page') continue;
      const country = req.get('cf-ipcountry'); // only once Cloudflare is in front of the site
      e.extra = { ...e.extra, ...counter.device(agent), version: (process.env.RAILWAY_GIT_COMMIT_SHA || 'dev').slice(0, 7), ...(/^[A-Z]{2}$/.test(country) && { country }) };
    }
    await counter.saveEvents(events);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The quiet "Leave a comment" button on both sites (public/comment.js)
app.post('/api/comment', commentLimiter, async (req, res) => {
  try {
    const body = req.body || {}, comment = comments.cleanComment(body, { site: brandOf(req).id, agent: req.get('user-agent') || '' });
    if (body.website) return res.json({ ok: true }); // a box people can't see, so a program filled it in
    if (!comment) return res.status(400).json({ error: 'That was a very quiet comment. Try some words.', field: 'said' });
    const typed = String(body.email || '').trim(), email = cleanEmail(typed);
    if (typed && !email) return res.status(400).json({ error: "That email address doesn't look right. Fix it, or leave it empty.", field: 'email' });
    await comments.saveComment(comment, email);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The button on /privacy
app.post('/api/seen/erase', visitLimiter, async (req, res) => {
  try {
    if (!req.headers['x-session-id']) return res.status(400).json({ error: 'Nobody to forget' });
    await members.forgetInvite(req.sid);
    await daily.forgetDays(req.sid);
    res.json({ ok: true, erased: await counter.eraseVisitor(req.sid) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/privacy', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'privacy.html')));

app.post('/api/visit/share', visitLimiter, async (req, res) => {
  try { await looks.countShare(req.sid); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/look', visitLimiter, async (req, res) => {
  try {
    const { look } = req.body || {};
    if (!looks.isOpen(look)) return res.status(400).json({ error: 'That look is not available' });
    await looks.chooseLook(req.sid, look);
    keepLook(req, res, look);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// nsfw=1 asks for the 18+ section: only 18+ jokes. Without it there are none.
const isAdult = req => req.query.nsfw === '1';
// audio=1 asks for jokes with a recording only, video=1 for jokes with a video
const onlyWith = req => req.query.video === '1' ? videoIds() : req.query.audio === '1' ? audioIds : null;

// Next joke to show
app.get('/api/jokes/next', readsJokes, async (req, res) => {
  try {
    const categories = req.query.categories
      ? req.query.categories.split(',').map(c => c.trim()).filter(Boolean)
      : null;
    // not=5,6 leaves out jokes this visitor has on the screen or rated a moment ago: the page asks for the
    // next joke while somebody is still reading
    const not = String(req.query.not || '').split(',').map(Number).filter(n => n > 0 && n < 2 ** 31 && Number.isInteger(n)).slice(0, 20);
    // like=5 asks for the next joke of the same kind as joke 5
    const joke = req.query.like
      ? await getJokeLike(Math.min(parseInt(req.query.like) || 0, BIGGEST), req.sid, isAdult(req), not)
      : await getNextJoke(req.sid, req.query.category || null, isAdult(req), categories, req.query.humor || null, onlyWith(req), not);
    if (!joke) return res.json({ done: true });
    res.json(publicJoke(joke));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Rate a joke
app.post('/api/jokes/:id(\\d+)/rate', rateLimiter, async (req, res) => {
  try {
    // Every page of ours sends the visitor's id. Without one, each vote would be from somebody new.
    if (!/^[\w-]{8,64}$/.test(req.headers['x-session-id'] || '')) return res.status(400).json({ error: 'Open HaHa.com to rate jokes' });
    const { rating } = req.body;
    const valid = ['not', 'funny', 'really', 'skip'];
    if (!valid.includes(rating)) return res.status(400).json({ error: 'Invalid rating' });
    // The level reached on the gauge of /dad: 1 and 2 are Funny, 3 to 5 Really Funny
    const { groan } = req.body, fits = Number.isInteger(groan) && groan >= 1 && groan <= 5 && rating === (groan < 3 ? 'funny' : 'really');
    const id = Number(req.params.id);
    const joke = id < 2 ** 31 && await getJokeById(id);
    if (!joke) return res.status(404).json({ error: 'Not found' });
    // A rated joke can be read in My Laughs, so it counts as read. The dad page shows all of its jokes at once anyway.
    if (!isDad(joke)) {
      if (await hadEnough(req, id)) return res.status(429).json({ error: DAY_FULL });
      noteJokes(req, [id]);
    }
    await rateJoke(req.sid, id, rating, fits ? groan : null, rating === 'skip' || voteCounts(addressOf(req.ip), req.sid, id));
    // The dad page says something nice to people who rate a lot of them
    res.json({ ok: true, ...(req.body.place === 'dad' && isDad(joke) && { rater: await daily.getRater(req.sid).catch(() => null) }) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// My Laughs — jokes rated funny or really. not=1 adds the ones rated not funny, so that rating
// can be changed too. Pages saved by the browser before that existed don't ask for them.
app.get('/api/jokes/rated', async (req, res) => {
  try { res.json((await getRatedJokes(req.sid, req.query.not === '1')).map(publicJoke)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Top rated by community
app.get('/api/jokes/top', readsJokes, async (req, res) => {
  try { res.json((await getTopJokes(Math.min(Math.max(parseInt(req.query.limit) || 50, 1), 50), isAdult(req))).map(publicJoke)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Stats for this session
app.get('/api/stats', async (req, res) => {
  try {
    const [stats, player, leaderboard, invite] = await Promise.all([getStats(req.sid, isAdult(req)), getPlayer(req.sid), isLeaderboardOpen(),
      members.inviteFor(req.sid).catch(err => { console.warn('[Club]', err.message); return null; })]);
    res.json({ ...stats, player, leaderboard, invite });
  }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Who rated the most jokes. Never includes session ids: anyone who has one can use that account.
app.get('/api/leaderboard', async (req, res) => {
  try {
    if (!await isLeaderboardOpen()) return res.status(404).json({ error: 'The leaderboard is not open yet' });
    res.json(await getLeaderboard(req.sid, req.query.period === 'week' ? 'week' : 'all'));
  }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/nickname', nicknameLimiter, async (req, res) => {
  try {
    const { name, error } = checkNickname(req.body.nickname);
    if (error) return res.status(400).json({ error });
    if (!await setNickname(req.sid, name)) return res.status(409).json({ error: 'Somebody already has that nickname' });
    res.json({ ok: true, name });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Category list
app.get('/api/categories', async (req, res) => {
  try { res.json(await getCategories(isAdult(req))); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Types of humor to pick from
app.get('/api/humor', async (req, res) => {
  try { res.json(await getHumor(isAdult(req), req.query.category || null)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// DB size (for header display)
app.get('/api/count', async (_req, res) => {
  try { res.json({ total: await getTotalCount() }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Search jokes, ten at a time: whoever looks for one joke shouldn't use up the day's jokes (limits.js).
// Without ?page= the answer is only the first ten, for pages saved by the browser before there were pages.
const SEARCH_PAGE = 10;
app.get('/api/jokes/search', searchLimiter, readsJokes, async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const only = onlyWith(req);
    const page = Math.max(parseInt(req.query.page) || 0, 0);
    const found = q.length < 2 && !(only && !q) ? [] : await searchJokes(q, req.sid, isAdult(req), only);
    const from = Math.max(page - 1, 0) * SEARCH_PAGE, jokes = found.slice(from, from + SEARCH_PAGE).map(publicJoke);
    res.json(page ? { total: found.length, jokes } : jokes);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Imported jokes that still have to be checked, and John's notes for AI that wait for an answer. Only for
// the twice-daily run that reads them, and for John (January 1, 2027).
app.get('/api/jokes/waiting', runOrAdmin, async (_req, res) => {
  try { res.json(await getWaitingJokes()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/jokes/ai-notes', runOrAdmin, async (_req, res) => {
  try { res.json(await getAiNotes()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// The run's answers to those notes (answers.js). They wait on the admin page for John.
app.get('/api/run/dad-learn', runOnly, async (_req, res) => {
  try { res.json(await whatWorks()); } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/run/answers', runOnly, async (req, res) => {
  if (!Array.isArray(req.body.answers)) return res.status(400).json({ error: 'No answers' });
  try { res.json({ stored: await storeAnswers(req.body.answers) }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Joke of the Day
app.get('/api/jokes/daily', async (req, res) => {
  try { res.json(publicJoke(await getDailyJoke(req.sid))); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Submit a joke
app.post('/api/jokes/submit', submitLimiter, async (req, res) => {
  try {
    const story     = String(req.body.story     || '').trim();
    const punchline = String(req.body.punchline || '').trim();
    const category  = SUBMIT_CATEGORIES.includes(categoryName(req.body.category)) ? categoryName(req.body.category) : 'Misc';
    if (story.length < 20) return res.status(400).json({ error: 'Story must be at least 20 characters' });
    if (punchline.length < 5) return res.status(400).json({ error: 'Punchline too short' });
    if (story.length > 5000 || punchline.length > 1000) return res.status(400).json({ error: 'That joke is too long' });
    const title = story.split(' ').slice(0, 9).join(' ');
    const id = await insertJoke({
      external_id: `submit_${uuid()}`,
      source: 'community', category,
      title, story, punchline,
      is_hot: false, is_nsfw: false, is_pending: true
    });
    if (!id) return res.status(409).json({ error: 'We already know this joke. Got another one?' });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The same from /dad, where many people send in a joke that Dad already knows. Dad jokes can be very short.
app.post('/api/dad/joke', dadJokeLimiter, async (req, res) => {
  try {
    const story     = String(req.body.story     || '').trim();
    const punchline = String(req.body.punchline || '').trim();
    if (story.length < 8 || punchline.length < 2) return res.status(400).json({ error: 'Dad needs both parts: how it starts, and the punchline.' });
    if (story.length > 600 || punchline.length > 300) return res.status(400).json({ error: "That's a speech. Dad jokes are short." });
    const id = await insertJoke({
      external_id: `submit_${uuid()}`, source: 'community', category: 'Dad Jokes',
      title: story.split(/\s+/).slice(0, 9).join(' '), story, punchline, is_pending: true
    });
    res.json(id ? { ok: true } : { known: true, joke: await sameJoke(story, punchline) });
  } catch (e) { res.locals.error = e; res.status(500).json({ error: 'Something went wrong. Please try again.' }); }
});

// The Dad Joke Club: what its members have heard is kept with their login
app.get('/api/dad/me', async (req, res) => {
  try {
    keepSid(req, res, req.headers['x-session-id']);
    const day = daily.isDay(req.query.day) ? req.query.day : new Date().toISOString().slice(0, 10);
    const [member, days, on, full, subjects] = await Promise.all([getDadMember(req.sid), daily.getDays(req.sid, day), daily.getDaily(req.sid), daily.isFull(), dadSubjects()]);
    // What they like, and something they may not know about. Without it the page works the same.
    const mine = await learn.getProfile(req.sid, subjects, on || full ? ['daily'] : []).catch(err => { console.warn('[Dad learns]', err.message); return { taste: {}, tip: null, used: [] }; });
    res.set('Cache-Control', 'no-store').json({ member: member && { ...member, daily: on }, days, taste: mine.taste, tip: mine.tip, about: member ? notesAbout(mine) : undefined });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The same in words, for their club card
function notesAbout({ taste, used }) {
  const names = of => Object.keys(taste).filter(of).sort((a, b) => taste[b] - taste[a]).map(s => SUBJECTS[s].toLowerCase());
  const more = names(s => taste[s] > 1).slice(0, 2), less = names(s => taste[s] < 1).slice(-1);
  const untried = learn.FEATURES.find(f => f.tip && f.id !== 'daily' && !used.includes(f.id));
  return [more.length ? `Falls for jokes about ${more.join(', and ')}. Tell more.` : 'Hard to read. Rate a few more, and Dad will have you figured out.',
    less.length && `Keeps a straight face for ${less[0]}. Noted. Hurtful, but noted.`,
    untried && `Hasn't tried: ${untried.name}.`].filter(Boolean);
}

app.post('/api/dad/heard', seenLimiter, async (req, res) => {
  try {
    const ids = Array.isArray(req.body.jokes) ? req.body.jokes.filter(n => Number.isInteger(n) && n > 0 && n < 2 ** 31).slice(0, 1000) : [];
    res.json({ ok: ids.length > 0 && await hearDadJokes(req.sid, ids) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Somebody heard a dad joke today. from: the email that brought them, which says whose day it is.
app.post('/api/dad/day', seenLimiter, async (req, res) => {
  try {
    const { day, from } = req.body, reader = typeof from === 'string' ? await daily.dailyReader(from) : null;
    const sid = reader || (/^[\w-]{8,64}$/.test(req.headers['x-session-id'] || '') ? req.sid : null);
    if (!sid || !daily.isDay(day)) return res.status(400).json({ error: 'Which day?' });
    await daily.noteDay(sid, day);
    res.json({ days: await daily.getDays(sid, day) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The daily dad joke by email, for who is logged in. Everybody else asks for it with the login link.
const MAILBAG_FULL = 'Dad can only write so many emails before breakfast, and today\'s list is full. Please try again in a few days.';
app.post('/api/dad/daily', nicknameLimiter, async (req, res) => {
  try {
    const on = req.body.on === true;
    if (on && !await daily.getDaily(req.sid) && await daily.isFull()) return res.status(503).json({ error: MAILBAG_FULL });
    if (!await setDailyDad(req.sid, on ? brandOf(req).id : null)) return res.status(401).json({ error: 'Please log in first.' });
    res.json({ ok: true, daily: on });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Get joke by ID (for sharing)
app.get('/api/jokes/:id(\\d+)', readsJokes, async (req, res) => {
  try {
    const joke = await getPublicJokeById(Number(req.params.id));
    if (!joke) return res.status(404).json({ error: 'Not found' });
    res.json(publicJoke(joke));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Why a joke is funny, for somebody who pressed DGI
app.get('/api/jokes/:id(\\d+)/why', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const why = explained.has(id) && await getPublicJokeById(id) ? await getExplainer(id) : null;
    if (!why) return res.status(404).json({ error: 'Not found' });
    res.json({ why });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Admin button on the site's jokes, for the admin only ──────
app.get('/api/owner', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ admin: isAdmin(req) });
});

app.post('/api/owner/jokes/:id(\\d+)/:action(remove|undo)', adminOnly, async (req, res) => {
  try {
    const change = req.params.action === 'remove' ? removeJokes : undoRemoveJokes;
    res.json({ changed: await change([Number(req.params.id)]) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/owner/jokes/:id(\\d+)', adminOnly, async (req, res) => {
  try {
    const joke = await getOwnerJoke(Number(req.params.id));
    if (!joke) return res.status(404).json({ error: 'Not found' });
    const { external_id, ...rest } = joke.no_punch ? { ...joke, story: joined(joke.story, joke.punchline), punchline: '' } : joke;
    res.set('Cache-Control', 'no-store').json({ ...rest, has_audio: !!audioFor(joke) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// These do the same as the buttons on the admin page
const OWNER_ACTIONS = {
  ask:   (id, b) => askAi(id, noteFrom(b)),
  later: (id, b) => setPending(id, b.on !== false),
  adult: (id, b) => setAdult(id, !!b.adult, 'admin'),
  edit: async (id, b) => {
    const joke = await getOwnerJoke(id);
    if (!joke) return { error: 'Not found' };
    const title = String(b.title ?? '').trim();
    if (b.story !== undefined) {
      const text = jokeText({ ...b, no_punch: joke.no_punch });
      if (text.error) return text;
      await editScan(id, text.story, text.punchline);
    }
    if (title && title !== joke.title) await updateJoke(id, { title });
  }
};
app.post('/api/owner/jokes/:id(\\d+)/:action(ask|later|adult|edit)', adminOnly, async (req, res) => {
  try {
    const r = await OWNER_ACTIONS[req.params.action](Number(req.params.id), req.body);
    if (r?.error) return res.status(400).json(r);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// What somebody typed for a joke, and a note for AI, from the admin page or the site
function jokeText(body) {
  const [story, punchline] = [body.story, body.punchline].map(t => String(t ?? '').replace(/\r\n?/g, '\n').trim());
  return !story || (!punchline && body.no_punch !== true) ? { error: 'A joke needs a setup and a punchline' } : { story, punchline };
}
const noteFrom = body => String(body.note ?? '').trim().slice(0, 1000);

// ── Admin auth gate for all /api/admin/* ──────────────────────
app.use('/api/admin', adminAuth);

// The copy of the whole database that John's Google script picks up every night
let backingUp = false;
app.get('/api/backup', backupLimiter, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  try {
    const key = (/^Bearer (.+)$/.exec(req.get('authorization') || '') || [])[1];
    if (!await backup.isKey(key)) return res.status(403).json({ error: 'This backup script is no longer in use. Make a new one on the admin page.' });
    if (backingUp) return res.status(429).json({ error: 'A backup is already being made' });
    backingUp = true;
    const started = Date.now();
    try {
      const { file, counts } = await backup.makeBackup();
      res.on('finish', () => backup.noteBackup(file.length, counts, Date.now() - started).catch(err => console.warn('[Backup]', err.message)));
      res.set('X-Backup-Size', String(file.length)).type('application/gzip').send(file);
    } finally { backingUp = false; }
  } catch (e) {
    console.error('[Backup] Failed:', e.message);
    res.locals.error = e;
    res.status(500).json({ error: 'The backup could not be made' });
  }
});

app.get('/api/admin/backup', async (_req, res) => {
  try { res.json(await backup.backupStatus()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Internet addresses that read very many jokes (heavy-readers.js)
app.get('/api/admin/heavy', async (_req, res) => {
  try {
    await heavyReaders.saveHeavy(reading.heavy());
    res.set('Cache-Control', 'no-store').json({ limit: JOKES_A_DAY, from: HEAVY, days: heavyReaders.DAYS, readers: await heavyReaders.getHeavy() });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/backup/script', async (req, res) => {
  try { res.set('Cache-Control', 'no-store').json({ script: backup.driveScript(siteUrl(req), await backup.newKey()) }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/admin/looks', async (_req, res) => {
  try { res.json(await looks.getLookReport()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/looks', async (req, res) => {
  try {
    const r = await looks.switchLook(req.body.look, !!req.body.on);
    if (r.error) return res.status(400).json(r);
    res.json(await looks.getLookReport());
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: the club invitation, and the vote on the next joke to film
app.get('/api/admin/club', async (_req, res) => {
  try { res.json(await members.getClubReport()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/club', async (req, res) => {
  try {
    const { mode, swap, drop } = req.body;
    const done = mode !== undefined ? await members.setMode(mode) : swap !== undefined ? await members.swapCandidate(Number(swap)) : await members.dropWinner(Number(drop));
    if (!done) return res.status(400).json({ error: "That didn't work. Open this page again and try once more." });
    res.json(await members.getClubReport());
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: the dashboard, one joke with everything about it, recordings and videos, and the history
const dashboardApi = (path, work) => app.get(`/api/admin/${path}`, async (req, res) => {
  try {
    const answer = await work(req);
    if (!answer) return res.status(404).json({ error: 'Not found' });
    res.json(answer);
  } catch (e) {
    res.locals.error = e;
    res.status(500).json({ error: e.message });
  }
});
dashboardApi('dashboard', async () => {
  const [scans, digest, bar] = await Promise.all([getScanCounts(), weekly.getState(), getQualityBar()]);
  return dashboard.getDashboard({ scans, digest, bar, goal: LEADERBOARD_GOAL });
});
dashboardApi('item/:id(\\d+)', async req => {
  const id = Number(req.params.id), [item, sites] = await Promise.all([dashboard.getItem(id), sitesOf(id).catch(() => ({}))]);
  return item && { ...item, sites };
});
dashboardApi('media', () => dashboard.getMedia());
dashboardApi('laughdad', async req => {
  const [numbers, waiting] = await Promise.all([laughdad.getNumbers(req.query.days), comments.countNew('laughdad').catch(() => 0)]);
  return { ...numbers, comments: waiting };
});
// What works on the dad pages, and the switch that stops Dad from learning
async function whatWorks() {
  const subjects = await dadSubjects(), usual = (await checkedJokes()).topics.find(t => t.path === '/dad')?.usual || [];
  const [report, moved] = await Promise.all([learn.getReport(subjects, SUBJECTS), learn.getMoved(usual)]);
  return { ...report, moved };
}
dashboardApi('dad-learn', whatWorks);
app.post('/api/admin/dad-learn', async (req, res) => {
  try {
    if (typeof req.body.on !== 'boolean') return res.status(400).json({ error: 'On or off?' });
    await learn.setOn(req.body.on);
    checked = null; // the order of the jokes changes at once
    res.json({ ok: true, on: req.body.on });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
dashboardApi('history', req => dashboard.getHistory(String(req.query.show || 'all'), req.query.before && String(req.query.before)));
app.post('/api/admin/jokes/:id(\\d+)/tidy', async (req, res) => {
  try { res.json(await dashboard.tidyJoke(Number(req.params.id), updateJoke)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/performers', async (req, res) => {
  try {
    const r = await performers.switchPerformer(String(req.body.kind), String(req.body.name), req.body.on === true);
    if (r.error) return res.status(400).json(r);
    res.json(r);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
// John ticks on a joke's page that it should get a recording or a video. Ticking makes nothing by itself.
app.post('/api/admin/jokes/:id(\\d+)/wish', async (req, res) => {
  try {
    const r = await performers.wish(Number(req.params.id), String(req.body.kind), req.body.style || null, req.body.wanted === true);
    if (r.error) return res.status(400).json(r);
    res.json(r);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
dashboardApi('wishes', () => performers.wishes());
// What still has to be recorded or filmed, oldest first, for whoever makes them. Only joke numbers, so anybody may read it.
app.get('/api/media/wanted', async (_req, res) => {
  try {
    const open = (await performers.wishes()).filter(w => !w.made).reverse();
    res.set('Cache-Control', 'no-store').json(open.map(({ joke, external_id, kind, style, asked, on_site, has_recording }) => ({ joke, external_id, kind, style, asked, on_site, has_recording })));
  } catch (e) { res.status(500).json({ error: e.message }); }
});
// The voices and characters that new recordings and videos must leave out. Only names, so anybody may read it.
app.get('/api/performers/off', async (_req, res) => {
  try { res.set('Cache-Control', 'no-store').json(await performers.switchedOff()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin stats
app.get('/api/admin/stats', async (_req, res) => {
  try { res.json(await getAdminStats()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: the Jokes section. One line for every joke, a search in their texts, saved lists, and many jokes at once
app.get('/api/admin/jokes-index', async (req, res) => {
  try { await browser.sendIndex(req, res); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
dashboardApi('jokes-find', async req => ({ ids: await browser.findJokes(req.query.q) }));
const browserApi = (method, path, work) => app[method](`/api/admin/${path}`, async (req, res) => {
  try { const r = await work(req); res.status(r.error ? 400 : 200).json(r); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
browserApi('get', 'jokes/:id(\\d+)/rating', req => adminRatings.getRatings(Number(req.params.id), adminRatings.adminName(req)));
browserApi('post', 'jokes/:id(\\d+)/rating', req => adminRatings.rateAsAdmin(Number(req.params.id), adminRatings.adminName(req), req.body.rating ?? null));
browserApi('post', 'joke-lists', req => browser.saveList(req.body.name, req.body.filters));
browserApi('delete', 'joke-lists/:id(\\d+)', req => browser.dropList(Number(req.params.id)));
browserApi('post', 'jokes-many', req => browser.changeMany(req.body.ids, String(req.body.what), req.body.value));
browserApi('post', 'jokes-many/:id(\\d+)/undo', req => browser.undoMany(Number(req.params.id)));

// Admin: one joke, including pending submissions
app.get('/api/admin/jokes/:id(\\d+)', async (req, res) => {
  try {
    const joke = await getJokeById(Number(req.params.id));
    if (!joke) return res.status(404).json({ error: 'Not found' });
    res.json(joke);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: update joke fields
app.patch('/api/admin/jokes/:id', async (req, res) => {
  try { await updateJoke(Number(req.params.id), req.body); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: archive / restore
app.post('/api/admin/jokes/:id/archive', async (req, res) => {
  try { await archiveJoke(Number(req.params.id), req.body.archive !== false); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: 18+ or fine for everyone. Also releases a joke that was held back.
app.post('/api/admin/jokes/:id(\\d+)/adult', async (req, res) => {
  try { await setAdult(Number(req.params.id), !!req.body.adult, 'admin'); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: permanently delete
app.delete('/api/admin/jokes/:id', async (req, res) => {
  try { await deleteJoke(Number(req.params.id)); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: trigger a manual scrape
app.post('/api/admin/scrape', async (_req, res) => {
  res.json({ started: true });
  await scrapeOnce();
});

// Trending jokes (last 48h)
app.get('/api/jokes/trending', readsJokes, async (req, res) => {
  try { res.json((await getTrendingJokes(48, 20, isAdult(req))).map(publicJoke)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Count a press of the Listen button, or a recording heard to the end
app.post('/api/jokes/:id(\\d+)/listen', listenLimiter, async (req, res) => {
  try {
    const joke = await getPublicJokeById(Number(req.params.id));
    if (!joke || !audioFor(joke)) return res.status(404).json({ error: 'No recording' });
    await countListen(joke.id, req.body.finished === true);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Report a joke
app.post('/api/jokes/:id(\\d+)/report', reportLimiter, async (req, res) => {
  try {
    if (!await getJokeById(Number(req.params.id))) return res.status(404).json({ error: 'That joke is gone already.' });
    await reportJoke(req.sid, Number(req.params.id), String(req.body.reason || ''));
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Email a joke to a friend. Only for people who are logged in, with a limit for each
// of them, and with no free text, so it can't be used to send anything but our own jokes. The friend
// sees the sender's nickname and never their address.
const NOT_SENT = {
  stopped:  "Your friend asked us not to email them. You can copy the link and send it yourself.",
  repeat:   'You already sent this joke to that friend.',
  sender:   "That's a lot of jokes for one day. You can send more tomorrow, or copy the link.",
  friend:   'Your friend already got a few jokes today. Try again tomorrow, or copy the link.',
  everyone: "We've sent all the jokes we can email today. You can copy the link instead."
};

app.post('/api/jokes/:id(\\d+)/email', friendLimiter, async (req, res) => {
  try {
    const account = await getAccount(req.sid);
    if (!account) return res.status(401).json({ error: 'Please log in first.' });
    const friend = cleanEmail(req.body.email);
    if (!friend) return res.status(400).json({ error: "Check your friend's email address." });
    const { name, error } = checkNickname(req.body.name);
    if (error) return res.status(400).json({ error: `Your name: ${error.replace('nickname', 'name')}.` });
    const joke = await getPublicJokeById(Number(req.params.id));
    if (!joke || joke.is_nsfw) return res.status(404).json({ error: "This joke can't be emailed." });
    if (!isEmailConfigured()) return res.status(503).json({ error: 'Email is not available right now. You can copy the link instead.' });
    if (!await setNickname(req.sid, name)) return res.status(409).json({ error: 'Somebody already uses that name. Please pick another one.' });
    const page = req.body.page === true ? await setPage(req.sid, true) : (await getPlayer(req.sid)).page;
    const { token, refused } = await bookJokeEmail(account.email, friend, joke.id);
    if (refused) return res.status(429).json({ error: NOT_SENT[refused] });
    try {
      if (req.body.dad === true) await sendDadJoke(friend, name, joke, siteUrl(req), token, brandOf(req));
      else await sendJokeToFriend(friend, name, joke, siteUrl(req), token, page && `${siteUrl(req)}/likes/${page}`);
    } catch (e) {
      console.error('[Share] Could not send email:', e.message);
      res.locals.error = e;
      await unbookJokeEmail(token);
      return res.status(502).json({ error: "We couldn't send the email. Please try again." });
    }
    // The joke is on its way, so a problem here must not look like it failed
    await saveFriend(req.sid, friend).catch(e => console.error('[Share] Could not save the friend:', e.message));
    res.json({ ok: true });
  } catch (e) {
    console.error('[Share]', e.message);
    res.locals.error = e;
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

// Weekly digest signup: sends a welcome email, and nothing more until its link is confirmed.
// The reply is the same whether or not the address is already signed up.
app.post('/api/subscribe', subscribeLimiter, async (req, res) => {
  try {
    const email = cleanEmail(req.body.email);
    if (!email) return res.status(400).json({ error: 'Invalid email' });
    if (!isEmailConfigured()) return res.status(503).json({ error: 'Email signup is not available right now' });
    const token = await requestDigest(email, req.sid);
    if (token) {
      try {
        await sendWelcome(email, siteUrl(req), token, await getWelcomeJoke(req.sid));
      } catch (e) {
        console.error('[Welcome] Could not send email:', e.message);
        res.locals.error = e;
        await allowConfirmResend(email);
        return res.status(502).json({ error: 'We couldn\'t send the email. Please try again.' });
      }
    }
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Pages for the links in our emails. Opening a link only asks, and the button does the work:
// mail scanners open links on their own, which would confirm people who never agreed.
const emailLinkPage = (title, body, brand = HAHA) => `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="robots" content="noindex"/>
<title>${title} — ${brand.name}</title>
<style>body{background:#08080f;color:#f0f0f8;font-family:system-ui,sans-serif;text-align:center;padding:20vh 24px}
button{background:#ff3c6e;color:#fff;border:0;border-radius:50px;padding:14px 28px;font-size:1rem;font-weight:800;cursor:pointer}
form{margin:12px 0}button.alt{background:#1a1a2e;border:1px solid #55557a}
a{color:#b39ddb}${brand === LAUGHDAD ? 'body{background:#245a61;color:#fff}button{background:#b8262b}a{color:#f6c915}' : ''}</style></head><body>${body}</body></html>`;

app.get('/confirm/:token', (_req, res) => {
  res.send(emailLinkPage('Confirm', '<h1>Get the weekly jokes?</h1><p>The top 5 jokes, once a week. Unsubscribe any time.</p><br/><form method="post"><button>Yes, send me jokes</button></form>'));
});

app.post('/confirm/:token', async (req, res) => {
  try {
    if (await confirmByToken(req.params.token)) {
      return res.send(emailLinkPage('Confirmed', '<h1>You\'re in! 😂</h1><p>The funniest jokes of the week are coming to your inbox.</p><br/><a href="/">Back to HaHa.com</a>'));
    }
    res.status(404).send(emailLinkPage('Link not working', '<h1>This link no longer works</h1><p>Please sign up again on the site.</p><br/><a href="/">Back to HaHa.com</a>'));
  } catch (e) { res.locals.error = e; res.status(500).send(emailLinkPage('Error', '<h1>Something went wrong</h1><p>Please try again.</p>')); }
});

// Rating buttons in our emails. For readers of the weekly email the page saves the rating and goes on with the
// other jokes (email-rating.js). For anybody else saving also signs them up (John's decision, 2026-12-30), so
// that page says so and only a press on its button counts.
const EMAIL_RATINGS = { really: '🤣 Really Funny', funny: '😄 Funny', not: '😑 Not Funny' };
const DEAD_LINK = emailLinkPage('Link not working', '<h1>This link no longer works</h1><p>You can still rate jokes on the site.</p><br/><a href="/">Go to HaHa.com</a>');
const readerOf = token => token === emailRating.PREVIEW ? null : getReader(token);

app.get('/rate/:token/:id(\\d+)/:rating(really|funny|not)', async (req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  try {
    const { token, rating } = req.params, id = Number(req.params.id);
    const reader = await readerOf(token);
    if (!reader && token !== emailRating.PREVIEW) return res.status(404).send(DEAD_LINK);
    if (!reader || reader.confirmed) {
      const email = await weekly.getRatedEmail(id, reader);
      if (!email) return res.status(404).send(DEAD_LINK);
      emailRating.noteOpened(token, `${id}/${rating}`);
      return res.send(emailRating.ratingPage({ token, rating, campaign: email.campaign, jokes: email.jokes.map(j => emailRating.forPage(j, j.rating)) }));
    }
    const form = (r, label, cls) => `<form method="post" action="/rate/${encodeURIComponent(token)}/${id}/${r}"><button class="${cls}">${label}</button></form>`;
    res.send(emailLinkPage('Rate this joke',
      `<h1>${EMAIL_RATINGS[rating]}?</h1>${form(rating, 'Save my rating', '')}<p>This also signs you up for the 5 funniest jokes every week. Unsubscribe any time.</p><p>Changed your mind?</p>` +
      Object.keys(EMAIL_RATINGS).filter(r => r !== rating).map(r => form(r, EMAIL_RATINGS[r], 'alt')).join('')));
  } catch (e) { res.locals.error = e; res.status(500).send(emailLinkPage('Error', '<h1>Something went wrong</h1><p>Please try again.</p>')); }
});

// One more joke for somebody on that page
app.get('/rate/:token/encore', async (req, res) => {
  try {
    const reader = await readerOf(req.params.token);
    if (!reader && req.params.token !== emailRating.PREVIEW) return res.status(404).json({ error: 'This link no longer works' });
    const seen = String(req.query.not || '').split(',').map(Number).filter(Number.isInteger).slice(0, 100);
    const joke = await getWelcomeJoke(reader?.session_id || '', seen);
    if (!joke) return res.status(404).json({ error: 'No more jokes' });
    res.set('Cache-Control', 'no-store').json(emailRating.forPage(joke));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/rate/:token/:id(\\d+)/:rating(really|funny|not)', async (req, res) => {
  const wantsJson = req.accepts(['html', 'json']) === 'json';
  try {
    const { token, id, rating } = req.params;
    if (wantsJson) {
      if (!(await getReader(token))?.confirmed) return res.status(404).json({ error: 'This link no longer works' });
      if (req.query.auto && !emailRating.onlyOneOpened(token)) return res.status(202).json({ saved: false });
      return await rateByToken(token, Number(id), rating) ? res.json({ saved: true }) : res.status(404).json({ error: 'This link no longer works' });
    }
    const result = await rateByToken(token, Number(id), rating);
    if (!result) return res.status(404).send(DEAD_LINK);
    res.send(emailLinkPage('Rating saved', `<h1>Thanks for the rating!</h1><p>${EMAIL_RATINGS[rating]}. It's in your HaHa.com ratings.</p>
<p>You're signed up for the weekly email with the 5 funniest jokes.</p><br/><a href="/">Go to HaHa.com</a><br/><br/>
<p>Don't want the weekly email?</p><form method="post" action="/unsubscribe/${encodeURIComponent(result.unsubToken)}"><button class="alt">Unsubscribe</button></form>`));
  } catch (e) {
    res.locals.error = e;
    if (wantsJson) return res.status(500).json({ error: 'Something went wrong' });
    res.status(500).send(emailLinkPage('Error', '<h1>Something went wrong</h1><p>Please try again.</p>'));
  }
});

// Mail apps with a one-click unsubscribe button send the POST directly.
app.get('/unsubscribe/:token', (_req, res) => {
  res.send(emailLinkPage('Unsubscribe', '<h1>Stop the weekly jokes?</h1><br/><form method="post"><button>Unsubscribe</button></form>'));
});

app.post('/unsubscribe/:token', async (req, res) => {
  try {
    await unsubscribeByToken(req.params.token);
    res.send(emailLinkPage('Unsubscribe', '<h1>You\'re unsubscribed</h1><p>You won\'t get the weekly digest any more.</p><br/><a href="/">Back to HaHa.com</a>'));
  } catch (e) { res.locals.error = e; res.status(500).send(emailLinkPage('Unsubscribe', '<h1>Something went wrong</h1><p>Please try again.</p>')); }
});

// The addresses this person emailed jokes to, for their eyes only
app.get('/api/me/friends', async (req, res) => {
  try { res.set('Cache-Control', 'no-store').json(await getFriends(req.sid)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/me/friends/forget', async (req, res) => {
  try {
    const { email, all } = req.body;
    if (all !== true && typeof email !== 'string') return res.status(400).json({ error: 'Say which one' });
    await forgetFriend(req.sid, all === true ? null : email);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Funny and Not funny in a joke from a friend. Mail scanners open links and some even run the page,
// so the link itself saves nothing: the page sends the answer once somebody touches it.
app.get('/api/joke-emails/:token', async (req, res) => {
  try {
    const sender = await getJokeSender(req.params.token);
    if (!sender) return res.status(404).json({ error: 'Not found' });
    res.json({ sender });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/joke-emails/:token/answer', async (req, res) => {
  try {
    const { rating } = req.body;
    if (!['funny', 'not'].includes(rating)) return res.status(400).json({ error: 'Invalid rating' });
    const jokeId = await answerJokeEmail(req.params.token, rating);
    if (!jokeId) return res.status(404).json({ error: 'Not found' });
    await rateJoke(req.sid, jokeId, rating);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Jokes this person emailed that made the friend laugh, each told once
app.post('/api/me/laughs', async (req, res) => {
  try {
    const account = await getAccount(req.sid);
    res.json(account ? await takeNewLaughs(account.email) : []);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The link under the daily dad joke. Mail apps with an unsubscribe button send the POST directly.
app.get('/unsubscribe/daily/:token', (req, res) => {
  res.send(emailLinkPage('Stop the daily joke', '<h1>Stop the daily dad joke?</h1><p>Dad will say he understands. He won\'t.</p><br/><form method="post"><button>Yes, stop it</button></form>', brandOf(req)));
});

app.post('/unsubscribe/daily/:token', async (req, res) => {
  const brand = brandOf(req);
  try {
    await daily.stopDaily(req.params.token);
    res.send(emailLinkPage('Stopped', `<h1>No more daily jokes</h1><p>Dad is telling them to the dog now. You can switch them on again any time.</p><br/><a href="${brand.dad}">Back to Dad</a>`, brand));
  } catch (e) { res.locals.error = e; res.status(500).send(emailLinkPage('Error', '<h1>Something went wrong</h1><p>Please try again.</p>', brand)); }
});

// The link under a joke from a friend
app.get('/unsubscribe/friend/:token', (req, res) => {
  const brand = brandOf(req);
  res.send(emailLinkPage('No more jokes from friends', `<h1>Stop jokes from friends?</h1><p>Nobody will be able to email you a joke through ${brand.name}.</p><br/><form method="post"><button>Yes, stop them</button></form>`, brand));
});

app.post('/unsubscribe/friend/:token', async (req, res) => {
  const brand = brandOf(req);
  try {
    if (await stopJokeEmails(req.params.token)) {
      return res.send(emailLinkPage('Done', `<h1>Done</h1><p>You won't get any more jokes from friends through ${brand.name}.</p><br/><a href="/">Go to ${brand.name}</a>`, brand));
    }
    res.status(404).send(emailLinkPage('Link not working', '<h1>This link no longer works</h1><p>Please use the link in the newest email you got.</p>', brand));
  } catch (e) { res.locals.error = e; res.status(500).send(emailLinkPage('Error', '<h1>Something went wrong</h1><p>Please try again.</p>', brand)); }
});

// Log in, step 1: email a link. New addresses get one too, so the reply never tells
// whether an address has an account.
const ANIMALS = { duck: '🦆', camel: '🐫', octopus: '🐙', penguin: '🐧', giraffe: '🦒', hedgehog: '🦔' };
const rand = list => list[crypto.randomInt(list.length)];

app.post('/api/login', loginLimiter, async (req, res) => {
  try {
    const email = cleanEmail(req.body.email);
    if (!email) return res.status(400).json({ error: 'Invalid email' });
    if (!isEmailConfigured()) return res.status(503).json({ error: 'Login is not available right now' });
    // Asked for by an icon on an iPhone: it waits here, because the link opens in Safari
    const waiting = req.body.icon === true && req.headers['x-session-id']
      ? { code: crypto.randomBytes(24).toString('base64url'), sid: req.sid, animal: rand(Object.keys(ANIMALS)) } : null;
    const wantsDaily = req.body.daily === true;
    if (wantsDaily && await daily.isFull()) return res.status(503).json({ error: MAILBAG_FULL });
    const token = await createLoginLink(email, req.body.weekly === true, waiting || {}, wantsDaily ? brandOf(req).id : null);
    if (!token) return res.status(429).json({ error: 'We already sent you a link. Check your inbox and spam, or try again in a minute.' });
    try {
      await sendLoginLink(email, loginUrl(req), token, waiting && ANIMALS[waiting.animal], req.body.dad === true, brandOf(req), wantsDaily);
    } catch (e) {
      console.error('[Login] Could not send email:', e.message);
      res.locals.error = e;
      await deleteLoginLink(token);
      return res.status(502).json({ error: 'We couldn\'t send the email. Please try again.' });
    }
    res.json({ ok: true, ...(waiting && { wait: waiting.code, animal: ANIMALS[waiting.animal] }) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The link for an icon on an iPhone. All six animals are always there, so the page gives nothing away.
const animalPage = () => emailLinkPage('Log in', `<h1 id="title">Which animal is on your screen?</h1>
<p id="text">Your HaHa.com icon is showing one. Tap the same one here and you're in.</p>
<div id="zoo">${Object.entries(ANIMALS).map(([name, face]) => `<button class="alt" data-animal="${name}" aria-label="${name}">${face}</button>`).join('')}</div>
<p><button class="alt" id="none" data-animal="none">I don't see any animal</button></p>
<style>body{padding-top:12vh}#zoo{display:grid;grid-template-columns:repeat(3,84px);gap:12px;justify-content:center;margin:24px 0}#zoo button{padding:0;height:84px;border-radius:20px;font-size:44px}p{line-height:1.5}</style>
<script>
const $ = id => document.getElementById(id), all = document.querySelectorAll('[data-animal]');
const say = (title, text) => { $('title').textContent = title; $('text').textContent = text; };
const over = (title, text) => { say(title, text); $('zoo').hidden = $('none').hidden = true; $('zoo').style.display = 'none'; };
all.forEach(b => b.onclick = async () => {
  all.forEach(x => x.disabled = true);
  try {
    const r = await fetch('/api/login/approve', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: location.pathname.split('/').pop(), animal: b.dataset.animal }) });
    const d = await r.json();
    if (d.ok) return over("You're in!", 'Go back to the 😂 icon on your home screen. The ' + b.dataset.animal + ' is holding the door.');
    if (b.dataset.animal === 'none' && d.wrong) return over('Good call', 'Somebody else may have typed your email address. This link no longer works, and nobody got in.');
    if (d.wrong) return over("That's not the one", 'To be safe, this link no longer works. Tap Log in in your icon to get a new one.');
    if (r.status === 404) return over('This link no longer works', 'Links work once and last an hour. Tap Log in in your icon to get a new one.');
    say('Hmm', d.error || 'Something went wrong. Please try again.');
  } catch (e) { say('Hmm', 'Connection error. Please try again.'); }
  all.forEach(x => x.disabled = false);
});
</script>`);

app.post('/api/login/approve', redeemLimiter, async (req, res) => {
  try {
    const done = await approveWaitingLogin(String(req.body.token || ''), String(req.body.animal || ''));
    if (!done) return res.status(404).json({ error: 'This link no longer works' });
    if (done.wrong) return res.json({ wrong: true });
    await moveHere(done.from, done.to);
    res.json({ ok: true });
  } catch (e) {
    console.error('[Login] Could not approve:', e.message);
    res.locals.error = e;
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

app.post('/api/login/wait', waitLimiter, async (req, res) => {
  try {
    const sid = await collectWaitingLogin(String(req.body.wait || ''));
    if (sid === null) return res.json({ over: true });
    if (!sid) return res.json({ waiting: true });
    keepSid(req, res, sid);
    await looks.lookOf(sid).then(look => keepLook(req, res, look)).catch(err => console.warn('[Looks]', err.message));
    res.json({ session_id: sid });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Logging in must work even if the counter doesn't
async function moveHere(from, to) {
  await looks.moveVisitor(from, to).catch(err => console.warn('[Looks]', err.message));
  await counter.moveEvents(from, to).catch(err => console.warn('[Counter]', err.message));
  await members.moveMember(from, to).catch(err => console.warn('[Club]', err.message));
  await daily.moveDays(from, to).catch(err => console.warn('[Daily dad joke]', err.message));
}

// Step 2: the link in the email. The browser that asked for it is logged in straight away.
// Any other one gets a button, because mail scanners open links and would use them up.
app.get('/login/:token', async (req, res) => {
  const brand = brandOf(req);
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  if (await getWaitingLogin(req.params.token).catch(() => null)) return res.send(animalPage());
  res.send(emailLinkPage('Log in', `<h1 id="title">Log in to ${brand.name}</h1><p id="text">${brand === HAHA ? 'Your jokes and streak will be here too.' : 'Dad is holding the garage door open for you.'}</p><br/>
<button id="go">Log in</button><p><a id="home" href="/" hidden>Back to ${brand.name}</a></p>
<script>
const $ = id => document.getElementById(id);
async function logIn() {
  $('go').disabled = true;
  $('go').textContent = 'Logging in…';
  try {
    const r = await fetch('/api/login/redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-ID': localStorage.getItem('haha_sid') || '' },
      body: JSON.stringify({ token: location.pathname.split('/').pop() })
    });
    const d = await r.json();
    if (d.session_id) {
      localStorage.removeItem('haha_login_asked');
      sessionStorage.setItem('haha_just_logged_in', '1'); // this tab only, not others that reload
      localStorage.setItem('haha_sid', d.session_id);
      location.replace(new URLSearchParams(location.search).get('to') === 'dad' ? '${brand.dad}' : '/');
      return;
    }
    if (r.status === 404) {
      $('title').textContent = 'This link no longer works';
      $('text').textContent = 'Links work once and last an hour. Tap Log in on the site to get a new one.';
      $('go').hidden = true;
      $('home').hidden = false;
      return;
    }
    $('text').textContent = d.error || 'Something went wrong. Please try again.';
  } catch (e) { $('text').textContent = 'Connection error. Please try again.'; }
  $('go').disabled = false;
  $('go').textContent = 'Log in';
}
$('go').onclick = logIn;
if (Date.now() - Number(localStorage.getItem('haha_login_asked') || 0) < 3600000) logIn();
</script>`, brand));
});

app.post('/api/login/redeem', redeemLimiter, async (req, res) => {
  try {
    const session_id = await redeemLoginLink(req.body.token, req.sid);
    if (!session_id) return res.status(404).json({ error: 'This link no longer works' });
    await moveHere(req.sid, session_id);
    await looks.lookOf(session_id).then(look => keepLook(req, res, look)).catch(err => console.warn('[Looks]', err.message));
    keepSid(req, res, session_id);
    res.json({ session_id });
  } catch (e) {
    console.error('[Login] Could not log in:', e.message);
    res.locals.error = e;
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

// Who is logged in, whether they get the weekly email, and their streak
app.get('/api/me', async (req, res) => {
  try {
    keepSid(req, res, req.headers['x-session-id']); // the main page asks this each time it opens
    const account = await getAccount(req.sid);
    let tz = String(req.query.tz || 'UTC');
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = 'UTC'; }
    if (!account) return res.json({ email: null, streak: await getStreak(req.sid, tz) });
    res.json({ ...account, streak: await getStreak(req.sid, tz) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── The members' club (members.js) ────────────────────────────
// The moment for the invitation has come. Half of the visitors see it, the others are only counted.
app.post('/api/club/moment', visitLimiter, async (req, res) => {
  try {
    if (!req.headers['x-session-id'] || ROBOT.test(req.get('user-agent') || '') || (process.env.ADMIN_PASSWORD && isAdmin(req))) return res.json({});
    const joke = Number(req.body.joke);
    await members.noteInvite(req.sid, Number.isInteger(joke) && joke > 0 && joke < 2 ** 31 ? joke : null);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/club/answer', visitLimiter, async (req, res) => {
  try {
    if (!members.ANSWERS.includes(req.body.answer)) return res.status(400).json({ error: 'Invalid answer' });
    await members.noteAnswer(req.sid, req.body.answer);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/members', (_req, res) => res.set('X-Robots-Tag', 'noindex').sendFile(path.join(__dirname, 'public', 'members.html')));

app.get('/api/members', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    if (!await getAccount(req.sid)) return res.json({ member: false });
    const [player, daily, vote, film] = await Promise.all([getPlayer(req.sid), members.getDaily(req.sid), members.getVote(req.sid), members.getFilm()]);
    res.json({ member: true, name: player.name, hasNickname: player.hasNickname, vote, film, daily: daily && { ...daily, joke: publicJoke(daily.joke) } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/members/vote', visitLimiter, async (req, res) => {
  try {
    const { round, joke } = req.body;
    if (!Number.isInteger(round) || !Number.isInteger(joke)) return res.status(400).json({ error: 'Pick a joke' });
    if (!await getAccount(req.sid)) return res.status(401).json({ error: 'Please log in again.' });
    if (!await members.vote(req.sid, round, joke)) return res.status(409).json({ error: 'That vote just closed. Open this page again for the new one.' });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The weekly email switch under Me
app.post('/api/me/weekly', async (req, res) => {
  try {
    const { on } = req.body;
    if (typeof on !== 'boolean') return res.status(400).json({ error: 'Say on or off' });
    if (!await setWeeklyEmail(req.sid, on)) return res.status(401).json({ error: 'Please log in again.' });
    res.json({ ok: true, weekly: on });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The switch for the page with the jokes somebody liked
app.post('/api/me/page', async (req, res) => {
  try {
    const { on } = req.body;
    if (typeof on !== 'boolean') return res.status(400).json({ error: 'Say on or off' });
    if (!await getAccount(req.sid)) return res.status(401).json({ error: 'Please log in again.' });
    const page = await setPage(req.sid, on);
    if (page === undefined) return res.status(400).json({ error: 'Pick a nickname first.' });
    res.json({ ok: true, page });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/following', async (req, res) => {
  try { res.json(await getFollowing(req.sid)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/pages/:id/follow', async (req, res) => {
  try {
    const page = await getPage(req.params.id);
    if (!page) return res.status(404).json({ error: 'Not found' });
    res.json({ following: await isFollowing(req.sid, page.id), mine: page.session_id === req.sid });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/pages/:id/follow', followLimiter, async (req, res) => {
  try {
    const page = await getPage(req.params.id);
    if (!page || page.session_id === req.sid) return res.status(404).json({ error: 'Not found' });
    if (!req.headers['x-session-id']) return res.status(400).json({ error: 'No session' });
    await setFollow(req.sid, page.id, req.body.on === true);
    res.json({ ok: true, following: req.body.on === true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The page with the jokes somebody liked. Only their nickname is on it.
app.get('/likes/:id', async (req, res) => {
  try {
    const page = await getPage(req.params.id);
    if (!page) return res.status(404).send(emailLinkPage('Page not found', '<h1>This page is closed</h1><p>Its owner may have switched it off.</p><br/><a href="/">Go to HaHa.com</a>'));
    const name   = escHtml(page.name);
    const counts = await getPageCounts(page);
    const sum    = key => counts.reduce((n, c) => n + c[key], 0);
    const total  = sum('n');

    // ?show= picks a group, ?n= is the length of the list, ?one= goes through the jokes one at a time
    const show     = String(req.query.show || '');
    const really   = show === 'really';
    const category = counts.find(c => 'c-' + c.name === show)?.name || null;
    const group    = really ? sum('really') : category ? counts.find(c => c.name === category).n : total;
    const one      = Math.max(parseInt(req.query.one) || 0, 0);
    const length   = Math.min(Math.max(parseInt(req.query.n) || 20, 20), 500);
    const jokes    = await getPageJokes(page, { category, really, limit: one ? 1 : length, offset: one ? Math.max(one - 1, 0) : 0 });
    const link     = (more, to = show) => {
      const q = new URLSearchParams({ ...(to && { show: to }), ...more }).toString();
      return escHtml(`/likes/${page.id}${q ? '?' + q : ''}`);
    };
    // The row of groups is only worth it once there are enough jokes to look through
    const big    = counts.filter(c => c.n >= 3).slice(0, 6);
    const groups = total < 12 ? [] : [['', 'All', total],
      ...(sum('really') && sum('really') < total ? [['really', '🤣 Really Funny', sum('really')]] : []),
      ...(big.length > 1 ? big.map(c => ['c-' + c.name, c.name, c.n]) : [])];
    const menu = groups.length < 2 ? '' : `<nav aria-label="Kinds of jokes">${groups.map(([to, label, n]) =>
      `<a href="${link({}, to)}"${to === show ? ' aria-current="page"' : ''}>${escHtml(label)} <small>${n}</small></a>`).join('')}</nav>`;
    res.set('Cache-Control', 'no-store').send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="robots" content="noindex"/>
<title>Jokes ${name} likes — HaHa.com</title>
${COVER}
<meta property="og:title" content="The jokes ${name} likes"/>
<meta property="og:description" content="Follow people with good taste in jokes on HaHa.com."/>
<meta property="og:site_name" content="HaHa.com"/>
<meta name="theme-color" content="#ff3c6e"/>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#08080f;color:#f0f0f8;font-family:system-ui,sans-serif;padding:24px 16px 48px;line-height:1.6}
main{max-width:600px;margin:0 auto}
a{color:#b39ddb}
.home{font-weight:900;font-size:1.2rem;color:#fff;text-decoration:none}
header{text-align:center;padding:32px 0 28px}
h1{font-size:1.7rem;line-height:1.25;overflow-wrap:anywhere}
header p{color:#b8b8cc;margin:8px 0 20px}
button,.cta{display:inline-block;min-height:48px;padding:11px 32px;border-radius:50px;border:1px solid transparent;background:#ff3c6e;color:#fff;
  font:800 1rem/1.5 system-ui,sans-serif;text-decoration:none;cursor:pointer}
button.on{background:transparent;border-color:#77779a}
[hidden]{display:none!important}
#msg{min-height:1.6em;margin:10px 0 0}
article{background:#15152a;border:1px solid rgba(255,255,255,.1);border-radius:18px;padding:22px;margin-bottom:14px;overflow-wrap:anywhere}
.mark{color:#ffb347;font-size:.9rem;font-weight:700;margin-bottom:8px}
.story{white-space:pre-line;color:#e4e4f0}
.punch{white-space:pre-line;color:#ffb347;font-weight:700;margin:12px 0}
nav{display:flex;gap:8px;margin:0 -16px 12px;padding:4px 16px;overflow-x:auto;scrollbar-width:none}
@media(min-width:640px){nav{flex-wrap:wrap}}
nav a{flex:none;display:flex;align-items:center;gap:6px;min-height:44px;padding:0 16px;border-radius:50px;border:1px solid #44446a;color:#f0f0f8;text-decoration:none;font-size:.95rem;font-weight:700}
nav small{color:#b8b8cc;font-weight:400}
nav a[aria-current]{background:#f0f0f8;border-color:#f0f0f8;color:#08080f}
nav a[aria-current] small{color:#44445a}
.bar{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;margin-bottom:12px;color:#b8b8cc}
.line{border:1px solid #77779a;background:transparent}
.rate{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}
.rate button{padding:10px 4px;border-radius:14px;background:#1a1a34;border-color:#44446a;font-size:.95rem}
.one header{padding:16px 0 0}
.one h1{font-size:1.15rem}
.one header p:not(#msg),.one #follow{display:none}
.steps{display:flex;justify-content:space-between;gap:12px}
footer{text-align:center;padding-top:24px}
</style>
</head>
<body${one && jokes.length ? ' class="one"' : ''}>
<main>
  <a class="home" href="/">😂 HaHa.com</a>
  <header>
    <h1>Jokes ${name} likes</h1>
    <p>${total ? `${total.toLocaleString('en-US')} joke${total === 1 ? '' : 's'} made ${name} laugh.` : 'Nothing here yet.'}</p>
    <button id="follow" hidden></button>
    <p id="msg" role="status"></p>
  </header>
  ${one ? '' : menu}
  ${one ? `<div class="bar"><span>${jokes.length ? `${one} of ${group}` : "That's all of them!"}</span><a href="${link({})}">See the list</a></div>`
    : group > 1 ? `<div class="bar"><span>${sum('really') && !really ? 'Really funny ones first' : ''}</span><a href="${link({ one: 1 })}">One at a time</a></div>` : ''}
  ${jokes.map(asShown).map((j, i) => `<article id="j${i + 1}">
    <div class="mark">${EMAIL_RATINGS[j.rating]}</div>
    <div class="story">${escHtml(j.story)}</div>
    ${coveredPunch(j.punchline)}
    ${one ? '' : `<a href="/?joke=${j.id}">Rate it yourself</a>`}
  </article>`).join('')}
  ${one && jokes.length ? `<div class="rate" id="rate" hidden>${Object.entries(EMAIL_RATINGS).reverse().map(([r, label]) => `<button data-r="${r}">${label}</button>`).join('')}</div>
  <div class="steps">${one > 1 ? `<a class="cta line" href="${link({ one: one - 1 })}">Back</a>` : '<span></span>'}<a class="cta line" id="next" href="${link({ one: one + 1 })}">Next</a></div>` : ''}
  ${!one && group > jokes.length && length < 500 ? `<p style="text-align:center"><a class="cta line" href="${link({ n: length + 20 })}#j${length + 1}">Show more</a></p>` : ''}
  <footer><a class="cta" href="/">Get more jokes</a></footer>
</main>
<script src="/keep.js"></script>
<script>
let sid = localStorage.getItem('haha_sid');
if (!sid) {
  sid = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  localStorage.setItem('haha_sid', sid);
}
const btn = document.getElementById('follow'), msg = document.getElementById('msg');
const name = ${jsonForScript(page.name)}, url = '/api/pages/${page.id}/follow';
let following = false;
const headers = { 'X-Session-ID': sid, 'Content-Type': 'application/json' };
function show(on) {
  following = on;
  btn.textContent = on ? 'Following ✓' : 'Follow ' + name;
  btn.classList.toggle('on', on);
  btn.title = on ? 'Click to stop following' : '';
  btn.hidden = false;
}
fetch(url, { headers }).then(r => r.json()).then(d => {
  if (d.mine) {
    msg.textContent = 'This is your page. Anyone with the link can see it.';
    btn.textContent = 'Copy the link';
    btn.hidden = false;
    btn.onclick = async () => {
      try { await navigator.clipboard.writeText(location.href); msg.textContent = 'Link copied. Send it to anyone.'; }
      catch (e) { msg.textContent = "Your browser didn't let us copy it. Copy the address at the top of the browser instead."; }
    };
  }
  else if (!d.error) {
    show(d.following);
    const rate = document.getElementById('rate');
    if (rate) rate.hidden = false;
  }
}).catch(() => {});
// One at a time: a rating also brings the next joke
document.querySelectorAll('#rate button').forEach(b => {
  b.onclick = async () => {
    try {
      const d = await (await fetch('/api/jokes/${one && jokes[0] ? jokes[0].id : 0}/rate', { method: 'POST', headers, body: JSON.stringify({ rating: b.dataset.r }) })).json();
      if (d.ok) return location.assign(document.getElementById('next').href);
    } catch (e) {}
    msg.textContent = "That didn't save. Please try again.";
  };
});
btn.onclick = async () => {
  btn.disabled = true;
  try {
    const d = await (await fetch(url, { method: 'POST', headers, body: JSON.stringify({ on: !following }) })).json();
    if (!d.ok) throw new Error(d.error);
    show(d.following);
    msg.textContent = d.following ? 'The jokes ' + name + ' likes are now in Top, under Following.' : 'You stopped following ' + name + '.';
  } catch (e) { msg.textContent = 'That didn\\'t work. Please try again.'; }
  btn.disabled = false;
};
</script>
<script src="/keep.js"></script>
<script src="/counter.js"></script>
</body>
</html>`);
  } catch (e) { res.locals.error = e; res.status(500).send(emailLinkPage('Error', '<h1>Something went wrong</h1><p>Please try again.</p>')); }
});

// Admin: view reports
app.get('/api/admin/reports', async (_req, res) => {
  try { res.json(await getReports()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: what visitors wrote to us
app.get('/api/admin/comments', async (_req, res) => {
  try { res.set('Cache-Control', 'no-store').json(await comments.getComments()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/comments/:id(\\d+)', async (req, res) => {
  try { res.json(await comments.setState(Number(req.params.id), req.body.state) ? { ok: true } : { error: 'Not found' }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/admin/comments/:id(\\d+)', async (req, res) => {
  try { res.json(await comments.deleteComment(Number(req.params.id)) ? { ok: true } : { error: 'Not found' }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: resolve a report
app.post('/api/admin/reports/:id/resolve', async (req, res) => {
  try { await resolveReport(Number(req.params.id)); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: list subscribers
app.get('/api/admin/subscribers', async (_req, res) => {
  try { res.json(await getSubscribers()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: the weekly email (weekly.js): the next one to review, and those that went out
dashboardApi('weekly', () => weekly.getReport());
const weeklyPage = (path, work) => app.get(`/api/admin/weekly/${path}`, async (req, res) => {
  try {
    const slot = new Date(String(req.query.slot));
    const html = isNaN(slot) ? null : await work(req, slot);
    if (!html) return res.status(404).send('This email is not here any more.');
    res.send(html.replace('<head>', '<head><base target="_blank">'));
  } catch (e) {
    res.locals.error = e;
    res.status(500).send('The email could not be shown.');
  }
});
weeklyPage('sent', (_req, slot) => weekly.sentHtml(slot));
weeklyPage('preview', async (req, slot) => {
  if (!await weekly.isPlanned(slot)) return null;
  return weeklyEmail({ base: siteUrl(req), email: await weekly.getEmail(slot), campaign: 'preview' }).html;
});
const weeklyDo = (path, work) => app.post(`/api/admin/weekly/${path}`, async (req, res) => {
  try {
    const answer = await work(req.body, req);
    res.status(answer.error ? 400 : 200).json(answer);
  } catch (e) {
    res.locals.error = e;
    res.status(500).json({ error: e.message });
  }
});
const jokeId = n => Number.isInteger(Number(n)) ? Number(n) : 0;
weeklyDo('out',     b => weekly.takeOut(b.slot, jokeId(b.id)));
weeklyDo('back',    b => weekly.putBack(b.slot, jokeId(b.id), jokeId(b.instead)));
weeklyDo('up',      b => weekly.moveUp(b.slot, jokeId(b.id)));
weeklyDo('subject', b => weekly.setSubject(b.slot, b.subject));
weeklyDo('yes',     b => weekly.approve(b.slot));
weeklyDo('skip',    b => weekly.skip(b.slot, b.on === true));
weeklyDo('mode',    async b => await weekly.setMode(b.mode) ? {} : { error: 'That is not one of the choices.' });
weeklyDo('send',    (_b, req) => sendDigest(siteUrl(req), new Date(), undefined, { now: true }));
weeklyDo('test',    async (b, req) => {
  if (!/^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]+$/.test(b.email || '')) return { error: 'Please type an email address.' };
  if (!await weekly.isPlanned(b.slot)) return { error: 'This email is no longer planned. Open this page again to see the next ones.' };
  await sendTestDigest(b.email, await weekly.getEmail(new Date(b.slot)), siteUrl(req), 'test');
  return {};
});

// Admin: the leaderboard, also while visitors can't see it yet
app.get('/api/admin/leaderboard', async (_req, res) => {
  try {
    const open = await isLeaderboardOpen();
    const { people, top } = await getLeaderboard('', 'all');
    res.json({ open, people, goal: LEADERBOARD_GOAL, top });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: how much the recordings are played
app.get('/api/admin/listens', async (_req, res) => {
  try {
    const { played, ...listens } = await getListens();
    res.json({ ...listens, recorded: clips.length, voices: voiceTotals(played), enough: ENOUGH });
  }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: leaderboard nicknames
app.get('/api/admin/nicknames', async (_req, res) => {
  try { res.json(await getNicknames()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/nicknames/remove', async (req, res) => {
  try { await removeNickname(String(req.body.nickname || '')); res.json({ ok: true }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Shared joke page — proper OG meta tags for social link previews
app.get('/share/:id(\\d+)', readsJokes, async (req, res) => {
  try {
    const joke = asShown(await getPublicJokeById(Number(req.params.id)));
    if (!joke) return res.redirect('/');
    // No joke text here: link previews show it to anyone. The site asks for their age first.
    if (joke.is_nsfw) {
      return res.send(emailLinkPage('An 18+ joke', `<h1>🔞 This joke is for adults</h1><p>Are you 18 or older?</p><br/>
<a href="/?joke=${joke.id}">Open it on HaHa.com</a><br/><br/><a href="/">Show me the other jokes</a><script src="/keep.js"></script><script src="/counter.js"></script>`));
    }
    const title   = escHtml(safeTitle(joke) || joke.category);
    const preview = joke.story.split('\n\n')[0].replace(/\n/g, ' ').substring(0, 220);
    const desc    = escHtml(preview); // never the punchline: Google and link previews show this
    const url     = `${siteUrl(req)}/share/${joke.id}`;
    // ?by= names the person who shared it, if they have a page
    const by      = req.query.by ? await getPage(String(req.query.by)) : null;
    const image   = `${req.protocol}://${req.get('host')}/api/jokes/${joke.id}/og-image?v=2`; // new number = apps fetch it again
    // Google gets the page once the joke has been checked, so it sees only good ones
    const checked = await isChecked(joke.id);
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title} — HaHa.com</title>
${checked ? '' : '<meta name="robots" content="noindex"/>\n'}<link rel="canonical" href="${url}"/>
<meta name="description" content="${desc}"/>
<meta property="og:title" content="${by ? escHtml(by.name) : 'Somebody'} thinks you'll laugh at this"/>
<meta property="og:description" content="${joke.punchline ? 'Tap for the punchline.' : 'Tap to read it all.'} There are thousands more jokes on HaHa.com."/>
<meta property="og:url" content="${url}"/>
<meta property="og:site_name" content="HaHa.com"/>
<meta property="og:type" content="article"/>
<meta property="og:image" content="${image}"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="theme-color" content="#ff3c6e"/>
${COVER}
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#08080f;color:#f0f0f8;font-family:system-ui,sans-serif;
  min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.card{background:#15152a;border:1px solid rgba(255,255,255,.1);border-radius:20px;
  max-width:520px;width:100%;padding:28px;position:relative;overflow:hidden}
.card::before{content:'';display:block;height:4px;position:absolute;top:0;left:0;right:0;
  background:linear-gradient(90deg,#7b61ff,#ff3c6e,#ffb347)}
.cat{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;
  color:#7b61ff;margin-bottom:10px}
h1{font-size:1.3rem;font-weight:900;color:#fff;margin-bottom:16px;line-height:1.3}
.story{color:#b8b8cc;line-height:1.8;font-size:.95rem;margin-bottom:16px}
.punch{white-space:pre-line;background:rgba(255,179,71,.07);border-left:3px solid #ffb347;border-radius:0 10px 10px 0;
  padding:14px 16px;color:#ffb347;font-weight:700;font-style:italic;line-height:1.5;
  margin-bottom:20px}
.cta{display:inline-block;background:linear-gradient(135deg,#7b61ff,#ff3c6e);color:#fff;
  text-decoration:none;padding:12px 28px;border-radius:50px;font-weight:800;font-size:.95rem}
.brand{margin-bottom:4px;font-size:.9rem;line-height:2;color:#a6a6c4;text-align:center;padding-top:16px}
.brand a{color:#b39ddb;font-weight:700}
</style>
</head>
<body>
<div>
  ${by ? `<p class="brand" style="padding:0 0 14px">Shared by ${escHtml(by.name)}. <a href="/likes/${by.id}">See the jokes they like</a></p>` : ''}
  <div class="card">
    <div class="cat">${escHtml(joke.category)}</div>
    <h1>${title}</h1>
    <div class="story">${escHtml(joke.story).replace(/\n/g,'<br>')}</div>
    ${coveredPunch(joke.punchline)}
    <a class="cta" href="/?joke=${joke.id}">Rate it and get another &#8594;</a>
  </div>
  <p class="brand">HaHa.com — The World's Funniest Jokes<br/><a href="/?join=1">Join for free</a><br/><a href="/privacy#fine-print" style="font-size:.85em">The fine print</a></p>
</div>
<script src="/keep.js"></script>
<script src="/counter.js"></script>
</body>
</html>`);
  } catch (e) { res.redirect('/'); }
});

// The picture in link previews
app.get('/api/jokes/:id(\\d+)/og-image', async (req, res) => {
  try {
    const joke = await getPublicJokeById(Number(req.params.id));
    if (!joke) return res.status(404).end();

    const png = shareImage(asShown(joke), brandOf(req));
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(png);
  } catch (e) { res.locals.error = e; res.status(500).end(); }
});

// Daily Joke of the Day page
app.get('/daily', async (req, res) => {
  try {
    const joke = asShown(await getDailyJoke());
    if (!joke) return res.redirect('/');
    const host     = siteUrl(req);
    const dailyUrl = `${host}/daily`;
    const imgUrl   = `${host}/api/jokes/${joke.id}/og-image?v=2`;
    const dateStr  = new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday:'long', month:'long', day:'numeric', year:'numeric' });
    const title    = escHtml(safeTitle(joke) || joke.category);
    const desc     = escHtml(joke.story.split('\n\n')[0].substring(0, 200)); // never the punchline
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Joke of the Day — HaHa.com</title>
<link rel="canonical" href="${dailyUrl}"/>
<meta name="description" content="${desc}"/>
<meta property="og:title" content="Joke of the Day — HaHa.com"/>
<meta property="og:description" content="${joke.punchline ? 'Tap for the punchline.' : 'Tap to read it all.'}"/>
<meta property="og:url" content="${dailyUrl}"/>
<meta property="og:site_name" content="HaHa.com"/>
<meta property="og:type" content="article"/>
<meta property="og:image" content="${imgUrl}"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="Joke of the Day — HaHa.com"/>
<meta name="twitter:description" content="${joke.punchline ? 'Tap for the punchline.' : 'Tap to read it all.'}"/>
<meta name="twitter:image" content="${imgUrl}"/>
<meta name="theme-color" content="#ff3c6e"/>
${COVER}
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{background:#08080f;color:#f0f0f8;font-family:system-ui,sans-serif;
  min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px}
.wrap{max-width:560px;width:100%;text-align:center}
.card{background:#15152a;border:1px solid rgba(255,255,255,.1);border-radius:20px;
  padding:28px;position:relative;overflow:hidden;margin-bottom:16px;text-align:left}
.card::before{content:'';display:block;height:4px;position:absolute;top:0;left:0;right:0;
  background:linear-gradient(90deg,#7b61ff,#ff3c6e,#ffb347)}
.jotd{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:2px;
  color:#ff3c6e;margin-bottom:4px}
.date{font-size:14px;color:#a6a6c4;margin-bottom:14px}
.cat{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;
  color:#7b61ff;margin-bottom:10px}
h1{font-size:1.2rem;font-weight:900;color:#fff;margin-bottom:14px;line-height:1.3}
.story{color:#b8b8cc;line-height:1.8;font-size:.95rem;margin-bottom:14px}
.punch{white-space:pre-line;background:rgba(255,179,71,.07);border-left:3px solid #ffb347;border-radius:0 10px 10px 0;
  padding:14px 16px;color:#ffb347;font-weight:700;font-style:italic;line-height:1.5;margin-bottom:20px}
.countdown{font-size:.9rem;color:#a6a6c4;margin-bottom:16px}
.countdown span{color:#b39ddb;font-weight:700}
.cta{display:inline-block;background:linear-gradient(135deg,#7b61ff,#ff3c6e);color:#fff;
  text-decoration:none;padding:12px 28px;border-radius:50px;font-weight:800;font-size:.95rem;margin-bottom:8px}
.brand{font-size:.9rem;color:#a6a6c4;margin-top:12px}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="jotd">Joke of the Day</div>
    <div class="date">${dateStr}</div>
    <div class="cat">${escHtml(joke.category)}</div>
    <h1>${title}</h1>
    <div class="story">${escHtml(joke.story).replace(/\n/g,'<br>')}</div>
    ${coveredPunch(joke.punchline)}
    <div class="countdown">Next joke in <span id="timer">…</span></div>
    <a class="cta" href="/?joke=${joke.id}">Read & Rate on HaHa.com &#8594;</a>
  </div>
  <p class="brand">HaHa.com — The World's Funniest Jokes</p>
</div>
<script>
function tick() {
  // Midnight in New York, when the next joke arrives
  const [nh, nm, ns] = new Date().toLocaleTimeString('en-GB', { timeZone: 'America/New_York' }).split(':').map(Number);
  const d = ((24 - nh) * 3600 - nm * 60 - ns) * 1000;
  const h = Math.floor(d/3600000), m = Math.floor(d%3600000/60000), s = Math.floor(d%60000/1000);
  document.getElementById('timer').textContent = h+'h '+m+'m '+s+'s';
}
tick(); setInterval(tick, 1000);
</script>
<script src="/keep.js"></script>
<script src="/counter.js"></script>
</body>
</html>`);
  } catch(e) { res.redirect('/'); }
});

// Admin: jokes with damaged text (line breaks, quotation marks, missing spaces), before and after
app.get('/api/admin/line-breaks', async (req, res) => {
  try { res.json(await getLineBreakStatus(Math.max(0, parseInt(req.query.offset) || 0))); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/line-breaks/fix', async (_req, res) => {
  try { res.json(await applyLineBreakFixes()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/line-breaks/undo', async (_req, res) => {
  try { res.json(await undoLineBreakFixes()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: categories that mean the same, combined under one name
app.get('/api/admin/categories', async (_req, res) => {
  try { res.json(await getCategoryStatus()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/categories/combine', async (_req, res) => {
  try { res.json(await combineCategories()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/categories/undo', async (_req, res) => {
  try { res.json(await undoCombineCategories()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: most Chuck Norris jokes are hidden; this shows how many, brings them back or hides them again
app.get('/api/admin/chuck-norris', async (_req, res) => {
  try { res.json(await getChuckNorrisStatus()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/chuck-norris/hide', async (_req, res) => {
  try { res.json(await trimChuckNorris()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/chuck-norris/undo', async (_req, res) => {
  try { res.json(await undoTrimChuckNorris()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: jokes hidden or translated by hand, and putting one back
app.get('/api/admin/hand-edits', async (_req, res) => {
  try { res.json(await getHandEdits()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/hand-edits/:id(\\d+)/undo', async (req, res) => {
  try { res.json(await undoHandEdit(parseInt(req.params.id))); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: jokes Claude has read. Without an id, approve and undo change all of them.
app.get('/api/admin/scans', async (req, res) => {
  try { res.json(await getScans(req.query.view, Math.max(0, parseInt(req.query.offset) || 0))); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: the quality bar. Jokes Claude rated below it are off the site; an empty bar shows them all.
app.get('/api/admin/quality', async (_req, res) => {
  try { res.json({ bar: await getQualityBar() }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/quality', async (req, res) => {
  const bar = req.body.bar === null ? null : Number(req.body.bar);
  if (bar !== null && !(bar >= 1 && bar <= 10)) return res.status(400).json({ error: 'The bar has to be from 1 to 10' });
  try { res.json(await setQualityBar(bar)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

const SCAN_ACTIONS = {
  approve: id => approveRepairs(id),
  undo: id => undoRepairs(id),
  skip: id => skipRepair(id),
  show: id => decideScan(id, true),
  hide: id => decideScan(id, false),
  later: id => setPending(id, true),
  now: id => setPending(id, false)
};
app.post('/api/admin/scans/undo-all', async (_req, res) => {
  try { res.json(await undoRepairs()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
// Admin: the same for a whole list, and one press to put it all back
app.post('/api/admin/scans/bulk/:view(repairs|ask|pending)/:action(approve|show|hide|later|now)', async (req, res) => {
  try { res.json(await bulkScans(req.params.view, req.params.action)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/scans/bulk/:id(\\d+)/undo', async (req, res) => {
  try { res.json(await undoBulk(parseInt(req.params.id))); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/scans/:id(\\d+)/:action(approve|undo|skip|show|hide|later|now)', async (req, res) => {
  try { res.json(await SCAN_ACTIONS[req.params.action](parseInt(req.params.id))); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: John's own text for a joke, and his note for AI about it (an empty note takes it back)
app.post('/api/admin/scans/:id(\\d+)/edit', async (req, res) => {
  const text = jokeText(req.body);
  if (text.error) return res.status(400).json(text);
  try { res.json(await editScan(parseInt(req.params.id), text.story, text.punchline)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/scans/:id(\\d+)/ask', async (req, res) => {
  try { res.json(await askAi(parseInt(req.params.id), noteFrom(req.body))); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: scan for duplicates
app.post('/api/admin/duplicates/scan', adminAuth, async (_req, res) => {
  try {
    const found = await scanForDuplicates();
    res.json({ ok: true, found });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Admin: list pending duplicates
app.get('/api/admin/duplicates', adminAuth, async (req, res) => {
  try { res.json(await getPendingDuplicates(Number(req.query.limit) || 50)); }
  catch(e) { res.status(500).json({ error: e.message }); }
});

// Admin: resolve a duplicate pair (keep one, remove both, or dismiss = keep both)
app.post('/api/admin/duplicates/:id/resolve', adminAuth, async (req, res) => {
  try {
    const { action, keepId } = req.body;
    if (!['keep', 'remove_both', 'dismiss'].includes(action)) return res.status(400).json({ error: 'Unknown action' });
    res.json({ ok: true, removed: await resolveDuplicate(Number(req.params.id), action, keepId) });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/duplicates/:id(\\d+)/undo', async (req, res) => {
  try {
    await undoDuplicate(Number(req.params.id));
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Admin: the recommendations for all pairs: how many, accept them all, or undo that
app.get('/api/admin/duplicates/matches', async (_req, res) => {
  try { res.json(await getMatchStatus()); }
  catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/duplicates/matches/:action(accept|undo)', async (req, res) => {
  try { res.json(await (req.params.action === 'accept' ? acceptMatches() : undoMatches())); }
  catch(e) { res.status(500).json({ error: e.message }); }
});

// ── Joke topics (topics.js) ────────────────────────────────────
// Read at most once a minute, in the background: nobody waits for it, and a removed joke is gone from the pages
// after that. Only when nobody came by for ten minutes does the next visitor wait, so that they don't get an old list.
// Finding the repeats is the slow part, so that is done only when a joke has changed.
let checked = null, checking = null;
// Dad's list follows the votes (dad-learn.js): a quick sort of the finished list. If it fails, the order stays as it was.
async function followVotes(topics) {
  const dad = topics.find(t => t.path === '/dad');
  if (!dad) return;
  dad.usual ||= dad.jokes;
  const jokes = await learn.inOrder(dad.usual).catch(err => { console.warn('[Dad learns]', err.message); return dad.jokes; });
  if (jokes.some((j, i) => j !== dad.jokes[i])) dad.jokes = jokes;
}
function readChecked() {
  return checking ||= (async () => {
    const jokes = await getCheckedJokes(), version = crypto.createHash('sha1').update(JSON.stringify(jokes)).digest('hex');
    checked = checked?.version === version ? { ...checked, at: Date.now() } : { at: Date.now(), version, jokes, topics: await openTopicsInBackground(jokes) };
    await followVotes(checked.topics);
    return checked;
  })().finally(() => { checking = null; });
}
async function checkedJokes() {
  const age = checked ? Date.now() - checked.at : Infinity;
  if (age > 10 * 60 * 1000) return readChecked();
  if (age > 60 * 1000) readChecked().catch(err => console.warn('[Topics] Could not read the jokes:', err.message));
  return checked;
}

app.get('/jokes', async (req, res) => {
  try { res.send(topicList((await checkedJokes()).topics, siteUrl(req))); }
  catch (e) { res.redirect('/'); }
});

// Which drawer each dad joke belongs to
async function dadSubjects() {
  const now = await checkedJokes();
  return now.subjects ||= new Map((now.topics.find(t => t.path === '/dad')?.usual || []).flatMap(j => subjectOf(j) ? [[j.id, subjectOf(j)]] : []));
}

// On LaughDad.com the dad page is the front page, so there is nowhere else to go
const noDad = (req, res, elsewhere) => brandOf(req) === HAHA ? res.redirect(elsewhere)
  : res.status(503).send(emailLinkPage('Dad is resting his eyes', '<h1>Dad is resting his eyes</h1><p>He says he was just about to get up. Please try again in a minute.</p>', LAUGHDAD));

// The dad jokes that don't fit in the page itself (dadMore in dad.js). The address changes with the jokes, so a
// browser keeps its copy and a second visit downloads nothing.
let lastMore = {};
function moreDad(jokes) {
  if (lastMore.jokes !== jokes) {
    const data = dadMore({ dad: jokes, explained: id => explained.has(id) }), body = data && JSON.stringify(data);
    lastMore = { jokes, more: data && { body, version: crypto.createHash('sha256').update(body).digest('hex').slice(0, 12) } };
  }
  return lastMore.more;
}
app.get('/api/dad/more', async (req, res) => {
  try {
    const topic = (await checkedJokes()).topics.find(t => t.path === '/dad'), more = topic && moreDad(topic.jokes);
    if (!more) return res.status(404).json({ error: 'Not found' });
    res.set('Cache-Control', req.query.v === more.version ? 'public, max-age=604800, immutable' : 'no-cache').type('json').send(more.body);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// The lunch box notes as a file (lunch-pdf.js). Browsers inside apps can't save files, but most can show one.
app.get('/api/dad/lunch-notes.pdf', async (req, res) => {
  try {
    const topic = (await checkedJokes()).topics.find(t => t.path === '/dad'), brand = brandOf(req);
    const ids = String(req.query.jokes || '').split(',').slice(0, 6).map(Number);
    const jokes = topic ? sheetOf(topic.jokes.map(asShown).filter(forKids), ids) : [];
    if (!jokes.length) return res.status(404).send('Not found');
    const pdf = await lunchPdf(jokes, brand);
    res.set({ 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex', 'Content-Disposition': `${req.query.show ? 'inline' : 'attachment'}; filename="${brand.name.replace('.com', '')}-lunch-box-notes.pdf"` }).type('pdf').send(pdf);
  } catch (e) { res.locals.error = e; res.status(500).send('Dad dropped the notes. Please try again in a minute.'); }
});

// Today's joke: in the email and the first one on the page. Recorded by Dad himself, and fine for anybody's inbox.
async function dailyJoke() {
  const { topics } = await checkedJokes(), jokes = topics.find(t => t.path === '/dad')?.jokes || [];
  if (!jokes.length) return null;
  const id = await daily.todaysDaily(id => jokes.some(j => j.id === id), () => forTheEmail(jokes));
  return jokes.find(j => j.id === id) || null;
}
async function forTheEmail(jokes) {
  const mild = await daily.mayBeEmailed();
  return jokes.filter(j => mild.has(j.id) && forKids(j) && j.punchline && !j.no_punch && audioFor(j) && !toldByMom(audioFor(j)));
}
// Without a second joke the email still goes out
async function emailJokes() {
  const joke = await dailyJoke();
  if (!joke) return {};
  const jokes = (await checkedJokes()).topics.find(t => t.path === '/dad').jokes;
  const id = await daily.secondDaily(id => jokes.some(j => j.id === id && j.punchline && !j.no_punch), () => forTheEmail(jokes))
    .catch(err => console.warn('[Daily dad joke]', err.message));
  return { joke, second: jokes.find(j => j.id === id) };
}

async function dadFront(brand, site, { wanted, byEmail, second }) {
  const { jokes, topics } = await checkedJokes(), topic = topics.find(t => t.path === '/dad');
  if (!topic) return null;
  const more = moreDad(topic.jokes);
  return dadPage({ brand, kinds: subjectLinks(openSubjects(topic.jokes), brand),
    dad: topic.jokes, all: jokes, site, explained: id => explained.has(id), wanted, byEmail, second,
    today: (await dailyJoke().catch(err => console.warn('[Daily dad joke]', err.message)))?.id,
    more: more && `/api/dad/more?v=${more.version}` });
}

// The dad jokes site (dad.js). /dad?joke=5 starts with the joke somebody was sent.
app.get('/dad', async (req, res) => {
  try {
    const page = await dadFront(brandOf(req), siteUrl(req), { wanted: Number(req.query.joke) || null, byEmail: !!req.query.daily, second: !!req.query.second });
    if (!page) return noDad(req, res, '/jokes');
    res.set('Cache-Control', 'no-cache').send(page);
  } catch (e) { res.locals.error = e; noDad(req, res, '/'); }
});
// Dad jokes without end (nonstop.js). The browser remembers what it heard (dad-files/heard.js); the counter's list is
// for Safari, which forgets everything after a week without a visit, and the account's list is for another device.
// The car ride and the game are in dad-rooms.js.
for (const [address, page] of [['/dad/nonstop', nonstopPage], ['/dad/car', carPage], ['/dad/game', gamePage]]) app.get(address, async (req, res) => {
  try {
    const topic = (await checkedJokes()).topics.find(t => t.path === '/dad');
    if (!topic) return noDad(req, res, '/jokes');
    const sid = (/(?:^|;\s*)haha_sid=([\w-]{8,64})(?:;|$)/.exec(req.headers.cookie || '') || [])[1];
    const [counted, club] = sid ? await Promise.all([counter.dadJokesHeard(sid).catch(() => []), getDadMember(sid).catch(() => null)]) : [[], null];
    const heard = [...new Set([...counted, ...(club ? club.heard : [])])];
    const taste = sid ? await learn.getTaste(sid, await dadSubjects()).catch(() => ({})) : {};
    res.set({ 'Cache-Control': 'private, no-cache', Vary: 'Cookie' }).send(page({ dad: topic.jokes, site: siteUrl(req), heard, member: !!club, taste, brand: brandOf(req) }));
  } catch (e) { res.locals.error = e; noDad(req, res, '/'); }
});
// Dad jokes about one subject (dad-subjects.js)
app.get('/dad/:slug([a-z-]+)', async (req, res, next) => {
  const brand = brandOf(req), { slug } = req.params;
  if (!isSubject(slug)) return brand === LAUGHDAD ? lost(res) : next();
  try {
    const topic = (await checkedJokes()).topics.find(t => t.path === '/dad'), subjects = topic ? openSubjects(topic.jokes) : [];
    const subject = subjects.find(s => s.slug === slug);
    // Not a lasting redirect: a page can close and open again as its number of jokes changes
    if (!subject) return topic ? res.redirect(brand.dad) : noDad(req, res, '/jokes');
    res.set('Cache-Control', 'no-cache').send(subjectPage({ subject, subjects, site: siteUrl(req), brand }));
  } catch (e) { res.locals.error = e; noDad(req, res, '/'); }
});
app.get(['/nonstop', '/dad-nonstop'], (_req, res) => res.redirect('/dad/nonstop'));
app.get(['/jokes/dad-jokes', '/dads', '/dad-jokes', '/dadjokes'], (_req, res) => res.redirect(301, '/dad'));

app.get('/jokes/:slug', async (req, res) => {
  try {
    const { topics } = await checkedJokes();
    const topic = topics.find(t => t.slug === req.params.slug);
    // Not a lasting redirect: a topic can close and open again as its number of jokes changes
    if (!topic) return res.redirect('/jokes');
    res.send(topicPage(topic, topics, siteUrl(req)));
  } catch (e) { res.redirect('/'); }
});

// Sitemap: the pages Google should look at
app.get('/sitemap.xml', async (req, res) => {
  try {
    const { jokes, topics } = await checkedJokes();
    // Google gets the dad page from LaughDad.com only: the same page at two addresses would compete with itself
    const pages = brandOf(req) === LAUGHDAD ? ['/', '/car', '/game', ...openSubjects(topics.find(t => t.path === '/dad')?.jokes || []).map(s => `/${s.slug}`)] : ['/', '/daily', '/jokes', ...topics.map(pathOf).filter(p => p !== '/dad'), ...jokes.map(j => `/share/${j.id}`)];
    res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(p => `  <url><loc>${siteUrl(req)}${p}</loc></url>`).join('\n')}
</urlset>`);
  } catch (e) { res.locals.error = e; res.status(500).end(); }
});

// Robots.txt
app.get('/robots.txt', (req, res) => {
  res.type('text/plain');
  // Content-Signal is the line for this that Cloudflare started (contentsignals.org)
  res.send(`# The fine print, for robots
# You may read ${brandOf(req).name} to help people find it: search engines are welcome.
# You may not copy the collection, or use it to train or build AI, without our written permission.
# These are reservations of rights, also under Article 4 of EU Directive 2019/790.
# The same in human: ${siteUrl(req)}/privacy#fine-print

${NO_TRAINING.map(name => `User-agent: ${name}\n`).join('')}Disallow: /\n\nUser-agent: *\nContent-Signal: search=yes, ai-train=no\nAllow: /\n${brandOf(req) === HAHA ? 'Disallow: /admin.html\nDisallow: /api/admin/\n' : ''}Sitemap: ${siteUrl(req)}/sitemap.xml\n`);
});

app.get('/leaderboard', mainPage);
// Any other address shows the main page too, but Google hears that it doesn't exist
app.get('*', (req, res) => mainPage(req, res.status(404)));

app.use(lastStop);

// ── Boot ───────────────────────────────────────────────────────
// Stops the site as before (Railway starts it again), but reports why first
process.on('uncaughtException', async err => {
  console.error('[Crash]', err);
  await report(err, { where: 'crash', tags: { side: 'server' } });
  process.exit(1);
});

initDb()
  // Without the database the secret is a new one at each start, and the admin only has to open the admin page again
  .then(() => initSecret(pool).catch(err => console.warn('[Admin] Could not keep the secret:', err.message)))
  .then(() => heavyReaders.initHeavy().catch(err => console.warn('[Heavy readers] Could not start:', err.message)))
  .then(() => comments.initComments().catch(err => console.warn('[Comments] Could not start:', err.message)))
  .then(looks.initLooks)
  .then(() => getExplainedIds().then(ids => { explained = new Set(ids); }).catch(err => console.warn('[DGI] Could not start:', err.message)))
  // The site must work without the club
  .then(() => members.initMembers().catch(err => console.warn('[Club] Could not start:', err.message)))
  // The site must work without the counter
  .then(() => counter.initCounter().catch(err => console.warn('[Counter] Could not start:', err.message)))
  .then(() => daily.initDaily().catch(err => console.warn('[Daily dad joke] Could not start:', err.message)))
  .then(() => performers.initPerformers().catch(err => console.warn('[Performers] Could not start:', err.message)))
  .then(() => browser.initJokeBrowser().catch(err => console.warn('[Jokes] Could not start:', err.message)))
  .then(() => adminRatings.initAdminRatings().catch(err => console.warn('[Admin ratings] Could not start:', err.message)))
  .then(() => purgeHatefulJokes().catch(err => console.warn('[DB] Purge warning:', err.message)))
  // The old version answers until this one listens, so the first visitor after an update doesn't wait for the topics
  .then(() => readChecked().catch(err => console.warn('[Topics] Could not read the jokes:', err.message)))
  .then(() => {
    startScraper();
    setInterval(() => applyQuality().catch(err => console.warn('[DB] Quality bar:', err.message)), 60 * 60 * 1000); // new votes
    const keepNumbers = () => counter.keepDailyNumbers({ recordings: clips.length, videos: videoIds().length, voices: new Set(clips.map(c => c.voice)).size });
    setTimeout(keepNumbers, 60 * 1000);
    setInterval(keepNumbers, 60 * 60 * 1000);
    setInterval(() => heavyReaders.saveHeavy(reading.heavy()).catch(err => console.warn('[Heavy readers]', err.message)), 10 * 60 * 1000);
    if (siteUrl()) daily.startDaily(emailJokes, siteUrl());
    startDigestSchedule(siteUrl());  // off until switched on from the admin page
    require('./visitors-first').watchWaiting();
    app.listen(PORT, () => {
      console.log(`\n🎉  HaHa.com running at http://localhost:${PORT}`);
      console.log(`    Press Ctrl+C to stop.\n`);
    });
  })
  .catch(async err => {
    console.error('[DB] Init failed:', err);
    await report(err, { where: 'start', tags: { side: 'server' } });
    process.exit(1);
  });
