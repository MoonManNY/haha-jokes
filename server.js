const express = require('express');
const path    = require('path');
const { v4: uuid } = require('uuid');
const {
  initDb, getNextJoke, rateJoke,
  getRatedJokes, getTopJokes,
  getStats, getCategories, getTotalCount,
  searchJokes
} = require('./db');
const { startScraper, scrapeOnce } = require('./scraper');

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
    const showNsfw = req.query.nsfw === '1';
    const joke = await getNextJoke(req.sid, req.query.category || null, showNsfw);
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

// Admin: trigger a manual scrape
app.post('/api/admin/scrape', async (_req, res) => {
  res.json({ started: true });
  await scrapeOnce();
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
