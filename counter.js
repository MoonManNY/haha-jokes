// Keeps what visitors do on the site, so that we can see what works (the browser's side is public/counter.js).
//
// events         one line for everything somebody sees, plays, presses or stops doing
// daily_numbers  the site's totals, one line for each number and day, so any two days can be compared
// joke_changes   every change to a joke's text or place, with what it was before
//
// Never stored: names, email addresses, IP addresses, or what somebody types in a box (only search words).
const { pool } = require('./db');
const { adminName } = require('./admin-ratings');

const MAX_EVENTS = 200; // in one message
const NY_DAY = "(NOW() AT TIME ZONE 'America/New_York')::date";

async function initCounter() {
  // No link to the jokes table: what happened to a joke stays, also after the joke is deleted.
  // page and n together make a line unique, so a message that is sent twice counts once.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS events (
      page       TEXT        NOT NULL,
      n          INTEGER     NOT NULL,
      at         TIMESTAMPTZ NOT NULL,
      session_id TEXT,
      visit      TEXT,
      kind       TEXT        NOT NULL,
      joke_id    INTEGER,
      place      TEXT,
      item       TEXT,
      ms         INTEGER,
      extra      JSONB,
      PRIMARY KEY (page, n)
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_events_joke ON events(joke_id, kind) WHERE joke_id IS NOT NULL');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_events_kind ON events(kind, at)');
  await pool.query('CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id, at)');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS daily_numbers (
      day   DATE NOT NULL,
      name  TEXT NOT NULL,
      value DOUBLE PRECISION NOT NULL,
      PRIMARY KEY (day, name)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_changes (
      id      BIGSERIAL PRIMARY KEY,
      joke_id INTEGER     NOT NULL,
      at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      was     JSONB       NOT NULL,
      became  JSONB       NOT NULL
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS idx_joke_changes ON joke_changes(joke_id, at)');
  await watchJokes();
}

// The database itself notes each change, whichever part of the site makes it
const WATCHED = ['title', 'safe_title', 'story', 'punchline', 'category', 'no_punch', 'is_nsfw', 'is_archived', 'is_pending',
  'is_waiting', 'is_held', 'is_low', 'removed_at'];
async function watchJokes() {
  const pick = row => `jsonb_build_object(${WATCHED.map(c => `'${c}', ${row}.${c}`).join(', ')})`;
  await pool.query(`
    CREATE OR REPLACE FUNCTION note_joke_change() RETURNS trigger AS $$
    DECLARE a JSONB := ${pick('OLD')}; b JSONB := ${pick('NEW')};
    BEGIN
      INSERT INTO joke_changes (joke_id, was, became)
      SELECT NEW.id, jsonb_object_agg(k, a->k), jsonb_object_agg(k, b->k) FROM jsonb_object_keys(a) k WHERE a->k IS DISTINCT FROM b->k;
      RETURN NULL;
    END $$ LANGUAGE plpgsql
  `);
  // Making the trigger locks the jokes for a moment, so only the first time
  const { rowCount } = await pool.query("SELECT 1 FROM pg_trigger WHERE tgname = 'joke_change' AND tgrelid = 'jokes'::regclass");
  if (rowCount) return;
  await pool.query(`
    CREATE TRIGGER joke_change AFTER UPDATE OF ${WATCHED.join(', ')} ON jokes FOR EACH ROW
    WHEN ((${WATCHED.map(c => `OLD.${c}`)}) IS DISTINCT FROM (${WATCHED.map(c => `NEW.${c}`)}))
    EXECUTE FUNCTION note_joke_change()
  `);
}

// ── What the browser sends ────────────────────────────────────
const EMAIL = /[^\s@"'<>]+(?:@|%40)[^\s@"'<>]+/gi;
const text = (v, max) => typeof v === 'string' && v ? v.replace(/\u0000/g, '').replace(EMAIL, '[email]').slice(0, max).toWellFormed() : null; // a halved emoji would stop the database
const whole = (v, max) => Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), max) : null;
const id = v => typeof v === 'string' && /^[\w-]{8,64}$/.test(v) ? v : null;

// Search words may hold something private: a phone number or an address is left out
const searchWords = q => (/\d{6,}|\d[\d\s().-]{7,}\d/.test(q) ? '[number]' : q).toLowerCase();

function cleanExtra(extra) {
  if (!extra || typeof extra !== 'object' || Array.isArray(extra)) return null;
  const out = {};
  for (const [k, v] of Object.entries(extra).slice(0, 40)) {
    if (!/^[a-z_]{1,24}$/.test(k)) continue;
    if (typeof v === 'boolean' || Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'string' && v) out[k] = text(k === 'q' ? searchWords(v) : v, 200);
  }
  return Object.keys(out).length ? out : null;
}

// ago: milliseconds before now, so that a wrong clock on somebody's phone doesn't matter
function cleanEvents(body, now = Date.now()) {
  const page = id(body?.page), visit = id(body?.visit), session = id(body?.sid);
  if (!page || !session || !Array.isArray(body.events)) return [];
  return body.events.slice(0, MAX_EVENTS).flatMap(e => {
    if (!e || !/^[a-z_]{2,24}$/.test(e.kind) || !Number.isInteger(e.n) || e.n < 0 || e.n > 1e6) return [];
    return [{
      page, n: e.n, at: new Date(now - (whole(e.ago, 30 * 864e5) || 0)), session, visit, kind: e.kind,
      joke: Number.isInteger(e.joke) && e.joke > 0 && e.joke < 2 ** 31 ? e.joke : null,
      place: text(e.place, 40), item: text(e.item, 120), ms: whole(e.ms, 864e5), extra: cleanExtra(e.extra)
    }];
  });
}

async function saveEvents(events) {
  if (!events.length) return;
  const col = key => events.map(e => e[key]);
  await pool.query(`
    INSERT INTO events (page, n, at, session_id, visit, kind, joke_id, place, item, ms, extra)
    SELECT * FROM UNNEST($1::text[], $2::int[], $3::timestamptz[], $4::text[], $5::text[], $6::text[], $7::int[], $8::text[], $9::text[], $10::int[], $11::jsonb[])
    ON CONFLICT DO NOTHING
  `, [...['page', 'n', 'at', 'session', 'visit', 'kind', 'joke', 'place', 'item', 'ms'].map(col), events.map(e => e.extra && JSON.stringify(e.extra))]);
}

// So that Dad doesn't tell somebody the same joke twice (see nonstop.js)
async function dadJokesHeard(session) {
  const { rows } = await pool.query(
    "SELECT DISTINCT joke_id FROM events WHERE session_id = $1 AND kind = 'punchline' AND place IN ('dad', 'nonstop', 'car', 'game', 'subject') AND joke_id IS NOT NULL", [session]);
  return rows.map(r => r.joke_id);
}

// What the browser says about itself in every request, in a few plain words
function device(agent = '') {
  const first = (list, other) => (list.find(([test]) => test.test(agent)) || [, other])[1];
  return {
    device: /iPad|Tablet|Android(?!.*Mobi)/i.test(agent) ? 'tablet' : /Mobi|iPhone|Android/i.test(agent) ? 'phone' : 'computer',
    system: first([[/iPhone|iPad/, 'iOS'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'ChromeOS'], [/Mac OS/, 'macOS'], [/Linux/, 'Linux']], 'other'),
    browser: first([[/Instagram/, 'Instagram app'], [/FBAN|FBAV/, 'Facebook app'], [/TikTok|musical_ly|BytedanceWebview/i, 'TikTok app'], [/Edg/, 'Edge'], [/OPR/, 'Opera'],
      [/SamsungBrowser/, 'Samsung'], [/Firefox|FxiOS/, 'Firefox'], [/CriOS|Chrome/, 'Chrome'], [/Safari/, 'Safari']], 'other')
  };
}

// ── What the server sees itself ───────────────────────────────
// Links in our emails, and everything done on the admin page
let count = 0;
const boot = `server-${Date.now().toString(36)}-${process.pid}`;
const note = (kind, { joke = null, item = null, extra = null, session = null } = {}) =>
  saveEvents([{ page: boot, n: count++, at: new Date(), session, visit: null, kind, joke, place: 'server', item, ms: null, extra }]);

function watchActions(req, res, next) {
  if (!['POST', 'DELETE'].includes(req.method)) return next();
  res.on('finish', () => {
    if (res.statusCode >= 400 || !req.route || typeof req.route.path !== 'string') return;
    const path = req.route.path.replace(/\([^)]*\)/g, '');
    const kind = /^\/api\/(admin|owner)\//.test(path) ? 'admin' : /^\/(confirm|rate|unsubscribe)\//.test(path) ? 'email_link'
      : path === '/api/login/redeem' ? 'login' : null;
    if (!kind) return;
    const { token, id: joke, ...params } = req.params;
    const isJoke = /jokes\/:id|scans\/:id|^\/rate\//.test(path);
    // Only the admin's own choices are kept in full. Emails are taken out by text()
    const said = kind === 'admin' && req.body && Object.keys(req.body).length ? { body: text(JSON.stringify(req.body), 2000) } : {};
    const extra = { ...(kind === 'admin' && { by: adminName(req) }), ...params, ...(!isJoke && joke && { id: joke }), ...said };
    note(kind, { joke: isJoke ? Number(joke) : null, item: `${req.method} ${path}`, extra: Object.keys(extra).length ? extra : null })
      .catch(e => console.warn('[Counter]', e.message));
  });
  next();
}

// ── One person's lines ────────────────────────────────────────
// Logging in gives the browser the account's session id (see looks.moveVisitor)
async function moveEvents(from, to) {
  if (!from || !to || from === to) return;
  const { rowCount: other } = await pool.query('SELECT 1 FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL', [from]);
  if (!other) await pool.query('UPDATE events SET session_id = $2 WHERE session_id = $1', [from, to]);
}

// Everything the counter knows about one browser. Their ratings and account are not part of it.
async function eraseVisitor(session) {
  await pool.query('DELETE FROM visits WHERE session_id = $1', [session]);
  await pool.query('DELETE FROM visitors WHERE session_id = $1', [session]);
  return (await pool.query('DELETE FROM events WHERE session_id = $1', [session])).rowCount;
}

// ── The site's totals, kept for each day ──────────────────────
// The last count of a day stays. A number that is added later simply starts later.
const NUMBERS = {
  jokes_total: 'SELECT COUNT(*) FROM jokes',
  jokes_live: 'SELECT COUNT(*) FROM jokes WHERE is_archived = 0 AND is_held = 0 AND is_low = 0',
  jokes_live_adult: 'SELECT COUNT(*) FROM jokes WHERE is_archived = 0 AND is_held = 0 AND is_low = 0 AND is_nsfw = 1',
  jokes_low: 'SELECT COUNT(*) FROM jokes WHERE is_low = 1',
  jokes_held: 'SELECT COUNT(*) FROM jokes WHERE is_held = 1',
  jokes_waiting: 'SELECT COUNT(*) FROM jokes WHERE is_waiting = 1',
  jokes_sent_in_waiting: 'SELECT COUNT(*) FROM jokes WHERE is_pending = 1',
  jokes_removed: 'SELECT COUNT(*) FROM jokes WHERE removed_at IS NOT NULL',
  jokes_read: 'SELECT COUNT(*) FROM joke_scans',
  ratings_really: "SELECT COUNT(*) FROM user_ratings WHERE rating = 'really'",
  ratings_funny: "SELECT COUNT(*) FROM user_ratings WHERE rating = 'funny'",
  ratings_not: "SELECT COUNT(*) FROM user_ratings WHERE rating = 'not'",
  ratings_skip: "SELECT COUNT(*) FROM user_ratings WHERE rating = 'skip'",
  ratings_left_out: 'SELECT COUNT(*) FROM user_ratings WHERE NOT counted',
  raters: "SELECT COUNT(DISTINCT session_id) FROM user_ratings WHERE rating <> 'skip' AND counted",
  visitors_total: 'SELECT COUNT(*) FROM visitors',
  visitors_today: `SELECT COUNT(*) FROM visits WHERE day = ${NY_DAY}`,
  members: 'SELECT COUNT(*) FROM email_subscribers WHERE logged_in_at IS NOT NULL',
  weekly_readers: 'SELECT COUNT(*) FROM email_subscribers WHERE active = 1 AND confirmed_at IS NOT NULL',
  nicknames: 'SELECT COUNT(*) FROM players',
  pages_open: 'SELECT COUNT(*) FROM players WHERE page_on = 1',
  follows: 'SELECT COUNT(*) FROM follows',
  jokes_emailed: 'SELECT COUNT(*) FROM joke_emails',
  reports: 'SELECT COUNT(*) FROM reports',
  duplicates_waiting: "SELECT COUNT(*) FROM potential_duplicates WHERE status = 'pending'",
  listens: 'SELECT COALESCE(SUM(presses), 0) FROM joke_listens',
  listens_finished: 'SELECT COALESCE(SUM(finished), 0) FROM joke_listens',
  events: 'SELECT COUNT(*) FROM events',
  database_bytes: 'SELECT pg_database_size(current_database())'
};

async function keepDailyNumbers(more = {}) {
  for (const [name, sql] of Object.entries({ ...NUMBERS, ...more })) {
    try {
      await pool.query(`
        INSERT INTO daily_numbers (day, name, value) SELECT ${NY_DAY}, $1, (${typeof sql === 'number' ? '$2::float8' : sql})
        ON CONFLICT (day, name) DO UPDATE SET value = EXCLUDED.value
      `, typeof sql === 'number' ? [name, sql] : [name]);
    } catch (e) { console.warn(`[Counter] ${name}:`, e.message); } // one number must not stop the others
  }
}

module.exports = { NUMBERS, initCounter, cleanEvents, saveEvents, device, watchActions, moveEvents, eraseVisitor, keepDailyNumbers, dadJokesHeard };
