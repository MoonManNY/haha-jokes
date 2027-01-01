// The weekly email before it goes out: which jokes are in it, John's changes to it, and what became of the
// ones that went out. The admin page shows it under Weekly email. digest.js does the sending.
//
// The next two emails are put together the first time somebody looks at them, or when they are due. Their jokes
// stand in digest_jokes and everything else in weekly_emails, both under the time an email is due (slot).
const { pool, getMildJokes } = require('./db');
const { audioFor } = require('./joke-audio');
const { videoFor, videoIds } = require('./joke-video');
const { asShown } = require('./whole');
const { safeTitle } = require('./titles');

const JOKES = 5;            // the spoken one included
const VIDEOS_NEEDED = 31;   // John: "when we get enough, let's say over 30 videos"
const MONDAY = weeks => `((date_trunc('week', NOW() AT TIME ZONE 'America/New_York') + INTERVAL '${7 * weeks} days 9 hours') AT TIME ZONE 'America/New_York')`;
const LIVE = 'j.is_archived = 0 AND j.is_held = 0 AND j.is_low = 0 AND j.is_nsfw = 0';

async function inOneGo(work) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query("SELECT pg_advisory_xact_lock(hashtext('weekly-email'))"); // two people looking at once must not choose twice
    const answer = await work(db);
    await db.query('COMMIT');
    return answer;
  } catch (e) {
    await db.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { db.release(); }
}

// ── When ──────────────────────────────────────────────────────
// 'auto': goes out every Monday by itself. 'yes': waits for John's yes. 'off': only when John sends it.
const MODES = ['auto', 'yes', 'off'];
async function getMode() {
  const { rows } = await pool.query("SELECT key FROM app_settings WHERE key IN ('auto_digest_since', 'digest_needs_yes')");
  const has = key => rows.some(r => r.key === key);
  return !has('auto_digest_since') ? 'off' : has('digest_needs_yes') ? 'yes' : 'auto';
}
async function setMode(mode) {
  if (!MODES.includes(mode)) return false;
  if (mode === 'off') await pool.query("DELETE FROM app_settings WHERE key = 'auto_digest_since'");
  else await pool.query("INSERT INTO app_settings (key, value) VALUES ('auto_digest_since', NOW()::text) ON CONFLICT DO NOTHING");
  if (mode === 'yes') await pool.query("INSERT INTO app_settings (key, value) VALUES ('digest_needs_yes', '1') ON CONFLICT DO NOTHING");
  else await pool.query("DELETE FROM app_settings WHERE key = 'digest_needs_yes'");
  return true;
}

// This Monday's until it is sent or skipped, or until the evening. After that, next Monday's.
async function nextSlot(db = pool) {
  const { rows: [r] } = await db.query(`
    SELECT CASE WHEN NOW() < s.this OR (NOW() < s.this + INTERVAL '12 hours' AND w.sent_at IS NULL AND w.skipped_at IS NULL
      AND EXISTS (SELECT 1 FROM app_settings WHERE key = 'auto_digest_since' AND value::timestamptz <= s.this)) THEN s.this ELSE s.next END AS slot
    FROM (SELECT ${MONDAY(0)} AS this, ${MONDAY(1)} AS next) s LEFT JOIN weekly_emails w ON w.slot = s.this
  `);
  return r.slot;
}

// The emails that stand planned, the next one first: that one and the one a week later, also at 9 AM in New York
const plannedSlots = async (db = pool) => (await db.query(`
  SELECT ($1::timestamptz AT TIME ZONE 'America/New_York' + n * INTERVAL '7 days') AT TIME ZONE 'America/New_York' AS slot
  FROM generate_series(0, 1) n ORDER BY n`, [await nextSlot(db)])).rows.map(r => r.slot);
const isPlanned = async (slot, db = pool) => (await plannedSlots(db)).some(s => s.getTime() === new Date(slot).getTime());

// ── Choosing jokes ────────────────────────────────────────────
const about = j => [...(j.scan?.topics || []), ...(j.scan?.categories || []), j.category].map(t => String(t).toLowerCase());

// The best joke for this place in the email that is new to readers and about something else than the others
function choose(part, mild, others) {
  const fits = part === 'spoken' ? j => audioFor(j) && j.punchline && !j.no_punch : part === 'video' ? j => videoFor(j) : () => true;
  const taken = new Set(others.flatMap(about)), ids = new Set(others.map(j => j.id));
  const able = mild.filter(j => !ids.has(j.id) && fits(j));
  return able.find(j => !about(j).some(t => taken.has(t))) || able[0] || null;
}

const partsOf = async (db, slot) => (await db.query(`
  SELECT j.*, d.part, d.position, s.data AS scan, ${LIVE} AS on_site
  FROM digest_jokes d JOIN jokes j ON j.id = d.joke_id LEFT JOIN joke_scans s ON s.joke_id = j.id
  WHERE d.slot = $1 ORDER BY d.position, j.id`, [slot])).rows;

async function freshJokes(db) {
  const { rows } = await db.query('SELECT joke_id FROM digest_jokes UNION SELECT joke_id FROM digest_out');
  const old = new Set(rows.map(r => r.joke_id));
  // A title that is only the cut-off first line would say the same thing twice
  return (await getMildJokes()).filter(j => !old.has(j.id) && !/(…|\.\.\.)$/.test(safeTitle(j) || '…'));
}

const place = (db, slot, joke, part, position) =>
  db.query('INSERT INTO digest_jokes (joke_id, slot, position, part) VALUES ($1, $2, $3, $4)', [joke.id, slot, position, part]);

// Makes sure this email exists and is complete. Jokes that left the site since are replaced.
async function prepare(db, slot) {
  const { rows: [is] } = await db.query('SELECT sent_at FROM weekly_emails WHERE slot = $1', [slot]);
  if (is?.sent_at) return partsOf(db, slot);
  if (!is) {
    // An email that was skipped, or reached nobody, goes on to the first week without one, with everything John did to it
    const { rows: [old] } = await db.query(`
      SELECT slot FROM weekly_emails WHERE slot < $1 AND slot <= NOW() AND sent = 0 AND (skipped_at IS NOT NULL OR slot + INTERVAL '12 hours' < NOW())
      ORDER BY slot DESC LIMIT 1`, [slot]);
    if (old) {
      await db.query('UPDATE weekly_emails SET slot = $1, skipped_at = NULL, approved_at = NULL, sent_at = NULL, refused = 0, html = NULL WHERE slot = $2', [slot, old.slot]);
      await db.query('UPDATE digest_jokes SET slot = $1 WHERE slot = $2', [slot, old.slot]);
    } else await db.query('INSERT INTO weekly_emails (slot) VALUES ($1)', [slot]);
  }
  let parts = await partsOf(db, slot);
  const wanted = ['spoken', ...Array(JOKES - 1).fill('joke'), ...(videoIds().length >= VIDEOS_NEEDED ? ['video'] : [])];
  const gone = parts.filter(j => !j.on_site || (j.part === 'spoken' && !audioFor(j)) || (j.part === 'video' && !videoFor(j)));
  if (!gone.length && parts.length >= wanted.length) return parts;
  await db.query('DELETE FROM digest_jokes WHERE slot = $1 AND joke_id = ANY($2::int[])', [slot, gone.map(j => j.id)]);
  parts = parts.filter(j => !gone.includes(j));
  const fresh = (await freshJokes(db)).filter(j => !gone.some(g => g.id === j.id));
  let changed = false;
  for (const [position, part] of wanted.entries()) {
    if (parts.some(j => j.position === position)) continue;
    const joke = choose(part, fresh, parts);
    if (!joke) continue;
    await place(db, slot, joke, part, position);
    parts.push({ ...joke, part, position });
    changed = true;
  }
  // A yes was for the jokes John saw
  if (changed) await db.query('UPDATE weekly_emails SET approved_at = NULL WHERE slot = $1', [slot]);
  return partsOf(db, slot);
}

const defaultSubject = parts => {
  const first = parts.find(j => j.part === 'spoken') || parts[0], others = parts.length - 1;
  if (!first) return 'New jokes from HaHa.com';
  const title = String(safeTitle(first) || first.category).replace(/[.…\s]+$/, '');
  return others ? `${title}, and ${others} more ${others === 1 ? 'joke' : 'jokes'}` : title;
};

// Everything the email itself needs
async function getEmail(slot) {
  return inOneGo(async db => {
    const parts = await prepare(db, slot);
    const { rows: [w] } = await db.query('SELECT * FROM weekly_emails WHERE slot = $1', [slot]);
    return {
      ...w, parts, default_subject: defaultSubject(parts), subject: w.subject || defaultSubject(parts), own_subject: !!w.subject,
      spoken: parts.find(j => j.part === 'spoken'), jokes: parts.filter(j => j.part === 'joke'), video: parts.find(j => j.part === 'video')
    };
  });
}

// ── John's changes ────────────────────────────────────────────
// Each answers with what the page should say, or an error. slot: the email John was looking at.
const TOO_LATE = { error: 'This email is no longer planned. Open this page again to see the next ones.' };
const change = (slot, work) => inOneGo(async db => {
  if (!await isPlanned(slot, db)) return TOO_LATE;
  const next = new Date(slot);
  const { rows: [w] } = await db.query('SELECT sent_at FROM weekly_emails WHERE slot = $1', [next]);
  if (!w || w.sent_at) return TOO_LATE;
  return work(db, next, await partsOf(db, next));
});
const noYet = (db, slot) => db.query('UPDATE weekly_emails SET approved_at = NULL WHERE slot = $1', [slot]);
const titleOf = j => safeTitle(j) || j.category;

const takeOut = (slot, id) => change(slot, async (db, at, parts) => {
  const old = parts.find(j => j.id === id);
  if (!old) return { error: 'That joke is not in this email any more.' };
  const next = choose(old.part, await freshJokes(db), parts); // parts, so that it isn't about the same thing either
  if (!next) return { error: 'There is no other joke that could take its place.' };
  await db.query('INSERT INTO digest_out (joke_id) VALUES ($1) ON CONFLICT DO NOTHING', [id]);
  await db.query('DELETE FROM digest_jokes WHERE joke_id = $1', [id]);
  await place(db, at, next, old.part, old.position);
  await noYet(db, at);
  return { said: `Took out "${titleOf(old)}". "${titleOf(next)}" took its place.`, undo: { back: id, instead: next.id } };
});

const putBack = (slot, id, instead) => change(slot, async (db, at, parts) => {
  const now = parts.find(j => j.id === instead);
  const { rows: [old] } = await db.query(`SELECT j.* FROM jokes j JOIN digest_out o ON o.joke_id = j.id WHERE j.id = $1 AND ${LIVE}`, [id]);
  if (!now || !old) return { error: 'That joke can\'t come back into this email.' };
  await db.query('DELETE FROM digest_out WHERE joke_id = $1', [id]);
  await db.query('DELETE FROM digest_jokes WHERE joke_id = $1', [instead]);
  await place(db, at, old, now.part, now.position);
  return { said: `"${titleOf(old)}" is back.` };
});

const moveUp = (slot, id) => change(slot, async (db, at, parts) => {
  const jokes = parts.filter(j => j.part === 'joke'), i = jokes.findIndex(j => j.id === id);
  if (i < 1) return { error: 'That joke can\'t go further up.' };
  await db.query('UPDATE digest_jokes SET position = $2 WHERE joke_id = $1', [id, jokes[i - 1].position]);
  await db.query('UPDATE digest_jokes SET position = $2 WHERE joke_id = $1', [jokes[i - 1].id, jokes[i].position]);
  return {};
});

const setSubject = (slot, subject) => change(slot, async (db, at) => {
  const line = String(subject || '').replace(/\s+/g, ' ').trim().slice(0, 150);
  await db.query('UPDATE weekly_emails SET subject = $2 WHERE slot = $1', [at, line || null]);
  return { said: line ? 'The subject line is saved.' : 'The subject line follows the first joke again.' };
});

const approve = slot => change(slot, async (db, at) => {
  await db.query('UPDATE weekly_emails SET approved_at = NOW(), skipped_at = NULL WHERE slot = $1', [at]);
  return {};
});
const skip = (slot, on) => change(slot, async (db, at) => {
  await db.query('UPDATE weekly_emails SET skipped_at = CASE WHEN $2 THEN NOW() END, approved_at = NULL WHERE slot = $1', [at, on]);
  return {};
});

// ── Sending ───────────────────────────────────────────────────
// John pressed Send now: the email he looked at goes out today, and Monday gets a new one
const takeForNow = now => inOneGo(async db => {
  const slot = await nextSlot(db);
  await prepare(db, slot);
  await db.query('UPDATE weekly_emails SET slot = $1, skipped_at = NULL WHERE slot = $2', [now, slot]);
  await db.query('UPDATE digest_jokes SET slot = $1 WHERE slot = $2', [now, slot]);
  // This Monday's was due already and waited for a yes: it has just gone out
  if (slot <= now) await db.query('INSERT INTO weekly_emails (slot, skipped_at) VALUES ($1, NOW())', [slot]);
});
// From here on it can't be changed. html: the email as it went out, without anybody's own links.
const startSending = (slot, subject, html) => pool.query(
  'UPDATE weekly_emails SET sent_at = COALESCE(sent_at, NOW()), subject = $2, html = COALESCE(html, $3) WHERE slot = $1', [slot, subject, html]);
const addSent = (slot, sent, refused) => pool.query(
  'UPDATE weekly_emails SET sent = sent + $2, refused = refused + $3 WHERE slot = $1', [slot, sent, refused]);

// ── What the admin page shows ─────────────────────────────────
// The day in New York, which the links in the email carry so that visits can be counted for each email
const campaign = slot => new Date(slot).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });

// For the dashboard. Doesn't choose jokes yet.
async function getState() {
  const [mode, slot] = await Promise.all([getMode(), nextSlot()]);
  const slots = await plannedSlots();
  const { rows } = await pool.query('SELECT slot, approved_at, skipped_at FROM weekly_emails WHERE slot = ANY($1::timestamptz[])', [slots]);
  const w = rows.find(r => r.slot.getTime() === slot.getTime());
  return { mode, slot, approved: !!w?.approved_at, skipped: !!w?.skipped_at, to_review: slots.length - rows.filter(r => r.approved_at || r.skipped_at).length };
}

async function getSent() {
  const { rows } = await pool.query('SELECT slot, subject, sent_at, sent, refused FROM weekly_emails WHERE sent > 0 OR refused > 0 ORDER BY slot DESC LIMIT 52');
  return Promise.all(rows.map(async (w, i) => {
    const parts = await partsOf(pool, w.slot);
    const until = rows[i - 1]?.slot || null; // the next email
    const { rows: [n] } = await pool.query(`
      WITH came AS (SELECT session_id, visit FROM events WHERE kind = 'page' AND extra->>'source' = 'weekly-email' AND extra->>'campaign' = $1 AND at >= $3)
      SELECT (SELECT COUNT(DISTINCT session_id) FROM came)::int AS came,
        (SELECT COUNT(DISTINCT session_id) FROM events WHERE kind = 'audio_play' AND joke_id = $2 AND at >= $3 AND session_id IN (SELECT session_id FROM came))::int AS played,
        (SELECT COUNT(*) FROM user_ratings r JOIN email_subscribers s ON s.session_id = r.session_id WHERE r.joke_id = ANY($5::int[]) AND r.rating <> 'skip' AND r.rated_at >= $3::timestamptz)::int AS rated,
        (SELECT COUNT(*) FROM events WHERE kind = 'email_link' AND item = 'POST /unsubscribe/:token' AND at >= $3 AND ($4::timestamptz IS NULL OR at < $4))::int AS left_us
    `, [campaign(w.slot), parts.find(j => j.part === 'spoken')?.id ?? 0, w.slot, until, parts.map(j => j.id)])
      .catch(e => { console.warn('[Weekly]', e.message); return { rows: [{}] }; }); // the counter may be off
    return { ...w, ...n, jokes: parts.map(j => ({ id: j.id, title: titleOf(j), part: j.part })) };
  }));
}

async function getReport() {
  const emails = [];
  for (const slot of await plannedSlots()) emails.push(await getEmail(slot)); // in turn: the next one gets the best jokes
  const [mode, sent, { rows: [r] }] = await Promise.all([getMode(), getSent(),
    pool.query('SELECT COUNT(*)::int AS n FROM email_subscribers WHERE active = 1 AND confirmed_at IS NOT NULL')]);
  return {
    mode, readers: r.n, videos: videoIds().length, videos_needed: VIDEOS_NEEDED, sent,
    emails: emails.map(e => ({
      slot: e.slot, approved: !!e.approved_at, skipped: !!e.skipped_at, subject: e.subject, own_subject: e.own_subject,
      parts: e.parts.map(j => {
        const { id, story, punchline } = asShown(j), clip = j.part === 'spoken' ? audioFor(j) : null;
        return { id, title: titleOf(j), story, punchline, part: j.part, seconds: (clip || (j.part === 'video' && videoFor(j)))?.seconds, file: clip?.url };
      })
    }))
  };
}

// The jokes of the email that a rating button stood in, the rated one first, with this reader's ratings.
// A joke that was in no email, such as a bonus joke, comes with those of the reader's latest one.
// reader: null for a test, which may also be about an email that hasn't gone out.
async function getRatedEmail(jokeId, reader) {
  const gone = reader ? 'w.sent_at IS NOT NULL' : 'TRUE';
  const { rows: [w] } = await pool.query(`
    SELECT w.slot FROM weekly_emails w LEFT JOIN digest_jokes d ON d.slot = w.slot AND d.joke_id = $1
    WHERE ${gone} AND (d.joke_id IS NOT NULL OR $2::timestamptz IS NOT NULL AND w.sent_at <= $2::timestamptz + INTERVAL '1 hour')
    ORDER BY d.joke_id IS NULL, w.slot DESC LIMIT 1`, [jokeId, reader?.last_digest_at || null]);
  const { rows } = await pool.query(`
    SELECT j.*, NULLIF(r.rating, 'skip') AS rating, d.part
    FROM jokes j LEFT JOIN digest_jokes d ON d.joke_id = j.id AND d.slot = $2 LEFT JOIN user_ratings r ON r.joke_id = j.id AND r.session_id = $3
    WHERE (j.id = $1 OR d.joke_id IS NOT NULL) AND ${LIVE}
    ORDER BY j.id <> $1, d.position`, [jokeId, w?.slot || null, reader?.session_id || null]);
  return rows[0]?.id === jokeId ? { jokes: rows, campaign: w ? campaign(w.slot) : null } : null;
}

const sentHtml = async slot => (await pool.query('SELECT html FROM weekly_emails WHERE slot = $1 AND sent_at IS NOT NULL', [slot])).rows[0]?.html || null;

module.exports = {
  MODES, VIDEOS_NEEDED, choose, defaultSubject, freshJokes, campaign, setMode, nextSlot, plannedSlots, isPlanned, getEmail, takeOut, putBack, moveUp, setSubject, approve, skip,
  takeForNow, startSending, addSent, getState, getReport, sentHtml, getRatedEmail
};
