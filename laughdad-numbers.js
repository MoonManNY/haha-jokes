// The numbers behind LaughDad.com's own dashboard (/admin/laughdad, the page is admin/laughdad.html).
// LaughDad.com is a business of its own that only shares this app with HaHa.com (John, January 1, 2027), so
// everything here counts what happened at laughdad.com and nothing else. It needs no tables of its own: each page
// somebody opens there says so (site in public/counter.js), and everything that happens on a page carries its number.
const { pool } = require('./db');
const { LOOK_SCORES } = require('./dad-looks/switch');

const PERIODS = [1, 7, 30, 90]; // days, today included
const TODAY = "(NOW() AT TIME ZONE 'America/New_York')::date";
const HERE = "kind = 'page' AND extra->>'site' = 'laughdad.com'";
const PLAY = "(extra->>'at')::float8 < 1"; // going on after a pause isn't a new play

// The same count for the period ($1 days) and for the one before it
const NOW_ = `d > ${TODAY} - $1::int`, BEFORE = `d <= ${TODAY} - $1::int AND d > ${TODAY} - 2 * $1::int`;
const both = (name, what, only = 'TRUE') => `${what} FILTER (WHERE ${NOW_} AND ${only})::float8 AS ${name}, ${what} FILTER (WHERE ${BEFORE} AND ${only})::float8 AS ${name}_before`;
const PEOPLE = 'COUNT(DISTINCT who)', TIMES = 'COUNT(*)', MIDDLE = 'PERCENTILE_CONT(.5) WITHIN GROUP (ORDER BY s)';

// One line for each visit: where it came from (its first page), how long it was, and how many jokes were told
const VISITS = `
  SELECT visit, MIN(who) AS who, MIN(d) AS d, EXTRACT(EPOCH FROM MAX(at) - MIN(at)) AS s, COUNT(*) FILTER (WHERE kind = 'punchline') AS jokes,
    (ARRAY_AGG(extra ORDER BY at, n) FILTER (WHERE kind = 'page'))[1] AS first
  FROM ld WHERE visit IS NOT NULL GROUP BY visit`;
// What somebody thinks of a joke now. 0 is Not funny, 1 to 5 is how far the gauge went
const VOTES = `
  SELECT DISTINCT ON (who, joke_id) who, joke_id, d, item, CASE WHEN item = 'not' THEN 0 ELSE (extra->>'groan')::int END AS level
  FROM ld WHERE kind = 'rate' AND item <> 'skip' ORDER BY who, joke_id, at DESC`;
const SOURCE = `COALESCE(first->>'source', CASE WHEN first ? 'friend' THEN 'A joke somebody emailed' END,
  CASE WHEN first->>'from' NOT LIKE 'laughdad.com%' THEN REGEXP_REPLACE(first->>'from', '^(www|m|l|lm)\\.|/.*$', '', 'g') END)`;
const NAME = 'j.id AS joke, LEFT(j.story, 90) AS name';
const top = (count, kinds, by = 'item') => `SELECT ${by} AS name, ${count}::int AS n FROM ld WHERE ${NOW_} AND kind IN (${kinds.map(k => `'${k}'`)}) GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 8`;

const ONE = { // one line each
  people: `SELECT ${both('visitors', PEOPLE)}, ${both('phones', PEOPLE, "extra->>'device' = 'phone'")}, ${both('returning', PEOPLE, 'd > first_day')},
      ${both('by_share', PEOPLE, "(extra ? 'friend' OR joke_id IS NOT NULL)")}
    FROM ld JOIN ld_first USING (who) WHERE kind = 'page'`,
  did: `SELECT ${both('told', TIMES, "kind = 'punchline'")}, ${both('heard', PEOPLE, "kind = 'punchline'")}, ${both('raters', PEOPLE, "kind = 'rate' AND item <> 'skip'")},
      ${both('shares', TIMES, "kind = 'share'")}, ${both('sharers', PEOPLE, "kind = 'share'")}, ${both('mailed', TIMES, "kind = 'share' AND item = 'email'")},
      ${both('asked', PEOPLE, "kind = 'dad_club'")}, ${both('sent_new', TIMES, "kind = 'dad_joke' AND item = 'new'")}, ${both('sent_known', TIMES, "kind = 'dad_joke' AND item = 'known'")},
      ${both('troubles', TIMES, "kind IN ('failed', 'error')")} FROM ld`,
  visits: `SELECT ${both('visits', TIMES)}, ${both('with_joke', TIMES, 'jokes > 0')}, ${both('seconds', MIDDLE)} FROM (${VISITS}) v`,
  votes: `SELECT ${both('rated', TIMES)}, ${both('liked', TIMES, "item <> 'not'")}, ${both('level', 'AVG(level)', 'level > 0')} FROM (${VOTES}) v`,
  speed: `SELECT ${both('speed', MIDDLE)} FROM (SELECT d, (extra->>'biggest')::float8 AS s FROM ld WHERE kind = 'speed' AND extra ? 'biggest') t`,
  // A member is somebody who logs in and has been at LaughDad.com. The login itself is shared with HaHa.com
  club: `SELECT COUNT(*)::int AS members, ${both('joined', TIMES)}
    FROM (SELECT (logged_in_at AT TIME ZONE 'America/New_York')::date AS d FROM email_subscribers JOIN ld_first ON who = session_id WHERE logged_in_at IS NOT NULL) t`,
  // What people do with each part of the site
  parts: `SELECT ${[['front', '/dad'], ['car', '/dad/car'], ['game', '/dad/game'], ['nonstop', '/dad/nonstop']].map(([k, path]) => `COUNT(DISTINCT who) FILTER (WHERE kind = 'page' AND item = '${path}')::int AS ${k}`)},
      COUNT(DISTINCT who) FILTER (WHERE kind = 'page' AND item ~ '^/dad/([a-z]+-dad-jokes|dad-jokes-for-[a-z]+)$')::int AS subjects, COUNT(*) FILTER (WHERE kind = 'punchline' AND place = 'subject')::int AS subject_jokes,
      COUNT(*) FILTER (WHERE kind = 'car_start')::int AS car_rides, COUNT(*) FILTER (WHERE kind = 'audio_end' AND place = 'car')::int AS car_jokes,
      COUNT(*) FILTER (WHERE kind = 'game_start')::int AS games, COUNT(*) FILTER (WHERE kind = 'game_end')::int AS games_won,
      COUNT(*) FILTER (WHERE kind = 'game_turn')::int AS turns, COUNT(*) FILTER (WHERE kind = 'game_turn' AND item = 'laughed')::int AS laughed,
      COUNT(DISTINCT who) FILTER (WHERE kind = 'lunch_notes')::int AS lunch, COUNT(*) FILTER (WHERE kind = 'lunch_notes')::int AS sheets,
      COUNT(DISTINCT who) FILTER (WHERE kind = 'audio_play' AND place = 'dad')::int AS listeners, COUNT(*) FILTER (WHERE kind = 'audio_play' AND place = 'dad' AND ${PLAY})::int AS listens,
      COUNT(*) FILTER (WHERE kind = 'audio_end' AND place = 'dad')::int AS listened,
      COUNT(DISTINCT who) FILTER (WHERE kind = 'video_play')::int AS watchers, COUNT(*) FILTER (WHERE kind = 'video_play' AND ${PLAY})::int AS watches, COUNT(*) FILTER (WHERE kind = 'video_end')::int AS watched
    FROM ld WHERE ${NOW_}`,
  nonstop: `SELECT PERCENTILE_CONT(.5) WITHIN GROUP (ORDER BY c)::float8 AS middle, MAX(c)::int AS most
    FROM (SELECT COUNT(*) AS c FROM ld WHERE ${NOW_} AND place = 'nonstop' AND kind = 'punchline' GROUP BY page) t`,
  // The same pages at haha.com/dad, which are not in any other number here
  elsewhere: `SELECT COUNT(DISTINCT session_id)::int AS visitors FROM events
    WHERE kind = 'page' AND item LIKE '/dad%' AND NOT extra ? 'site' AND (at AT TIME ZONE 'America/New_York')::date > ${TODAY} - $1::int`,
  jokes: `SELECT COUNT(*) FILTER (WHERE is_pending = 1)::int AS waiting, COUNT(*) FILTER (WHERE is_archived = 0)::int AS from_visitors FROM jokes
    WHERE source = 'community' AND category = 'Dad Jokes' AND $1::int > 0`,
  since: `SELECT MIN(at) AS at FROM events WHERE ${HERE} AND $1::int > 0`
};
const LISTS = {
  daily: `SELECT to_char(g, 'YYYY-MM-DD') AS day, COUNT(DISTINCT who) FILTER (WHERE kind = 'page')::int AS visitors, COUNT(*) FILTER (WHERE kind = 'punchline')::int AS told
    FROM generate_series(GREATEST(${TODAY} - GREATEST($1::int, 30) + 1, (SELECT MIN(first_day) FROM ld_first)), ${TODAY}, '1 day') g LEFT JOIN ld ON ld.d = g::date GROUP BY g ORDER BY g`,
  sources: `SELECT COALESCE(${SOURCE}, 'Typed the address, or unknown') AS name, COUNT(DISTINCT who)::int AS n, COUNT(*)::int AS visits, COUNT(*) FILTER (WHERE jokes > 0)::int AS part
    FROM (${VISITS}) v WHERE ${NOW_} GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
  posts: `SELECT CONCAT_WS(', ', first->>'source', first->>'campaign', first->>'content') AS name, COUNT(DISTINCT who)::int AS n
    FROM (${VISITS}) v WHERE ${NOW_} AND (first ? 'campaign' OR first ? 'content') GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`,
  hours: `SELECT (first->>'hour')::int AS hour, COUNT(*)::int AS n FROM (${VISITS}) v WHERE ${NOW_} AND first ? 'hour' GROUP BY 1`,
  levels: `SELECT level, COUNT(*)::int AS n FROM (${VOTES}) v WHERE ${NOW_} AND level IS NOT NULL GROUP BY 1`,
  // With few votes one person decides everything, so each joke starts with three votes in the middle
  best: `SELECT ${NAME}, COUNT(*)::int AS n, AVG(level)::float8 AS level FROM (${VOTES}) v JOIN jokes j ON j.id = joke_id WHERE ${NOW_} AND level IS NOT NULL
    GROUP BY j.id HAVING AVG(level) >= 2 ORDER BY (SUM(level) + 6.0) / (COUNT(*) + 3) DESC, 3 DESC, 1 LIMIT 8`,
  worst: `SELECT ${NAME}, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE level = 0)::int AS part FROM (${VOTES}) v JOIN jokes j ON j.id = joke_id WHERE ${NOW_} AND level IS NOT NULL
    GROUP BY j.id HAVING COUNT(*) FILTER (WHERE level = 0) * 2 >= COUNT(*) ORDER BY (SUM(level) + 6.0) / (COUNT(*) + 3), 3 DESC, 1 LIMIT 8`,
  shared: `SELECT ${NAME}, COUNT(*)::int AS n FROM ld JOIN jokes j ON j.id = joke_id WHERE ${NOW_} AND kind = 'share' GROUP BY j.id ORDER BY 3 DESC, 1 LIMIT 8`,
  look_scores: LOOK_SCORES,
  ways: top(TIMES, ['share']),
  videos: `SELECT j.id AS joke, COALESCE(j.safe_title, j.title) AS name, COUNT(*) FILTER (WHERE kind = 'video_play' AND ${PLAY})::int AS n, COUNT(*) FILTER (WHERE kind = 'video_end')::int AS part
    FROM ld JOIN jokes j ON j.id = joke_id WHERE ${NOW_} AND kind IN ('video_play', 'video_end') GROUP BY j.id ORDER BY 3 DESC, 1 LIMIT 8`,
  devices: top(PEOPLE, ['page'], "CONCAT_WS(', ', extra->>'device', extra->>'browser')"),
  zones: top(PEOPLE, ['page'], "COALESCE(REPLACE(extra->>'timezone', '_', ' '), 'unknown')"),
  troubles: top(TIMES, ['failed', 'error'])
};

// Everything from LaughDad.com is put aside once, and every number is taken from that. "ld" and "ld_first" are
// gone when the work is done.
async function getNumbers(asked) {
  const days = PERIODS.includes(Number(asked)) ? Number(asked) : 7;
  const db = await pool.connect();
  try {
    await db.query("BEGIN; SET LOCAL statement_timeout = '20s'");
    await db.query(`CREATE TEMP TABLE ld_first ON COMMIT DROP AS
      SELECT session_id AS who, (MIN(at) AT TIME ZONE 'America/New_York')::date AS first_day FROM events WHERE ${HERE} GROUP BY 1`);
    await db.query(`CREATE TEMP TABLE ld ON COMMIT DROP AS
      SELECT page, n, at, (at AT TIME ZONE 'America/New_York')::date AS d, session_id AS who, visit, kind, joke_id, place, item, extra
      FROM events WHERE at > NOW() - ${Math.max(2 * days, 30) + 1} * INTERVAL '1 day' AND page IN (SELECT page FROM events WHERE ${HERE})`);
    const answer = { days };
    for (const [name, sql] of Object.entries(ONE)) answer[name] = (await db.query(sql, [days])).rows[0] || {};
    for (const [name, sql] of Object.entries(LISTS)) answer[name] = (await db.query(sql, [days])).rows;
    return answer;
  } finally {
    await db.query('ROLLBACK').then(() => db.release(), e => db.release(e)); // it only read
  }
}

module.exports = { PERIODS, getNumbers };
