const express   = require('express');
const path      = require('path');
const { v4: uuid } = require('uuid');
const rateLimit = require('express-rate-limit');
const { Resvg }  = require('@resvg/resvg-js');
const { aiReviewDuplicates } = require('./deduplicator');
const {
  initDb, insertJoke, getNextJoke, rateJoke,
  getRatedJokes, getTopJokes,
  getStats, getCategories, getTotalCount,
  searchJokes, getJokeById, getDailyJoke,
  getAdminStats, getAdminJokes, updateJoke, archiveJoke, deleteJoke,
  reportJoke, getReports, resolveReport,
  getTrendingJokes, getRelatedJokes,
  subscribeEmail, getSubscribers, getSessionForEmail,
  getAllJokeIds, purgeHatefulJokes,
  scanForDuplicates, getPendingDuplicates, resolveDuplicate, updateDuplicateVerdict
} = require('./db');
const { startScraper, scrapeOnce } = require('./scraper');
const { sendDigest } = require('./mailer');

const app  = express();
const PORT = process.env.PORT || 3000;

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

// ── Rate limiters ─────────────────────────────────────────────
const submitLimiter    = rateLimit({ windowMs: 60*60*1000, max: 5,  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many submissions — try again later' } });
const reportLimiter    = rateLimit({ windowMs: 60*60*1000, max: 20, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many reports — try again later' } });
const subscribeLimiter = rateLimit({ windowMs: 60*60*1000, max: 5,  standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests — try again later' } });

app.use(express.json());
app.use('/admin.html', adminAuth);
app.use(express.static(path.join(__dirname, 'public')));

// ── Session middleware ─────────────────────────────────────────
app.use((req, _res, next) => {
  req.sid = req.headers['x-session-id'] || uuid();
  next();
});

// ── API ────────────────────────────────────────────────────────

// Next joke to show
app.get('/api/jokes/next', async (req, res) => {
  try {
    const showNsfw   = req.query.nsfw === '1';
    const categories = req.query.categories
      ? req.query.categories.split(',').map(c => c.trim()).filter(Boolean)
      : null;
    const joke = await getNextJoke(req.sid, req.query.category || null, showNsfw, categories);
    if (!joke) return res.json({ done: true });
    res.json(joke);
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

// My Laughs — jokes rated funny or really
app.get('/api/jokes/rated', async (req, res) => {
  try { res.json(await getRatedJokes(req.sid)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Top rated by community
app.get('/api/jokes/top', async (req, res) => {
  try { res.json(await getTopJokes(Number(req.query.limit) || 50)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Stats for this session
app.get('/api/stats', async (req, res) => {
  try { res.json(await getStats(req.sid)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Category list
app.get('/api/categories', async (_req, res) => {
  try { res.json(await getCategories()); }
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
    res.json(await searchJokes(q, req.sid));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Joke of the Day
app.get('/api/jokes/daily', async (_req, res) => {
  try { res.json(await getDailyJoke()); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Submit a joke
app.post('/api/jokes/submit', submitLimiter, async (req, res) => {
  try {
    const { story, punchline, category } = req.body;
    if (!story || story.trim().length < 20) return res.status(400).json({ error: 'Story must be at least 20 characters' });
    if (!punchline || punchline.trim().length < 5) return res.status(400).json({ error: 'Punchline too short' });
    const title = story.trim().split(' ').slice(0, 9).join(' ');
    const id = await insertJoke({
      external_id: `submit_${req.sid}_${Date.now()}`,
      source: 'community', category: category || 'Misc',
      title, story: story.trim(), punchline: punchline.trim(),
      is_hot: false, is_nsfw: false
    });
    if (!id) return res.status(409).json({ error: 'A similar joke already exists!' });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Get joke by ID (for sharing)
app.get('/api/jokes/:id(\\d+)', async (req, res) => {
  try {
    const joke = await getJokeById(Number(req.params.id));
    if (!joke) return res.status(404).json({ error: 'Not found' });
    res.json(joke);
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
  try { res.json(await getTrendingJokes(48, 20)); }
  catch (e) { res.status(500).json({ error: e.message }); }
});

// Related jokes
app.get('/api/jokes/:id(\\d+)/related', async (req, res) => {
  try {
    const joke = await getJokeById(Number(req.params.id));
    if (!joke) return res.json([]);
    res.json(await getRelatedJokes(joke.id, joke.category, req.sid, 3));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Report a joke
app.post('/api/jokes/:id(\\d+)/report', reportLimiter, async (req, res) => {
  try {
    await reportJoke(req.sid, Number(req.params.id), req.body.reason || '');
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Email subscribe
app.post('/api/subscribe', subscribeLimiter, async (req, res) => {
  try {
    const email = (req.body.email || '').toLowerCase().trim();
    if (!email || !email.includes('@')) return res.status(400).json({ error: 'Invalid email' });
    await subscribeEmail(email, req.sid);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Restore session by email
app.post('/api/auth/restore', async (req, res) => {
  try {
    const email = (req.body.email || '').toLowerCase().trim();
    if (!email || !email.includes('@')) return res.status(400).json({ error: 'Invalid email' });
    const session_id = await getSessionForEmail(email);
    if (!session_id) return res.json({ found: false });
    res.json({ found: true, session_id });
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
app.post('/api/admin/digest', async (_req, res) => {
  try {
    const [subs, top] = await Promise.all([getSubscribers(), getTopJokes(10)]);
    if (subs.length === 0) return res.json({ sent: 0, message: 'No subscribers' });
    const results = await sendDigest(subs, top);
    const sent = results.filter(r => r.ok).length;
    res.json({ sent, total: subs.length, results });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Shared joke page — proper OG meta tags for social link previews
app.get('/share/:id(\\d+)', async (req, res) => {
  try {
    const joke = await getJokeById(Number(req.params.id));
    if (!joke) return res.redirect('/');
    const title   = (joke.title || joke.category).replace(/"/g, '&quot;');
    const preview = joke.story.split('\n\n')[0].replace(/\n/g, ' ').substring(0, 220);
    const desc    = (preview + ' …' + joke.punchline).substring(0, 300).replace(/"/g, '&quot;');
    const url     = `${req.protocol}://${req.get('host')}/share/${joke.id}`;
    const schema  = JSON.stringify({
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
.punch{background:rgba(255,179,71,.07);border-left:3px solid #ffb347;border-radius:0 10px 10px 0;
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
    <div class="cat">${joke.category}</div>
    <h1>${title}</h1>
    <div class="story">${joke.story.split('\n\n')[0].replace(/\n/g,'<br>')}</div>
    <div class="punch">${joke.punchline}</div>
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
    const joke = await getJokeById(Number(req.params.id));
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

    const storyLines = wrap(joke.story.split('\n\n')[0], 55);
    const punchLines = wrap(joke.punchline, 55);
    const storyY = 220;
    const storySvg = storyLines.map((l,i) => `<text x="60" y="${storyY + i*34}" font-size="26" fill="#b8b8cc" font-family="system-ui,sans-serif">${esc(l)}</text>`).join('');
    const punchStartY = storyY + storyLines.length * 34 + 24;
    const punchSvg = punchLines.map((l,i) => `<text x="72" y="${punchStartY + i*34}" font-size="26" fill="#ffb347" font-weight="bold" font-style="italic" font-family="system-ui,sans-serif">${esc(l)}</text>`).join('');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#08080f"/><stop offset="100%" stop-color="#12122a"/></linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#7b61ff"/><stop offset="50%" stop-color="#ff3c6e"/><stop offset="100%" stop-color="#ffb347"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="60" y="60" width="1080" height="510" rx="20" fill="#15152a" opacity="0.9"/>
  <rect x="60" y="60" width="1080" height="6" rx="3" fill="url(#bar)"/>
  <text x="60" y="150" font-size="18" font-weight="bold" fill="#7b61ff" font-family="system-ui,sans-serif" letter-spacing="2" text-transform="uppercase">${esc((joke.category||'').toUpperCase())}</text>
  ${storySvg}
  <rect x="60" y="${punchStartY - 14}" width="4" height="${punchLines.length * 34 + 4}" fill="#ffb347" rx="2"/>
  ${punchSvg}
  <text x="1140" y="600" font-size="22" font-weight="bold" fill="#55557a" font-family="system-ui,sans-serif" text-anchor="end">HaHa.com</text>
</svg>`;

    const png = new Resvg(svg, { font: { loadSystemFonts: false } }).render().asPng();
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
    const title    = (joke.title || joke.category).replace(/"/g, '&quot;');
    const desc     = (joke.story.split('\n\n')[0].substring(0, 200) + ' … ' + joke.punchline).substring(0, 300).replace(/"/g, '&quot;');
    const schema   = JSON.stringify({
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
.punch{background:rgba(255,179,71,.07);border-left:3px solid #ffb347;border-radius:0 10px 10px 0;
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
    <div class="cat">${joke.category}</div>
    <h1>${title}</h1>
    <div class="story">${joke.story.split('\n\n')[0].replace(/\n/g,'<br>')}</div>
    <div class="punch">${joke.punchline}</div>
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

// Admin: resolve a duplicate pair (keep_a, keep_b, dismiss)
app.post('/api/admin/duplicates/:id/resolve', adminAuth, async (req, res) => {
  try {
    const { action, keepId } = req.body;
    await resolveDuplicate(Number(req.params.id), action, keepId);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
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
    app.listen(PORT, () => {
      console.log(`\n🎉  HaHa.com running at http://localhost:${PORT}`);
      console.log(`    Press Ctrl+C to stop.\n`);
    });
  })
  .catch(err => {
    console.error('[DB] Init failed:', err);
    process.exit(1);
  });
