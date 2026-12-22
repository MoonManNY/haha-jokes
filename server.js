const express = require('express');
const path    = require('path');
const { v4: uuid } = require('uuid');
const {
  initDb, insertJoke, getNextJoke, rateJoke,
  getRatedJokes, getTopJokes,
  getStats, getCategories, getTotalCount,
  searchJokes, getJokeById, getDailyJoke,
  getAdminStats, getAdminJokes, updateJoke, archiveJoke, deleteJoke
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
