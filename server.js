const express = require('express');
const path    = require('path');
const { v4: uuid } = require('uuid');
const {
  initDb, insertJoke, getNextJoke, rateJoke,
  getRatedJokes, getTopJokes,
  getStats, getCategories, getTotalCount,
  searchJokes, getJokeById, getDailyJoke,
  getAdminStats, getAdminJokes, updateJoke, archiveJoke, deleteJoke,
  reportJoke, getReports, resolveReport,
  getTrendingJokes, getRelatedJokes,
  subscribeEmail, getSubscribers, getSessionForEmail
} = require('./db');
const { startScraper, scrapeOnce } = require('./scraper');
const { sendDigest } = require('./mailer');

const app  = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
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
app.post('/api/jokes/submit', async (req, res) => {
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
app.post('/api/jokes/:id(\\d+)/report', async (req, res) => {
  try {
    await reportJoke(req.sid, Number(req.params.id), req.body.reason || '');
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Email subscribe
app.post('/api/subscribe', async (req, res) => {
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
<meta name="twitter:card" content="summary"/>
<meta name="twitter:title" content="${title}"/>
<meta name="twitter:description" content="${desc}"/>
<meta name="theme-color" content="#ff3c6e"/>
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

// Catch-all → SPA
app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ── Boot ───────────────────────────────────────────────────────
initDb()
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
