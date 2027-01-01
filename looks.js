// The looks of the site, which visitor gets which one, and how each one does.
//
// A new visitor gets a random look out of the ones that are switched on, and keeps it. Somebody who
// picks another look themselves leaves the test at that moment. Switching a look on or off starts a
// new test, so that every look in a test had the same days and the same kind of visitors.
const crypto = require('crypto');
const { pool } = require('./db');

// "ready" means that it is built. Its files are public/looks/<id>.css and <id>.js, and "today" has none:
// it is index.html itself. The jokes, ratings, login and sharing in index.html serve every look.
const LOOKS = {
  today: { name: 'Classic', ready: true },
  club:  { name: 'Comedy club', ready: true },
  chat:  { name: 'Jokes text you', ready: true },
  wall:  { name: 'Refrigerator door', ready: false },
  doors: { name: 'Pick a door', ready: false }
};
const isLook = id => Object.hasOwn(LOOKS, id) && LOOKS[id].ready;
// Fewer visitors than this and the difference between two looks can easily be luck
const ENOUGH = 1100;
const TODAY = "(NOW() AT TIME ZONE 'America/New_York')::date";

async function initLooks() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS visitors (
      session_id TEXT PRIMARY KEY,
      first_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      look       TEXT NOT NULL,
      in_test    BOOLEAN NOT NULL,
      chosen     TEXT,
      chosen_at  TIMESTAMPTZ
    )
  `);
  // One line for each visitor and day (New York time)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS visits (
      session_id TEXT NOT NULL,
      day        DATE NOT NULL,
      phone      BOOLEAN NOT NULL,
      came_from  TEXT,
      shares     INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (session_id, day)
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_visits_day ON visits(day)');
  await loadOpen();
}

// ── Which looks are on ────────────────────────────────────────
let open = ['today'];
async function loadOpen() {
  const { rows: [r] } = await pool.query("SELECT value FROM app_settings WHERE key = 'looks_open'");
  const saved = r ? JSON.parse(r.value).filter(isLook) : [];
  open = saved.length ? saved : ['today'];
}
const openLooks = () => open.map(id => ({ id, name: LOOKS[id].name }));
const isOpen = id => open.includes(id);

async function switchLook(id, on) {
  if (!isLook(id)) return { error: "That look isn't built yet" };
  const next = Object.keys(LOOKS).filter(l => l === id ? on : isOpen(l));
  if (!next.length) return { error: 'At least one look has to stay on' };
  if (next.join() !== open.join()) {
    await pool.query(`
      INSERT INTO app_settings (key, value) VALUES ('looks_open', $1), ('looks_since', NOW()::text)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    `, [JSON.stringify(next)]);
    open = next;
  }
  return { ok: true };
}

// ── Visitors ──────────────────────────────────────────────────
const randomLook = () => open[crypto.randomInt(open.length)];

// Counts the visit, once a day, and answers with the look this visitor should see. "served" is the
// look the page came with, which was picked at random for a browser we hadn't seen.
async function countVisit(sessionId, { served, phone, cameFrom }) {
  const look = isOpen(served) ? served : randomLook();
  // Somebody who rated jokes before the counter existed isn't new and would spoil the test
  await pool.query(`
    INSERT INTO visitors (session_id, look, in_test)
    SELECT $1, CASE WHEN old THEN $4 ELSE $2 END, $3 AND NOT old
    FROM (SELECT EXISTS (SELECT 1 FROM user_ratings WHERE session_id = $1) AS old) o
    ON CONFLICT DO NOTHING
  `, [sessionId, look, open.length > 1, isOpen('today') ? 'today' : look]);
  await pool.query(`
    INSERT INTO visits (session_id, day, phone, came_from) VALUES ($1, ${TODAY}, $2, $3) ON CONFLICT DO NOTHING
  `, [sessionId, !!phone, cameFrom || null]);
  return lookOf(sessionId);
}

async function lookOf(sessionId) {
  const { rows: [v] } = await pool.query('SELECT look, chosen FROM visitors WHERE session_id = $1', [sessionId]);
  return [v?.chosen, v?.look, 'today'].find(id => id && isOpen(id)) || open[0];
}

async function chooseLook(sessionId, id) {
  if (!isOpen(id)) return false;
  const { rowCount } = await pool.query(`
    UPDATE visitors SET chosen = $2, chosen_at = COALESCE(chosen_at, NOW()) WHERE session_id = $1
  `, [sessionId, id]);
  return rowCount > 0;
}

async function countShare(sessionId) {
  await pool.query(`UPDATE visits SET shares = shares + 1 WHERE session_id = $1 AND day = ${TODAY}`, [sessionId]);
}

// Logging in gives the browser the account's session id. It is still the same person, not a new visitor.
async function moveVisitor(from, to) {
  if (!from || !to || from === to) return;
  // Unless the browser belonged to somebody else's account
  const { rowCount: other } = await pool.query('SELECT 1 FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL', [from]);
  if (other) return;
  await pool.query('UPDATE visitors SET session_id = $2 WHERE session_id = $1 AND NOT EXISTS (SELECT 1 FROM visitors WHERE session_id = $2)', [from, to]);
  await pool.query('DELETE FROM visitors WHERE session_id = $1', [from]);
  await pool.query(`
    INSERT INTO visits (session_id, day, phone, came_from, shares)
    SELECT $2, day, phone, came_from, shares FROM visits WHERE session_id = $1
    ON CONFLICT (session_id, day) DO UPDATE SET shares = visits.shares + EXCLUDED.shares
  `, [from, to]);
  await pool.query('DELETE FROM visits WHERE session_id = $1', [from]);
}

// Where somebody came from, for the admin page: a name we put in the link (?utm_source=instagram),
// or else the site they were on
const OWN_PAGES = { share: 'A joke somebody shared', likes: "A person's page of liked jokes", jokes: 'Our joke topic pages', dad: 'Our dad jokes page', daily: 'Our joke of the day page' };
function cameFrom(source, referrer, host) {
  const name = String(source || '').toLowerCase().replace(/[^a-z0-9 ._-]/g, '').trim().slice(0, 40);
  if (name) return name;
  let url;
  try { url = new URL(String(referrer)); } catch (e) { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  if (url.host === host) return OWN_PAGES[url.pathname.split('/')[1]] || null;
  return url.hostname.replace(/^(www|m|l|lm)\./, '').slice(0, 60);
}

// ── Numbers for the admin page ────────────────────────────────
async function getLookReport() {
  const [days, sources, [total], scores, [since]] = (await Promise.all([
    pool.query(`
      SELECT to_char(d, 'YYYY-MM-DD') AS day, COUNT(v.session_id)::int AS visitors,
             COUNT(*) FILTER (WHERE v.phone)::int AS phones,
             COUNT(*) FILTER (WHERE (p.first_seen AT TIME ZONE 'America/New_York')::date = d)::int AS new
      FROM generate_series(GREATEST(${TODAY} - 13, (SELECT MIN(day) FROM visits)), ${TODAY}, '1 day') d
      LEFT JOIN visits v ON v.day = d LEFT JOIN visitors p ON p.session_id = v.session_id
      GROUP BY d ORDER BY d DESC
    `),
    pool.query(`
      SELECT COALESCE(came_from, 'Typed the address or unknown') AS name, COUNT(DISTINCT session_id)::int AS visitors
      FROM visits WHERE day > ${TODAY} - 14 GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8
    `),
    pool.query('SELECT COUNT(*)::int AS n FROM visitors'),
    // Only what somebody did before picking a look themselves counts for the look they were given.
    // Coming back is asked of people whose week is over.
    pool.query(`
      WITH t AS (
        SELECT session_id, look, first_seen, chosen_at, (first_seen AT TIME ZONE 'America/New_York')::date AS day1,
               COALESCE(chosen_at, 'infinity') AS until
        FROM visitors
        WHERE in_test AND first_seen >= (SELECT value::timestamptz FROM app_settings WHERE key = 'looks_since')
      ), p AS (
        SELECT t.*, ${TODAY} - day1 > 7 AS week_over,
          (SELECT COUNT(*) FROM user_ratings r WHERE r.session_id = t.session_id AND r.rating <> 'skip'
            AND r.rated_at < t.until) AS rated,
          EXISTS (SELECT 1 FROM visits v WHERE v.session_id = t.session_id AND v.shares > 0
            AND (t.chosen_at IS NULL OR v.day < (t.chosen_at AT TIME ZONE 'America/New_York')::date)) AS shared,
          EXISTS (SELECT 1 FROM email_subscribers e WHERE e.session_id = t.session_id
            AND e.logged_in_at >= t.first_seen AND e.logged_in_at < t.until) AS joined,
          EXISTS (SELECT 1 FROM visits v WHERE v.session_id = t.session_id AND v.day > t.day1 AND v.day <= t.day1 + 7
            AND (t.chosen_at IS NULL OR v.day < (t.chosen_at AT TIME ZONE 'America/New_York')::date)) AS back
        FROM t
      )
      SELECT look, COUNT(*)::int AS visitors, ROUND(AVG(rated), 1)::float AS rated,
             COUNT(*) FILTER (WHERE shared)::int AS shared, COUNT(*) FILTER (WHERE joined)::int AS joined,
             COUNT(*) FILTER (WHERE week_over)::int AS week_over,
             COUNT(*) FILTER (WHERE week_over AND back)::int AS back,
             COUNT(*) FILTER (WHERE chosen_at IS NOT NULL)::int AS switched
      FROM p GROUP BY look
    `),
    pool.query("SELECT value FROM app_settings WHERE key = 'looks_since'")
  ])).map(r => r.rows);
  const { rows: picked } = await pool.query('SELECT chosen, COUNT(*)::int AS n FROM visitors WHERE chosen IS NOT NULL GROUP BY 1');
  return {
    total: total.n, days, sources, since: since?.value || null, enough: ENOUGH, testing: open.length > 1,
    looks: Object.entries(LOOKS).map(([id, l]) => ({
      id, name: l.name, ready: l.ready, on: isOpen(id),
      picked: picked.find(p => p.chosen === id)?.n || 0,
      ...(scores.find(s => s.look === id) || { visitors: 0, rated: null, shared: 0, joined: 0, week_over: 0, back: 0, switched: 0 })
    }))
  };
}

module.exports = { LOOKS, isLook, isOpen, initLooks, openLooks, switchLook, randomLook, countVisit, lookOf, chooseLook, countShare, moveVisitor, cameFrom, getLookReport };
