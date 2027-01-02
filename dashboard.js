// The numbers and lists behind the admin page's dashboard: the site as a whole, one joke with everything we
// know about it, the recordings and videos, and the history.
const { pool } = require('./db');
const { NUMBERS } = require('./counter');
const { voices, characters, switchedOff, wishes } = require('./performers');
const { ratingsOf } = require('./admin-ratings');
const { countNew } = require('./comments');
const pics = require('./joke-pics.json'); // the two pictures visitors see while a recording plays
const { cleanJoke } = require('./cleanup');

const TODAY = "(NOW() AT TIME ZONE 'America/New_York')::date";
const day = at => `(${at} AT TIME ZONE 'America/New_York')::date`;
const rowsOf = async (sql, args) => (await pool.query(sql, args)).rows;

// ── Numbers for today, 7 and 30 days ──────────────────────────
// Each source gives one line for everything that happened: its day, who, and what. "now" is the period that
// ends today, "before" the same number of days before it.
const RANGES = "(VALUES (1), (7), (30)) r(days)";
const NOW_ = `d > ${TODAY} - r.days`, BEFORE = `d <= ${TODAY} - r.days AND d > ${TODAY} - 2 * r.days`;
const both = (name, what, only = 'TRUE') => `${what} FILTER (WHERE ${NOW_} AND ${only})::float8 AS ${name}, ${what} FILTER (WHERE ${BEFORE} AND ${only})::float8 AS ${name}_before`;
const RATED = `SELECT ${day("rated_at AT TIME ZONE 'UTC'")} AS d, session_id AS who, rating AS item, joke_id, counted FROM user_ratings WHERE rated_at > NOW() - INTERVAL '61 days'`;
const SEEN = kinds => `SELECT ${day('at')} AS d, session_id AS who, visit, kind, joke_id, place, item, ms, extra FROM events
  WHERE at > NOW() - INTERVAL '61 days' AND kind IN (${kinds.map(k => `'${k}'`).join(', ')})`;
const PLAY = "kind LIKE '%\\_play' AND (extra->>'at')::float8 < 1"; // going on after a pause isn't a new play

const PERIODS = [
  `SELECT r.days, ${both('visitors', 'COUNT(DISTINCT who)')}, ${both('phones', 'COUNT(DISTINCT who)', 'phone')}, ${both('returning', 'COUNT(DISTINCT who)', 'came_back')}
   FROM (SELECT v.day AS d, v.session_id AS who, v.phone, ${day('p.first_seen')} < v.day AS came_back FROM visits v LEFT JOIN visitors p USING (session_id)
     WHERE v.day > ${TODAY} - 61) t, ${RANGES} GROUP BY 1`,
  `SELECT r.days, ${both('rated', 'COUNT(*)', "item <> 'skip'")}, ${both('raters', 'COUNT(DISTINCT who)', "item <> 'skip'")}, ${both('liked', 'COUNT(*)', "item IN ('funny', 'really')")},
     ${both('really', 'COUNT(*)', "item = 'really'")}, ${both('not_funny', 'COUNT(*)', "item = 'not'")}, ${both('skipped', 'COUNT(*)', "item = 'skip'")}, ${both('left_out', 'COUNT(*)', 'NOT counted')} FROM (${RATED}) t, ${RANGES} GROUP BY 1`,
  `SELECT r.days, ${both('listens', 'SUM(presses)')},
     ${both('heard', 'SUM(finished)')} FROM (SELECT day AS d, presses, finished FROM joke_listens WHERE day > CURRENT_DATE - 62) t, ${RANGES} GROUP BY 1`,
  `SELECT r.days, ${both('links', 'SUM(shares)')} FROM (SELECT day AS d, shares FROM visits WHERE day > ${TODAY} - 61) t, ${RANGES} GROUP BY 1`,
  `SELECT r.days, ${both('mailed', 'COUNT(*)')} FROM (SELECT ${day('created_at')} AS d FROM joke_emails) t, ${RANGES} GROUP BY 1`,
  `SELECT r.days, ${both('watches', 'COUNT(*)', `kind = 'video_play' AND ${PLAY}`)}, ${both('watched', 'COUNT(*)', "kind = 'video_end'")},
     ${both('seen', 'COUNT(*)', "kind = 'joke'")}, ${both('searches', 'COUNT(*)', "kind = 'search'")}, ${both('punchlines', 'COUNT(*)', "kind = 'punchline'")},
     ${both('troubles', 'COUNT(*)', "kind IN ('failed', 'error')")}, ${both('play_jokes', 'COUNT(*)', "kind = 'joke' AND place = 'play'")}
   FROM (${SEEN(['video_play', 'video_end', 'joke', 'search', 'punchline', 'failed', 'error'])}) t, ${RANGES} GROUP BY 1`,
  // A visit lasts from its first to its last line. Half of the visits are longer than the middle one
  `SELECT r.days, PERCENTILE_CONT(.5) WITHIN GROUP (ORDER BY s) FILTER (WHERE ${NOW_})::float8 AS visit_seconds,
     PERCENTILE_CONT(.5) WITHIN GROUP (ORDER BY s) FILTER (WHERE ${BEFORE})::float8 AS visit_seconds_before, ${both('visits', 'COUNT(*)')}
   FROM (SELECT ${day('MIN(at)')} AS d, EXTRACT(EPOCH FROM MAX(at) - MIN(at)) AS s FROM events WHERE visit IS NOT NULL AND at > NOW() - INTERVAL '61 days' GROUP BY visit) t, ${RANGES} GROUP BY 1`,
  `SELECT r.days, PERCENTILE_CONT(.5) WITHIN GROUP (ORDER BY s) FILTER (WHERE ${NOW_})::float8 AS speed, PERCENTILE_CONT(.5) WITHIN GROUP (ORDER BY s) FILTER (WHERE ${BEFORE})::float8 AS speed_before
   FROM (SELECT ${day('at')} AS d, (extra->>'biggest')::float8 AS s FROM events WHERE kind = 'speed' AND at > NOW() - INTERVAL '61 days') t, ${RANGES} WHERE s IS NOT NULL GROUP BY 1`
];

// One line for each of the last 30 days, for the small charts
const DAILY = {
  visitors: `SELECT day AS d, COUNT(*) AS n FROM visits GROUP BY 1`,
  rated: `SELECT d, COUNT(*) AS n FROM (${RATED}) t WHERE item <> 'skip' GROUP BY 1`,
  shares: `SELECT d, SUM(n) AS n FROM (SELECT day AS d, SUM(shares) AS n FROM visits GROUP BY 1 UNION ALL SELECT ${day('created_at')}, COUNT(*) FROM joke_emails GROUP BY 1) t GROUP BY 1`,
  listens: 'SELECT day AS d, SUM(presses) AS n FROM joke_listens GROUP BY 1',
  watches: `SELECT d, COUNT(*) AS n FROM (${SEEN(['video_play'])}) t WHERE ${PLAY} GROUP BY 1`,
  seen: `SELECT d, COUNT(*) AS n FROM (${SEEN(['joke'])}) t GROUP BY 1`,
  searches: `SELECT d, COUNT(*) AS n FROM (${SEEN(['search'])}) t GROUP BY 1`
};

// The lists behind a number, for the last 30 days unless it says otherwise
const last30 = `at > NOW() - INTERVAL '30 days'`;
const TOPS = {
  sources: `SELECT COALESCE(came_from, 'Typed the address or unknown') AS name, COUNT(DISTINCT session_id)::int AS n FROM visits WHERE day > ${TODAY} - 30 GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
  categories: `SELECT j.category AS name, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE r.item IN ('funny', 'really'))::int AS part
    FROM (${RATED}) r JOIN jokes j ON j.id = r.joke_id WHERE r.item <> 'skip' AND r.d > ${TODAY} - 30 GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
  collection: 'SELECT category AS name, COUNT(*)::int AS n FROM jokes WHERE is_archived = 0 AND is_held = 0 AND is_low = 0 GROUP BY 1 ORDER BY 2 DESC LIMIT 15',
  origins: 'SELECT source AS name, COUNT(*)::int AS n FROM jokes WHERE is_archived = 0 AND is_held = 0 AND is_low = 0 GROUP BY 1 ORDER BY 2 DESC LIMIT 12',
  shared: `SELECT j.id AS joke, COALESCE(j.safe_title, j.title) AS name, COUNT(*)::int AS n FROM (
      SELECT joke_id, created_at AS at FROM joke_emails UNION ALL SELECT joke_id, at FROM events WHERE kind = 'share' AND item <> 'email') s
    JOIN jokes j ON j.id = s.joke_id WHERE ${last30} GROUP BY 1 ORDER BY 3 DESC, 1 LIMIT 10`,
  watched: `SELECT j.id AS joke, COALESCE(j.safe_title, j.title) AS name, COUNT(*) FILTER (WHERE ${PLAY})::int AS n, COUNT(*) FILTER (WHERE kind = 'video_end')::int AS part
    FROM events JOIN jokes j ON j.id = joke_id WHERE kind IN ('video_play', 'video_end') AND ${last30} GROUP BY 1 ORDER BY 3 DESC LIMIT 12`,
  seen: `SELECT j.id AS joke, COALESCE(j.safe_title, j.title) AS name, COUNT(*)::int AS n FROM events JOIN jokes j ON j.id = joke_id WHERE kind = 'joke' AND ${last30} GROUP BY 1 ORDER BY 3 DESC, 1 LIMIT 10`,
  words: `SELECT extra->>'q' AS name, COUNT(*)::int AS n, MIN((extra->>'results')::int) AS found FROM events WHERE kind = 'search' AND extra ? 'q' AND ${last30} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15`,
  nothing: `SELECT extra->>'q' AS name, COUNT(*)::int AS n FROM events WHERE kind = 'search' AND extra ? 'q' AND extra->>'results' = '0' AND ${last30} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 15`,
  leaving: `SELECT COALESCE(NULLIF(extra->>'last', ''), 'nothing pressed') AS name, COUNT(*)::int AS n FROM events WHERE kind = 'leave' AND ${last30} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
  presses: `SELECT item AS name, COUNT(*)::int AS n FROM events WHERE kind = 'press' AND ${last30} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 12`,
  angry: `SELECT COALESCE(item, 'nothing') AS name, COUNT(*)::int AS n FROM events WHERE kind IN ('angry_press', 'dead_press') AND ${last30} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
  troubles: `SELECT item AS name, COUNT(*)::int AS n FROM events WHERE kind IN ('failed', 'error') AND ${last30} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
  devices: `SELECT CONCAT_WS(', ', extra->>'device', extra->>'browser') AS name, COUNT(DISTINCT session_id)::int AS n FROM events WHERE kind = 'page' AND ${last30} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
  countries: `SELECT COALESCE(extra->>'timezone', 'unknown') AS name, COUNT(DISTINCT session_id)::int AS n FROM events WHERE kind = 'page' AND ${last30} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
  hours: `SELECT (extra->>'hour')::int AS name, COUNT(DISTINCT visit)::int AS n FROM events WHERE kind = 'page' AND extra ? 'hour' AND ${last30} GROUP BY 1 ORDER BY 1`,
  signups: `SELECT CASE WHEN active = 0 THEN 'Unsubscribed' WHEN confirmed_at IS NULL THEN 'Waiting to confirm' ELSE 'Confirmed' END AS name, COUNT(*)::int AS n FROM email_subscribers GROUP BY 1 ORDER BY 2 DESC`
};

// One number that goes wrong must not empty the whole page
const safely = async (work, instead) => { try { return await work; } catch (e) { console.warn('[Dashboard]', e.message); return instead; } };

async function getDashboard({ scans, digest, bar, goal }) {
  const names = Object.keys(NUMBERS).filter(n => n !== 'events');
  const [periods, daily, tops, [totals], history, off, [since], media, wanted] = await Promise.all([
    Promise.all(PERIODS.map(sql => safely(rowsOf(sql), []))),
    Promise.all(Object.entries(DAILY).map(async ([name, sql]) => [name, (await safely(rowsOf(
      `SELECT COALESCE(t.n, 0)::int AS n FROM generate_series(${TODAY} - 29, ${TODAY}, '1 day') g LEFT JOIN (${sql}) t ON t.d = g::date ORDER BY g`), [])).map(r => r.n)])),
    Promise.all(Object.entries(TOPS).map(async ([name, sql]) => [name, await safely(rowsOf(sql), [])])),
    rowsOf(`SELECT ${names.map(n => `(${NUMBERS[n]})::float8 AS ${n}`).join(', ')}`),
    safely(rowsOf(`SELECT name, to_char(day, 'YYYY-MM-DD') AS day, value FROM daily_numbers WHERE day > ${TODAY} - 91 ORDER BY day`), []),
    switchedOff(),
    safely(rowsOf('SELECT MIN(at) AS at FROM events'), [{}]),
    rowsOf('SELECT kind, COUNT(*)::int AS n, SUM(seconds)::int AS seconds FROM media_items WHERE removed_at IS NULL GROUP BY 1'),
    safely(wishes(), [])
  ]);
  const people = {};
  for (const rows of periods) for (const { days, ...values } of rows) Object.assign(people[days] ||= {}, values);
  const byName = {};
  for (const { name, day: d, value } of history) (byName[name] ||= []).push([d, value]);
  const { rows: [open] } = await pool.query("SELECT COUNT(DISTINCT joke_id)::int AS n FROM reports WHERE resolved = 0").catch(() => ({ rows: [{ n: null }] }));
  const newComments = await safely(countNew(), null);
  return {
    needs: {
      repairs: scans.counts.repairs, ask: scans.counts.ask, later: scans.counts.pending, answers: scans.answers,
      duplicates: totals.duplicates_waiting, reports: open.n, comments: newComments, sent_in: totals.jokes_sent_in_waiting, held: totals.jokes_held,
      weekly: digest.mode === 'off' ? 0 : digest.to_review
    },
    read: scans.counts.scanned, people, daily: Object.fromEntries(daily), tops: Object.fromEntries(tops), totals, history: byName, digest, bar, goal,
    to_make: wanted.filter(w => !w.made).map(w => w.style || 'recording'),
    media: Object.fromEntries(media.map(m => [m.kind, m])), voices: { all: voices.length, off: off.voices }, characters: { all: characters.length, off: off.characters },
    counting_since: since?.at || null
  };
}

// ── One joke ──────────────────────────────────────────────────
async function getItem(id) {
  const [joke] = await rowsOf(`
    SELECT j.*, to_char(j.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created, s.data AS scan, s.repair, s.new_story, s.new_punchline, s.visible, s.pending AS decide_later,
      s.ai_ask, s.ai_asked, s.ai_answer, n.explainer, n.age_scores, n.laugh, n.refs, n.email_ok, d.data AS details
    FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id LEFT JOIN joke_notes n ON n.joke_id = j.id
      LEFT JOIN joke_details d ON d.joke_id = j.id WHERE j.id = $1`, [id]);
  if (!joke) return null;
  const [votes, [seen], ends, places, media, listens, plays, stops, shares, reports, changes, actions, liked, asks, wanted, adminSays] = await Promise.all([
    rowsOf('SELECT rating AS name, COUNT(*)::int AS n, COUNT(groan)::int AS groans, SUM(groan)::int AS groan_sum FROM user_ratings WHERE joke_id = $1 GROUP BY 1', [id]),
    rowsOf(`
      SELECT COUNT(*) FILTER (WHERE kind = 'joke')::int AS shown, COUNT(*) FILTER (WHERE kind = 'seen')::int AS in_lists,
        COUNT(DISTINCT session_id) FILTER (WHERE kind IN ('joke', 'seen'))::int AS people, COUNT(*) FILTER (WHERE kind = 'punchline')::int AS punchlines,
        COUNT(*) FILTER (WHERE kind = 'joke' AND place = 'play')::int AS on_play, COUNT(*) FILTER (WHERE kind = 'copy')::int AS copied,
        COUNT(*) FILTER (WHERE kind = 'more_like')::int AS more_like, COUNT(*) FILTER (WHERE kind = 'pause')::int AS pauses,
        PERCENTILE_CONT(.5) WITHIN GROUP (ORDER BY (extra->>'on_screen')::float8) FILTER (WHERE kind = 'joke_end')::float8 AS on_screen,
        PERCENTILE_CONT(.5) WITHIN GROUP (ORDER BY ms) FILTER (WHERE kind = 'punchline')::float8 AS to_punchline, MIN(at) AS since
      FROM events WHERE joke_id = $1`, [id]),
    rowsOf("SELECT item AS name, COUNT(*)::int AS n FROM events WHERE joke_id = $1 AND kind = 'joke_end' GROUP BY 1 ORDER BY 2 DESC", [id]),
    rowsOf("SELECT place AS name, COUNT(*)::int AS n FROM events WHERE joke_id = $1 AND kind IN ('joke', 'seen') GROUP BY 1 ORDER BY 2 DESC", [id]),
    rowsOf('SELECT * FROM media_items WHERE external_id = $1 ORDER BY added_at', [joke.external_id]),
    rowsOf("SELECT to_char(day, 'YYYY-MM-DD') AS day, presses, finished FROM joke_listens WHERE joke_id = $1 ORDER BY day", [id]),
    rowsOf(`
      SELECT split_part(kind, '_', 1) AS kind, COUNT(*) FILTER (WHERE ${PLAY})::int AS plays, COUNT(*) FILTER (WHERE kind LIKE '%\\_end')::int AS ends,
        COUNT(*) FILTER (WHERE kind LIKE '%\\_pause')::int AS pauses, COUNT(*) FILTER (WHERE kind LIKE '%\\_wait')::int AS waits,
        COUNT(DISTINCT session_id) FILTER (WHERE kind LIKE '%\\_play')::int AS people, COUNT(*) FILTER (WHERE kind LIKE '%\\_error')::int AS errors,
        COUNT(*) FILTER (WHERE (extra->>'muted')::boolean AND kind = 'video_play')::int AS muted
      FROM events WHERE joke_id = $1 AND (kind LIKE 'audio\\_%' OR kind LIKE 'video\\_%') GROUP BY 1`, [id]),
    // Where people stop, in tenths of the recording or video
    rowsOf(`
      SELECT split_part(kind, '_', 1) AS kind, LEAST(9, FLOOR((extra->>'at')::float8 / NULLIF((extra->>'length')::float8, 0) * 10))::int AS tenth, COUNT(*)::int AS n
      FROM events WHERE joke_id = $1 AND kind IN ('audio_stop', 'audio_pause', 'video_pause') AND (extra->>'length')::float8 > 0 GROUP BY 1, 2`, [id]),
    rowsOf(`
      SELECT name, COUNT(*)::int AS n FROM (SELECT 'email' AS name FROM joke_emails WHERE joke_id = $1
        UNION ALL SELECT COALESCE(item, 'link') FROM events WHERE joke_id = $1 AND kind = 'share' AND item IS DISTINCT FROM 'email') s GROUP BY 1`, [id]),
    rowsOf("SELECT reason, resolved, created_at AT TIME ZONE 'UTC' AS at FROM reports WHERE joke_id = $1 ORDER BY id DESC LIMIT 20", [id]),
    rowsOf('SELECT id, at, was, became FROM joke_changes WHERE joke_id = $1 ORDER BY id DESC LIMIT 100', [id]),
    rowsOf("SELECT at, item, extra FROM events WHERE joke_id = $1 AND kind = 'admin' ORDER BY at DESC LIMIT 50", [id]),
    rowsOf("SELECT COUNT(*)::int AS n FROM events WHERE kind = 'page' AND joke_id = $1 AND (extra ? 'share' OR extra ? 'friend')", [id]),
    rowsOf('SELECT asked, note, answer, repaired, answered, taken_back, verdict FROM joke_asks WHERE joke_id = $1 ORDER BY asked DESC LIMIT 50', [id]),
    wishes(id),
    ratingsOf(id)
  ]);
  // Compared with the other jokes that enough people rated
  const [rank] = await rowsOf(`
    SELECT COUNT(*) FILTER (WHERE quality > $1)::int + 1 AS place, COUNT(*)::int AS of FROM jokes WHERE quality IS NOT NULL AND is_archived = 0 AND is_low = 0`, [joke.quality]);
  const tidy = cleanJoke(joke);
  return {
    joke, pics: pics[joke.external_id] || [], votes, seen, ends, places, media, listens, plays, stops, shares, reports, changes, actions, asks, wishes: wanted, admin_says: adminSays, brought: liked[0].n, rank: joke.quality === null ? null : rank,
    can_tidy: ['title', 'story', 'punchline'].some(k => (tidy[k] ?? '') !== (joke[k] ?? ''))
  };
}

// The spacing and punctuation rules for one joke. The old text stays in its history.
async function tidyJoke(id, updateJoke) {
  const [joke] = await rowsOf('SELECT title, story, punchline FROM jokes WHERE id = $1', [id]);
  if (!joke) return { error: 'Not found' };
  const { title, story, punchline } = cleanJoke(joke);
  const changed = Object.fromEntries(Object.entries({ title, story, punchline }).filter(([k, v]) => (v ?? '') !== (joke[k] ?? '')));
  if (Object.keys(changed).length) await updateJoke(id, changed);
  return { changed: Object.keys(changed).length };
}

// ── Recordings, videos and who performs in them ───────────────
async function getMedia() {
  const [items, plays, off, switches] = await Promise.all([
    rowsOf(`
      SELECT m.external_id, m.kind, m.file, m.performer, m.seconds, m.added_at, m.removed_at, j.id AS joke, COALESCE(j.safe_title, j.title) AS title,
        COALESCE(s.data->>'idea', LEFT(j.story, 140)) AS about, j.category,
        ARRAY_LENGTH(REGEXP_SPLIT_TO_ARRAY(TRIM(j.story || ' ' || COALESCE(j.punchline, '')), '\\s+'), 1) AS written, j.is_archived = 0 AND j.is_held = 0 AND j.is_low = 0 AS on_site,
        COALESCE(l.presses, 0) AS presses, COALESCE(l.finished, 0) AS finished
      FROM media_items m LEFT JOIN (SELECT DISTINCT ON (external_id) * FROM jokes WHERE external_id IN (SELECT external_id FROM media_items) ORDER BY external_id, is_archived, id) j ON j.external_id = m.external_id
      LEFT JOIN joke_scans s ON s.joke_id = j.id
      LEFT JOIN (SELECT joke_id, SUM(presses)::int AS presses, SUM(finished)::int AS finished FROM joke_listens GROUP BY 1) l ON l.joke_id = j.id AND m.kind = 'recording'
      ORDER BY m.added_at DESC, m.file`),
    rowsOf(`SELECT joke_id, COUNT(*) FILTER (WHERE ${PLAY})::int AS presses, COUNT(*) FILTER (WHERE kind = 'video_end')::int AS finished
      FROM events WHERE kind IN ('video_play', 'video_end') GROUP BY 1`),
    switchedOff(),
    rowsOf('SELECT kind, name, is_on, at FROM performer_switches ORDER BY id DESC')
  ]);
  const watched = new Map(plays.map(p => [p.joke_id, p]));
  for (const i of items.filter(i => i.kind === 'recording')) i.art = pics[i.external_id]?.[0];
  for (const i of items.filter(i => i.kind === 'video')) {
    const { presses = 0, finished = 0 } = watched.get(i.joke) || {};
    Object.assign(i, { presses, finished });
  }
  return { items, voices, characters, off, switches };
}

// ── History ───────────────────────────────────────────────────
// Newest first. A change to many jokes at once is one line. "before" is the time of the last line already shown.
const HISTORY = {
  jokes: `
    SELECT at, 'changed' AS what, COUNT(*)::int AS n, MIN(joke_id) AS joke, jsonb_build_object('fields', (SELECT jsonb_agg(DISTINCT k) FROM joke_changes b, jsonb_object_keys(b.became) k WHERE b.at = a.at),
      'became', (ARRAY_AGG(became ORDER BY id))[1]) AS info
    FROM joke_changes a WHERE at < $1 GROUP BY at ORDER BY at DESC LIMIT $2`,
  added: `
    SELECT date_trunc('hour', created_at) AT TIME ZONE 'UTC' AS at, 'added' AS what, COUNT(*)::int AS n, MIN(id) AS joke, jsonb_build_object('source', source) AS info
    FROM jokes WHERE created_at < $1::timestamptz AT TIME ZONE 'UTC' GROUP BY 1, source ORDER BY 1 DESC LIMIT $2`,
  deleted: "SELECT deleted_at AS at, 'deleted' AS what, 1 AS n, NULL::int AS joke, jsonb_build_object('text', LEFT(story, 200)) AS info FROM deleted_jokes WHERE deleted_at < $1 ORDER BY 1 DESC LIMIT $2",
  media: `
    SELECT at, what, COUNT(*)::int AS n, NULL::int AS joke, jsonb_build_object('kind', kind, 'who', jsonb_agg(DISTINCT performer)) AS info FROM (
      SELECT added_at AS at, 'media_on' AS what, kind, performer FROM media_items UNION ALL SELECT removed_at, 'media_off', kind, performer FROM media_items WHERE removed_at IS NOT NULL) m
    WHERE at < $1 GROUP BY at, what, kind ORDER BY at DESC LIMIT $2`,
  switches: "SELECT at, 'switch' AS what, 1 AS n, NULL::int AS joke, jsonb_build_object('kind', kind, 'name', name, 'on', is_on) AS info FROM performer_switches WHERE at < $1 ORDER BY 1 DESC LIMIT $2",
  admin: "SELECT at, 'admin' AS what, 1 AS n, joke_id AS joke, jsonb_build_object('item', item, 'extra', extra) AS info FROM events WHERE kind = 'admin' AND at < $1 ORDER BY 1 DESC LIMIT $2"
};
const GROUPS = { all: ['jokes', 'added', 'deleted', 'media', 'switches', 'admin'], jokes: ['jokes', 'added', 'deleted'], media: ['media', 'switches'], you: ['admin'] };
async function getHistory(group = 'all', before, limit = 60) {
  const until = new Date(before || Date.now() + 1000);
  const parts = (GROUPS[group] || GROUPS.all).map(k => rowsOf(HISTORY[k], [isNaN(until) ? new Date() : until, limit + 1]));
  const lines = (await Promise.all(parts)).flat().sort((a, b) => b.at - a.at);
  return { lines: lines.slice(0, limit), more: lines.length > limit };
}

module.exports = { getDashboard, getItem, tidyJoke, getMedia, getHistory };
