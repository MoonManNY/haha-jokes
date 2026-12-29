const express   = require('express');
const path      = require('path');
const crypto    = require('crypto');
const { v4: uuid } = require('uuid');
const rateLimit = require('express-rate-limit');
const { Resvg }  = require('@resvg/resvg-js');
const { aiReviewDuplicates } = require('./deduplicator');
const {
  initDb, insertJoke, getNextJoke, rateJoke,
  getRatedJokes, getTopJokes, getWelcomeJoke,
  getStats, getCategories, getTotalCount,
  searchJokes, getJokeById, getPublicJokeById, getDailyJoke,
  getAdminStats, getAdminJokes, updateJoke, archiveJoke, removeJokes, undoRemoveJokes, setAdult, deleteJoke,
  reportJoke, getReports, resolveReport,
  getTrendingJokes, getRelatedJokes,
  requestDigest, allowConfirmResend, confirmByToken, rateByToken,
  getSubscribers, unsubscribeByToken, getAutoDigest, setAutoDigest,
  LEADERBOARD_GOAL, isLeaderboardOpen, getPlayer, getLeaderboard, setNickname, getNicknames, removeNickname,
  createLoginLink, deleteLoginLink, redeemLoginLink, getAccount, setWeeklyEmail, getStreak,
  getAllJokeIds, purgeHatefulJokes,
  getLineBreakStatus, applyLineBreakFixes, undoLineBreakFixes,
  getCategoryStatus, combineCategories, undoCombineCategories,
  trimChuckNorris, undoTrimChuckNorris, getChuckNorrisStatus,
  getScans, getWaitingJokes, getQualityBar, setQualityBar, applyQuality, approveRepairs, skipRepair, undoRepairs, decideScan, getHandEdits, undoHandEdit,
  scanForDuplicates, getPendingDuplicates, resolveDuplicate, undoDuplicate, updateDuplicateVerdict,
  getMatchStatus, acceptMatches, undoMatches
} = require('./db');
const { startScraper, scrapeOnce } = require('./scraper');
const { categoryName } = require('./categories');
const { sendWelcome, sendLoginLink, isEmailConfigured } = require('./mailer');
const { sendDigest, startDigestSchedule } = require('./digest');
const { checkNickname } = require('./leaderboard');

const app  = express();
const PORT = process.env.PORT || 3000;

// Railway puts one proxy in front of the app. Trusting it gives rate limits the
// visitor's own IP and makes share links and preview images use https.
app.set('trust proxy', 1);

// ── Output helpers ─────────────────────────────────────────────
// Escapes joke text for HTML. Entities already in imported jokes (&quot; …) are kept.
function escHtml(s) {
  return String(s || '').replace(/&(?!#?\w+;)/g, '&amp;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
// JSON that is safe inside a <script> tag
function jsonForScript(obj) { return JSON.stringify(obj).replace(/</g, '\\u003c'); }
// external_id of older submissions contains the submitter's session id — never send it out
function publicJoke(joke) {
  if (!joke) return joke;
  const { external_id, ...rest } = joke;
  return rest;
}

// Plain address only: Resend also accepts "Name <a@b.c>", which would let a stranger add their own text
function cleanEmail(value) {
  const email = String(value || '').toLowerCase().trim();
  return email.length <= 254 && /^[^\s@<>()",;:\\]+@[^\s@<>()",;:\\]+\.[^\s@<>()",;:\\]+$/.test(email) ? email : null;
}
// The site's address for links in emails. Railway sets RAILWAY_PUBLIC_DOMAIN itself.
// Without a request (scheduled emails) it is null when neither is set.
function siteUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  if (process.env.RAILWAY_PUBLIC_DOMAIN) return `https://${process.env.RAILWAY_PUBLIC_DOMAIN}`;
  return req ? `${req.protocol}://${req.get('host')}` : null;
}

const SUBMIT_CATEGORIES = ['Misc', 'Dad Jokes', 'Programming', 'Puns', 'Dark', 'Reddit'];

// Fonts for the share image, bundled because the server has none we can rely on
const OG_FONTS = ['Lato_400Regular.ttf', 'Lato_700Bold.ttf', 'Lato_700Bold_Italic.ttf']
  .map(f => path.join(__dirname, 'fonts', f));

// ── Admin auth (HTTP Basic) ────────────────────────────────────
function adminAuth(req, res, next) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return next(); // no password set → open in dev
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Basic ')) {
    res.set('WWW-Authenticate', 'Basic realm="HaHa Admin"');
    return res.status(401).send('Admin access required');
  }
  const decoded = Buffer.from(auth.slice(6), 'base64').toString();
  const pass = decoded.split(':').slice(1).join(':'); // support colons in password
  if (pass !== pw) {
    res.set('WWW-Authenticate', 'Basic realm="HaHa Admin"');
    return res.status(401).send('Invalid password');
  }
  next();
}

// Opening the admin page also leaves a signed cookie, so the site itself knows the admin and can show
// a Remove button on jokes. A new admin password makes old cookies useless.
const ADMIN_COOKIE_DAYS = 90;
const signAdmin = until => crypto.createHmac('sha256', process.env.ADMIN_PASSWORD || '').update(`haha-admin:${until}`).digest('hex');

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

// ── Rate limiters ─────────────────────────────────────────────
const submitLimiter    = rateLimit({ windowMs: 60*60*1000, max: 5,  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many submissions — try again later' } });
const reportLimiter    = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many reports — try again later' } });
const subscribeLimiter = rateLimit({ windowMs: 60*60*1000, max: 5,  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });
const loginLimiter     = rateLimit({ windowMs: 60*60*1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });
const redeemLimiter    = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts — try again later' } });

const nicknameLimiter  = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many changes — try again later' } });

app.use(express.json());
app.use('/admin.html', adminAuth, rememberAdmin);
app.use(express.static(path.join(__dirname, 'public')));

// ── Session middleware ─────────────────────────────────────────
app.use((req, _res, next) => {
  req.sid = req.headers['x-session-id'] || uuid();
  next();
});

// ── API ────────────────────────────────────────────────────────

// nsfw=1 asks for the 18+ section: only 18+ jokes. Without it there are none.
const isAdult = req => req.query.nsfw === '1';

// Next joke to show
app.get('/api/jokes/next', async (req, res) => {
  try {
    const categories = req.query.categories
      ? req.query.categories.split(',').map(c => c.trim()).filter(Boolean)
      : null;
    const joke = await getNextJoke(req.sid, req.query.category || null, isAdult(req), categories);
    if (!joke) return res.json({ done: true });
    res.json(publicJoke(joke));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Rate a joke
app.post('/api/jokes/:id/rate', async (req, res) => {
  try {
    const { rating } = req.body;
    const valid = ['not', 'funny', 'really', 'skip'];
    if (!valid.includes(rating)) return res.status(400).json({ error: 'Invalid rating' });
    await rateJoke(req.sid, Number(req.params.id), rating);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// My Laughs — jokes rated funny or really. not=1 adds the ones rated not funny, so that rating
// can be changed too. Pages saved by the browser before that existed don't ask for them.
app.get('/api/jokes/rated', async (req, res) => {
  try { res.json((await getRatedJokes(req.sid, req.query.not === '1')).map(publicJoke)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Top rated by community
app.get('/api/jokes/top', async (req, res) => {
  try { res.json((await getTopJokes(Number(req.query.limit) || 50, isAdult(req))).map(publicJoke)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Stats for this session
app.get('/api/stats', async (req, res) => {
  try {
    const [stats, player, leaderboard] = await Promise.all([getStats(req.sid, isAdult(req)), getPlayer(req.sid), isLeaderboardOpen()]);
    res.json({ ...stats, player, leaderboard });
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

// DB size (for header display)
app.get('/api/count', async (_req, res) => {
  try { res.json({ total: await getTotalCount() }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Search jokes
app.get('/api/jokes/search', async (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    if (q.length < 2) return res.json([]);
    res.json((await searchJokes(q, req.sid, isAdult(req))).map(publicJoke));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Imported jokes that still have to be checked. Open to all, so the daily check needs no password:
// they are public jokes from other sites, and visitors' own submissions are never in this list.
app.get('/api/jokes/waiting', async (_req, res) => {
  res.set('X-Robots-Tag', 'noindex');
  try { res.json(await getWaitingJokes()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Joke of the Day
app.get('/api/jokes/daily', async (_req, res) => {
  try { res.json(publicJoke(await getDailyJoke())); }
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

// Get joke by ID (for sharing)
app.get('/api/jokes/:id(\\d+)', async (req, res) => {
  try {
    const joke = await getPublicJokeById(Number(req.params.id));
    if (!joke) return res.status(404).json({ error: 'Not found' });
    res.json(publicJoke(joke));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Remove button on the site, for the admin only ─────────────
app.get('/api/owner', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ admin: isAdmin(req) });
});

app.post('/api/owner/jokes/:id(\\d+)/:action(remove|undo)', adminOnly, async (req, res) => {
  try {
    const change = req.params.action === 'remove' ? removeJokes : undoRemoveJokes;
    res.json({ changed: await change([Number(req.params.id)]) });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ── Admin auth gate for all /api/admin/* ──────────────────────
app.use('/api/admin', adminAuth);

// Admin stats
app.get('/api/admin/stats', async (_req, res) => {
  try { res.json(await getAdminStats()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: list jokes (paginated)
app.get('/api/admin/jokes', async (req, res) => {
  try {
    res.json(await getAdminJokes({
      page:   parseInt(req.query.page)  || 1,
      search: req.query.search          || '',
      filter: req.query.filter          || 'all',
      limit:  parseInt(req.query.limit) || 25
    }));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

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
app.get('/api/jokes/trending', async (req, res) => {
  try { res.json((await getTrendingJokes(48, 20, isAdult(req))).map(publicJoke)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Related jokes
app.get('/api/jokes/:id(\\d+)/related', async (req, res) => {
  try {
    const joke = await getPublicJokeById(Number(req.params.id));
    if (!joke) return res.json([]);
    res.json(await getRelatedJokes(joke.id, joke.category, req.sid, 3, !!joke.is_nsfw));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Report a joke
app.post('/api/jokes/:id(\\d+)/report', reportLimiter, async (req, res) => {
  try {
    await reportJoke(req.sid, Number(req.params.id), req.body.reason || '');
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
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
        await allowConfirmResend(email);
        return res.status(502).json({ error: 'We couldn\'t send the email. Please try again.' });
      }
    }
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Pages for the links in our emails. Opening a link only asks, and the button does the work:
// mail scanners open links on their own, which would confirm people who never agreed.
const emailLinkPage = (title, body) => `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/><meta name="robots" content="noindex"/>
<title>${title} — HaHa.com</title>
<style>body{background:#08080f;color:#f0f0f8;font-family:system-ui,sans-serif;text-align:center;padding:20vh 24px}
button{background:#ff3c6e;color:#fff;border:0;border-radius:50px;padding:14px 28px;font-size:1rem;font-weight:800;cursor:pointer}
form{margin:12px 0}button.alt{background:#1a1a2e;border:1px solid #55557a}
a{color:#b39ddb}</style></head><body>${body}</body></html>`;

app.get('/confirm/:token', (_req, res) => {
  res.send(emailLinkPage('Confirm', '<h1>Get the weekly jokes?</h1><p>The top 5 jokes, once a week. Unsubscribe any time.</p><br/><form method="post"><button>Yes, send me jokes</button></form>'));
});

app.post('/confirm/:token', async (req, res) => {
  try {
    if (await confirmByToken(req.params.token)) {
      return res.send(emailLinkPage('Confirmed', '<h1>You\'re in! 😂</h1><p>The funniest jokes of the week are coming to your inbox.</p><br/><a href="/">Back to HaHa.com</a>'));
    }
    res.status(404).send(emailLinkPage('Link not working', '<h1>This link no longer works</h1><p>Please sign up again on the site.</p><br/><a href="/">Back to HaHa.com</a>'));
  } catch (e) { res.status(500).send(emailLinkPage('Error', '<h1>Something went wrong</h1><p>Please try again.</p>')); }
});

// Rating buttons in the welcome email. The choice is highlighted and one tap saves it.
const EMAIL_RATINGS = { really: '🤣 Really Funny', funny: '😄 Funny', not: '😑 Not Funny' };

app.get('/rate/:token/:id(\\d+)/:rating(really|funny|not)', (req, res) => {
  const { token, id, rating } = req.params;
  const others = Object.keys(EMAIL_RATINGS).filter(r => r !== rating);
  const form = (r, label, cls) => `<form method="post" action="/rate/${encodeURIComponent(token)}/${id}/${r}"><button class="${cls}">${label}</button></form>`;
  res.send(emailLinkPage('Rate this joke',
    `<h1>${EMAIL_RATINGS[rating]}?</h1>${form(rating, 'Save my rating', '')}<p>Changed your mind?</p>` +
    others.map(r => form(r, EMAIL_RATINGS[r], 'alt')).join('')));
});

app.post('/rate/:token/:id(\\d+)/:rating(really|funny|not)', async (req, res) => {
  try {
    const { token, id, rating } = req.params;
    const result = await rateByToken(token, Number(id), rating);
    if (!result) return res.status(404).send(emailLinkPage('Link not working', '<h1>This link no longer works</h1><p>You can still rate jokes on the site.</p><br/><a href="/">Go to HaHa.com</a>'));
    const more = result.confirmed ? '' : `<p>Want the top 5 jokes every week?</p><form method="post" action="/confirm/${encodeURIComponent(token)}"><button>Yes, send me jokes</button></form>`;
    res.send(emailLinkPage('Rating saved', `<h1>Rating saved!</h1><p>${EMAIL_RATINGS[rating]}. It's in your HaHa.com ratings.</p>${more}<br/><a href="/">Go to HaHa.com</a>`));
  } catch (e) { res.status(500).send(emailLinkPage('Error', '<h1>Something went wrong</h1><p>Please try again.</p>')); }
});

// Mail apps with a one-click unsubscribe button send the POST directly.
app.get('/unsubscribe/:token', (_req, res) => {
  res.send(emailLinkPage('Unsubscribe', '<h1>Stop the weekly jokes?</h1><br/><form method="post"><button>Unsubscribe</button></form>'));
});

app.post('/unsubscribe/:token', async (req, res) => {
  try {
    await unsubscribeByToken(req.params.token);
    res.send(emailLinkPage('Unsubscribe', '<h1>You\'re unsubscribed</h1><p>You won\'t get the weekly digest any more.</p><br/><a href="/">Back to HaHa.com</a>'));
  } catch (e) { res.status(500).send(emailLinkPage('Unsubscribe', '<h1>Something went wrong</h1><p>Please try again.</p>')); }
});

// Log in, step 1: email a link. New addresses get one too, so the reply never tells
// whether an address has an account.
app.post('/api/login', loginLimiter, async (req, res) => {
  try {
    const email = cleanEmail(req.body.email);
    if (!email) return res.status(400).json({ error: 'Invalid email' });
    if (!isEmailConfigured()) return res.status(503).json({ error: 'Login is not available right now' });
    const token = await createLoginLink(email);
    if (!token) return res.status(429).json({ error: 'We already sent you a link. Check your inbox and spam, or try again in a minute.' });
    try {
      await sendLoginLink(email, siteUrl(req), token);
    } catch (e) {
      console.error('[Login] Could not send email:', e.message);
      await deleteLoginLink(token);
      return res.status(502).json({ error: 'We couldn\'t send the email. Please try again.' });
    }
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Step 2: the link in the email. The browser that asked for it is logged in straight away.
// Any other one gets a button, because mail scanners open links and would use them up.
app.get('/login/:token', (_req, res) => {
  res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  res.send(emailLinkPage('Log in', `<h1 id="title">Log in to HaHa.com</h1><p id="text">Your jokes and streak will be here too.</p><br/>
<button id="go">Log in</button><p><a id="home" href="/" hidden>Back to HaHa.com</a></p>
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
      location.replace('/');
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
</script>`));
});

app.post('/api/login/redeem', redeemLimiter, async (req, res) => {
  try {
    const session_id = await redeemLoginLink(req.body.token, req.sid);
    if (!session_id) return res.status(404).json({ error: 'This link no longer works' });
    res.json({ session_id });
  } catch (e) {
    console.error('[Login] Could not log in:', e.message);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  }
});

// Who is logged in, whether they get the weekly email, and their streak
app.get('/api/me', async (req, res) => {
  try {
    const account = await getAccount(req.sid);
    if (!account) return res.json({ email: null });
    let tz = String(req.query.tz || 'UTC');
    try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { tz = 'UTC'; }
    res.json({ ...account, streak: await getStreak(req.sid, tz) });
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

// Admin: view reports
app.get('/api/admin/reports', async (_req, res) => {
  try { res.json(await getReports()); }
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

// Admin: send weekly digest
app.post('/api/admin/digest', async (req, res) => {
  try {
    res.json(await sendDigest(siteUrl(req)));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: send the weekly email by itself, or not
app.get('/api/admin/auto-digest', async (_req, res) => {
  try { res.json({ on: await getAutoDigest() }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/auto-digest', async (req, res) => {
  try { await setAutoDigest(req.body.on === true); res.json({ on: await getAutoDigest() }); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Admin: the leaderboard, also while visitors can't see it yet
app.get('/api/admin/leaderboard', async (_req, res) => {
  try {
    const open = await isLeaderboardOpen();
    const { people, top } = await getLeaderboard('', 'all');
    res.json({ open, people, goal: LEADERBOARD_GOAL, top });
  } catch (e) { res.status(500).json({ error: e.message }); }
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
app.get('/share/:id(\\d+)', async (req, res) => {
  try {
    const joke = await getPublicJokeById(Number(req.params.id));
    if (!joke) return res.redirect('/');
    // No joke text here: link previews show it to anyone. The site asks for their age first.
    if (joke.is_nsfw) {
      return res.send(emailLinkPage('An 18+ joke', `<h1>🔞 This joke is for adults</h1><p>Are you 18 or older?</p><br/>
<a href="/?joke=${joke.id}">Open it on HaHa.com</a><br/><br/><a href="/">Show me the other jokes</a>`));
    }
    const title   = escHtml(joke.title || joke.category);
    const preview = joke.story.split('\n\n')[0].replace(/\n/g, ' ').substring(0, 220);
    const desc    = escHtml((preview + ' …' + joke.punchline).substring(0, 300));
    const url     = `${req.protocol}://${req.get('host')}/share/${joke.id}`;
    const schema  = jsonForScript({
      '@context': 'https://schema.org', '@type': 'Joke',
      name: joke.title || joke.category,
      text: (joke.story + ' ' + joke.punchline).substring(0, 500),
      url, inLanguage: 'en', genre: joke.category,
      author: { '@type': 'Organization', name: 'HaHa.com' }
    });
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<title>${title} — HaHa.com</title>
<meta name="description" content="${desc}"/>
<meta property="og:title" content="${title}"/>
<meta property="og:description" content="${desc}"/>
<meta property="og:url" content="${url}"/>
<meta property="og:site_name" content="HaHa.com"/>
<meta property="og:type" content="article"/>
<meta property="og:image" content="${req.protocol}://${req.get('host')}/api/jokes/${joke.id}/og-image"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="${title}"/>
<meta name="twitter:description" content="${desc}"/>
<meta name="twitter:image" content="${req.protocol}://${req.get('host')}/api/jokes/${joke.id}/og-image"/>
<meta name="theme-color" content="#ff3c6e"/>
<script type="application/ld+json">${schema}</script>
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
.brand{margin-bottom:4px;font-size:.8rem;color:#55557a;text-align:center;padding-top:16px}
</style>
</head>
<body>
<div>
  <div class="card">
    <div class="cat">${escHtml(joke.category)}</div>
    <h1>${title}</h1>
    <div class="story">${escHtml(joke.story.split('\n\n')[0]).replace(/\n/g,'<br>')}</div>
    <div class="punch">${escHtml(joke.punchline)}</div>
    <a class="cta" href="/?joke=${joke.id}">Read & Rate on HaHa.com &#8594;</a>
  </div>
  <p class="brand">HaHa.com — The World's Funniest Jokes</p>
</div>
</body>
</html>`);
  } catch (e) { res.redirect('/'); }
});

// OG image — SVG joke card (1200×630) for social previews
app.get('/api/jokes/:id(\\d+)/og-image', async (req, res) => {
  try {
    const joke = await getPublicJokeById(Number(req.params.id));
    if (!joke) return res.status(404).end();

    function esc(s) {
      return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
    }
    function wrap(text, maxCh) {
      const words = text.split(' ');
      const lines = [];
      let line = '';
      for (const w of words) {
        if ((line+' '+w).trim().length > maxCh) { if (line) lines.push(line.trim()); line = w; }
        else line = (line+' '+w).trim();
        if (lines.length >= 5) { lines[4] += '…'; break; }
      }
      if (line && lines.length < 5) lines.push(line.trim());
      return lines;
    }

    const storyLines = wrap(joke.is_nsfw ? 'This joke is for adults.' : joke.story.split('\n\n')[0], 55);
    const punchLines = wrap(joke.is_nsfw ? 'Open it on HaHa.com if you are 18 or older.' : joke.punchline, 55);
    const storyY = 220;
    const storySvg = storyLines.map((l,i) => `<text x="100" y="${storyY + i*34}" font-size="26" fill="#b8b8cc" font-family="Lato">${esc(l)}</text>`).join('');
    const punchStartY = storyY + storyLines.length * 34 + 24;
    const punchSvg = punchLines.map((l,i) => `<text x="116" y="${punchStartY + i*34}" font-size="26" fill="#ffb347" font-weight="bold" font-style="italic" font-family="Lato">${esc(l)}</text>`).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#08080f"/><stop offset="100%" stop-color="#12122a"/></linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#7b61ff"/><stop offset="50%" stop-color="#ff3c6e"/><stop offset="100%" stop-color="#ffb347"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="60" y="60" width="1080" height="510" rx="20" fill="#15152a" opacity="0.9"/>
  <rect x="60" y="60" width="1080" height="6" rx="3" fill="url(#bar)"/>
  <text x="100" y="150" font-size="18" font-weight="bold" fill="#7b61ff" font-family="Lato" letter-spacing="2" text-transform="uppercase">${esc((joke.category||'').toUpperCase())}</text>
  ${storySvg}
  <rect x="100" y="${punchStartY - 26}" width="4" height="${punchLines.length * 34 + 4}" fill="#ffb347" rx="2"/>
  ${punchSvg}
  <text x="1140" y="600" font-size="22" font-weight="bold" fill="#55557a" font-family="Lato" text-anchor="end">HaHa.com</text>
</svg>`;

    const png = new Resvg(svg, {
      font: { loadSystemFonts: false, fontFiles: OG_FONTS, defaultFontFamily: 'Lato' }
    }).render().asPng();
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.end(png);
  } catch(e) { res.status(500).end(); }
});

// Daily Joke of the Day page
app.get('/daily', async (req, res) => {
  try {
    const joke = await getDailyJoke();
    if (!joke) return res.redirect('/');
    const host     = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const dailyUrl = `${host}/daily`;
    const imgUrl   = `${host}/api/jokes/${joke.id}/og-image`;
    const dateStr  = new Date().toLocaleDateString('en-US', { weekday:'long', month:'long', day:'numeric', year:'numeric' });
    const title    = escHtml(joke.title || joke.category);
    const desc     = escHtml((joke.story.split('\n\n')[0].substring(0, 200) + ' … ' + joke.punchline).substring(0, 300));
    const schema   = jsonForScript({
      '@context': 'https://schema.org', '@type': 'Joke',
      name: 'Joke of the Day — ' + (joke.title || joke.category),
      text: (joke.story + ' ' + joke.punchline).substring(0, 500),
      url: dailyUrl, inLanguage: 'en', genre: joke.category,
      author: { '@type': 'Organization', name: 'HaHa.com' }
    });
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Joke of the Day — HaHa.com</title>
<meta name="description" content="${desc}"/>
<meta property="og:title" content="Joke of the Day — HaHa.com"/>
<meta property="og:description" content="${desc}"/>
<meta property="og:url" content="${dailyUrl}"/>
<meta property="og:site_name" content="HaHa.com"/>
<meta property="og:type" content="article"/>
<meta property="og:image" content="${imgUrl}"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="twitter:title" content="Joke of the Day — HaHa.com"/>
<meta name="twitter:description" content="${desc}"/>
<meta name="twitter:image" content="${imgUrl}"/>
<meta name="theme-color" content="#ff3c6e"/>
<script type="application/ld+json">${schema}</script>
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
.date{font-size:12px;color:#55557a;margin-bottom:14px}
.cat{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;
  color:#7b61ff;margin-bottom:10px}
h1{font-size:1.2rem;font-weight:900;color:#fff;margin-bottom:14px;line-height:1.3}
.story{color:#b8b8cc;line-height:1.8;font-size:.95rem;margin-bottom:14px}
.punch{white-space:pre-line;background:rgba(255,179,71,.07);border-left:3px solid #ffb347;border-radius:0 10px 10px 0;
  padding:14px 16px;color:#ffb347;font-weight:700;font-style:italic;line-height:1.5;margin-bottom:20px}
.countdown{font-size:.8rem;color:#55557a;margin-bottom:16px}
.countdown span{color:#b39ddb;font-weight:700}
.cta{display:inline-block;background:linear-gradient(135deg,#7b61ff,#ff3c6e);color:#fff;
  text-decoration:none;padding:12px 28px;border-radius:50px;font-weight:800;font-size:.95rem;margin-bottom:8px}
.brand{font-size:.8rem;color:#55557a;margin-top:12px}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="jotd">Joke of the Day</div>
    <div class="date">${dateStr}</div>
    <div class="cat">${escHtml(joke.category)}</div>
    <h1>${title}</h1>
    <div class="story">${escHtml(joke.story.split('\n\n')[0]).replace(/\n/g,'<br>')}</div>
    <div class="punch">${escHtml(joke.punchline)}</div>
    <div class="countdown">Next joke in <span id="timer">…</span></div>
    <a class="cta" href="/?joke=${joke.id}">Read & Rate on HaHa.com &#8594;</a>
  </div>
  <p class="brand">HaHa.com — The World's Funniest Jokes</p>
</div>
<script>
function tick() {
  const now = new Date(), midnight = new Date(now);
  midnight.setHours(24,0,0,0);
  const d = midnight - now;
  const h = Math.floor(d/3600000), m = Math.floor(d%3600000/60000), s = Math.floor(d%60000/1000);
  document.getElementById('timer').textContent = h+'h '+m+'m '+s+'s';
}
tick(); setInterval(tick, 1000);
</script>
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
  hide: id => decideScan(id, false)
};
app.post('/api/admin/scans/:action(approve|undo)-all', async (req, res) => {
  try { res.json(await SCAN_ACTIONS[req.params.action](null)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/admin/scans/:id(\\d+)/:action(approve|undo|skip|show|hide)', async (req, res) => {
  try { res.json(await SCAN_ACTIONS[req.params.action](parseInt(req.params.id))); }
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

// Admin: the recommendations for 100% matches: how many, accept them all, or undo that
app.get('/api/admin/duplicates/matches', async (_req, res) => {
  try { res.json(await getMatchStatus()); }
  catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/admin/duplicates/matches/:action(accept|undo)', async (req, res) => {
  try { res.json(await (req.params.action === 'accept' ? acceptMatches() : undoMatches())); }
  catch(e) { res.status(500).json({ error: e.message }); }
});

// Admin: AI review of pending duplicates
app.post('/api/admin/duplicates/ai-review', adminAuth, async (_req, res) => {
  try {
    const pairs = await getPendingDuplicates(20);
    if (!pairs.length) return res.json({ reviewed: 0 });
    const verdicts = await aiReviewDuplicates(pairs);
    for (const v of verdicts) {
      await updateDuplicateVerdict(v.id, v.verdict);
    }
    res.json({ reviewed: verdicts.length, verdicts });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Sitemap
app.get('/sitemap.xml', async (req, res) => {
  try {
    const ids  = await getAllJokeIds();
    const host = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const locs = ids.map(id => `  <url><loc>${host}/share/${id}</loc><changefreq>monthly</changefreq></url>`).join('\n');
    res.setHeader('Content-Type', 'application/xml');
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${host}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>\n  <url><loc>${host}/daily</loc><changefreq>daily</changefreq><priority>0.9</priority></url>\n${locs}\n</urlset>`);
  } catch(e) { res.status(500).end(); }
});

// Robots.txt
app.get('/robots.txt', (req, res) => {
  const host = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
  res.type('text/plain');
  res.send(`User-agent: *\nAllow: /\nDisallow: /admin.html\nDisallow: /api/admin/\nSitemap: ${host}/sitemap.xml\n`);
});

// Catch-all → SPA
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Boot ───────────────────────────────────────────────────────
initDb()
  .then(() => purgeHatefulJokes().catch(err => console.warn('[DB] Purge warning:', err.message)))
  .then(() => {
    startScraper(10 * 60 * 1000);   // scrape every 10 minutes
    setInterval(() => applyQuality().catch(err => console.warn('[DB] Quality bar:', err.message)), 60 * 60 * 1000); // new votes
    startDigestSchedule(siteUrl());  // off until switched on from the admin page
    app.listen(PORT, () => {
      console.log(`\n🎉  HaHa.com running at http://localhost:${PORT}`);
      console.log(`    Press Ctrl+C to stop.\n`);
    });
  })
  .catch(err => {
    console.error('[DB] Init failed:', err);
    process.exit(1);
  });
