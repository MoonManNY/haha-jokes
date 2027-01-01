const { Pool } = require('pg');
const crypto   = require('crypto');
const classics = require('./classics');
const { madeUpName } = require('./leaderboard');
const { cleanJoke, isVisible } = require('./cleanup');
const { categoryName } = require('./categories');
const { safeTitle, withSafeTitle } = require('./titles');
const { asShown } = require('./whole');
const keptChuckNorris  = require('./chuck-norris');
const handEdits        = require('./hand-edits');
const putBackJokes     = require('./put-back');
const strongJokes      = require('./strong-jokes');
const jokeScans = require('./joke-scans.json');
const dadJokes = require('./dad-jokes.json'); // the 200 John chose from icanhazdadjoke.com, with their scans
const pickedJokes = require('./picked-jokes.json'); // widely told jokes for subjects that had too few, the same way
const readyJokes = [...dadJokes, ...pickedJokes];
const jokeFixes = require('./joke-fixes.json'); // jokes Claude fixed the way John asked on the admin page
const wholeJokes = require('./whole-jokes.json'); // jokes without a real punchline, see whole.js
const jokeDetails = require('./joke-details.json'); // the stricter second reading: see applyDetails
const { audioFor } = require('./joke-audio');
const { isFilmed } = require('./joke-video');
const jokeNotes = require('./joke-notes.json'); // why each joke is funny, and a safe title where its own gives it away
// Which source each kind of joke number in joke-scans.json belongs to
const SCAN_SOURCES = {
  wocka: 'wocka.com', stupid: 'stupidstuff.org', dadjoke: 'icanhazdadjoke.com', jokeapi: 'jokeapi.dev',
  oja: 'official-joke-api.appspot.com', reddit: 'reddit.com/r/jokes', dadjokes: 'reddit.com/r/dadjokes',
  darkhumor: 'reddit.com/r/darkhumor', proghumor: 'reddit.com/r/ProgrammerHumor', cleanjokes: 'reddit.com/r/cleanjokes',
  rpuns: 'reddit.com/r/puns', antijokes: 'reddit.com/r/AntiJokes', offensivejokes: 'reddit.com/r/offensivejokes',
  amjokes: 'reddit.com/r/3amjokes', riddles: 'reddit.com/r/riddles', wordplay: 'reddit.com/r/wordplay',
  darkjokes: 'reddit.com/r/darkjokes', classic: 'classic',
  builtin: 'builtin'
};
const { findSimilarPairs, KnownJokes } = require('./similar');
const { lowQuality, MIN_VOTES } = require('./quality');
const { picks: dadPicks } = require('./dad-list');
const { recommend } = require('./recommend');
const { isMild, emailScore, MIN_QUALITY } = require('./mild');
const { checkAdult, VERSION: ADULT_RULE } = require('./adult');
const { HUMOR, humorNotes, JokeFinder, MAX_ALIKE } = require('./more-like-this');
const { JokePool, favorites } = require('./next-joke');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
  // Opening a connection takes several trips to the database. By default it closes after 10 seconds, so a
  // visitor who read a joke for longer than that had to wait for a new one.
  idleTimeoutMillis: 10 * 60000,
  keepAlive: true
});

// Without this, one dropped database connection stops the whole site. The pool opens a new one.
pool.on('error', err => console.error('[DB] Lost a connection:', err.message));

// Jokes visitors can see. is_held = 1 marks sexual jokes with a child in them, which stay off the
// whole site until somebody has looked at them.
// is_low = 1 marks jokes under the quality bar (applyQuality).
const LIVE = 'is_archived = 0 AND is_held = 0 AND is_low = 0';
// The 18+ section shows only 18+ jokes, and the rest of the site shows none of them
const inSection = adult => `is_nsfw = ${adult ? 1 : 0}`;

// ── Init ──────────────────────────────────────────────────────
async function initDb() {
  // Duplicate scans used to run inside the database for hours. One left over from before a restart
  // blocks the changes to the jokes table below, and the site would never start.
  const { rows: leftover } = await pool.query(`
    SELECT pg_terminate_backend(pid) FROM pg_stat_activity
    WHERE usename = current_user AND datname = current_database() AND pid <> pg_backend_pid()
      AND state = 'active' AND query ~ '^\\s*INSERT INTO potential_duplicates'
  `);
  if (leftover.length) console.log('[DB] Ended an old duplicate scan that was still running.');

  await pool.query(`
    CREATE TABLE IF NOT EXISTS jokes (
      id            SERIAL PRIMARY KEY,
      external_id   TEXT,
      source        TEXT      DEFAULT 'builtin',
      category      TEXT      DEFAULT 'Misc',
      title         TEXT      DEFAULT '',
      story         TEXT      NOT NULL,
      punchline     TEXT      NOT NULL,
      content_hash  TEXT      UNIQUE,
      short_hash    TEXT,
      is_hot        INTEGER   DEFAULT 0,
      is_nsfw       INTEGER   DEFAULT 0,
      is_archived   INTEGER   DEFAULT 0,
      not_count     INTEGER   DEFAULT 0,
      funny_count   INTEGER   DEFAULT 0,
      really_count  INTEGER   DEFAULT 0,
      times_shown   INTEGER   DEFAULT 0,
      created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_ratings (
      id         SERIAL PRIMARY KEY,
      session_id TEXT    NOT NULL,
      joke_id    INTEGER NOT NULL REFERENCES jokes(id),
      rating     TEXT    NOT NULL CHECK(rating IN ('not','funny','really','skip')),
      rated_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(session_id, joke_id)
    )
  `);

  // How far somebody held the groan button on /dad, 1 to 5. Empty for a rating made anywhere else.
  await pool.query(`ALTER TABLE user_ratings ADD COLUMN IF NOT EXISTS groan SMALLINT`);
  // False for a vote that looks like a program's (limits.js): it stays with the visitor and counts for nothing else
  await pool.query(`ALTER TABLE user_ratings ADD COLUMN IF NOT EXISTS counted BOOLEAN NOT NULL DEFAULT TRUE`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_ur_session ON user_ratings(session_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_ur_joke    ON user_ratings(joke_id)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_j_hash     ON jokes(content_hash)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_j_short    ON jokes(short_hash)`);

  // Migrations for existing databases
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS is_nsfw     INTEGER DEFAULT 0`);
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS is_archived INTEGER DEFAULT 0`);
  // Visitor submissions wait here (is_pending = 1, is_archived = 1) until an admin approves them
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS is_pending  INTEGER DEFAULT 0`);
  // Who decided is_nsfw: 'source' (where the joke came from), 'rule' (adult.js), 'scan' or 'admin'
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS nsfw_by     TEXT`);
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS is_held     INTEGER NOT NULL DEFAULT 0`);
  // When somebody on the admin side took the joke off the site. Only a person puts it back, never a bulk change.
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS removed_at  TIMESTAMPTZ`);
  // When the joke came in, it looked a bit like this older one (see insertJoke)
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS similar_to  INTEGER`);
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS similarity  REAL`);
  // Jokes deleted for good on the admin page. Nobody sees them, but they still have to be recognized.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS deleted_jokes (
      id           SERIAL PRIMARY KEY,
      external_id  TEXT, source TEXT,
      story        TEXT NOT NULL, punchline TEXT NOT NULL,
      content_hash TEXT, short_hash TEXT,
      deleted_at   TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  // Imported jokes wait here (is_waiting = 1, is_archived = 1) until a scan finds them good enough
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS is_waiting  INTEGER NOT NULL DEFAULT 0`);
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS is_low      INTEGER NOT NULL DEFAULT 0`);
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS quality     DOUBLE PRECISION`);
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS safe_title  TEXT`); // shown instead of title, see applyNotes
  await pool.query(`ALTER TABLE jokes ADD COLUMN IF NOT EXISTS no_punch    BOOLEAN`); // TRUE: shown as one text, see whole.js. NULL: nobody decided

  await pool.query(`
    CREATE TABLE IF NOT EXISTS reports (
      id         SERIAL PRIMARY KEY,
      session_id TEXT NOT NULL,
      joke_id    INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      reason     TEXT DEFAULT '',
      resolved   INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(session_id, joke_id)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_subscribers (
      id         SERIAL PRIMARY KEY,
      email      TEXT UNIQUE NOT NULL,
      session_id TEXT,
      active     INTEGER DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Private token for each subscriber's unsubscribe link
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS unsub_token TEXT DEFAULT gen_random_uuid()::text`);
  // The digest only goes to people who clicked the link in their welcome email (confirmed_at is set)
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS confirmed_at    TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS confirm_token   TEXT`);
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS confirm_sent_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS confirm_sends   INTEGER DEFAULT 0`);
  // Set the first time someone logs in with this email. Until then session_id is only a claim,
  // because anyone can type in any address.
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS logged_in_at    TIMESTAMPTZ`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS login_links (
      token_hash TEXT PRIMARY KEY,
      email      TEXT NOT NULL,
      used_at    TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_ll_email ON login_links(email)`);
  // Ticked "also email me the 5 funniest jokes" when asking for the link
  await pool.query(`ALTER TABLE login_links ADD COLUMN IF NOT EXISTS weekly BOOLEAN NOT NULL DEFAULT FALSE`);
  // Asked for the daily dad joke along with the link: on which of our two sites (dad-daily.js)
  await pool.query(`ALTER TABLE login_links ADD COLUMN IF NOT EXISTS daily TEXT`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS dad_daily (
      subscriber_id INTEGER PRIMARY KEY REFERENCES email_subscribers(id) ON DELETE CASCADE,
      brand    TEXT NOT NULL,
      token    TEXT NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
      since    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_day DATE NOT NULL
    )
  `);
  // For logins asked for by an icon on an iPhone (see approveWaitingLogin)
  await pool.query(`ALTER TABLE login_links ADD COLUMN IF NOT EXISTS wait_hash   TEXT`);
  await pool.query(`ALTER TABLE login_links ADD COLUMN IF NOT EXISTS wait_sid    TEXT`);
  await pool.query(`ALTER TABLE login_links ADD COLUMN IF NOT EXISTS wait_animal TEXT`);
  await pool.query(`ALTER TABLE login_links ADD COLUMN IF NOT EXISTS wait_result TEXT`);

  // Jokes emailed to a friend. The friend never signed up for anything, so this has only a hash of
  // their address: enough for the limits and to remember who doesn't want these emails.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_emails (
      stop_hash  TEXT PRIMARY KEY,
      sender     TEXT NOT NULL,
      friend     TEXT NOT NULL,
      joke_id    INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_je_created ON joke_emails(created_at)`);
  // The friends somebody has emailed, so they needn't type the address again. Only for that person's
  // own list: never send anything else to these addresses or show them to anybody else.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS saved_friends (
      owner_id INTEGER NOT NULL,
      email    TEXT NOT NULL,
      used_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (owner_id, email)
    )
  `);
  // The dad jokes a logged in visitor has heard on /dad. Without a login that stays in the browser.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS dad_heard (
      session_id TEXT NOT NULL,
      joke_id    INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      heard_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (session_id, joke_id)
    )
  `);
  // What the friend thought of it ('funny' or 'not'), and whether the sender has heard about a laugh
  await pool.query(`ALTER TABLE joke_emails ADD COLUMN IF NOT EXISTS rating TEXT`);
  await pool.query(`ALTER TABLE joke_emails ADD COLUMN IF NOT EXISTS told   INTEGER NOT NULL DEFAULT 0`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_email_stops (
      friend     TEXT PRIMARY KEY,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Nicknames people picked for the leaderboard
  await pool.query(`
    CREATE TABLE IF NOT EXISTS players (
      session_id TEXT PRIMARY KEY,
      nickname   TEXT NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_players_nickname ON players(LOWER(nickname))`);

  // The page with the jokes somebody liked. It has its own address, because a session id works like
  // a password, and it exists only for people who switched it on.
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS page_id TEXT`);
  await pool.query(`ALTER TABLE players ADD COLUMN IF NOT EXISTS page_on INTEGER NOT NULL DEFAULT 0`);
  await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_players_page ON players(page_id)`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS follows (
      session_id TEXT NOT NULL,
      page_id    TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (session_id, page_id)
    )
  `);

  // When each subscriber last got the weekly email, and their place on the leaderboard then
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS last_digest_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS last_rank      INTEGER`);
  await pool.query(`ALTER TABLE email_subscribers ADD COLUMN IF NOT EXISTS last_count     INTEGER`);
  // Jokes already used in a weekly email, so the next one has new jokes
  await pool.query(`
    CREATE TABLE IF NOT EXISTS digest_jokes (
      joke_id  INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      slot     TIMESTAMPTZ NOT NULL,
      position INTEGER NOT NULL
    )
  `);
  // part: 'spoken' (opens the email), 'joke' or 'video'
  await pool.query(`ALTER TABLE digest_jokes ADD COLUMN IF NOT EXISTS part TEXT NOT NULL DEFAULT 'joke'`);
  // Jokes John took out of an email. They are not suggested again.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS digest_out (
      joke_id INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  // One line for each weekly email: the next one, which John can review, and those that went out
  await pool.query(`
    CREATE TABLE IF NOT EXISTS weekly_emails (
      slot        TIMESTAMPTZ PRIMARY KEY,
      subject     TEXT,
      approved_at TIMESTAMPTZ,
      skipped_at  TIMESTAMPTZ,
      sent_at     TIMESTAMPTZ,
      sent        INTEGER NOT NULL DEFAULT 0,
      refused     INTEGER NOT NULL DEFAULT 0,
      html        TEXT
    )
  `);
  await pool.query(`CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT)`);

  await pool.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS potential_duplicates (
      id          SERIAL PRIMARY KEY,
      joke_a_id   INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      joke_b_id   INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      similarity  REAL    NOT NULL,
      ai_verdict  TEXT    DEFAULT NULL,
      status      TEXT    DEFAULT 'pending',
      created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(joke_a_id, joke_b_id)
    )
  `);
  // For undo: the jokes a choice took off the site, and which choices were accepted together
  await pool.query(`ALTER TABLE potential_duplicates ADD COLUMN IF NOT EXISTS removed_ids INTEGER[] NOT NULL DEFAULT '{}'`);
  await pool.query(`ALTER TABLE potential_duplicates ADD COLUMN IF NOT EXISTS batch TIMESTAMPTZ`);
  // A rating of a removed copy moves to the copy that stays. This is the joke it was given to.
  await pool.query(`ALTER TABLE user_ratings ADD COLUMN IF NOT EXISTS moved_from INTEGER`);

  // Jokes whose text was cleaned up from the admin page: the text before and after, for undo
  await pool.query(`
    CREATE TABLE IF NOT EXISTS line_break_fixes (
      joke_id       INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      old_title     TEXT, old_story TEXT NOT NULL, old_punchline TEXT NOT NULL,
      new_title     TEXT, new_story TEXT NOT NULL, new_punchline TEXT NOT NULL,
      fixed_at      TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  // Jokes moved when categories were combined from the admin page: where they were before, for undo
  await pool.query(`
    CREATE TABLE IF NOT EXISTS category_moves (
      joke_id      INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      old_category TEXT NOT NULL,
      new_category TEXT NOT NULL,
      moved_at     TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  // Chuck Norris jokes that were hidden or repaired: what they were before, for undo
  await pool.query(`
    CREATE TABLE IF NOT EXISTS chuck_norris_changes (
      joke_id       INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      hidden        BOOLEAN NOT NULL,
      old_title     TEXT, old_story TEXT NOT NULL, old_punchline TEXT NOT NULL,
      new_title     TEXT, new_story TEXT NOT NULL, new_punchline TEXT NOT NULL
    )
  `);
  // Once only. After an undo on the admin page the setting stays, so a restart doesn't hide them again.
  const { rowCount: firstTime } = await pool.query(
    "INSERT INTO app_settings (key, value) VALUES ('chuck_norris_trimmed', NOW()::text) ON CONFLICT DO NOTHING");
  if (firstTime) {
    try {
      const r = await trimChuckNorris();
      console.log(`[DB] Hid ${r.hidden} Chuck Norris jokes`);
    } catch (e) { // try again at the next start
      await pool.query("DELETE FROM app_settings WHERE key = 'chuck_norris_trimmed'");
      console.warn('[DB] Could not hide Chuck Norris jokes:', e.message);
    }
  }

  // Jokes hidden or translated by hand (hand-edits.js): what they were before, for undo
  await pool.query(`
    CREATE TABLE IF NOT EXISTS hand_edits (
      joke_id       INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      hidden        BOOLEAN NOT NULL,
      old_title     TEXT, old_story TEXT NOT NULL, old_punchline TEXT NOT NULL,
      new_title     TEXT, new_story TEXT NOT NULL, new_punchline TEXT NOT NULL,
      undone        BOOLEAN NOT NULL DEFAULT FALSE
    )
  `);
  try {
    const n = await applyHandEdits();
    if (n) console.log(`[DB] Hid or translated ${n} jokes`);
  } catch (e) { console.warn('[DB] Could not hide or translate jokes:', e.message); }

  // Before the site opens, so no 18+ joke shows up in the regular mix
  try {
    const m = await markAdultJokes();
    if (m) console.log(`[DB] 18+ check: ${m.adult} jokes are 18+, and ${m.held} of those are held back`);
  } catch (e) { console.warn('[DB] Could not mark 18+ jokes:', e.message); }

  // What Claude noted while reading each joke (joke-scans.json), and what happened to it since
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_scans (
      joke_id       INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      data          JSONB NOT NULL,
      new_story     TEXT, new_punchline TEXT,
      old_story     TEXT, old_punchline TEXT,
      repair        TEXT,
      visible       TEXT,
      scanned_at    DATE
    )
  `);
  await pool.query(`
    ALTER TABLE joke_scans
      ADD COLUMN IF NOT EXISTS pending    BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS by_request BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS ai_ask     TEXT,
      ADD COLUMN IF NOT EXISTS ai_asked   TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS ai_answer  TEXT
  `);
  // Every question or wish for AI with its answer. joke_scans only knows the latest one.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_asks (
      joke_id INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE, asked TIMESTAMPTZ NOT NULL, note TEXT NOT NULL,
      answer TEXT, repaired BOOLEAN, answered TIMESTAMPTZ, taken_back BOOLEAN NOT NULL DEFAULT FALSE, PRIMARY KEY (joke_id, asked)
    )`);
  // verdict: fine, repair or remove. about: the joke's letters when the review was asked for.
  await pool.query('ALTER TABLE joke_asks ADD COLUMN IF NOT EXISTS verdict TEXT, ADD COLUMN IF NOT EXISTS about TEXT');
  await pool.query(`
    INSERT INTO joke_asks (joke_id, asked, note, answer, answered)
    SELECT joke_id, ai_asked, ai_ask, ai_answer, CASE WHEN ai_answer IS NOT NULL THEN NOW() END FROM joke_scans
    WHERE ai_ask IS NOT NULL AND ai_asked IS NOT NULL ON CONFLICT DO NOTHING`);
  // What the buttons for a whole list changed, so that one press puts it all back. See bulkScans
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scan_bulk (
      id SERIAL PRIMARY KEY, action TEXT NOT NULL, done_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), undone BOOLEAN NOT NULL DEFAULT FALSE
    )`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS scan_bulk_jokes (
      bulk_id INTEGER NOT NULL REFERENCES scan_bulk(id) ON DELETE CASCADE,
      joke_id INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      before JSONB NOT NULL, after JSONB, PRIMARY KEY (bulk_id, joke_id)
    )`);
  // Why each joke is funny, for people who don't get it (joke-notes.json). In a table of its own, so that
  // it doesn't reach visitors along with the joke's other columns, only when they ask (the DGI button).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_notes (
      joke_id   INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      explainer TEXT NOT NULL,
      noted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  // Claude's estimate of how funny the joke is, 1 to 10, for ages 8-12, 13-17, 18-34, 35-54 and 55+ (NULL inside: unsuitable
  // for that age), the size of the laugh (1 smile, 2 laugh, 3 big laugh), what you need to know to get it (NULL: timeless),
  // and whether it is clean enough for the emails (NULL: nobody checked). Not shown to visitors.
  await pool.query(`
    ALTER TABLE joke_notes ADD COLUMN IF NOT EXISTS age_scores SMALLINT[], ADD COLUMN IF NOT EXISTS laugh SMALLINT,
      ADD COLUMN IF NOT EXISTS refs TEXT, ADD COLUMN IF NOT EXISTS email_ok BOOLEAN
  `);
  // What the second, stricter reading found (joke-details.json), for the joke's page in the admin. asked: the joke
  // was put under "Keep or hide?" once, so what John decides there is never asked again.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_details (
      joke_id INTEGER PRIMARY KEY REFERENCES jokes(id) ON DELETE CASCADE,
      data    JSONB NOT NULL,
      asked   BOOLEAN NOT NULL DEFAULT FALSE
    )
  `);
  // How often visitors press Listen on a joke with a recording, and how often they hear it to the end
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_listens (
      joke_id  INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      day      DATE NOT NULL DEFAULT CURRENT_DATE,
      presses  INTEGER NOT NULL DEFAULT 0,
      finished INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (joke_id, day)
    )
  `);
  try {
    const n = await holdUncheckedImports();
    if (n) console.log(`[DB] Moved ${n} imported jokes to the waiting list`);
  } catch (e) { console.warn('[DB] Could not move imported jokes to the waiting list:', e.message); }
  try {
    const n = await addReadyJokes();
    if (n) console.log(`[DB] Added ${n} picked jokes`);
  } catch (e) { console.warn('[DB] Could not add the picked jokes:', e.message); }
  try {
    const n = await applyScans();
    if (n) console.log(`[DB] Stored the scans of ${n} jokes`);
  } catch (e) { console.warn('[DB] Could not store the joke scans:', e.message); }
  try {
    await askForReviews();
    const n = await applyFixes();
    if (n) console.log(`[DB] Stored ${n} answers to notes for AI`);
  } catch (e) { console.warn('[DB] Could not store the answers to notes for AI:', e.message); }
  try {
    const n = await applyPutBack();
    if (n) console.log(`[DB] Put ${n} jokes back on the site`);
  } catch (e) { console.warn('[DB] Could not put jokes back:', e.message); }
  try {
    const n = await moveStrongJokes();
    if (n) console.log(`[DB] Moved ${n} jokes to the 18+ section`);
  } catch (e) { console.warn('[DB] Could not move jokes to the 18+ section:', e.message); }
  try { await applyQuality(); }
  catch (e) { console.warn('[DB] Could not apply the quality bar:', e.message); }

  // Seed classics on every boot — dedup skips ones already in DB
  let seeded = 0;
  for (const j of classics) {
    const id = await insertJoke({ ...j, source: 'builtin', external_id: `builtin_${shortHash(j.story)}` });
    if (id) seeded++;
  }
  if (seeded > 0) console.log(`[DB] Added ${seeded} new classic jokes.`);
  try {
    const n = await applyNotes();
    if (n) console.log(`[DB] Stored why ${n} jokes are funny`);
  } catch (e) { console.warn('[DB] Could not store the joke notes:', e.message); }
  try {
    const d = await applyDetails();
    if (d.stored) console.log(`[DB] Stored the second reading of ${d.stored} jokes: ${d.asked} to keep or hide, ${d.pairs} pairs of repeats`);
  } catch (e) { console.warn('[DB] Could not store the second reading:', e.message); }
  try { await applyWhole(); }
  catch (e) { console.warn('[DB] Could not mark the jokes without a punchline:', e.message); }
}

// ── Deduplication helpers ─────────────────────────────────────
function normalize(text) {
  return text.toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9 ]/g, '').trim();
}
function contentHash(story, punchline) {
  return crypto.createHash('sha256')
    .update(normalize(story + '|||' + punchline).substring(0, 500))
    .digest('hex');
}
function shortHash(story) {
  return crypto.createHash('md5')
    .update(normalize(story).substring(0, 120))
    .digest('hex');
}

const readyJokeIds = new Set(readyJokes.map(j => `${j.source} ${j.id}`));

// ── Insert (with dedup) ───────────────────────────────────────
// Every new joke comes through here, so this is where the text is cleaned up
// and where a category such as "Animal" becomes "Animals".
// The hashes use the text as it arrived, to keep matching jokes stored before that.
//
// A new joke is compared with every joke we have ever had, also hidden, removed and deleted ones, so a
// joke that was taken off the site doesn't come back in other words. The score is the share of
// three-letter pieces two texts have in common. In our collection, texts of 0.7 and up were the same
// joke and are not used. From 0.5 up the joke is stored with a note for whoever checks it.
const SAME_JOKE = 0.7, ALIKE = 0.5;
const OPENING = 120; // letters of the setup that short_hash covers

let knownJokes = null;
function loadKnownJokes() {
  knownJokes ??= (async () => {
    const known = new KnownJokes();
    const { rows } = await pool.query(`
      SELECT id, story || ' ' || punchline AS text FROM jokes
      UNION ALL SELECT NULL, story || ' ' || punchline FROM deleted_jokes`);
    for (let i = 0; i < rows.length; i++) {
      known.add(rows[i].id, rows[i].text);
      if (i % 200 === 199) await new Promise(setImmediate); // lets the site answer visitors
    }
    return known;
  })().catch(e => { knownJokes = null; throw e; });
  return knownJokes;
}

async function insertJoke(joke) {
  if (readyJokeIds.has(`${joke.source} ${joke.external_id}`)) return null; // addReadyJokes has it
  const ch = contentHash(joke.story, joke.punchline);
  const sh = shortHash(joke.story);

  // The same text, or the same long opening. Two riddles with the same short question can have
  // different answers, so those are compared as a whole below.
  const sameOpening = joke.source === 'builtin' || normalize(joke.story).length >= OPENING;
  const { rows: same } = await pool.query(`
    SELECT 1 FROM jokes WHERE content_hash = $1 OR ($3 AND short_hash = $2)
    UNION ALL SELECT 1 FROM deleted_jokes WHERE content_hash = $1 OR ($3 AND short_hash = $2) LIMIT 1
  `, [ch, sh, sameOpening]);
  if (same.length > 0) return null;
  const { title, story, punchline } = cleanJoke(joke);
  const known = await loadKnownJokes();
  const like = known.closest(`${story} ${punchline}`, ALIKE);
  if (like && like.similarity >= SAME_JOKE) return null;
  const check = checkAdult({ ...joke, category: categoryName(joke.category) });

  try {
    const { rows } = await pool.query(`
      INSERT INTO jokes (external_id, source, category, title, story, punchline,
                         content_hash, short_hash, is_hot, is_nsfw, is_pending, is_waiting, is_archived, nsfw_by, is_held,
                         similar_to, similarity)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
      RETURNING id
    `, [
      joke.external_id || null,
      joke.source      || 'api',
      categoryName(joke.category),
      title, story, punchline,
      ch, sh,
      joke.is_hot  ? 1 : 0,
      joke.is_nsfw || check.adult ? 1 : 0,
      joke.is_pending ? 1 : 0,
      joke.is_waiting ? 1 : 0,
      joke.is_pending || joke.is_waiting ? 1 : 0,
      joke.is_nsfw ? 'source' : 'rule',
      check.held ? 1 : 0,
      like?.id ?? null, like?.id ? like.similarity : null
    ]);
    known.add(rows[0].id, `${story} ${punchline}`);
    return rows[0].id;
  } catch (e) {
    if (e.code === '23505') return null; // unique violation
    throw e;
  }
}

// The joke on the site that insertJoke found too much like a new one, or null if that one isn't shown
async function sameJoke(story, punchline) {
  const like = (await loadKnownJokes()).closest(`${story} ${punchline}`, SAME_JOKE);
  const { rows } = await pool.query(`
    SELECT id FROM jokes WHERE (content_hash = $1 OR id = $2) AND ${LIVE} AND ${inSection(false)} ORDER BY id LIMIT 1
  `, [contentHash(story, punchline), like?.id ?? null]);
  return rows[0]?.id ?? null;
}

// ── Get next joke (with simple recommendation) ────────────────
// What picking needs to know about every joke (next-joke.js). Loaded again after a minute, for jokes that were
// added, put back or changed.
const POOL_SECONDS = 60;
let jokePool = null, loadingPool = null;
function loadJokePool() {
  const at = Date.now();
  loadingPool ??= pool.query(`
    SELECT j.id, j.external_id, j.category, j.is_nsfw, j.is_hot, j.quality, s.data->'humor' AS humor
    FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id WHERE ${LIVE}
  `).then(({ rows }) => jokePool = Object.assign(new JokePool(rows), { at }))
    .finally(() => { loadingPool = null; });
  return loadingPool;
}
async function getJokePool(maxAge = POOL_SECONDS) {
  if (!jokePool) return loadJokePool();
  const age = (Date.now() - jokePool.at) / 1000;
  if (age < maxAge) return jokePool;
  if (maxAge < POOL_SECONDS) return loadJokePool();
  // Nobody waits for the new notes. The old ones do until they are there.
  loadJokePool().catch(e => console.warn('[DB] Joke pool:', e.message));
  return jokePool;
}

// only: external_ids to choose from, or null for every joke
// not: jokes to leave out although they aren't rated yet, such as the one on the visitor's screen
async function getNextJoke(sessionId, category, adult = false, categories = null, humor = null, only = null, not = []) {
  const { rows: rated } = await pool.query(`
    SELECT joke_id, CASE WHEN rating IN ('funny','really')
      THEN (SELECT category FROM jokes WHERE id = joke_id) END AS liked
    FROM user_ratings WHERE session_id = $1
  `, [sessionId]);
  const seen = new Set([...not, ...rated.map(r => r.joke_id)]);
  const notes = humor ? humorNotes(humor) || [] : null; // an unknown type fits no joke

  const chosen = only && new Set(only);

  const pick = async names => {
    let from = await getJokePool();
    for (let tries = 0; tries < 4; tries++) {
      const id = from.pick({ seen, adult, categories: names, humor: notes, only: chosen });
      if (id !== null) {
        // It may have been taken off the site or moved since the notes were loaded
        const { rows } = await pool.query(`
          SELECT * FROM jokes WHERE id = $1 AND ${LIVE} AND ${inSection(adult)}
          AND ($2::text[] IS NULL OR category = ANY($2))
        `, [id, names]);
        if (rows[0]) return rows[0];
        seen.add(id);
      }
      const newest = await getJokePool(id === null ? 5 : 1);
      if (id === null && newest === from) return null;
      from = newest;
    }
    return null;
  };

  if (categories?.length) return pick(categories);
  if (category) return pick([category]);

  const liked = favorites(rated.map(r => r.liked).filter(Boolean));
  if (liked.length && Math.random() < 0.65) {
    const joke = await pick([liked[Math.floor(Math.random() * liked.length)]]);
    if (joke) return joke;
  }
  return pick(null);
}

// ── Rate a joke ───────────────────────────────────────────────
const RATING_COLUMN = { not: 'not_count', funny: 'funny_count', really: 'really_count' };

// Each session counts once per joke. Rating again moves the vote instead of adding another,
// and keeps the first date so that old jokes don't count again for the week or the streak.
// counts: whether this vote counts for the joke. Changing a vote doesn't change that.
async function rateJoke(sessionId, jokeId, rating, groan = null, counts = true) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rowCount: isNew } = await client.query(`
      INSERT INTO user_ratings (session_id, joke_id, rating, groan, counted) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (session_id, joke_id) DO NOTHING
    `, [sessionId, jokeId, rating, groan, counts]);
    let previous = null;
    if (!isNew) {
      const { rows } = await client.query(
        'SELECT rating, counted FROM user_ratings WHERE session_id = $1 AND joke_id = $2 FOR UPDATE',
        [sessionId, jokeId]
      );
      previous = rows[0]?.rating;
      if (previous !== 'skip') counts = rows[0]?.counted ?? counts;
      await client.query(
        `UPDATE user_ratings SET rating = $3, groan = $4, counted = $5,
           rated_at = CASE WHEN rating = 'skip' THEN CURRENT_TIMESTAMP ELSE rated_at END
         WHERE session_id = $1 AND joke_id = $2`,
        [sessionId, jokeId, rating, groan, counts]
      );
    }
    const sets = [];
    if (isNew) sets.push('times_shown = times_shown + 1');
    if (previous !== rating && counts) {
      const from = RATING_COLUMN[previous], to = RATING_COLUMN[rating];
      if (from) sets.push(`${from} = GREATEST(${from} - 1, 0)`);
      if (to)   sets.push(`${to} = ${to} + 1`);
    }
    if (sets.length) await client.query(`UPDATE jokes SET ${sets.join(', ')} WHERE id = $1`, [jokeId]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }

  // Auto-archive: if 70%+ of votes are "not funny" with at least 5 votes
  if (rating !== 'skip') {
    await pool.query(`
      UPDATE jokes SET is_archived = 1
      WHERE id = $1
        AND (not_count + funny_count + really_count) >= 5
        AND not_count::float / GREATEST(not_count + funny_count + really_count, 1) >= 0.70
    `, [jokeId]);
  }
}

// ── My Laughs (rated funny/really, and not funny when asked) ──
async function getRatedJokes(sessionId, withNot = false) {
  const { rows } = await pool.query(`
    SELECT j.*, ur.rating, ur.rated_at
    FROM jokes j
    JOIN user_ratings ur ON j.id = ur.joke_id
    WHERE ur.session_id = $1 AND ur.rating = ANY($2)
    AND ${LIVE}
    ORDER BY ur.rated_at DESC
  `, [sessionId, withNot ? ['funny', 'really', 'not'] : ['funny', 'really']]);
  return rows;
}

// ── Top rated (community) ─────────────────────────────────────
async function getTopJokes(limit, adult = false) {
  // Wilson score lower bound (z=1.96). Weights "really funny" as 2, "funny" as 1.
  const { rows } = await pool.query(`
    SELECT j.*,
      ROUND((j.really_count*2.0 + j.funny_count) /
            GREATEST(j.not_count + j.funny_count + j.really_count, 1) * 100) AS score,
      w.wilson
    FROM jokes j
    CROSS JOIN LATERAL (
      SELECT CASE WHEN n.v < 3 THEN 0
        ELSE (p.v + 1.9208/n.v - 1.96 * sqrt((p.v*(1-p.v) + 0.9604/n.v)/n.v))
             / (1 + 3.8416/n.v)
        END AS wilson
      FROM (SELECT (j.really_count*2.0 + j.funny_count + j.not_count) AS v) n,
           (SELECT (j.really_count*2.0 + j.funny_count) /
                   GREATEST(j.really_count*2.0 + j.funny_count + j.not_count, 1) AS v) p
    ) w
    WHERE j.funny_count + j.really_count > 0 AND ${LIVE} AND ${inSection(adult)}
    ORDER BY w.wilson DESC, (j.really_count + j.funny_count) DESC
    LIMIT $1
  `, [limit || 50]);
  return rows;
}

// ── Joke for the welcome email ────────────────────────────────
// A random pick from the 40 best short jokes that are mild enough for an email. Skips jokes this session
// has already rated. Also used as the prize for moving up the leaderboard.
async function getWelcomeJoke(sessionId, excludeIds = []) {
  const { rows: rated } = await pool.query('SELECT joke_id FROM user_ratings WHERE session_id = $1', [sessionId]);
  const seen = new Set(rated.map(r => r.joke_id).concat(excludeIds));
  const picks = (await getMildJokes()).filter(j => !seen.has(j.id)).slice(0, 40);
  return picks.length ? picks[crypto.randomInt(picks.length)] : null;
}

// The jokes the site may choose for an email (mild.js), best first. `scan` has what the reading run noted.
async function getMildJokes(maxLength = 1000) {
  // Our own classics were never scanned: for them the size of the laugh stands in for the rating
  const quality = 'COALESCE(j.quality, CASE n.laugh WHEN 3 THEN 9 WHEN 2 THEN 8 END)';
  const { rows } = await pool.query(`
    SELECT j.*, ${quality} AS quality, j.funny_count + j.really_count AS liked, s.data AS scan, n.email_ok
    FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id LEFT JOIN joke_notes n ON n.joke_id = j.id
    WHERE ${LIVE} AND ${inSection(false)} AND ${quality} >= $1 AND LENGTH(j.story) + LENGTH(j.punchline) <= $2
      AND n.email_ok IS DISTINCT FROM FALSE
      -- The text may still be broken, and the rating is for the repaired one
      AND s.repair IS DISTINCT FROM 'waiting' AND s.pending IS NOT TRUE
      AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.joke_id = j.id AND r.resolved = 0)
  `, [MIN_QUALITY, maxLength]);
  // An empty scan row only keeps a note for a joke that nobody has read
  return rows.filter(j => isMild(j, j.scan?.ratings ? j.scan : null, j.email_ok)).map(j => ({ ...j, score: emailScore(j) })).filter(j => j.score !== null)
    .sort((a, b) => b.score - a.score || a.id - b.id);
}

// ── Stats ─────────────────────────────────────────────────────
async function getStats(sessionId, adult = false) {
  const { rows: [t] } = await pool.query(`SELECT COUNT(*) AS n FROM jokes WHERE ${LIVE}`);
  const total = parseInt(t.n);

  const { rows: [rem] } = await pool.query(`
    SELECT COUNT(*) AS n FROM jokes
    WHERE ${LIVE} AND ${inSection(adult)}
    AND id NOT IN (SELECT joke_id FROM user_ratings WHERE session_id=$1)
  `, [sessionId]);
  const remaining = parseInt(rem.n);

  const { rows: [ur] } = await pool.query(`
    SELECT
      COUNT(*)                                             AS rated,
      SUM(CASE WHEN rating='funny'  THEN 1 ELSE 0 END)   AS funny,
      SUM(CASE WHEN rating='really' THEN 1 ELSE 0 END)   AS really,
      SUM(CASE WHEN rating='not'    THEN 1 ELSE 0 END)   AS not_funny,
      SUM(CASE WHEN rating='skip'   THEN 1 ELSE 0 END)   AS skipped
    FROM user_ratings WHERE session_id=$1
  `, [sessionId]);

  return {
    total, remaining,
    rated:     parseInt(ur.rated)     || 0,
    funny:     parseInt(ur.funny)     || 0,
    really:    parseInt(ur.really)    || 0,
    not_funny: parseInt(ur.not_funny) || 0,
    skipped:   parseInt(ur.skipped)   || 0
  };
}

// ── Categories ────────────────────────────────────────────────
// The site only offers categories with at least this many jokes. Jokes in smaller ones still
// come up under All and in search.
const MIN_CATEGORY_JOKES = 50;

// Biggest first. Counts only jokes this visitor can see, so none turns out to be empty.
async function getCategories(adult = false) {
  const { rows } = await pool.query(`
    SELECT category FROM jokes
    WHERE ${LIVE} AND ${inSection(adult)}
    GROUP BY category HAVING COUNT(*) >= $1
    ORDER BY COUNT(*) DESC, category
  `, [MIN_CATEGORY_JOKES]);
  return rows.map(r => r.category);
}

// ── Total count ───────────────────────────────────────────────
async function getTotalCount() {
  const { rows } = await pool.query(`SELECT COUNT(*) AS n FROM jokes WHERE ${LIVE}`);
  return parseInt(rows[0].n);
}

// ── Full-text search ──────────────────────────────────────────
// only: external_ids to search in, or null for every joke. With it, an empty query finds all of them.
async function searchJokes(query, sessionId, adult = false, only = null) {
  const q = `%${query}%`;
  const { rows } = await pool.query(`
    SELECT j.*,
      ur.rating AS user_rating,
      ROUND((j.really_count*2.0 + j.funny_count) /
            GREATEST(j.not_count + j.funny_count + j.really_count, 1) * 100) AS score
    FROM jokes j
    LEFT JOIN user_ratings ur ON ur.joke_id = j.id AND ur.session_id = $1
    WHERE ${LIVE} AND ${inSection(adult)}
      AND (j.title     ILIKE $2
       OR j.story      ILIKE $2
       OR j.punchline  ILIKE $2
       OR j.category   ILIKE $2)
      AND ($3::text[] IS NULL OR j.external_id = ANY($3))
    ORDER BY j.quality DESC NULLS LAST, (j.funny_count + j.really_count) DESC, j.id
    LIMIT ${only ? 1000 : 100}
  `, [sessionId, q, only]);
  return rows;
}

// ── Get joke by ID (for sharing) ──────────────────────────────
async function getJokeById(id) {
  const { rows } = await pool.query('SELECT * FROM jokes WHERE id = $1', [id]);
  return rows[0] || null;
}

// Same, but only jokes visitors can see: a link to a hidden joke must not open it
async function getPublicJokeById(id) {
  const joke = await getJokeById(id);
  return joke && !joke.is_archived && !joke.is_held && !joke.is_low ? joke : null;
}

// ── Joke of the Day (deterministic per calendar day) ──────────
// A new one at midnight in New York, the clock the rest of the site uses. seen: this visitor rated it before.
async function getDailyJoke(sessionId = null) {
  const { rows } = await pool.query(`
    SELECT *, EXISTS(SELECT 1 FROM user_ratings WHERE joke_id = jokes.id AND session_id = $1) AS seen FROM jokes
    WHERE is_nsfw = 0 AND ${LIVE}
    ORDER BY COALESCE(quality, 0) < 8, md5((NOW() AT TIME ZONE 'America/New_York')::date::text || id::text)
    LIMIT 1
  `, [sessionId]);
  return rows[0] || null;
}

// ── Admin stats ───────────────────────────────────────────────
async function getAdminStats() {
  const { rows: [j] } = await pool.query('SELECT COUNT(*) AS n FROM jokes');
  const { rows: [r] } = await pool.query('SELECT COUNT(*) AS n FROM user_ratings');
  const { rows: [s] } = await pool.query('SELECT COUNT(DISTINCT session_id) AS n FROM user_ratings');
  const { rows: sources } = await pool.query(
    'SELECT source, COUNT(*) AS n FROM jokes GROUP BY source ORDER BY n DESC'
  );
  const { rows: cats } = await pool.query(
    'SELECT category, COUNT(*) AS n FROM jokes GROUP BY category ORDER BY n DESC LIMIT 15'
  );
  return {
    totalJokes:    parseInt(j.n),
    totalRatings:  parseInt(r.n),
    totalSessions: parseInt(s.n),
    sources, categories: cats
  };
}

// ── Admin: update a joke ──────────────────────────────────────
async function updateJoke(id, fields) {
  const allowed = ['title', 'story', 'punchline', 'category', 'is_hot', 'is_nsfw', 'is_archived', 'no_punch'];
  if (fields.category !== undefined) fields = { ...fields, category: categoryName(fields.category) };
  const sets = [], vals = [];
  for (const [k, v] of Object.entries(fields)) {
    if (allowed.includes(k)) { sets.push(`${k} = $${sets.length + 1}`); vals.push(v); }
  }
  // The edit form always sends the 18+ box, so only a change counts as a decision
  const at = Object.keys(fields).filter(k => allowed.includes(k)).indexOf('is_nsfw') + 1;
  const decided = at && `is_nsfw IS DISTINCT FROM $${at}::int`;
  if (!sets.length) return false;
  const whole = sets.findIndex(s => s.startsWith('no_punch'));
  if (whole >= 0) sets[whole] = `no_punch = CASE WHEN COALESCE(no_punch, FALSE) = $${whole + 1}::boolean THEN no_punch ELSE $${whole + 1} END`;
  if (at) sets.push(`nsfw_by = CASE WHEN ${decided} THEN 'admin' ELSE nsfw_by END`);
  if (fields.is_archived === 0) sets.push('is_pending = 0, is_waiting = 0'); // un-archiving a submission approves it
  // The edit form always sends the archived box too, so only a change counts
  if (fields.is_archived === 0) sets.push('removed_at = NULL');
  else if (fields.is_archived)  sets.push('removed_at = CASE WHEN is_archived = 0 THEN NOW() ELSE removed_at END');
  // A new title from the admin page is the one to show
  const newTitle = Object.keys(fields).filter(k => allowed.includes(k)).indexOf('title') + 1;
  if (newTitle) sets.push(`safe_title = CASE WHEN title IS DISTINCT FROM $${newTitle} THEN NULL ELSE safe_title END`);
  vals.push(id);
  await pool.query(`UPDATE jokes SET ${sets.join(', ')} WHERE id = $${vals.length}`, vals);
  return true;
}

// ── Admin: archive / restore a joke (also settles a pending submission) ──────────────────────────
async function archiveJoke(id, archive = true) {
  // Looked at either way, so a restored or approved joke isn't held back any more
  await pool.query('UPDATE jokes SET is_archived = $1, is_pending = 0, is_waiting = 0, is_held = 0 WHERE id = $2', [archive ? 1 : 0, id]);
  await pool.query(`UPDATE jokes SET removed_at = ${archive ? 'NOW()' : 'NULL'} WHERE id = $1`, [id]);
}

// Takes jokes off the site with one tap, from the duplicates list or the site itself. Returns the ids
// it changed. Everything else about the joke stays, so undoing puts it back exactly where it was
// (a held back joke is held back again).
async function removeJokes(ids, db = pool) {
  const { rows } = await db.query(
    'UPDATE jokes SET is_archived = 1, removed_at = NOW() WHERE id = ANY($1::int[]) AND is_archived = 0 RETURNING id', [ids]);
  return rows.map(r => r.id);
}

async function undoRemoveJokes(ids, db = pool) {
  const { rows } = await db.query(
    'UPDATE jokes SET is_archived = 0, removed_at = NULL WHERE id = ANY($1::int[]) AND removed_at IS NOT NULL RETURNING id', [ids]);
  return rows.map(r => r.id);
}

// ── 18+ jokes ─────────────────────────────────────────────────
// Records whether a joke is 18+. by = 'scan' (Claude read it) or 'admin' (the button on the admin
// page), and a scan never changes what the admin chose. Either way somebody has looked at the joke,
// so it is no longer held back. One that must stay off the site has to be archived as well.
async function setAdult(jokeId, isAdult, by) {
  const { rowCount } = await pool.query(`
    UPDATE jokes SET is_nsfw = $2, nsfw_by = $3, is_held = 0
    WHERE id = $1 AND ($3 = 'admin' OR nsfw_by IS DISTINCT FROM 'admin')
  `, [jokeId, isAdult ? 1 : 0, by]);
  return rowCount > 0;
}

// Runs the word rule over the jokes nobody has decided on, once for each version of the rule
async function markAdultJokes() {
  const { rows: [done] } = await pool.query("SELECT value FROM app_settings WHERE key = 'adult_rule'");
  if (done?.value === String(ADULT_RULE)) return null;
  const { rows } = await pool.query(`
    SELECT id, title, story, punchline, category, is_nsfw, nsfw_by FROM jokes
    WHERE nsfw_by IS NULL OR nsfw_by IN ('rule', 'source')
  `);
  const marks = rows.map(j => {
    const { adult, held } = checkAdult(j);
    const source = j.nsfw_by === 'source' || (!j.nsfw_by && j.is_nsfw === 1); // marked before the rule existed
    return { id: j.id, adult: source || adult ? 1 : 0, by: source ? 'source' : 'rule', held: held ? 1 : 0 };
  });
  await inTransaction(async client => {
    await client.query(`
      UPDATE jokes j SET is_nsfw = m.adult, nsfw_by = m.by, is_held = m.held
      FROM unnest($1::int[], $2::int[], $3::text[], $4::int[]) AS m(id, adult, by, held)
      WHERE j.id = m.id
    `, ['id', 'adult', 'by', 'held'].map(k => marks.map(m => m[k])));
    await client.query(`
      INSERT INTO app_settings (key, value) VALUES ('adult_rule', $1)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
    `, [String(ADULT_RULE)]);
  });
  return { adult: marks.filter(m => m.adult).length, held: marks.filter(m => m.held).length };
}

// ── Admin: permanently delete a joke ─────────────────────────
// Its text is kept apart, so the same joke isn't taken in again
async function deleteJoke(id) {
  await inTransaction(async client => {
    await client.query('DELETE FROM user_ratings WHERE joke_id = $1', [id]);
    await client.query(`
      WITH gone AS (DELETE FROM jokes WHERE id = $1 RETURNING *)
      INSERT INTO deleted_jokes (external_id, source, story, punchline, content_hash, short_hash)
      SELECT external_id, source, story, punchline, content_hash, short_hash FROM gone
    `, [id]);
  });
}

// ── Report a joke ─────────────────────────────────────────────
async function reportJoke(sessionId, jokeId, reason) {
  try {
    await pool.query(`
      INSERT INTO reports (session_id, joke_id, reason) VALUES ($1, $2, $3)
      ON CONFLICT (session_id, joke_id) DO NOTHING
    `, [sessionId, jokeId, reason || '']);
  } catch (e) { if (e.code !== '23505') throw e; }
  await askForReviews().catch(e => console.warn('[Reports] Could not ask for a review:', e.message));
}

// Claude looks into every reported joke by itself. The review waits in joke_asks for the next daily run, like
// John's own notes, but not in joke_scans, so that a report never moves a joke between his lists. A joke gets
// a new review when it is reported again for another reason, or after its words changed. Only the reasons
// from our own page go along, because the waiting notes are public.
const REASONS = ['Offensive or hateful', 'Duplicate joke', 'Broken or incomplete', 'Spam or low quality'];
const IS_REVIEW = "a.note LIKE 'Review:%'";
async function askForReviews() {
  await pool.query(`
    WITH open AS (
      SELECT r.joke_id, STRING_AGG(DISTINCT CASE WHEN r.reason = ANY($1) THEN r.reason END, ', ') AS reasons,
        date_trunc('milliseconds', MAX(r.created_at) AT TIME ZONE 'UTC') AS latest
      FROM reports r WHERE r.resolved = 0 GROUP BY 1
    ), wanted AS (
      SELECT * FROM (SELECT j.id, o.latest, ${LETTERS} AS about, 'Review: a visitor reported this joke' || COALESCE(' as: ' || o.reasons, '') || '.' AS note
        FROM open o JOIN jokes j ON j.id = o.joke_id) w
      WHERE NOT EXISTS (SELECT 1 FROM joke_asks a WHERE a.joke_id = w.id AND ${IS_REVIEW} AND NOT a.taken_back
        AND (a.asked >= w.latest OR (a.note = w.note AND a.about = w.about)))
    ), older AS (
      UPDATE joke_asks a SET taken_back = TRUE FROM wanted w WHERE a.joke_id = w.id AND ${IS_REVIEW} AND a.answered IS NULL
    )
    INSERT INTO joke_asks (joke_id, asked, note, about)
    SELECT id, date_trunc('milliseconds', NOW()), note, about FROM wanted ON CONFLICT DO NOTHING`, [REASONS]);
}

// One line for each reported joke, however many visitors reported it
async function getReports() {
  const { rows } = await pool.query(`
    SELECT r.id, r.joke_id, r.reason, r.times, r.resolved, r.at,
      j.title, j.story, j.punchline, j.category, j.is_archived, s.repair, s.new_story, s.new_punchline,
      (SELECT COALESCE(json_agg(a ORDER BY a.asked), '[]') FROM (SELECT asked, note, answer, repaired, answered, verdict FROM joke_asks
        WHERE joke_id = j.id AND NOT taken_back) a) AS talk
    FROM (SELECT MAX(id) AS id, joke_id, resolved, STRING_AGG(DISTINCT NULLIF(reason, ''), ', ') AS reason, COUNT(*)::int AS times,
        MAX(created_at) AT TIME ZONE 'UTC' AS at FROM reports GROUP BY joke_id, resolved) r
      JOIN jokes j ON r.joke_id = j.id LEFT JOIN joke_scans s ON s.joke_id = j.id
    ORDER BY r.resolved, r.at DESC LIMIT 200
  `);
  return rows;
}

async function resolveReport(id) {
  await pool.query('UPDATE reports SET resolved = 1 WHERE joke_id = (SELECT joke_id FROM reports WHERE id = $1)', [id]);
  // Nothing left to look into
  await pool.query(`UPDATE joke_asks a SET taken_back = TRUE WHERE ${IS_REVIEW} AND a.answered IS NULL
    AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.joke_id = a.joke_id AND r.resolved = 0)`);
}

// ── Trending jokes (most activity in last N hours) ────────────
async function getTrendingJokes(hours = 48, limit = 20, adult = false) {
  const { rows } = await pool.query(`
    SELECT j.*,
      COUNT(ur.id)::integer AS recent_ratings,
      ROUND((j.really_count*2.0 + j.funny_count) /
            GREATEST(j.not_count + j.funny_count + j.really_count, 1) * 100) AS score
    FROM jokes j
    JOIN user_ratings ur ON ur.joke_id = j.id
    WHERE ur.rated_at > NOW() - ($1 * INTERVAL '1 hour')
      AND ur.rating IN ('funny','really') AND ur.counted
      AND ${LIVE} AND ${inSection(adult)}
    GROUP BY j.id
    ORDER BY recent_ratings DESC, score DESC
    LIMIT $2
  `, [hours, limit]);
  return rows;
}

// ── More like this ────────────────────────────────────────────
// What was noted about every joke on the site, kept in memory: comparing one joke with all of them takes
// a few milliseconds then. Loaded again after a while, for jokes that were added or put back.
const FINDER_MINUTES = 10;
let finder = null, finderAt = 0, loadingFinder = null;
async function getFinder() {
  if (finder && Date.now() - finderAt < FINDER_MINUTES * 60000) return finder;
  loadingFinder ??= pool.query(`
    SELECT j.id, j.external_id, j.category, ${SCAN_NOTES} AS scan
    FROM jokes j JOIN joke_scans s ON s.joke_id = j.id WHERE ${LIVE} AND ${READ}
  `).then(({ rows }) => { finder = new JokeFinder(rows); finderAt = Date.now(); return finder; })
    .finally(() => { loadingFinder = null; });
  return loadingFinder;
}
const SCAN_NOTES = ['topics', 'categories', 'humor', 'format', 'tone', 'age', 'same']
  .reduce((sql, k, i) => `${sql}${i ? ', ' : ''}'${k}', s.data->'${k}'`, 'jsonb_build_object(') + ')';

// The joke most like this one that the visitor hasn't rated or skipped, or null when they have seen all of them
async function getJokeLike(jokeId, sessionId, adult = false, not = []) {
  const { rows: [joke] } = await pool.query(`
    SELECT j.*, CASE WHEN ${READ} THEN ${SCAN_NOTES} END AS scan
    FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id WHERE j.id = $1 AND ${LIVE}
  `, [jokeId]);
  if (!joke) return null;
  const ids = (await getFinder()).alike(joke).slice(0, 600).map(j => j.id);
  const { rows } = await pool.query(`
    SELECT j.*, id = ANY($3::int[]) OR EXISTS (SELECT 1 FROM user_ratings WHERE session_id = $2 AND joke_id = j.id) AS seen
    FROM jokes j WHERE id = ANY($1::int[]) AND ${LIVE} AND ${inSection(adult)}
    ORDER BY array_position($1::int[], id) LIMIT 2 * ${MAX_ALIKE}
  `, [ids, sessionId, not]);
  // A joke that is there twice, in nearly the same words, counts once
  const known = new KnownJokes(), text = j => `${j.story} ${j.punchline}`;
  known.add(joke.id, text(joke));
  let n = 0;
  for (const { seen, ...j } of rows) {
    if (known.closest(text(j), SAME_WORDS)) continue;
    if (!seen) return j;
    if (++n >= MAX_ALIKE) return null;
    known.add(j.id, text(j));
  }
  return null;
}
const SAME_WORDS = 0.6;

// ── Types of humor ────────────────────────────────────────────
const hasHumor = n => `EXISTS (SELECT 1 FROM joke_scans s WHERE s.joke_id = jokes.id AND s.data->'humor' ?| $${n}::text[])`;

// The types with enough jokes in this section, and in this category if one is picked
async function getHumor(adult = false, category = null) {
  const { rows } = await pool.query(`
    SELECT s.data->'humor' AS notes, COUNT(*)::int AS n
    FROM jokes JOIN joke_scans s ON s.joke_id = jokes.id
    WHERE ${LIVE} AND ${inSection(adult)} AND ($1::text IS NULL OR category = $1)
    GROUP BY s.data->'humor'
  `, [category]);
  const jokes = h => rows.reduce((sum, r) => sum + (r.notes?.some(x => h.notes.includes(x)) ? r.n : 0), 0);
  return HUMOR.filter(h => jokes(h) >= (category ? 10 : MIN_CATEGORY_JOKES)).map(({ id, name, emoji }) => ({ id, name, emoji }));
}

// ── Email subscribers ─────────────────────────────────────────
// active = 1 means the digest was asked for; it is only sent once confirmed_at is set too.
// An email keeps the session it was first linked to, so nobody else can re-point it.

// Asks for the digest. Returns the token for the links in the welcome email, or null if no
// email should go out: already confirmed, or this address was sent one too recently.
// An address gets at most 3 welcome emails a day, 2 minutes apart, so nobody can be flooded.
async function requestDigest(email, sessionId) {
  await pool.query(`
    INSERT INTO email_subscribers (email, session_id)
    VALUES ($1, $2)
    ON CONFLICT (email) DO UPDATE
      SET session_id = COALESCE(email_subscribers.session_id, EXCLUDED.session_id), active = 1
  `, [email, sessionId]);
  const { rows } = await pool.query(`
    UPDATE email_subscribers
    SET confirm_token   = COALESCE(confirm_token, $2),
        confirm_sends   = CASE WHEN confirm_sent_at > NOW() - INTERVAL '1 day' THEN confirm_sends + 1 ELSE 1 END,
        confirm_sent_at = NOW()
    WHERE email = $1 AND confirmed_at IS NULL
      AND (confirm_sent_at IS NULL
        OR confirm_sent_at < NOW() - INTERVAL '1 day'
        OR (confirm_sends < 3 AND confirm_sent_at < NOW() - INTERVAL '2 minutes'))
    RETURNING confirm_token
  `, [email, crypto.randomUUID()]);
  return rows[0]?.confirm_token || null;
}

// The welcome email could not be sent, so let the person try again straight away
async function allowConfirmResend(email) {
  await pool.query('UPDATE email_subscribers SET confirm_sent_at = NULL WHERE email = $1', [email]);
}

// Returns false if the link is unknown or was cancelled by unsubscribing
async function confirmByToken(token) {
  const { rowCount } = await pool.query(
    'UPDATE email_subscribers SET confirmed_at = COALESCE(confirmed_at, NOW()) WHERE confirm_token = $1 AND active = 1',
    [token]
  );
  return rowCount > 0;
}

// Rates a joke from the buttons in the welcome email, in the subscriber's own history.
// Saving a rating also confirms the weekly email. Returns null if the link no longer works.
async function rateByToken(token, jokeId, rating) {
  const { rows: [sub] } = await pool.query(
    'SELECT session_id, unsub_token FROM email_subscribers WHERE confirm_token = $1 AND active = 1', [token]
  );
  if (!sub?.session_id || !await getPublicJokeById(jokeId)) return null;
  await rateJoke(sub.session_id, jokeId, rating);
  if (!await confirmByToken(token)) return null; // unsubscribed in the meantime
  return { unsubToken: sub.unsub_token };
}

// Who this link belongs to, or null. confirmed: they already get the weekly email.
async function getReader(token) {
  const { rows: [r] } = await pool.query(`
    SELECT session_id, confirmed_at IS NOT NULL AS confirmed, last_digest_at
    FROM email_subscribers WHERE confirm_token = $1 AND active = 1 AND session_id IS NOT NULL`, [token]);
  return r || null;
}

// Everyone who asked for the digest, including people who haven't confirmed yet
async function getSubscribers() {
  const { rows } = await pool.query(
    `SELECT id, email, created_at, confirmed_at FROM email_subscribers
     WHERE active = 1 ORDER BY created_at DESC`
  );
  return rows;
}

// The only people the digest may be sent to: confirmed before it was due, and not sent one since
async function getDigestRecipients(slot, skipIfSince) {
  const { rows } = await pool.query(
    `SELECT id, email, session_id, unsub_token, confirm_token, last_digest_at, last_rank, last_count
     FROM email_subscribers
     WHERE active = 1 AND confirmed_at <= $1 AND (last_digest_at IS NULL OR last_digest_at < $2)
     ORDER BY created_at DESC`, [slot, skipIfSince]
  );
  return rows;
}

// Marks the email as sent just before sending it. False if someone else did, or they unsubscribed.
async function claimDigest(id, skipIfSince) {
  const { rowCount } = await pool.query(
    `UPDATE email_subscribers SET last_digest_at = NOW()
     WHERE id = $1 AND active = 1 AND confirmed_at IS NOT NULL
       AND (last_digest_at IS NULL OR last_digest_at < $2)`, [id, skipIfSince]
  );
  return rowCount > 0;
}

async function releaseDigest(id, previous) {
  await pool.query('UPDATE email_subscribers SET last_digest_at = $2 WHERE id = $1', [id, previous]);
}

async function saveDigestStanding(id, standing) {
  await pool.query('UPDATE email_subscribers SET last_rank = $2, last_count = $3 WHERE id = $1',
    [id, standing?.rank ?? null, standing?.count ?? null]);
}

// ── Weekly email schedule ─────────────────────────────────────
// Off until switched on from the admin page. The setting holds the time it was switched on.
// The Monday 9 AM (New York) send that is due now, or null. A send can be late by up to 12 hours,
// and one from before the schedule was switched on never counts. John can skip a week, or have every
// email wait for a yes (weekly.js).
async function getAutoDigestSlot() {
  const { rows } = await pool.query(`
    SELECT slot FROM (
      SELECT (date_trunc('week', NOW() AT TIME ZONE 'America/New_York') + INTERVAL '9 hours')
             AT TIME ZONE 'America/New_York' AS slot
    ) s JOIN app_settings a ON a.key = 'auto_digest_since' AND a.value::timestamptz <= slot
    LEFT JOIN weekly_emails w USING (slot)
    WHERE NOW() >= slot AND NOW() < slot + INTERVAL '12 hours' AND w.skipped_at IS NULL
      AND (w.approved_at IS NOT NULL OR NOT EXISTS (SELECT 1 FROM app_settings WHERE key = 'digest_needs_yes'))
  `);
  return rows[0]?.slot || null;
}

// How the last weekly email went, and the Monday send that should have happened by now: the latest one
// since the schedule was switched on. Used to notice a missed email.
async function saveDigestResult(result) {
  await pool.query(`
    INSERT INTO app_settings (key, value) VALUES ('digest_result', $1)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(result)]);
}

async function getDigestState() {
  const { rows: [r] } = await pool.query(`
    SELECT s.slot, NOW() AS now,
      (SELECT value::timestamptz <= s.slot FROM app_settings WHERE key = 'auto_digest_since')
        AND w.skipped_at IS NULL
        AND (w.approved_at < NOW() - INTERVAL '1 hour' OR NOT EXISTS (SELECT 1 FROM app_settings WHERE key = 'digest_needs_yes')) AS due,
      (SELECT value FROM app_settings WHERE key = 'digest_result') AS result
    FROM (
      SELECT (date_trunc('week', NOW() AT TIME ZONE 'America/New_York') + INTERVAL '9 hours')
             AT TIME ZONE 'America/New_York' AS slot
    ) s LEFT JOIN weekly_emails w USING (slot)`);
  return { slot: r.slot, now: r.now, due: r.due === true, result: r.result ? JSON.parse(r.result) : null };
}

// ── Leaderboard ───────────────────────────────────────────────
// Ranks people by how many jokes they rated. Skips don't count, and equal counts share a place.
const RANKED = `
  SELECT session_id, n,
    RANK()       OVER (ORDER BY n DESC)::int             AS rank,
    ROW_NUMBER() OVER (ORDER BY n DESC, session_id)::int AS pos,
    COUNT(*)     OVER ()::int                            AS people,
    COUNT(*)     OVER (ORDER BY n RANGE BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)::int AS below,
    MIN(n)       OVER (ORDER BY n RANGE BETWEEN 1 FOLLOWING AND UNBOUNDED FOLLOWING)      AS next_n
  FROM counts`;

// Visitors don't see the leaderboard until this many people have rated a joke. After that it stays,
// even if the number drops because someone logs in and two of their devices become one person.
const LEADERBOARD_GOAL = 25;
let leaderboardOpen = false;

async function isLeaderboardOpen() {
  if (leaderboardOpen) return true;
  const { rows: [r] } = await pool.query(`
    SELECT EXISTS (SELECT 1 FROM app_settings WHERE key = 'leaderboard_open') AS saved,
      (SELECT COUNT(DISTINCT session_id) FROM user_ratings WHERE rating <> 'skip' AND counted)::int AS people
  `);
  if (!r.saved && r.people >= LEADERBOARD_GOAL) {
    await pool.query("INSERT INTO app_settings (key, value) VALUES ('leaderboard_open', NOW()::text) ON CONFLICT DO NOTHING");
  }
  leaderboardOpen = r.saved || r.people >= LEADERBOARD_GOAL;
  return leaderboardOpen;
}

// The name other people see for this session
async function getPlayer(sessionId) {
  const { rows: [player] } = await pool.query(`
    SELECT (SELECT nickname FROM players WHERE session_id = $1) AS nickname,
           (SELECT page_id FROM players WHERE session_id = $1 AND page_on = 1) AS page,
           EXISTS (SELECT 1 FROM follows WHERE session_id = $1) AS follows
  `, [sessionId]);
  return { name: player.nickname || madeUpName(sessionId), hasNickname: !!player.nickname, page: player.page, follows: player.follows };
}

async function getLeaderboard(sessionId, period, limit = 20) {
  const { rows } = await pool.query(`
    WITH counts AS (
      SELECT session_id, COUNT(*)::int AS n FROM user_ratings
      WHERE rating <> 'skip' AND counted ${period === 'week' ? "AND rated_at > NOW() - INTERVAL '7 days'" : ''}
      GROUP BY session_id
    ), ranked AS (${RANKED})
    SELECT r.*, p.nickname, CASE WHEN p.page_on = 1 THEN p.page_id END AS page FROM ranked r LEFT JOIN players p ON p.session_id = r.session_id
    WHERE r.pos <= $2 OR r.session_id = $1
    ORDER BY r.pos
  `, [sessionId, limit]);
  const mine = rows.find(r => r.session_id === sessionId);
  return {
    people: rows[0]?.people || 0,
    top: rows.filter(r => r.pos <= limit).map(r => ({
      rank: r.rank, name: r.nickname || madeUpName(r.session_id), count: r.n, me: r === mine, page: r.page
    })),
    me: {
      ...await getPlayer(sessionId),
      count: mine?.n || 0,
      rank: mine?.rank || null,
      // Share of the other people who rated fewer jokes
      beats: mine && mine.people > 1 ? Math.floor(mine.below / (mine.people - 1) * 100) : null,
      // Jokes to rate to draw level with the next place up
      toNext: mine?.next_n ? mine.next_n - mine.n : null
    }
  };
}

// All-time place and count for these sessions
async function getStandings(sessionIds) {
  const { rows } = await pool.query(`
    WITH counts AS (
      SELECT session_id, COUNT(*)::int AS n FROM user_ratings WHERE rating <> 'skip' AND counted GROUP BY session_id
    ), ranked AS (${RANKED})
    SELECT session_id, rank, n FROM ranked WHERE session_id = ANY($1)
  `, [sessionIds]);
  return new Map(rows.map(r => [r.session_id, { rank: r.rank, count: r.n }]));
}

// Returns false if somebody else has the nickname
async function setNickname(sessionId, nickname) {
  try {
    await pool.query(`
      INSERT INTO players (session_id, nickname) VALUES ($1, $2)
      ON CONFLICT (session_id) DO UPDATE SET nickname = EXCLUDED.nickname, updated_at = NOW()
    `, [sessionId, nickname]);
    return true;
  } catch (e) {
    if (e.code === '23505') return false;
    throw e;
  }
}

// ── Pages with the jokes somebody liked, and following them ───
// Returns the page's id, null after switching it off, or undefined without a nickname
async function setPage(sessionId, on) {
  const { rows: [player] } = await pool.query(`
    UPDATE players SET page_on = $2, page_id = COALESCE(page_id, $3) WHERE session_id = $1 RETURNING page_id
  `, [sessionId, on ? 1 : 0, crypto.randomBytes(6).toString('hex')]);
  return player && (on ? player.page_id : null);
}

async function getPage(pageId) {
  const { rows: [page] } = await pool.query('SELECT nickname AS name, page_id AS id, session_id FROM players WHERE page_id = $1 AND page_on = 1', [pageId]);
  return page || null;
}

// What they liked: the really funny ones first, then the newest. 18+ jokes are never on the page.
const PAGE_LIKES = `FROM user_ratings ur JOIN jokes j ON j.id = ur.joke_id
    WHERE ur.session_id = $1 AND ur.rating IN ('funny', 'really') AND ${LIVE} AND is_nsfw = 0`;

async function getPageJokes(page, { category = null, really = false, limit = 20, offset = 0 } = {}) {
  const { rows } = await pool.query(`
    SELECT j.id, j.title, j.safe_title, j.no_punch, j.category, j.story, j.punchline, ur.rating ${PAGE_LIKES}
      AND ($2::text IS NULL OR j.category = $2) AND ($3 = 0 OR ur.rating = 'really')
    ORDER BY ur.rating DESC, ur.rated_at DESC, j.id LIMIT $4 OFFSET $5
  `, [page.session_id, category, really ? 1 : 0, limit, offset]);
  return rows;
}

// How many there are in each category, the biggest first
async function getPageCounts(page) {
  const { rows } = await pool.query(`
    SELECT j.category AS name, COUNT(*)::int AS n, (COUNT(*) FILTER (WHERE ur.rating = 'really'))::int AS really
    ${PAGE_LIKES} GROUP BY j.category ORDER BY n DESC, name
  `, [page.session_id]);
  return rows;
}

async function isFollowing(sessionId, pageId) {
  return (await pool.query('SELECT 1 FROM follows WHERE session_id = $1 AND page_id = $2', [sessionId, pageId])).rowCount > 0;
}

async function setFollow(sessionId, pageId, on) {
  await pool.query(on
    ? 'INSERT INTO follows (session_id, page_id) VALUES ($1, $2) ON CONFLICT DO NOTHING'
    : 'DELETE FROM follows WHERE session_id = $1 AND page_id = $2', [sessionId, pageId]);
}

// The people somebody follows and the jokes those people liked lately
async function getFollowing(sessionId) {
  const { rows: people } = await pool.query(`
    SELECT p.nickname AS name, p.page_id AS page FROM follows f JOIN players p ON p.page_id = f.page_id AND p.page_on = 1
    WHERE f.session_id = $1 ORDER BY LOWER(p.nickname)
  `, [sessionId]);
  const { rows: jokes } = await pool.query(`
    SELECT j.id, j.title, j.safe_title, j.no_punch, j.category, j.story, j.punchline,
           (ARRAY_AGG(p.nickname ORDER BY ur.rated_at DESC))[1:3] AS liked_by, COUNT(*)::int AS likes
    FROM follows f JOIN players p ON p.page_id = f.page_id AND p.page_on = 1
    JOIN user_ratings ur ON ur.session_id = p.session_id AND ur.rating IN ('funny', 'really')
    JOIN jokes j ON j.id = ur.joke_id
    WHERE f.session_id = $1 AND ${LIVE} AND is_nsfw = 0
    GROUP BY j.id ORDER BY MAX(ur.rated_at) DESC LIMIT 50
  `, [sessionId]);
  return { people, jokes: jokes.map(asShown).map(withSafeTitle) };
}

// ── Listen button ─────────────────────────────────────────────
// Only totals for each joke and day: nothing about who listened
async function countListen(jokeId, finished) {
  const what = finished ? 'finished' : 'presses';
  await pool.query(
    `INSERT INTO joke_listens (joke_id, ${what}) VALUES ($1, 1)
     ON CONFLICT (joke_id, day) DO UPDATE SET ${what} = joke_listens.${what} + 1`, [jokeId]);
}

async function getListens() {
  const { rows: [total] } = await pool.query(`
    SELECT COALESCE(SUM(presses), 0)::int AS presses, COALESCE(SUM(finished), 0)::int AS finished,
           COALESCE(SUM(presses) FILTER (WHERE day = CURRENT_DATE), 0)::int AS today,
           COALESCE(SUM(presses) FILTER (WHERE day > CURRENT_DATE - 7), 0)::int AS week
    FROM joke_listens`);
  const { rows: jokes } = await pool.query(`
    SELECT j.id, j.title, SUM(l.presses)::int AS presses, SUM(l.finished)::int AS finished
    FROM joke_listens l JOIN jokes j ON j.id = l.joke_id
    GROUP BY j.id ORDER BY SUM(l.presses) DESC, SUM(l.finished) DESC, j.id LIMIT 25`);
  // Every joke that somebody played, to add up by voice
  const { rows: played } = await pool.query(`
    SELECT j.external_id, SUM(l.presses)::int AS presses, SUM(l.finished)::int AS finished
    FROM joke_listens l JOIN jokes j ON j.id = l.joke_id
    GROUP BY j.id`);
  return { ...total, jokes, played };
}

async function getNicknames() {
  const { rows } = await pool.query('SELECT nickname, updated_at FROM players ORDER BY updated_at DESC LIMIT 200');
  return rows;
}

// The person goes back to a made-up name
async function removeNickname(nickname) {
  await pool.query('DELETE FROM players WHERE nickname = $1', [nickname]);
}

// Signing up again after this needs a new confirmation
async function unsubscribeByToken(token) {
  await pool.query(
    'UPDATE email_subscribers SET active = 0, confirmed_at = NULL, confirm_token = NULL WHERE unsub_token = $1',
    [token]
  );
}

// ── Emailing a joke to a friend ───────────────────────────────
// Resend's free plan sends 100 emails a day, and login links must always get through, so jokes to
// friends may use only part of it. The other limits keep anybody from being flooded.
const JOKE_EMAILS = { perSender: 10, perFriend: 3, everyone: 40 }; // in 24 hours

// Books one email. Returns { token } for its "don't email me" link, or { refused } with the reason.
async function bookJokeEmail(senderEmail, friendEmail, jokeId) {
  const token  = crypto.randomBytes(24).toString('base64url');
  const sender = hashToken(senderEmail), friend = hashToken(friendEmail);
  return inTransaction(async client => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('joke_emails'))");
    // The links in old emails keep working for half a year
    await client.query("DELETE FROM joke_emails WHERE created_at < NOW() - INTERVAL '180 days'");
    if ((await client.query('SELECT 1 FROM joke_email_stops WHERE friend = $1', [friend])).rowCount) return { refused: 'stopped' };
    if ((await client.query(
      'SELECT 1 FROM joke_emails WHERE sender = $1 AND friend = $2 AND joke_id = $3', [sender, friend, jokeId]
    )).rowCount) return { refused: 'repeat' };
    const { rows: [sent] } = await client.query(`
      SELECT COUNT(*)::int AS everyone, (COUNT(*) FILTER (WHERE sender = $1))::int AS by_sender,
             (COUNT(*) FILTER (WHERE friend = $2))::int AS to_friend
      FROM joke_emails WHERE created_at > NOW() - INTERVAL '1 day'
    `, [sender, friend]);
    if (sent.by_sender >= JOKE_EMAILS.perSender) return { refused: 'sender' };
    if (sent.to_friend >= JOKE_EMAILS.perFriend) return { refused: 'friend' };
    if (sent.everyone  >= JOKE_EMAILS.everyone)  return { refused: 'everyone' };
    await client.query('INSERT INTO joke_emails (stop_hash, sender, friend, joke_id) VALUES ($1, $2, $3, $4)',
      [hashToken(token), sender, friend, jokeId]);
    return { token };
  });
}

// The email could not be sent, so it doesn't count
async function unbookJokeEmail(token) {
  await pool.query('DELETE FROM joke_emails WHERE stop_hash = $1', [hashToken(token)]);
}

// The name of whoever sent an emailed joke
async function getJokeSender(token) {
  const { rows: [row] } = await pool.query(`
    SELECT s.session_id, p.nickname FROM joke_emails e
    JOIN email_subscribers s ON encode(sha256(convert_to(s.email, 'UTF8')), 'hex') = e.sender AND s.logged_in_at IS NOT NULL
    LEFT JOIN players p ON p.session_id = s.session_id
    WHERE e.stop_hash = $1
  `, [hashToken(token)]);
  return row ? row.nickname || madeUpName(row.session_id) : null;
}

// Saves what the friend thought. Returns the joke's id, or null if the link no longer works.
async function answerJokeEmail(token, rating) {
  const { rows: [row] } = await pool.query(
    'UPDATE joke_emails SET rating = $2 WHERE stop_hash = $1 RETURNING joke_id', [hashToken(token), rating]);
  return row ? row.joke_id : null;
}

// Laughs the sender hasn't heard about yet. Each one is told once.
async function takeNewLaughs(senderEmail) {
  const { rows } = await pool.query(`
    UPDATE joke_emails e SET told = 1 FROM jokes j
    WHERE j.id = e.joke_id AND e.sender = $1 AND e.rating = 'funny' AND e.told = 0
    RETURNING j.title, j.safe_title, j.no_punch, j.category, j.story, j.punchline
  `, [hashToken(senderEmail)]);
  return rows.map(j => safeTitle(j) || j.category);
}

// ── The sender's own list of friends ─────────────────────────
// Everything here goes by the logged-in account of the session
const OWNER = '(SELECT id FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL)';

async function saveFriend(sessionId, email) {
  await pool.query(`
    INSERT INTO saved_friends (owner_id, email) SELECT id, $2 FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL
    ON CONFLICT (owner_id, email) DO UPDATE SET used_at = NOW()
  `, [sessionId, email]);
}

async function getFriends(sessionId) {
  const { rows } = await pool.query(`SELECT email FROM saved_friends WHERE owner_id = ${OWNER} ORDER BY used_at DESC LIMIT 100`, [sessionId]);
  return rows.map(r => r.email);
}

// Without an email it forgets all of them
async function forgetFriend(sessionId, email = null) {
  await pool.query(`DELETE FROM saved_friends WHERE owner_id = ${OWNER} AND ($2::text IS NULL OR email = $2)`, [sessionId, email]);
}

async function stopJokeEmails(token) {
  const { rowCount } = await pool.query(`
    INSERT INTO joke_email_stops (friend) SELECT friend FROM joke_emails WHERE stop_hash = $1
    ON CONFLICT (friend) DO UPDATE SET friend = EXCLUDED.friend
  `, [hashToken(token)]);
  // Somebody who doesn't want these emails shouldn't stay on anybody's list either
  await pool.query(`
    DELETE FROM saved_friends WHERE encode(sha256(convert_to(email, 'UTF8')), 'hex') =
      (SELECT friend FROM joke_emails WHERE stop_hash = $1)
  `, [hashToken(token)]);
  return rowCount > 0;
}

// ── Login by emailed link ─────────────────────────────────────
// Logging in puts the account's session id in the browser, so every device shares one history.
const hashToken = token => crypto.createHash('sha256').update(String(token)).digest('hex');

async function inTransaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// Returns a token for the login email, or null if this address got one in the last minute or
// 10 in the last day, so nobody can be flooded. Earlier links keep working until they expire.
async function createLoginLink(email, weekly = false, waiting = {}, daily = null) {
  const token = crypto.randomBytes(24).toString('base64url');
  return inTransaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [email]);
    await client.query(`DELETE FROM login_links WHERE created_at < NOW() - INTERVAL '1 day'`);
    const { rowCount } = await client.query(`
      INSERT INTO login_links (token_hash, email, weekly, wait_hash, wait_sid, wait_animal, daily)
      SELECT $1, $2, $3, $4, $5, $6, $7
      WHERE (SELECT COUNT(*) FROM login_links WHERE email = $2) < 10
        AND NOT EXISTS (SELECT 1 FROM login_links WHERE email = $2 AND created_at > NOW() - INTERVAL '1 minute')
    `, [hashToken(token), email, weekly, waiting.code ? hashToken(waiting.code) : null, waiting.sid || null, waiting.animal || null, daily]);
    return rowCount ? token : null;
  });
}

// The email could not be sent, so let the person try again straight away
async function deleteLoginLink(token) {
  await pool.query('DELETE FROM login_links WHERE token_hash = $1', [hashToken(token)]);
}

// Links last an hour and work once. Adds what this browser has rated so far to the account.
// Returns the account's session id, or null if the link no longer works.
async function redeemLoginLink(token, browserSid) {
  return inTransaction(async client => {
    const { rows: [link] } = await client.query(`
      UPDATE login_links SET used_at = NOW()
      WHERE token_hash = $1 AND used_at IS NULL AND created_at > NOW() - INTERVAL '1 hour'
      RETURNING email, weekly, daily
    `, [hashToken(token)]);
    if (!link) return null;

    await client.query(
      'INSERT INTO email_subscribers (email, active) VALUES ($1, 0) ON CONFLICT (email) DO NOTHING', [link.email]
    );
    const { rows: [account] } = await client.query(
      'SELECT session_id, logged_in_at FROM email_subscribers WHERE email = $1 FOR UPDATE', [link.email]
    );

    let sid = account.session_id;
    if (!account.logged_in_at) {
      // First login: start a private session id, since whoever typed this address in before may
      // know the old one. Progress saved under the old one is copied over.
      const claimed = account.session_id;
      sid = crypto.randomUUID();
      if (claimed && claimed !== browserSid) {
        await client.query(`
          INSERT INTO user_ratings (session_id, joke_id, rating, rated_at, groan, counted)
          SELECT $2, joke_id, rating, rated_at, groan, counted FROM user_ratings WHERE session_id = $1
        `, [claimed, sid]);
      }
      await client.query(
        'UPDATE email_subscribers SET session_id = $2, logged_in_at = NOW() WHERE email = $1', [link.email, sid]
      );
    }

    // Leave the browser's ratings alone if they belong to somebody else's account
    const { rowCount: otherAccount } = await client.query(
      'SELECT 1 FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL', [browserSid]
    );
    if (browserSid !== sid && !otherAccount) {
      await client.query(`
        DELETE FROM user_ratings a USING user_ratings b
        WHERE a.session_id = $1 AND b.session_id = $2 AND a.joke_id = b.joke_id
      `, [browserSid, sid]);
      await client.query('UPDATE user_ratings SET session_id = $2 WHERE session_id = $1', [browserSid, sid]);
      // The nickname comes along too, unless the account already has one
      await client.query(`
        DELETE FROM players WHERE session_id = $1 AND EXISTS (SELECT 1 FROM players WHERE session_id = $2)
      `, [browserSid, sid]);
      await client.query('UPDATE players SET session_id = $2 WHERE session_id = $1', [browserSid, sid]);
      await client.query(`
        INSERT INTO follows (session_id, page_id, created_at) SELECT $2, page_id, created_at FROM follows WHERE session_id = $1
        ON CONFLICT DO NOTHING
      `, [browserSid, sid]);
      await client.query('DELETE FROM follows WHERE session_id = $1', [browserSid]);
    }
    // Clicking the link proves the address, so this needs no confirmation email. It never switches the email off.
    if (link.weekly) await setWeeklyEmail(sid, true, client);
    if (link.daily) await setDailyDad(sid, link.daily, client);
    return sid;
  });
}

// An icon on an iPhone's home screen is a separate browser, and links in emails open in Safari. So the icon
// waits with a secret code, and whoever opens the link says which animal the icon shows. That way nobody
// gets into somebody else's account by asking for a link and hoping that they press it.
async function getWaitingLogin(token) {
  const { rows } = await pool.query(`
    SELECT wait_animal AS animal, wait_sid AS sid FROM login_links
    WHERE token_hash = $1 AND wait_hash IS NOT NULL AND used_at IS NULL AND created_at > NOW() - INTERVAL '1 hour'
  `, [hashToken(token)]);
  return rows[0] || null;
}

// { from, to } (session ids) once the icon may log in, { wrong: true } after a wrong animal, which also
// ends the link, or null if the link no longer works
async function approveWaitingLogin(token, animal) {
  const waiting = await getWaitingLogin(token);
  if (!waiting) return null;
  if (waiting.animal !== animal) { await deleteLoginLink(token); return { wrong: true }; }
  const to = await redeemLoginLink(token, waiting.sid);
  if (!to) return null;
  await pool.query('UPDATE login_links SET wait_result = $2 WHERE token_hash = $1', [hashToken(token), to]);
  return { from: waiting.sid, to };
}

// What the waiting icon asks: the account's session id, false while nobody approved it, null if it's over.
// It can ask again, because a phone may close the icon before the answer arrives.
async function collectWaitingLogin(code) {
  const { rows } = await pool.query(`
    SELECT wait_result AS sid FROM login_links WHERE wait_hash = $1 AND created_at > NOW() - INTERVAL '2 hours'
      AND (wait_result IS NOT NULL OR created_at > NOW() - INTERVAL '1 hour')
  `, [hashToken(code)]);
  return rows[0] ? rows[0].sid || false : null;
}

// The email this session is logged in with and whether it gets the weekly email, or null
async function getAccount(sessionId) {
  const { rows } = await pool.query(`
    SELECT email, active = 1 AND confirmed_at IS NOT NULL AS weekly
    FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL
  `, [sessionId]);
  return rows[0] || null;
}

// ── The Dad Joke Club (/dad) ──────────────────────────────────
// Anybody who is logged in is a member. Rating a dad joke anywhere on the site counts as having heard it.
async function getDadMember(sessionId) {
  const account = await getAccount(sessionId);
  if (!account) return null;
  const [{ rows: [since] }, { rows: [n] }, player] = await Promise.all([
    pool.query('SELECT logged_in_at FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL', [sessionId]),
    pool.query(`
      WITH rated AS (
        SELECT r.joke_id, r.rating, r.groan FROM user_ratings r JOIN jokes j ON j.id = r.joke_id
        WHERE r.session_id = $1 AND r.rating <> 'skip' AND (j.category = 'Dad Jokes' OR j.external_id = ANY($2))
      )
      SELECT (COUNT(*) FILTER (WHERE rating <> 'not'))::int AS groans, (COUNT(*) FILTER (WHERE groan = 5))::int AS peak,
             ARRAY(SELECT joke_id FROM rated UNION SELECT joke_id FROM dad_heard WHERE session_id = $1) AS heard
      FROM rated
    `, [sessionId, dadPicks]),
    getPlayer(sessionId)
  ]);
  return { name: player.name, hasNickname: player.hasNickname, since: since.logged_in_at, ...n };
}

// False if nobody is logged in
async function hearDadJokes(sessionId, ids) {
  if (!await getAccount(sessionId)) return false;
  await pool.query(`
    INSERT INTO dad_heard (session_id, joke_id) SELECT $1, id FROM jokes WHERE id = ANY($2::int[]) ON CONFLICT DO NOTHING
  `, [sessionId, ids]);
  return true;
}

// Turns the weekly email on or off for a logged in person. The login link already proved that the
// address is theirs, so there is no welcome email to confirm. False if nobody is logged in.
async function setWeeklyEmail(sessionId, on, db = pool) {
  const { rowCount } = await db.query(on ? `
    UPDATE email_subscribers
    SET active = 1, confirmed_at = COALESCE(confirmed_at, NOW()), confirm_token = COALESCE(confirm_token, $2)
    WHERE session_id = $1 AND logged_in_at IS NOT NULL
  ` : `
    UPDATE email_subscribers SET active = 0, confirmed_at = NULL, confirm_token = NULL
    WHERE session_id = $1 AND logged_in_at IS NOT NULL
  `, on ? [sessionId, crypto.randomUUID()] : [sessionId]);
  return rowCount > 0;
}

// The daily dad joke, on with the name of the site it comes from, or off with null. The first one comes tomorrow.
// False if nobody is logged in.
async function setDailyDad(sessionId, brand, db = pool) {
  const { rows: [who] } = await db.query('SELECT id FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL', [sessionId]);
  if (!who) return false;
  if (!brand) await db.query('DELETE FROM dad_daily WHERE subscriber_id = $1', [who.id]);
  else await db.query(`INSERT INTO dad_daily (subscriber_id, brand, last_day) VALUES ($1, $2, (NOW() AT TIME ZONE 'America/New_York')::date)
    ON CONFLICT (subscriber_id) DO UPDATE SET brand = EXCLUDED.brand`, [who.id, brand]);
  return true;
}

// Days in a row with a rating, up to today or yesterday in the visitor's time zone
async function getStreak(sessionId, timeZone) {
  const { rows } = await pool.query(`
    SELECT DISTINCT (NOW() AT TIME ZONE $2)::date - (rated_at::timestamptz AT TIME ZONE $2)::date AS days_ago
    FROM user_ratings WHERE session_id = $1 AND rating <> 'skip'
    ORDER BY days_ago
  `, [sessionId, timeZone]);
  const ago = rows.map(r => r.days_ago);
  if (!ago.length || ago[0] > 1) return { days: 0, ratedToday: false };
  let days = 1;
  while (ago[days] === ago[0] + days) days++;
  return { days, ratedToday: ago[0] === 0 };
}

// For search engines, so without 18+ jokes
// ── Jokes good enough for Google ──────────────────────────────
// Live jokes that Claude has read and that need no more work: no repair or decision is waiting. Best first.
// scan has what the joke topics in topics.js look at.
async function getCheckedJokes() {
  const { rows } = await pool.query(`
    SELECT j.id, j.external_id, j.category, j.title, j.safe_title, j.story, j.punchline, j.no_punch, s.data AS scan
    FROM jokes j JOIN joke_scans s ON s.joke_id = j.id
    WHERE ${LIVE} AND ${inSection(false)} AND (${FINISHED} OR (${READY} AND j.external_id = ANY($1))) -- the picked dad jokes: John said keep
    ORDER BY j.quality DESC, j.id
  `, [dadPicks]);
  // A dad joke that a visitor sent in was approved on the admin page, but nobody has made a scan of it. It goes
  // last, and with these notes it stays in Dad's tool chest: not the joke of the day, and not in a lunch box.
  const { rows: sentIn } = await pool.query(`
    SELECT j.id, j.external_id, j.category, j.title, j.safe_title, j.story, j.punchline, j.no_punch
    FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id
    WHERE ${LIVE} AND ${inSection(false)} AND j.source = 'community' AND j.category = 'Dad Jokes'
      AND (s.data ? 'ratings') IS NOT TRUE AND s.repair IS DISTINCT FROM 'waiting' AND s.visible IS DISTINCT FROM 'ask'
    ORDER BY j.id
  `);
  for (const joke of sentIn) rows.push({ ...joke, scan: { categories: [], format: '', tone: '', age: '', sensitive: [], needs: '',
    words: `${joke.story} ${joke.punchline}`.split(/\s+/).length, ratings: { edge: 3 } } });
  return rows.map(({ scan: { categories, format, tone, age, words, sensitive, needs, ratings }, ...joke }) =>
    ({ ...joke, scan: { categories, format, tone, age, words, sensitive, needs, edge: ratings.edge } }));
}
const READY = "s.data ? 'ratings' AND s.repair IS DISTINCT FROM 'waiting' AND s.visible IS DISTINCT FROM 'hidden'";
const FINISHED = "s.data ? 'ratings' AND s.repair IS DISTINCT FROM 'waiting' AND s.visible IS DISTINCT FROM 'ask'";

async function isChecked(jokeId) {
  const { rowCount } = await pool.query(`SELECT 1 FROM joke_scans s WHERE s.joke_id = $1 AND ${FINISHED}`, [jokeId]);
  return rowCount > 0;
}

async function purgeHatefulJokes() {
  // \y = PostgreSQL word boundary — prevents matching inside longer words (e.g. "suspicion")
  const patterns = [
    '\\ynigg[ae]r\\y', '\\ykike\\y', '\\yspic\\y', '\\ychink\\y',
    '\\ywetback\\y', '\\ygook\\y', '\\ytowelhead\\y', '\\yjigaboo\\y',
    '\\ysandnigger\\y', '\\ytranny\\y'
  ].join('|');
  // Delete ratings first to satisfy FK constraint, then delete the jokes
  await pool.query(
    `DELETE FROM user_ratings WHERE joke_id IN
       (SELECT id FROM jokes WHERE story ~* $1 OR punchline ~* $1)`,
    [patterns]
  );
  const { rowCount } = await pool.query(
    `DELETE FROM jokes WHERE story ~* $1 OR punchline ~* $1`,
    [patterns]
  );
  if (rowCount > 0) console.log(`[DB] Purged ${rowCount} hateful jokes`);
}

// ── Clean-up of jokes stored earlier ──────────────────────────
// Jokes that would change. A joke that was edited after an earlier clean-up is left out: any
// difference there was made on purpose. "visible" is false for leftovers nobody can see, such as
// spaces at the end of a line.
async function findCleanups() {
  const { rows } = await pool.query(`
    SELECT j.id, j.title, j.story, j.punchline FROM jokes j
    LEFT JOIN line_break_fixes f ON f.joke_id = j.id
    WHERE f.joke_id IS NULL
       OR (j.title = f.new_title AND j.story = f.new_story AND j.punchline = f.new_punchline)
    ORDER BY j.id
  `);
  const fixes = [];
  for (let i = 0; i < rows.length; i++) {
    if (i % 200 === 199) await new Promise(setImmediate); // lets the site answer visitors in between
    const before = rows[i], after = cleanJoke(before);
    if ((before.title || '') !== after.title || before.story !== after.story || before.punchline !== after.punchline) {
      fixes.push({ id: before.id, before, after, visible: isVisible(before, after) });
    }
  }
  return fixes;
}

async function getLineBreakStatus(offset = 0, limit = 10) {
  const visible = (await findCleanups()).filter(f => f.visible);
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM line_break_fixes');
  return { total: visible.length, fixed: n, examples: visible.slice(offset, offset + limit) };
}

async function applyLineBreakFixes() {
  const fixes = await findCleanups();
  return inTransaction(async client => {
    for (let i = 0; i < fixes.length; i += 500) {
      const batch = fixes.slice(i, i + 500);
      // Skips a joke that was edited or deleted since it was read
      await client.query(`
        WITH f AS (
          SELECT * FROM unnest($1::int[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[])
            AS t(id, old_title, old_story, old_punchline, new_title, new_story, new_punchline)
        ), updated AS (
          UPDATE jokes j SET title = f.new_title, story = f.new_story, punchline = f.new_punchline
          FROM f WHERE j.id = f.id AND j.story = f.old_story AND j.punchline = f.old_punchline
            AND j.title IS NOT DISTINCT FROM f.old_title
          RETURNING j.id
        )
        INSERT INTO line_break_fixes (joke_id, old_title, old_story, old_punchline, new_title, new_story, new_punchline)
        SELECT f.* FROM f JOIN updated u ON u.id = f.id
        ON CONFLICT (joke_id) DO UPDATE SET -- the old text stays the original, so undo goes all the way back
          new_title = EXCLUDED.new_title, new_story = EXCLUDED.new_story, new_punchline = EXCLUDED.new_punchline
      `, [batch.map(f => f.id),
        ...['title', 'story', 'punchline'].map(k => batch.map(f => f.before[k])),
        ...['title', 'story', 'punchline'].map(k => batch.map(f => f.after[k]))]);
    }
    return { fixed: fixes.filter(f => f.visible).length };
  });
}

// Puts the earlier text back, except in jokes that were edited after the clean-up
async function undoLineBreakFixes() {
  return inTransaction(async client => {
    const { rowCount } = await client.query(`
      UPDATE jokes j SET title = f.old_title, story = f.old_story, punchline = f.old_punchline
      FROM line_break_fixes f
      WHERE j.id = f.joke_id AND j.title = f.new_title AND j.story = f.new_story AND j.punchline = f.new_punchline
    `);
    await client.query('DELETE FROM line_break_fixes');
    return { restored: rowCount };
  });
}

// ── Combining categories that mean the same ───────────────────
// Which stored categories would get another name, as { to, from: [{ name, jokes }] }
async function getCategoryStatus() {
  const { rows } = await pool.query(`
    SELECT category AS name, COUNT(*)::int AS jokes FROM jokes
    WHERE category IS NOT NULL GROUP BY category ORDER BY category
  `);
  const groups = new Map();
  for (const r of rows) {
    const to = categoryName(r.name);
    groups.set(to, [...(groups.get(to) || []), r]);
  }
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM category_moves');
  return {
    moved: n,
    groups: [...groups].map(([to, from]) => ({ to, from })).filter(g => g.from.some(f => f.name !== g.to))
  };
}

async function combineCategories() {
  const names = (await getCategoryStatus()).groups
    .flatMap(g => g.from.filter(f => f.name !== g.to).map(f => [f.name, g.to]));
  // A joke that moves a second time keeps its first category for undo
  const { rowCount } = await pool.query(`
    WITH names AS (
      SELECT * FROM unnest($1::text[], $2::text[]) AS t(old_name, new_name)
    ), moved AS (
      UPDATE jokes j SET category = n.new_name FROM names n WHERE j.category = n.old_name
      RETURNING j.id, n.old_name, n.new_name
    )
    INSERT INTO category_moves (joke_id, old_category, new_category) SELECT * FROM moved
    ON CONFLICT (joke_id) DO UPDATE SET new_category = EXCLUDED.new_category, moved_at = NOW()
  `, [names.map(n => n[0]), names.map(n => n[1])]);
  return { moved: rowCount };
}

// Puts jokes back where they were, except ones given another category since
async function undoCombineCategories() {
  return inTransaction(async client => {
    const { rowCount } = await client.query(`
      UPDATE jokes j SET category = m.old_category FROM category_moves m
      WHERE j.id = m.joke_id AND j.category = m.new_category
    `);
    await client.query('DELETE FROM category_moves');
    return { restored: rowCount };
  });
}

// ── Chuck Norris jokes ────────────────────────────────────────
// The collector once stored thousands of them. Shows only the ones in chuck-norris.js, with
// repaired text, plus any that a visitor found funny. The rest are hidden, not deleted.
const CHUCK_SOURCE = 'api.chucknorris.io';

async function trimChuckNorris() {
  const titleOf = story => {
    const w = story.split(' ');
    return w.slice(0, 9).join(' ') + (w.length > 9 ? '…' : '');
  };
  return inTransaction(async client => {
    await client.query(`
      WITH kept AS (
        SELECT * FROM unnest($2::text[], $3::text[], $4::text[], $5::text[]) AS t(hash, title, story, punchline)
      ), found AS (
        SELECT j.*, k.title AS new_title, k.story AS new_story, k.punchline AS new_punchline
        FROM jokes j JOIN kept k ON k.hash = j.content_hash WHERE j.source = $1 AND j.is_archived = 0
      ), saved AS (
        INSERT INTO chuck_norris_changes
        SELECT id, FALSE, title, story, punchline, new_title, new_story, new_punchline FROM found
        ON CONFLICT DO NOTHING RETURNING *
      )
      UPDATE jokes j SET title = s.new_title, story = s.new_story, punchline = s.new_punchline
      FROM saved s WHERE j.id = s.joke_id
    `, [CHUCK_SOURCE, keptChuckNorris.map(j => j.hash), keptChuckNorris.map(j => titleOf(j.story)),
      keptChuckNorris.map(j => j.story), keptChuckNorris.map(j => j.punchline)]);
    const { rowCount } = await client.query(`
      WITH saved AS (
        INSERT INTO chuck_norris_changes
        SELECT id, TRUE, title, story, punchline, title, story, punchline FROM jokes
        WHERE source = $1 AND is_archived = 0 AND funny_count + really_count = 0 AND content_hash <> ALL($2::text[])
        ON CONFLICT DO NOTHING RETURNING joke_id
      )
      UPDATE jokes SET is_archived = 1 WHERE id IN (SELECT joke_id FROM saved)
    `, [CHUCK_SOURCE, keptChuckNorris.map(j => j.hash)]);
    return { hidden: rowCount };
  });
}

// Shows the hidden ones again and puts the earlier text back, except in jokes edited since
async function undoTrimChuckNorris() {
  return inTransaction(async client => {
    await client.query(`
      UPDATE jokes j SET title = c.old_title, story = c.old_story, punchline = c.old_punchline
      FROM chuck_norris_changes c
      WHERE j.id = c.joke_id AND NOT c.hidden
        AND j.title = c.new_title AND j.story = c.new_story AND j.punchline = c.new_punchline
    `);
    const { rowCount } = await client.query(`
      UPDATE jokes SET is_archived = 0
      WHERE removed_at IS NULL AND id IN (SELECT joke_id FROM chuck_norris_changes WHERE hidden)
    `);
    await client.query('DELETE FROM chuck_norris_changes');
    return { shown: rowCount };
  });
}

async function getChuckNorrisStatus() {
  const { rows: [r] } = await pool.query(`
    SELECT COUNT(*) FILTER (WHERE is_archived = 0)::int AS shown,
           (SELECT COUNT(*) FROM chuck_norris_changes WHERE hidden)::int AS hidden
    FROM jokes WHERE source = $1
  `, [CHUCK_SOURCE]);
  return r;
}

// ── Jokes hidden or translated by hand ────────────────────────
// Each joke in hand-edits.js is changed once. Its row stays after an undo, so a restart doesn't change it again.
// Shows the jokes in put-back.js again, also when a better telling was taken off (see lowQuality)
async function applyPutBack(list = putBackJokes) {
  const { rowCount } = await pool.query(`
    WITH back AS (
      UPDATE jokes j SET is_archived = 0, removed_at = NULL
      FROM unnest($1::text[], $2::text[], $3::timestamptz[]) AS p(external_id, source, at)
      WHERE j.external_id = p.external_id AND j.source = p.source AND j.is_archived = 1 AND j.removed_at < p.at
      RETURNING j.id
    )
    UPDATE joke_scans s SET visible = 'shown', pending = FALSE FROM back WHERE s.joke_id = back.id
  `, [list.map(p => p.id), list.map(p => p.source), list.map(p => p.at)]);
  return rowCount;
}

// Puts the jokes in strong-jokes.js in the 18+ section. What John chose on the admin page stays.
async function moveStrongJokes(list = strongJokes) {
  const { rowCount } = await pool.query(`
    UPDATE jokes j SET is_nsfw = 1, nsfw_by = 'scan'
    FROM unnest($1::int[], $2::text[]) AS s(id, title)
    WHERE j.id = s.id AND j.title = s.title AND j.is_nsfw = 0 AND j.nsfw_by IS DISTINCT FROM 'admin'
  `, [list.map(j => j.id), list.map(j => j.title)]);
  return rowCount;
}

async function applyHandEdits() {
  const col = f => handEdits.map(f);
  return inTransaction(async client => {
    const { rowCount } = await client.query(`
      WITH e AS (
        SELECT * FROM unnest($1::text[], $2::boolean[], $3::text[], $4::text[], $5::text[])
          AS t(external_id, hidden, title, story, punchline)
      ), saved AS (
        INSERT INTO hand_edits (joke_id, hidden, old_title, old_story, old_punchline, new_title, new_story, new_punchline)
        SELECT j.id, e.hidden, j.title, j.story, j.punchline,
               COALESCE(e.title, j.title), COALESCE(e.story, j.story), COALESCE(e.punchline, j.punchline)
        FROM jokes j JOIN e ON e.external_id = j.external_id
        WHERE j.source IN ('wocka.com', 'stupidstuff.org') AND j.is_archived = 0
        ON CONFLICT DO NOTHING RETURNING *
      )
      UPDATE jokes j SET title = s.new_title, story = s.new_story, punchline = s.new_punchline,
                         is_archived = CASE WHEN s.hidden THEN 1 ELSE 0 END
      FROM saved s WHERE j.id = s.joke_id
    `, [col(e => e.id), col(e => !!e.hide), col(e => e.title || null), col(e => e.story || null), col(e => e.punchline || null)]);
    return rowCount;
  });
}

async function getHandEdits() {
  const { rows } = await pool.query(`
    SELECT joke_id AS id, hidden, old_title, old_story, old_punchline, new_title, new_story, new_punchline
    FROM hand_edits WHERE NOT undone ORDER BY hidden, joke_id
  `);
  return rows;
}

// Shows the joke again, or puts its own words back unless it was edited since
async function undoHandEdit(jokeId) {
  return inTransaction(async client => {
    const { rows: [e] } = await client.query(
      'UPDATE hand_edits SET undone = TRUE WHERE joke_id = $1 AND NOT undone RETURNING *', [jokeId]);
    if (!e) return { restored: 0 };
    const { rowCount } = e.hidden
      ? await client.query('UPDATE jokes SET is_archived = 0, removed_at = NULL WHERE id = $1', [jokeId])
      : await client.query(`
          UPDATE jokes SET title = $2, story = $3, punchline = $4
          WHERE id = $1 AND title = $5 AND story = $6 AND punchline = $7
        `, [jokeId, e.old_title, e.old_story, e.old_punchline, e.new_title, e.new_story, e.new_punchline]);
    return { restored: rowCount };
  });
}

// ── Joke scans ────────────────────────────────────────────────
// Each joke in joke-scans.json is stored once, so a restart never repeats or overrides anything.
//   repair:  'waiting' for approval, 'applied' or 'skipped'. NULL = nothing to repair.
//   visible: 'hidden' by the scan, 'ask' = John decides, 'shown' or 'removed' = John decided. NULL = fine.
//   pending: John can't decide yet. The joke waits on its own list, and "Approve all" leaves it alone.
//   ai_ask:  what John wants AI to change (see applyFixes). Until it is settled the joke is on that list only.
//   by_request: the new text is John's own or was made for him, so it shows also when the joke is off the site.
// A joke that Claude hasn't read yet gets a row without notes (data has no ratings, see READ) when John
// asks for something on it. Its scan fills that in later, and what John decided stays.
// Storing a scan settles whether the joke is 18+ (never against the admin page's choice), hides the
// jokes with advice 'hide', and lets held back and waiting jokes with advice 'keep' onto the site. A waiting
// joke with advice 'review' stays off the site until John decides.
const READ = "s.data ? 'ratings'";
const keepRow = (jokeId, db = pool) => db.query(
  "INSERT INTO joke_scans (joke_id, data) SELECT id, '{}' FROM jokes WHERE id = $1 ON CONFLICT DO NOTHING", [jokeId]);

async function applyScans() {
  // Our own classics have no id from another site, so they get one made of their first words, as in joke-scans.json
  await pool.query(`UPDATE jokes SET external_id = 'builtin_' || short_hash WHERE source = 'builtin' AND external_id IS NULL`);
  // The picked jokes already have their final text, so there is nothing to repair in them
  const scans = [...jokeScans, ...readyJokes.map(({ story, punchline, title, source, category, ...scan }) => scan)];
  const col = f => scans.map(f);
  return inTransaction(async client => {
    const { rows } = await client.query(`
      WITH s AS (
        SELECT * FROM unnest($1::text[], $2::text[], $3::jsonb[], $4::text[], $5::text[], $6::text[], $7::date[])
          AS t(external_id, source, data, advice, story, punchline, scanned_at)
      )
      INSERT INTO joke_scans AS s (joke_id, data, new_story, new_punchline, repair, visible, scanned_at)
      SELECT DISTINCT ON (j.id) j.id, s.data, s.story, s.punchline,
             CASE WHEN s.story IS NOT NULL THEN 'waiting' END,
             CASE WHEN j.is_archived = 1 AND j.is_waiting = 0 THEN NULL WHEN s.advice = 'hide' THEN 'hidden' WHEN s.advice = 'review' THEN 'ask' END,
             s.scanned_at
      FROM s JOIN jokes j ON j.external_id = s.external_id AND j.source = s.source
      ORDER BY j.id
      ON CONFLICT (joke_id) DO UPDATE SET data = EXCLUDED.data || s.data, scanned_at = EXCLUDED.scanned_at,
        new_story = CASE WHEN s.repair IS NULL THEN EXCLUDED.new_story ELSE s.new_story END,
        new_punchline = CASE WHEN s.repair IS NULL THEN EXCLUDED.new_punchline ELSE s.new_punchline END,
        repair = COALESCE(s.repair, EXCLUDED.repair), visible = COALESCE(s.visible, EXCLUDED.visible)
      WHERE NOT ${READ}
      RETURNING joke_id
    `, [col(s => s.id), col(s => SCAN_SOURCES[s.id.split('_')[0]]), col(({ story, punchline, ...data }) => JSON.stringify(data)),
      col(s => s.advice), col(s => s.story ?? null), col(s => s.punchline ?? null), col(s => s.scanned)]);
    if (!rows.length) return 0;
    const ids = rows.map(r => r.joke_id);
    await client.query(`
      UPDATE jokes j SET
        is_nsfw = CASE WHEN nsfw_by = 'admin' THEN is_nsfw WHEN (s.data->>'adult')::boolean THEN 1 ELSE 0 END,
        nsfw_by = CASE WHEN nsfw_by = 'admin' THEN 'admin' ELSE 'scan' END,
        is_held = CASE WHEN s.visible = 'ask' THEN is_held ELSE 0 END,
        is_archived = CASE WHEN s.visible = 'hidden' THEN 1 WHEN is_waiting = 1 AND s.visible IS NULL THEN 0 ELSE is_archived END,
        is_waiting = CASE WHEN s.visible = 'ask' THEN is_waiting ELSE 0 END
      FROM joke_scans s WHERE s.joke_id = j.id AND j.id = ANY($1)
    `, [ids]);
    // The same joke found twice goes to the duplicates list, where John picks which one stays
    await client.query(`
      INSERT INTO potential_duplicates (joke_a_id, joke_b_id, similarity, ai_verdict)
      SELECT DISTINCT LEAST(a.id, b.id), GREATEST(a.id, b.id), 1, 'duplicate'
      FROM joke_scans s
      JOIN jokes a ON a.id = s.joke_id
      CROSS JOIN LATERAL jsonb_array_elements_text(COALESCE(s.data->'same', '[]')) AS t(external_id)
      JOIN jokes b ON b.external_id = t.external_id AND b.source = ANY($2)
      WHERE s.joke_id = ANY($1) AND a.id <> b.id AND a.is_archived = 0 AND b.is_archived = 0
      ON CONFLICT (joke_a_id, joke_b_id) DO NOTHING
    `, [ids, Object.values(SCAN_SOURCES)]);
    return ids.length;
  });
}

// The jokes that have an explanation, and the explanation of one of them
async function getExplainedIds() {
  return (await pool.query("SELECT joke_id FROM joke_notes WHERE explainer <> ''")).rows.map(r => r.joke_id);
}
async function getExplainer(id) {
  return (await pool.query('SELECT explainer FROM joke_notes WHERE joke_id = $1', [id])).rows[0]?.explainer || null;
}

// Stores joke-notes.json: why each joke is funny (joke_notes, for the DGI button) and a title that
// doesn't give the punchline away, where the joke's own did. Unlike a scan, a note that changes in the
// file is stored again, so notes can be added to jokes that were read long ago.
// `from` is the title Claude read: if somebody gives the joke another title, that one is shown.
// It also stores the scores by age, the size of the laugh, the references and the email mark (see joke_notes).
// The kept Chuck Norris jokes (chuck-norris.js) have no id from a reading: theirs is chucknorris_ plus the hash.
const NOTE_SOURCES = { ...SCAN_SOURCES, chucknorris: 'api.chucknorris.io' };
const lettersOf = c => `regexp_replace(lower(${c}), '[^a-z0-9]', '', 'g')`;
async function applyNotes(notes = jokeNotes) {
  const col = f => notes.map(f);
  return inTransaction(async client => {
    const { rowCount } = await client.query(`
      WITH n AS (
        SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[], $6::text[], $7::smallint[], $8::text[], $9::boolean[])
          AS t(external_id, source, explainer, title, from_title, ages, laugh, refs, email)
      ), found AS (
        SELECT DISTINCT ON (j.id) j.id, n.explainer, n.title, n.from_title, n.ages::smallint[] AS ages, n.laugh, n.refs, n.email
        FROM n JOIN jokes j ON j.source = n.source
          AND n.external_id = CASE WHEN j.source = 'api.chucknorris.io' THEN 'chucknorris_' || j.content_hash ELSE j.external_id END
        ORDER BY j.id
      ), titled AS (
        UPDATE jokes j SET safe_title = f.title FROM found f
        WHERE j.id = f.id AND j.safe_title IS DISTINCT FROM f.title
          AND (f.title IS NULL OR ${lettersOf('j.title')} = ${lettersOf('f.from_title')})
      )
      INSERT INTO joke_notes (joke_id, explainer, age_scores, laugh, refs, email_ok) SELECT id, explainer, ages, laugh, refs, email FROM found
      ON CONFLICT (joke_id) DO UPDATE SET explainer = EXCLUDED.explainer, age_scores = EXCLUDED.age_scores, laugh = EXCLUDED.laugh,
        refs = EXCLUDED.refs, email_ok = EXCLUDED.email_ok, noted_at = NOW()
      WHERE (joke_notes.explainer, joke_notes.age_scores, joke_notes.laugh, joke_notes.refs, joke_notes.email_ok)
        IS DISTINCT FROM (EXCLUDED.explainer, EXCLUDED.age_scores, EXCLUDED.laugh, EXCLUDED.refs, EXCLUDED.email_ok)
    `, [col(n => n.id), col(n => NOTE_SOURCES[n.id.split('_')[0]]),
      col(n => n.explain), col(n => n.title ?? null), col(n => n.from ?? null),
      col(n => n.ages ? `{${n.ages.map(a => a ?? 'NULL')}}` : null), col(n => n.laugh ?? null), col(n => n.refs ?? null), col(n => n.email ?? null)]);
    return rowCount;
  });
}

// Stores joke-details.json: a second, stricter reading of the jokes on the site. Each entry has score, lands (does the
// ending work) and relate (how many people know the situation), 1 to 10; known (1 fresh, 2 familiar, 3 everybody knows
// it); pun and word; flags (weak points); posts and best (how often Reddit had it, and its most votes). Two things go to
// John to decide, and nothing leaves the site by itself: `weak` says why a joke may have to go ("Keep or hide?"), and
// `same` lists the other copies of it (the duplicates list). Each is asked only once.
async function applyDetails(details = jokeDetails) {
  return inTransaction(async client => {
    const { rows } = await client.query(`
      INSERT INTO joke_details AS d (joke_id, data)
      SELECT DISTINCT ON (j.id) j.id, n.data
      FROM unnest($1::text[], $2::text[], $3::jsonb[]) AS n(external_id, source, data) JOIN jokes j ON j.source = n.source
        AND n.external_id = CASE WHEN j.source = 'api.chucknorris.io' THEN 'chucknorris_' || j.content_hash ELSE j.external_id END
      ORDER BY j.id
      ON CONFLICT (joke_id) DO UPDATE SET data = EXCLUDED.data WHERE d.data <> EXCLUDED.data
      RETURNING joke_id
    `, [details.map(d => d.id), details.map(d => NOTE_SOURCES[d.id.split('_')[0]]), details.map(({ id, ...d }) => JSON.stringify(d))]);
    const ids = rows.map(r => r.joke_id);
    if (!ids.length) return { stored: 0, asked: 0, pairs: 0 };
    const { rowCount: asked } = await client.query(`
      WITH a AS (
        UPDATE joke_details d SET asked = TRUE FROM jokes j
        WHERE d.joke_id = ANY($1) AND j.id = d.joke_id AND d.data ? 'weak' AND NOT d.asked AND j.is_archived = 0 AND j.is_low = 0
        RETURNING d.joke_id
      )
      UPDATE joke_scans s SET visible = 'ask' FROM a WHERE s.joke_id = a.joke_id AND s.visible IS NULL AND NOT s.pending
    `, [ids]);
    const { rowCount: pairs } = await client.query(`
      INSERT INTO potential_duplicates (joke_a_id, joke_b_id, similarity, ai_verdict)
      SELECT DISTINCT LEAST(a.id, b.id), GREATEST(a.id, b.id), 1, 'duplicate'
      FROM unnest($2::text[], $3::text[], $4::text[], $5::text[]) AS p(a_id, a_source, b_id, b_source)
      JOIN jokes a ON a.external_id = p.a_id AND a.source = p.a_source
      JOIN jokes b ON b.external_id = p.b_id AND b.source = p.b_source
      WHERE a.id = ANY($1) AND a.id <> b.id AND a.is_archived = 0 AND b.is_archived = 0
      ON CONFLICT (joke_a_id, joke_b_id) DO NOTHING
    `, [ids, ...(list => [list.map(p => p[0]), list.map(p => NOTE_SOURCES[p[0].split('_')[0]]), list.map(p => p[1]), list.map(p => NOTE_SOURCES[p[1].split('_')[0]])])(
      details.flatMap(d => (d.same || []).map(other => [d.id, other])))]);
    return { stored: ids.length, asked, pairs };
  });
}

// Marks the jokes in whole-jokes.json as having no real punchline. The admin page's own choice stays.
async function applyWhole(ids = wholeJokes) {
  const { rowCount } = await pool.query(`
    UPDATE jokes j SET no_punch = TRUE FROM unnest($1::text[], $2::text[]) AS t(external_id, source)
    WHERE j.external_id = t.external_id AND j.source = t.source AND j.no_punch IS NULL
  `, [ids, ids.map(id => SCAN_SOURCES[id.split('_')[0]])]);
  return rowCount;
}

// Puts the jokes from dad-jokes.json and picked-jokes.json on the site. Runs just before applyScans, which stores their scans;
// a joke with a stored scan is done, so later changes on the admin page stay. One the site
// already has gets the corrected text, unless somebody took it off the site.
async function addReadyJokes() {
  return inTransaction(async client => {
    const { rows } = await client.query(`
      SELECT j.id, j.source, j.external_id, j.is_archived = 1 AND j.is_waiting = 0 AS removed, s.joke_id IS NOT NULL AS scanned
      FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id
      WHERE j.source || ' ' || j.external_id = ANY($1)
    `, [[...readyJokeIds]]);
    const known = new Map(rows.map(r => [`${r.source} ${r.external_id}`, r]));
    let added = 0;
    for (const j of readyJokes) {
      const old = known.get(`${j.source} ${j.id}`);
      if (old && (old.scanned || old.removed)) continue;
      const text = [categoryName(j.category), j.title, j.story, j.punchline];
      const { rowCount } = old
        ? await client.query("UPDATE jokes SET category = CASE WHEN $1 = 'Misc' THEN category ELSE $1 END, title = $2, story = $3, punchline = $4 WHERE id = $5", [...text, old.id])
        // The same words waiting to be checked under another source become this joke
        : await client.query(`
          INSERT INTO jokes (category, title, story, punchline, external_id, source, content_hash, short_hash)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          ON CONFLICT (content_hash) DO UPDATE SET category = EXCLUDED.category, title = EXCLUDED.title,
            story = EXCLUDED.story, punchline = EXCLUDED.punchline, external_id = EXCLUDED.external_id,
            source = EXCLUDED.source, is_waiting = 0, is_archived = 0
          WHERE jokes.is_waiting = 1
        `, [...text, j.id, j.source, contentHash(j.story, j.punchline), shortHash(j.story)]);
      added += rowCount;
    }
    return added;
  });
}

// Once: the jokes the importer put on the site before there was a waiting list go on it as well.
// The two big collections stay, and so does anything a scan or somebody on the admin page approved.
async function holdUncheckedImports() {
  return inTransaction(async client => {
    const { rowCount: first } = await client.query(
      "INSERT INTO app_settings (key, value) VALUES ('imports_waiting', NOW()::text) ON CONFLICT DO NOTHING");
    if (!first) return 0;
    const { rowCount } = await client.query(`
      UPDATE jokes j SET is_waiting = 1, is_archived = 1
      WHERE is_archived = 0 AND source = ANY($1) AND nsfw_by IS DISTINCT FROM 'admin'
        AND NOT EXISTS (SELECT 1 FROM joke_scans s WHERE s.joke_id = j.id)
    `, [Object.values(SCAN_SOURCES).filter(s => !['wocka.com', 'stupidstuff.org'].includes(s))]);
    return rowCount;
  });
}

// Imported jokes nobody has checked yet, oldest first, for the daily check. Jokes sent in by visitors are never in here.
async function getWaitingJokes(limit = 200) {
  const { rows: [{ total }] } = await pool.query(`
    SELECT COUNT(*)::int AS total FROM jokes j
    WHERE is_waiting = 1 AND is_pending = 0 AND NOT EXISTS (SELECT 1 FROM joke_scans s WHERE s.joke_id = j.id)`);
  const { rows } = await pool.query(`
    SELECT external_id, source, category, title, story, punchline, is_nsfw, created_at FROM jokes j
    WHERE is_waiting = 1 AND is_pending = 0 AND NOT EXISTS (SELECT 1 FROM joke_scans s WHERE s.joke_id = j.id)
    ORDER BY id LIMIT $1`, [limit]);
  return { total, jokes: rows };
}

const REPAIR = "s.repair = 'waiting' AND ((j.is_archived = 0 AND j.is_low = 0) OR s.by_request)";
const ASK = "s.visible = 'ask' AND ((j.is_archived = 0 AND j.is_low = 0) OR j.is_waiting = 1)";
const UNTOUCHED = 'NOT s.pending AND s.ai_ask IS NULL';
const SCAN_VIEWS = {
  repairs: `${REPAIR} AND ${UNTOUCHED}`,
  ask: `${ASK} AND ${UNTOUCHED}`,
  pending: `s.pending AND s.ai_ask IS NULL AND ((${REPAIR}) OR (${ASK}) OR (j.is_archived = 0 AND j.is_low = 0))`,
  ai: 's.ai_ask IS NOT NULL',
  approved: "s.repair = 'applied'",
  hidden: "s.visible = 'hidden' AND j.is_archived = 1",
  low: 'j.is_low = 1 AND j.is_archived = 0'
};

// How many jokes wait in each list, and how many notes for Claude have an answer
async function getScanCounts() {
  const { rows: [counts] } = await pool.query(`
    SELECT COUNT(*) FILTER (WHERE ${READ})::int AS scanned, ${Object.entries(SCAN_VIEWS).map(([k, w]) => `COUNT(*) FILTER (WHERE ${w})::int AS ${k}`).join(', ')},
           COUNT(*) FILTER (WHERE s.ai_answer IS NOT NULL)::int AS answers
    FROM joke_scans s JOIN jokes j ON j.id = s.joke_id
  `);
  const { answers, ...rest } = counts;
  return { counts: rest, answers };
}

async function getScans(view, offset = 0, limit = 10) {
  const where = SCAN_VIEWS[view] || SCAN_VIEWS.repairs;
  const { counts } = await getScanCounts();
  const { rows } = await pool.query(`
    SELECT j.id, j.title, j.story, j.punchline, j.is_nsfw, j.is_held, j.quality,
           s.data || CASE WHEN d.asked AND s.visible = 'ask' THEN jsonb_build_object('why', d.data->>'weak') ELSE '{}' END AS data,
           s.new_story, s.new_punchline, s.old_story, s.old_punchline, s.repair,
           s.visible, s.pending, s.ai_ask, s.ai_answer, j.is_waiting, j.no_punch
    FROM joke_scans s JOIN jokes j ON j.id = s.joke_id LEFT JOIN joke_details d ON d.joke_id = j.id
    WHERE ${where} ORDER BY ${view === 'low' ? 'j.quality DESC NULLS LAST, ' : ''}j.id LIMIT $1 OFFSET $2
  `, [limit, offset]);
  const { rows: [last] } = await pool.query(`
    SELECT b.id, b.action, COUNT(*)::int AS jokes FROM scan_bulk b JOIN scan_bulk_jokes c ON c.bulk_id = b.id
    WHERE NOT b.undone GROUP BY b.id ORDER BY b.id DESC LIMIT 1`);
  return { counts, jokes: rows, last };
}

// The letters of a joke without spaces and punctuation, to tell whether somebody rewrote it since the scan
const lettersHash = text => `md5(regexp_replace(lower(${text}), '[^a-z0-9]', '', 'g'))`;
const LETTERS = lettersHash('j.story || j.punchline');

// Puts repairs on the site. A joke whose words changed since the scan is left alone.
async function applyRepairs(client, ids) {
  const { rowCount } = await client.query(`
      WITH picked AS (
        UPDATE joke_scans s SET repair = 'applied', old_story = j.story, old_punchline = j.punchline,
          pending = FALSE, ai_ask = NULL, ai_answer = NULL
        FROM jokes j
        WHERE j.id = s.joke_id AND s.repair = 'waiting' AND j.id = ANY($1::int[])
          AND ${LETTERS} = s.data->>'was'
        RETURNING s.joke_id, s.new_story, s.new_punchline
      )
      UPDATE jokes j SET story = p.new_story, punchline = p.new_punchline FROM picked p WHERE j.id = p.joke_id
    `, [ids]);
  return rowCount;
}
const approveRepairs = async jokeId => ({ repaired: await inTransaction(client => applyRepairs(client, [jokeId])) });

// ── A whole list at once ──────────────────────────────────────
const BULK = { // what can be done with each list
  repairs: ['approve', 'later'], ask: ['show', 'hide', 'later'], pending: ['approve', 'now']
};
// Everything these buttons can change about a joke
const SCAN_STATE = `jsonb_build_object('repair', s.repair, 'visible', s.visible, 'pending', s.pending, 'ai_answer', s.ai_answer,
  'old_story', s.old_story, 'old_punchline', s.old_punchline, 'story', j.story, 'punchline', j.punchline,
  'is_archived', j.is_archived, 'is_pending', j.is_pending, 'is_waiting', j.is_waiting, 'is_held', j.is_held, 'removed_at', j.removed_at)`;

async function bulkScans(view, action) {
  if (!BULK[view]?.includes(action)) return { error: 'This list cannot do that' };
  const changed = await inTransaction(async client => {
    const { rows: [{ id }] } = await client.query('INSERT INTO scan_bulk (action) VALUES ($1) RETURNING id', [action]);
    const { rows } = await client.query(`
      INSERT INTO scan_bulk_jokes (bulk_id, joke_id, before)
      SELECT $1, j.id, ${SCAN_STATE} FROM joke_scans s JOIN jokes j ON j.id = s.joke_id
      WHERE ${SCAN_VIEWS[view]} ${action === 'approve' ? "AND s.repair = 'waiting'" : ''}
      RETURNING joke_id`, [id]);
    const ids = rows.map(r => r.joke_id);
    if (action === 'approve') await applyRepairs(client, ids);
    else if (action === 'later' || action === 'now')
      await client.query('UPDATE joke_scans SET pending = $2 WHERE joke_id = ANY($1)', [ids, action === 'later']);
    else {
      const show = action === 'show';
      await client.query('UPDATE joke_scans SET visible = $2, pending = FALSE WHERE joke_id = ANY($1)', [ids, show ? 'shown' : 'removed']);
      await client.query(`UPDATE jokes SET is_archived = $2, is_pending = 0, is_waiting = 0, is_held = 0,
        removed_at = ${show ? 'NULL' : 'NOW()'} WHERE id = ANY($1)`, [ids, show ? 0 : 1]);
    }
    await client.query(`
      UPDATE scan_bulk_jokes b SET after = ${SCAN_STATE} FROM joke_scans s JOIN jokes j ON j.id = s.joke_id
      WHERE b.bulk_id = $1 AND b.joke_id = j.id`, [id]);
    await client.query('DELETE FROM scan_bulk_jokes WHERE bulk_id = $1 AND before = after', [id]);
    const { rows: [{ n }] } = await client.query('SELECT COUNT(*)::int AS n FROM scan_bulk_jokes WHERE bulk_id = $1', [id]);
    if (!n) await client.query('DELETE FROM scan_bulk WHERE id = $1', [id]);
    return n;
  });
  if (action === 'show' || action === 'hide') await applyQuality();
  return { changed };
}

// Jokes that somebody changed after the button was pressed stay as they are
async function undoBulk(bulkId) {
  const changed = await inTransaction(async client => {
    const { rowCount: open } = await client.query('UPDATE scan_bulk SET undone = TRUE WHERE id = $1 AND NOT undone', [bulkId]);
    if (!open) return 0;
    const { rows } = await client.query(`
      SELECT j.id FROM scan_bulk_jokes b JOIN jokes j ON j.id = b.joke_id JOIN joke_scans s ON s.joke_id = j.id
      WHERE b.bulk_id = $1 AND ${SCAN_STATE} = b.after FOR UPDATE OF j, s`, [bulkId]);
    const ids = rows.map(r => r.id);
    await client.query(`
      UPDATE joke_scans s SET repair = b.before->>'repair', visible = b.before->>'visible', pending = (b.before->>'pending')::boolean,
        ai_answer = b.before->>'ai_answer', old_story = b.before->>'old_story', old_punchline = b.before->>'old_punchline'
      FROM scan_bulk_jokes b WHERE b.bulk_id = $1 AND b.joke_id = s.joke_id AND s.joke_id = ANY($2)`, [bulkId, ids]);
    await client.query(`
      UPDATE jokes j SET story = b.before->>'story', punchline = b.before->>'punchline', is_archived = (b.before->>'is_archived')::int,
        is_pending = (b.before->>'is_pending')::int, is_waiting = (b.before->>'is_waiting')::int,
        is_held = (b.before->>'is_held')::int, removed_at = (b.before->>'removed_at')::timestamptz
      FROM scan_bulk_jokes b WHERE b.bulk_id = $1 AND b.joke_id = j.id AND j.id = ANY($2)`, [bulkId, ids]);
    return ids.length;
  });
  await applyQuality();
  return { changed };
}

async function skipRepair(jokeId) {
  const { rowCount } = await pool.query(
    "UPDATE joke_scans SET repair = 'skipped', pending = FALSE, ai_ask = NULL, ai_answer = NULL WHERE joke_id = $1 AND repair = 'waiting'", [jokeId]);
  return { skipped: rowCount };
}

// Puts the earlier text back and the repair on the waiting list again, except in jokes edited since
async function undoRepairs(jokeId = null) {
  return inTransaction(async client => {
    const { rowCount } = await client.query(`
      WITH back AS (
        UPDATE jokes j SET story = s.old_story, punchline = s.old_punchline FROM joke_scans s
        WHERE j.id = s.joke_id AND s.repair = 'applied' AND ($1::int IS NULL OR j.id = $1)
          AND j.story = s.new_story AND j.punchline = s.new_punchline
        RETURNING j.id
      )
      UPDATE joke_scans SET repair = 'waiting', old_story = NULL, old_punchline = NULL WHERE joke_id IN (SELECT id FROM back)
    `, [jokeId]);
    return { restored: rowCount };
  });
}

// John can't decide on a joke yet (or takes it off the pending list again)
async function setPending(jokeId, pending) {
  if (pending) await keepRow(jokeId);
  const { rowCount } = await pool.query('UPDATE joke_scans SET pending = $2 WHERE joke_id = $1', [jokeId, pending]);
  return { changed: rowCount };
}

// John's own text for a joke. It counts as an approved repair, so it can be undone like one. Saving the
// words the joke already has means that the waiting repair isn't wanted.
async function editScan(jokeId, story, punchline) {
  return inTransaction(async client => {
    await keepRow(jokeId, client);
    const { rows: [j] } = await client.query(`
      SELECT j.story, j.punchline, s.repair, s.new_story, s.new_punchline, s.old_story, s.old_punchline
      FROM joke_scans s JOIN jokes j ON j.id = s.joke_id WHERE j.id = $1 FOR UPDATE`, [jokeId]);
    if (!j) return { changed: 0 };
    const done = 'by_request = TRUE, pending = FALSE, ai_ask = NULL, ai_answer = NULL';
    if (story === j.story && punchline === j.punchline) {
      const { rowCount } = await client.query(
        `UPDATE joke_scans SET repair = 'skipped', ${done} WHERE joke_id = $1 AND repair = 'waiting'`, [jokeId]);
      return { changed: rowCount };
    }
    // Undo goes back to the text from before the first change
    const again = j.repair === 'applied' && j.story === j.new_story && j.punchline === j.new_punchline;
    const old = again ? [j.old_story, j.old_punchline] : [j.story, j.punchline];
    await client.query(`
      UPDATE joke_scans SET repair = 'applied', new_story = $2, new_punchline = $3, old_story = $4, old_punchline = $5,
        data = jsonb_set(data, '{was}', to_jsonb(${lettersHash('$4::text || $5::text')})), ${done}
      WHERE joke_id = $1`, [jokeId, story, punchline, ...old]);
    await client.query('UPDATE jokes SET story = $2, punchline = $3 WHERE id = $1', [jokeId, story, punchline]);
    return { changed: 1 };
  });
}

// ── Notes for AI ──────────────────────────────────────────────
// John writes what to change in a joke. That costs nothing: the note waits until the next time Claude
// reads jokes, and the answer comes back in joke-fixes.json: either a new text, which goes on the list of
// repairs to approve, or only an answer. A note that starts with "Question:" wants an answer and no new
// text. An answer belongs to one note, by the time it was written, and
// a joke whose words changed since Claude read it (was) is left for the next time.
async function askAi(jokeId, note) {
  if (note) await keepRow(jokeId);
  await pool.query('UPDATE joke_asks SET taken_back = TRUE WHERE joke_id = $1 AND answered IS NULL AND note NOT LIKE $2', [jokeId, 'Review:%']);
  const { rows } = await pool.query(`
    UPDATE joke_scans SET ai_ask = $2, ai_asked = CASE WHEN $2::text IS NULL THEN NULL ELSE date_trunc('milliseconds', NOW()) END, ai_answer = NULL
    WHERE joke_id = $1 RETURNING ai_asked`, [jokeId, note || null]);
  if (note && rows.length) await pool.query('INSERT INTO joke_asks (joke_id, asked, note) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [jokeId, rows[0].ai_asked, note]);
  return { changed: rows.length };
}

// John's notes first, then the reported jokes, at most 30 of those at a time so that nobody can fill the
// daily run with reports. talk is what was asked and answered about the joke before.
async function getAiNotes() {
  const { rows } = await pool.query(`
    WITH waiting AS (
      (SELECT joke_id, ai_asked AS asked, ai_ask AS note, 0 AS turn FROM joke_scans
        WHERE ai_ask IS NOT NULL AND ai_answer IS NULL ORDER BY ai_asked LIMIT 200)
      UNION ALL
      (SELECT a.joke_id, a.asked, a.note, 1 FROM joke_asks a WHERE ${IS_REVIEW} AND a.answered IS NULL AND NOT a.taken_back
        AND NOT EXISTS (SELECT 1 FROM joke_scans s WHERE s.joke_id = a.joke_id AND s.ai_ask IS NOT NULL AND s.ai_answer IS NULL) ORDER BY a.asked LIMIT 30)
    )
    SELECT j.id, w.asked, w.note, j.title, j.story, j.punchline, ${LETTERS} AS was,
           CASE WHEN s.repair = 'waiting' THEN s.new_story END AS repair_story,
           CASE WHEN s.repair = 'waiting' THEN s.new_punchline END AS repair_punchline,
           (SELECT json_agg(json_build_object('note', a.note, 'answer', a.answer, 'verdict', a.verdict) ORDER BY a.asked)
             FROM joke_asks a WHERE a.joke_id = j.id AND a.answered IS NOT NULL) AS talk
    FROM waiting w JOIN jokes j ON j.id = w.joke_id LEFT JOIN joke_scans s ON s.joke_id = j.id
    ORDER BY w.turn, w.asked`);
  return rows;
}

async function applyFixes(fixes = jokeFixes) {
  const col = f => fixes.map(f);
  const reviews = await applyReviews(fixes);
  const { rowCount } = await pool.query(`
    WITH f AS (
      SELECT * FROM unnest($1::int[], $2::timestamptz[], $3::text[], $4::text[], $5::text[], $6::text[])
        AS t(id, asked, was, story, punchline, answer)
    ), done AS (
    UPDATE joke_scans s SET
      new_story = COALESCE(f.story, s.new_story), new_punchline = COALESCE(f.punchline, s.new_punchline),
      repair = CASE WHEN f.story IS NULL THEN s.repair ELSE 'waiting' END,
      by_request = s.by_request OR f.story IS NOT NULL,
      pending = s.pending AND f.story IS NULL,
      data = CASE WHEN f.story IS NULL THEN s.data
        ELSE s.data || jsonb_build_object('was', f.was, 'note', 'You asked: ' || s.ai_ask || COALESCE(E'\n' || f.answer, '')) END,
      ai_ask = CASE WHEN f.story IS NULL THEN s.ai_ask END,
      ai_answer = CASE WHEN f.story IS NULL THEN f.answer END
    FROM f JOIN jokes j ON j.id = f.id
    WHERE s.joke_id = f.id AND s.ai_asked = f.asked AND s.ai_ask IS NOT NULL AND s.ai_answer IS NULL AND ${LETTERS} = f.was
    RETURNING f.id, f.asked, f.answer, f.story IS NOT NULL AS repaired
    )
    UPDATE joke_asks a SET answer = done.answer, repaired = done.repaired, answered = NOW()
    FROM done WHERE a.joke_id = done.id AND a.asked = done.asked
  `, [col(f => f.id), col(f => f.asked), col(f => f.was), col(f => f.story ?? null), col(f => f.punchline ?? null), col(f => f.answer ?? null)]);
  return rowCount + reviews;
}

// What Claude found in the reported jokes. A new text waits for John like every repair, and never replaces one
// that waits already. Taking a joke off the site is only ever a suggestion.
async function applyReviews(fixes) {
  const col = f => fixes.map(f);
  return inTransaction(async client => {
    const { rows } = await client.query(`
      UPDATE joke_asks a SET answer = f.answer, repaired = f.story IS NOT NULL, verdict = f.verdict, answered = NOW()
      FROM unnest($1::int[], $2::timestamptz[], $3::text[], $4::text[], $5::text[], $6::text[], $7::text[])
        AS f(id, asked, was, story, punchline, answer, verdict) JOIN jokes j ON j.id = f.id
      WHERE a.joke_id = f.id AND a.asked = f.asked AND ${IS_REVIEW} AND a.answered IS NULL AND NOT a.taken_back AND ${LETTERS} = f.was
      RETURNING f.id, f.was, f.story, f.punchline, f.answer`,
      [col(f => f.id), col(f => f.asked), col(f => f.was), col(f => f.story ?? null), col(f => f.punchline ?? null), col(f => f.answer ?? null), col(f => f.verdict ?? null)]);
    for (const f of rows.filter(r => r.story)) {
      await keepRow(f.id, client);
      await client.query(`
        UPDATE joke_scans SET new_story = $2, new_punchline = $3, repair = 'waiting', by_request = TRUE,
          data = data || jsonb_build_object('was', $4::text, 'note', 'A visitor reported this joke.' || COALESCE(E'\n' || $5::text, ''))
        WHERE joke_id = $1 AND repair IS DISTINCT FROM 'waiting'`, [f.id, f.story, f.punchline, f.was, f.answer]);
    }
    return rows.length;
  });
}

// John's answer for a joke the scan hid or wasn't sure about, or that waits under Pending
async function decideScan(jokeId, show) {
  const { rowCount } = await pool.query(
    `UPDATE joke_scans SET visible = $2, pending = FALSE WHERE joke_id = $1
     AND (visible IS NOT NULL OR pending OR joke_id IN (SELECT id FROM jokes WHERE is_low = 1))`, [jokeId, show ? 'shown' : 'removed']);
  if (rowCount) {
    await archiveJoke(jokeId, !show);
    await applyQuality();
  }
  return { changed: rowCount };
}

// What the admin's box on the site shows about a joke
async function getOwnerJoke(jokeId) {
  const { rows: [joke] } = await pool.query(`
    SELECT j.id, COALESCE(j.safe_title, j.title) AS title, j.story, j.punchline, COALESCE(j.no_punch, FALSE) AS no_punch, j.is_nsfw,
           j.source, j.external_id, j.quality, COALESCE(s.pending, FALSE) AS pending, s.ai_ask, s.ai_answer,
           COALESCE(s.repair = 'waiting', FALSE) AS repair_waits
    FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id WHERE j.id = $1`, [jokeId]);
  return joke || null;
}

// ── Quality bar ───────────────────────────────────────────────
// Each joke Claude has read gets one number from its ratings, 1 to 10. While a bar is set, jokes under it
// are off the site, and of the same joke told twice only the best version is on it. Nothing is deleted:
// with no bar they all come back. Visitors have the last word once enough of them have rated a joke, also
// for jokes nobody has read yet, and a joke John put back always stays.

const DEFAULT_BAR = 7.25; // John's choice from samples, 2026-12-29. The admin page can change it.
async function getQualityBar() {
  const { rows: [s] } = await pool.query("SELECT value FROM app_settings WHERE key = 'quality_bar'");
  if (!s) return DEFAULT_BAR;
  return s.value ? Number(s.value) : null; // empty: no bar
}

async function applyQuality() {
  await pool.query(`
    UPDATE jokes j SET quality = q.quality FROM (
      SELECT joke_id, ROUND((data#>>'{ratings,funny}')::numeric * 0.5 + (data#>>'{ratings,surprise}')::numeric * 0.15
        + (data#>>'{ratings,retell}')::numeric * 0.15 + (data#>>'{ratings,clever}')::numeric * 0.1
        + (data#>>'{ratings,wide}')::numeric * 0.1, 2)::float8 AS quality FROM joke_scans
    ) q WHERE q.joke_id = j.id AND j.quality IS DISTINCT FROM q.quality
  `);
  const bar = await getQualityBar();
  const { rows } = await pool.query(`
    SELECT j.id, j.external_id, j.quality, j.is_low, s.visible, s.data->'same' AS same,
           j.not_count AS no, j.funny_count + j.really_count AS yes, j.is_archived = 1 AS gone
    FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id
    WHERE (j.is_archived = 0 OR j.removed_at IS NOT NULL) AND (j.quality IS NOT NULL OR j.is_low = 1 OR j.not_count + j.funny_count + j.really_count >= $1)
    ORDER BY j.is_low, j.id -- of two equally good tellings the one on the site stays
  `, [MIN_VOTES]);
  const { rows: pairs } = await pool.query(`
    SELECT joke_a_id AS a, joke_b_id AS b, CASE WHEN joke_a_id <> ALL(removed_ids) THEN joke_a_id WHEN joke_b_id <> ALL(removed_ids) THEN joke_b_id END AS kept
    FROM potential_duplicates WHERE status = 'resolved' AND removed_ids <> '{}'
  `);
  const low = new Set(bar === null ? [] : lowQuality(rows, bar, pairs));
  const change = rows.filter(j => !j.gone && low.has(j.id) !== !!j.is_low);
  if (change.length) await pool.query('UPDATE jokes SET is_low = 1 - is_low WHERE id = ANY($1)', [change.map(j => j.id)]);
  return { bar, hidden: low.size };
}

async function setQualityBar(bar) {
  await pool.query(`
    INSERT INTO app_settings (key, value) VALUES ('quality_bar', $1)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [bar === null ? '' : String(bar)]);
  return applyQuality();
}

// ── Duplicate detection ───────────────────────────────────────
let runningScan = null; // a second click waits for the scan that is already running
function scanForDuplicates() {
  runningScan ??= runDuplicateScan().finally(() => { runningScan = null; });
  return runningScan;
}

async function runDuplicateScan() {
  const { rows } = await pool.query(
    `SELECT id, story || ' ' || punchline AS text FROM jokes WHERE is_archived = 0`);
  const { rows: known } = await pool.query('SELECT joke_a_id AS a, joke_b_id AS b FROM potential_duplicates');
  const seen = new Set(known.map(k => `${k.a}-${k.b}`));
  const pairs = (await findSimilarPairs(rows)).filter(p => !seen.has(`${p.a}-${p.b}`)).slice(0, 500);
  // Joins jokes, so a joke deleted during the scan is left out
  const { rowCount } = await pool.query(`
    INSERT INTO potential_duplicates (joke_a_id, joke_b_id, similarity)
    SELECT a.id, b.id, p.s FROM unnest($1::int[], $2::int[], $3::real[]) AS p(a, b, s)
    JOIN jokes a ON a.id = p.a JOIN jokes b ON b.id = p.b
    ON CONFLICT (joke_a_id, joke_b_id) DO NOTHING
  `, [pairs.map(p => p.a), pairs.map(p => p.b), pairs.map(p => p.similarity)]);
  return rowCount || 0;
}

// Pairs where both jokes are still on the site: once one is gone there is nothing left to choose
async function getPendingDuplicates(limit = 50) {
  const { rows } = await pool.query(`
    SELECT pd.id, pd.joke_a_id, pd.joke_b_id, pd.similarity, pd.ai_verdict, pd.status,
      COUNT(*) OVER()::int AS total,
      ja.title AS a_title, ja.story AS a_story, ja.punchline AS a_punchline,
      ja.category AS a_category, ja.source AS a_source,
      (ja.funny_count + ja.really_count) AS a_votes,
      jb.title AS b_title, jb.story AS b_story, jb.punchline AS b_punchline,
      jb.category AS b_category, jb.source AS b_source,
      (jb.funny_count + jb.really_count) AS b_votes
    FROM potential_duplicates pd
    JOIN jokes ja ON ja.id = pd.joke_a_id
    JOIN jokes jb ON jb.id = pd.joke_b_id
    WHERE pd.status = 'pending' AND ja.is_archived = 0 AND jb.is_archived = 0 AND ja.is_low = 0 AND jb.is_low = 0
    ORDER BY pd.similarity DESC, pd.id
    LIMIT $1
  `, [limit]);
  const picks = new Map((await getMatches(rows.map(r => r.id))).map(m => [m.id, m]));
  return rows.map(r => {
    const m = picks.get(r.id);
    return m ? { ...r, keep_id: m.both ? null : m.keep.id, keep_both: !!m.both, why: m.why } : r;
  });
}

// What to do with each pair (recommend.js). ids: only these pairs, or all that are waiting, most alike first.
async function getMatches(ids = null, db = pool) {
  const joke = t => `json_build_object('id', ${t}.id, 'title', ${t}.title, 'story', ${t}.story, 'punchline', ${t}.punchline,
    'is_held', ${t}.is_held, 'quality', ${t}.quality, 'yes', ${t}.funny_count + ${t}.really_count, 'no', ${t}.not_count,
    'visible', s${t}.visible, 'repair', s${t}.repair, 'external_id', ${t}.external_id)`;
  const { rows } = await db.query(`
    SELECT pd.id, ${joke('ja')} AS a, ${joke('jb')} AS b,
      CASE WHEN sja.data->'same' ? jb.external_id OR sjb.data->'same' ? ja.external_id THEN 'duplicate' ELSE pd.ai_verdict END AS verdict
    FROM potential_duplicates pd
    JOIN jokes ja ON ja.id = pd.joke_a_id LEFT JOIN joke_scans sja ON sja.joke_id = ja.id
    JOIN jokes jb ON jb.id = pd.joke_b_id LEFT JOIN joke_scans sjb ON sjb.joke_id = jb.id
    WHERE pd.status = 'pending' AND ($1::int[] IS NULL OR pd.id = ANY($1))
      AND ja.is_archived = 0 AND jb.is_archived = 0 AND ja.is_low = 0 AND jb.is_low = 0
    ORDER BY pd.similarity DESC, pd.id
  `, [ids]);
  const found = [];
  for (const r of rows) {
    for (const j of [r.a, r.b]) j.media = !!audioFor(j) || isFilmed(j);
    found.push({ id: r.id, a: r.a.id, b: r.b.id, ...recommend(r.a, r.b, r.verdict) });
    if (found.length % 20 === 0) await new Promise(setImmediate); // lets the site answer visitors
  }
  return found;
}

async function getMatchStatus() {
  const { rows: [r] } = await pool.query(`
    SELECT (SELECT COUNT(*)::int FROM potential_duplicates pd
            JOIN jokes ja ON ja.id = pd.joke_a_id JOIN jokes jb ON jb.id = pd.joke_b_id
            WHERE pd.status = 'pending'
              AND ja.is_archived = 0 AND jb.is_archived = 0 AND ja.is_low = 0 AND jb.is_low = 0) AS waiting,
           (SELECT COUNT(*)::int FROM potential_duplicates
            WHERE batch = (SELECT MAX(batch) FROM potential_duplicates)) AS accepted
  `);
  return r;
}

// Moves people's ratings, and the votes they count as, from one joke to another. rows: a query that gives
// the id of each rating, where it goes (to_id) and what to note in moved_from.
async function moveRatings(client, rows, params) {
  await client.query(`
    WITH mv AS (${rows}),
    old AS (SELECT r.id, r.joke_id AS from_id, r.rating, r.counted, mv.to_id FROM user_ratings r JOIN mv ON mv.id = r.id),
    up AS (UPDATE user_ratings r SET joke_id = mv.to_id, moved_from = mv.moved_from FROM mv WHERE r.id = mv.id),
    d AS (SELECT to_id AS id, rating, 1 AS n FROM old WHERE counted UNION ALL SELECT from_id, rating, -1 FROM old WHERE counted),
    s AS (SELECT id, COALESCE(SUM(n) FILTER (WHERE rating = 'not'), 0) AS no, COALESCE(SUM(n) FILTER (WHERE rating = 'funny'), 0) AS funny,
                 COALESCE(SUM(n) FILTER (WHERE rating = 'really'), 0) AS really FROM d GROUP BY id)
    UPDATE jokes j SET not_count = GREATEST(j.not_count + s.no, 0), funny_count = GREATEST(j.funny_count + s.funny, 0),
                       really_count = GREATEST(j.really_count + s.really, 0)
    FROM s WHERE s.id = j.id
  `, params);
}

// Takes copies off the site. pairs: [{ keep, remove }] with joke ids. Somebody who rated both copies
// keeps the rating of the one that stays.
async function removeCopies(client, pairs) {
  const removed = new Set(await removeJokes(pairs.map(p => p.remove), client));
  const moves = pairs.filter(p => removed.has(p.remove));
  await moveRatings(client, `
    SELECT DISTINCT ON (r.session_id, m.keep) r.id, m.keep AS to_id, m.remove AS moved_from
    FROM unnest($1::int[], $2::int[]) AS m(keep, remove) JOIN user_ratings r ON r.joke_id = m.remove
    WHERE NOT EXISTS (SELECT 1 FROM user_ratings x WHERE x.joke_id = m.keep AND x.session_id = r.session_id)
    ORDER BY r.session_id, m.keep, r.rated_at DESC
  `, [moves.map(p => p.keep), moves.map(p => p.remove)]);
  return [...removed];
}

// Puts jokes back on the site, with the ratings that were moved away from them
async function putBack(client, ids) {
  const back = await undoRemoveJokes(ids, client);
  await moveRatings(client, `
    SELECT r.id, r.moved_from AS to_id, NULL::int AS moved_from FROM user_ratings r
    WHERE r.moved_from = ANY($1::int[])
      AND NOT EXISTS (SELECT 1 FROM user_ratings x WHERE x.joke_id = r.moved_from AND x.session_id = r.session_id)
  `, [back]);
  return back;
}

// Follows every recommendation at once
async function acceptMatches() {
  return inTransaction(async client => {
    const goneTo = new Map(), pairs = [], matches = await getMatches(null, client);
    for (const m of matches.filter(m => !m.both)) {
      if (goneTo.has(m.keep.id) || goneTo.has(m.remove.id)) continue; // settled by another pair
      goneTo.set(m.remove.id, m.keep.id);
      pairs.push({ id: m.id, remove: m.remove.id });
    }
    // Two different jokes stay, and the pair leaves the list. One that lost a joke to another pair is off it already.
    const both = matches.filter(m => m.both && !goneTo.has(m.a) && !goneTo.has(m.b)).map(m => m.id);
    await client.query("UPDATE potential_duplicates SET status = 'dismissed', batch = NOW() WHERE id = ANY($1::int[])", [both]);
    if (!pairs.length) return { removed: 0, kept: both.length };
    // Of three copies, the ratings of the first one removed go to the one that is left in the end
    const last = id => { while (goneTo.has(id)) id = goneTo.get(id); return id; };
    const removed = await removeCopies(client, pairs.map(p => ({ keep: last(p.remove), remove: p.remove })));
    await client.query(`
      UPDATE potential_duplicates pd SET status = 'resolved', batch = NOW(), removed_ids = ARRAY[p.remove]
      FROM unnest($1::int[], $2::int[]) AS p(id, remove) WHERE pd.id = p.id
    `, [pairs.map(p => p.id), pairs.map(p => p.remove)]);
    return { removed: removed.length, kept: both.length };
  });
}

// Undoes the last time all recommendations were accepted
async function undoMatches() {
  return inTransaction(async client => {
    const { rows } = await client.query(`
      WITH b AS (SELECT id, removed_ids FROM potential_duplicates WHERE batch = (SELECT MAX(batch) FROM potential_duplicates) FOR UPDATE)
      UPDATE potential_duplicates pd SET status = 'pending', batch = NULL, removed_ids = '{}'
      FROM b WHERE b.id = pd.id RETURNING b.removed_ids
    `);
    return { restored: (await putBack(client, rows.flatMap(r => r.removed_ids))).length };
  });
}

// action: 'keep' removes the other joke, 'remove_both' removes both, 'dismiss' keeps both.
// Returns the ids of the jokes it took off the site.
async function resolveDuplicate(id, action, keepId) {
  return inTransaction(async client => {
    const { rows: [dup] } = await client.query(
      "UPDATE potential_duplicates SET status = $1 WHERE id = $2 AND status = 'pending' RETURNING joke_a_id AS a, joke_b_id AS b",
      [action === 'dismiss' ? 'dismissed' : 'resolved', id]);
    if (!dup || action === 'dismiss') return [];
    const keep = Number(keepId);
    if (action === 'keep' && keep !== dup.a && keep !== dup.b) throw new Error('That joke is not in this pair');
    const removed = action === 'remove_both'
      ? await removeJokes([dup.a, dup.b], client)
      : await removeCopies(client, [{ keep, remove: keep === dup.a ? dup.b : dup.a }]);
    await client.query('UPDATE potential_duplicates SET removed_ids = $1 WHERE id = $2', [removed, id]);
    return removed;
  });
}

// Puts a pair back on the list, and the jokes that choosing took off the site back on it
async function undoDuplicate(id) {
  return inTransaction(async client => {
    const { rows: [dup] } = await client.query('SELECT removed_ids FROM potential_duplicates WHERE id = $1 FOR UPDATE', [id]);
    if (!dup) return;
    await client.query("UPDATE potential_duplicates SET status = 'pending', batch = NULL, removed_ids = '{}' WHERE id = $1", [id]);
    await putBack(client, dup.removed_ids);
  });
}

module.exports = {
  initDb, insertJoke,
  getNextJoke, rateJoke,
  getRatedJokes, getTopJokes, getWelcomeJoke,
  getStats, getCategories, getTotalCount,
  searchJokes, getJokeById, getPublicJokeById, getDailyJoke,
  inTransaction, getAdminStats, updateJoke, archiveJoke, removeJokes, undoRemoveJokes, setAdult, deleteJoke,
  reportJoke, getReports, resolveReport,
  getTrendingJokes, getJokeLike, getHumor,
  requestDigest, allowConfirmResend, confirmByToken, rateByToken, getReader,
  getSubscribers, unsubscribeByToken,
  getDigestRecipients, claimDigest, releaseDigest, saveDigestStanding, getMildJokes,
  saveDigestResult, getDigestState, getAutoDigestSlot,
  LEADERBOARD_GOAL, isLeaderboardOpen, getPlayer, getLeaderboard, getStandings, setNickname, getNicknames, removeNickname,
  countListen, getListens,
  setPage, getPage, getPageJokes, getPageCounts, isFollowing, setFollow, getFollowing,
  saveFriend, getFriends, forgetFriend, getDadMember, hearDadJokes, setDailyDad, sameJoke,
  bookJokeEmail, getJokeSender, answerJokeEmail, takeNewLaughs, unbookJokeEmail, stopJokeEmails,
  createLoginLink, deleteLoginLink, redeemLoginLink, getWaitingLogin, approveWaitingLogin, collectWaitingLogin, getAccount, setWeeklyEmail, getStreak,
  getCheckedJokes, isChecked, purgeHatefulJokes,
  getLineBreakStatus, applyLineBreakFixes, undoLineBreakFixes,
  getCategoryStatus, combineCategories, undoCombineCategories,
  trimChuckNorris, undoTrimChuckNorris, getChuckNorrisStatus,
  getHandEdits, applyNotes, applyDetails, getExplainedIds, getExplainer, applyWhole, getScans, getScanCounts, getWaitingJokes, getQualityBar, setQualityBar, applyQuality, approveRepairs, bulkScans, undoBulk, skipRepair, undoRepairs, decideScan, setPending, editScan, askAi, getOwnerJoke, getAiNotes, applyFixes, undoHandEdit,
  scanForDuplicates, getPendingDuplicates, resolveDuplicate, undoDuplicate,
  getMatchStatus, acceptMatches, undoMatches,
  pool
};
