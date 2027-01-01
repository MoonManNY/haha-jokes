// Dad learns what works. Three things, all from what the site already notes (events in counter.js, and the ratings):
//   1. The order of his jokes. Votes of several people move a joke up or down his list. Nothing is ever hidden here.
//   2. What each visitor likes: more of the subjects they rate well. It is worked out again at each visit, so there is no
//      extra list about anybody, and "Forget what you counted" on the privacy page clears what it is made of.
//   3. Suggestions: now and then, something a visitor hasn't tried. Which one is a draw, in which the suggestions that
//      people take up win more often (Thompson sampling). One in five visitors gets none, so that we can compare.
// The report behind /admin/laughdad/learn says whether it helps. One switch there puts everything back as it was.
// There is no AI in this, so it costs nothing to run.
const { pool } = require('./db');

const DAY = "(at AT TIME ZONE 'America/New_York')::date", TODAY = "(NOW() AT TIME ZONE 'America/New_York')::date";
const ON_DAD = "kind = 'page' AND item ~ '^/dad(/(car|game|nonstop|[a-z]+-dad-jokes|dad-jokes-for-[a-z]+))?$'";
const MIN_VOTERS = 5;    // different people, before a joke moves
const MIN_MINE = 3;      // ratings of a subject, before we believe that somebody likes it
const ENOUGH = 30;       // people on each side, before the report calls something better or worse
const BACK = 7;          // "came back" means on another day, within this many days

// What the dad pages have to offer. used: the events that show somebody did it. A new feature goes in here, and in
// LAUNCHES below, and is then counted, suggested and compared like the others. tip: what Dad says, and the button.
const FEATURES = [
  { id: 'car', name: 'Car ride', used: "kind = 'car_start'", tip: ['Long drive coming up? Dad can talk the whole way.', 'Try the car ride'] },
  { id: 'game', name: 'First to laugh loses', used: "kind = 'game_start'", tip: ['Is somebody sitting next to you? There\'s a game for that. First to laugh loses.', 'Play the game'] },
  { id: 'nonstop', name: "Dad Won't Stop", used: "kind = 'punchline' AND place = 'nonstop'", tip: ['Dad can also just keep going. He thought you\'d never ask.', 'Let Dad keep going'] },
  { id: 'lunch', name: 'Lunch box notes', used: "kind = 'lunch_notes'", tip: ['Know a kid with a lunch box? Dad makes notes to print.', 'See the lunch box notes'] },
  { id: 'listen', name: 'Hear it out loud', used: "kind = 'audio_play' AND place = 'dad'", tip: ['These are better out loud. Dad does his own voice.', 'Hear the next one'] },
  { id: 'video', name: 'Videos', used: "kind = 'video_play' AND place = 'dad'", tip: ['Dad also made videos. He\'s very proud of the lighting.', 'Watch a video'] },
  { id: 'daily', name: 'Daily joke by email', used: "kind = 'dad_daily' AND item = 'on'", tip: ['Want one of these every morning? Dad is up early anyway.', 'Email me one a day'] },
  { id: 'send', name: 'Send a joke', used: "kind = 'share' AND place IN ('dad', 'game', 'nonstop', 'subject')", tip: ['Somebody you know deserves that one.', 'Send them this joke'] },
  { id: 'submit', name: 'Tell Dad a joke', used: "kind = 'dad_joke'", tip: ['Know a joke Dad doesn\'t? He\'ll say he does.', 'Tell Dad a joke'] },
  { id: 'subjects', name: 'Pages by subject', used: "kind = 'punchline' AND place = 'subject'" },
  { id: 'club', name: 'Dad Joke Club', used: "kind = 'dad_club'" }
];
const TIPS = FEATURES.filter(f => f.tip);

// The days on which something new went live, for "before and after" in the report
const LAUNCHES = [
  { day: '2027-01-01', what: 'LaughDad.com opened, with the car ride, the game, lunch box notes and the daily joke' }
];

// Which feature an event belongs to
const WHICH = `CASE ${FEATURES.map(f => `WHEN ${f.used} THEN '${f.id}'`).join(' ')} END`;
const KINDS = [...new Set(FEATURES.map(f => /kind = '(\w+)'/.exec(f.used)[1]))];
const USES = `kind IN (${KINDS.map(k => `'${k}'`).join()})`;

// ── The switch ────────────────────────────────────────────────
let on = null;
async function isOn() {
  if (on === null) on = (await pool.query("SELECT value FROM app_settings WHERE key = 'dad_learning'")).rows[0]?.value !== 'off';
  return on;
}
async function setOn(value) {
  await pool.query("INSERT INTO app_settings (key, value) VALUES ('dad_learning', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [value ? 'on' : 'off']);
  on = value;
}

// ── 1. The order of the jokes ─────────────────────────────────
// votes: Map of joke → { n, liked }, where liked is the average of 0 (Not funny), .7 (Funny) and 1 (Really funny).
// A joke moves by how much better or worse it does than the average joke. With few votes the move is small.
const VALUE = "CASE rating WHEN 'really' THEN 1 WHEN 'funny' THEN .7 ELSE 0 END";
function reorder(jokes, votes) {
  let n = 0, sum = 0;
  for (const v of votes.values()) { n += v.n; sum += v.n * v.liked; }
  if (!n) return jokes;
  const usual = sum / n;
  const at = jokes.map((j, i) => {
    const v = votes.get(j.id), from = i / jokes.length;
    return [j, !v || v.n < MIN_VOTERS ? from : from - .8 * v.n * (v.liked - usual) / (v.n + 10)];
  });
  return at.sort((a, b) => a[1] - b[1]).map(([j]) => j);
}
let votes = null;
async function getVotes() {
  if (votes && Date.now() - votes.at < 36e5) return votes.map;
  // counted: not a robot's (limits.js). One person has one vote for a joke.
  const { rows } = await pool.query(`SELECT joke_id, COUNT(*)::int AS n, AVG(${VALUE})::float8 AS liked FROM user_ratings WHERE counted AND rating <> 'skip' GROUP BY 1`);
  votes = { at: Date.now(), map: new Map(rows.map(r => [r.joke_id, r])) };
  return votes.map;
}
async function inOrder(jokes) {
  if (!await isOn()) return jokes;
  const all = await getVotes(), mine = new Map(jokes.flatMap(j => all.has(j.id) ? [[j.id, all.get(j.id)]] : []));
  return reorder(jokes, mine);
}

// ── 2. What a visitor likes ───────────────────────────────────
// seen: [{ subject, value }], from 0 to 1. Answers how much more (up to 2) or less (down to .5) of each subject to tell.
function tasteOf(seen) {
  const taste = {};
  if (!seen.length) return taste;
  const usual = seen.reduce((s, x) => s + x.value, 0) / seen.length;
  for (const s of new Set(seen.map(x => x.subject))) {
    const of = seen.filter(x => x.subject === s);
    if (!s || of.length < MIN_MINE) continue;
    const more = of.reduce((t, x) => t + x.value - usual, 0) / (of.length + 2); // careful with few ratings
    const weight = Math.round(100 * Math.max(.5, Math.min(2, Math.exp(2.5 * more)))) / 100;
    if (Math.abs(weight - 1) >= .1) taste[s] = weight;
  }
  return taste;
}
// subjects: Map of joke → the id of its drawer
async function getTaste(sessionId, subjects) {
  if (!sessionId || !await isOn()) return {};
  const { rows } = await pool.query(`
    SELECT joke_id, ${VALUE}::float8 AS value FROM user_ratings WHERE session_id = $1 AND rating <> 'skip'
    UNION ALL SELECT DISTINCT joke_id, .3::float8 FROM events WHERE session_id = $1 AND kind = 'skip' AND place IN ('car', 'game', 'nonstop') AND joke_id IS NOT NULL`, [sessionId]);
  return tasteOf(rows.filter(r => subjects.has(r.joke_id)).map(r => ({ subject: subjects.get(r.joke_id), value: r.value })));
}

// ── 3. Suggestions ────────────────────────────────────────────
// One in five gets none. Always the same ones, because it follows from their number.
const inGroup = sessionId => { let h = 7; for (const c of sessionId) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 5 === 0 ? 'none' : 'tips'; };

// A draw from Beta(a, b), for whole numbers: the a-th smallest of a + b - 1 random numbers
function draw(a, b, random = Math.random) {
  const shrink = Math.max(1, (a + b) / 400);
  a = Math.max(1, Math.round(a / shrink)); b = Math.max(1, Math.round(b / shrink));
  return Array.from({ length: a + b - 1 }, random).sort((x, y) => x - y)[a - 1];
}
// mine: what this visitor did, { used: Set, shown: Map of tip → { n, days (since the last time), went } , no }
// all: how the tips do with everybody, Map of tip → { shown, took }
function chooseTip(mine, all, random = Math.random) {
  if (mine.no >= 3) return null; // they made themselves clear
  const open = TIPS.filter(t => {
    const s = mine.shown.get(t.id);
    return !mine.used.has(t.id) && !(s && (s.refused || s.n >= 3 || s.days < 7));
  });
  let best = null, most = -1;
  for (const t of open) {
    const a = all.get(t.id) || { shown: 0, took: 0 }, luck = draw(1 + a.took, 4 + a.shown - a.took, random);
    if (luck > most) { best = t; most = luck; }
  }
  return best;
}
// People who saw a tip, and how many of them did it within a day
const TAKEN = `
  SELECT s.item AS id, COUNT(DISTINCT s.session_id)::int AS shown, COUNT(DISTINCT u.session_id)::int AS took, COUNT(DISTINCT g.session_id)::int AS pressed
  FROM (SELECT session_id, item, MIN(at) AS at FROM events WHERE kind = 'tip_show' AND at > NOW() - INTERVAL '90 days' GROUP BY 1, 2) s
  LEFT JOIN (SELECT session_id, at, ${WHICH} AS feature FROM events WHERE ${USES} AND at > NOW() - INTERVAL '91 days') u
    ON u.session_id = s.session_id AND u.feature = s.item AND u.at BETWEEN s.at AND s.at + INTERVAL '1 day'
  LEFT JOIN events g ON g.session_id = s.session_id AND g.kind = 'tip_go' AND g.item = s.item
  GROUP BY 1`;
let taken = null;
async function getTaken() {
  if (!taken || Date.now() - taken.at > 6e5) taken = { at: Date.now(), map: new Map((await pool.query(TAKEN)).rows.map(r => [r.id, r])) };
  return taken.map;
}

// Everything about one visitor: { taste, tip: { id, text, button } or { id: 'none' } for the comparison, used }
// not: suggestions that make no sense now
async function getProfile(sessionId, subjects, not = []) {
  if (!sessionId || !await isOn()) return { taste: {}, tip: null, used: [] };
  const [taste, { rows: done }, { rows: tips }, all] = await Promise.all([
    getTaste(sessionId, subjects),
    pool.query(`SELECT DISTINCT ${WHICH} AS id FROM events WHERE session_id = $1 AND ${USES}`, [sessionId]),
    pool.query(`SELECT item AS id, COUNT(*) FILTER (WHERE kind = 'tip_show')::int AS n, BOOL_OR(kind = 'tip_no') AS refused, COUNT(*) FILTER (WHERE kind = 'tip_no')::int AS no,
        EXTRACT(EPOCH FROM NOW() - MAX(at))::float8 / 86400 AS days
      FROM events WHERE session_id = $1 AND kind IN ('tip_show', 'tip_no') AND at > NOW() - INTERVAL '60 days' GROUP BY 1`, [sessionId]),
    getTaken()
  ]);
  const used = done.map(r => r.id).filter(Boolean);
  const tip = chooseTip({ used: new Set([...used, ...not]), shown: new Map(tips.map(t => [t.id, t])), no: tips.reduce((n, t) => n + t.no, 0) }, all);
  return { taste, used, tip: !tip ? null : inGroup(sessionId) === 'none' ? { id: 'none' } : { id: tip.id, text: tip.tip[0], button: tip.tip[1] } };
}

// ── The report ────────────────────────────────────────────────
// Are two shares different, or is it luck? 'more', 'fewer', 'same', or 'early' with too few people
function compare(a, n, b, m) {
  if (n < ENOUGH || m < ENOUGH) return 'early';
  const p = (a + b) / (n + m), spread = Math.sqrt(p * (1 - p) * (1 / n + 1 / m));
  const z = spread ? (a / n - b / m) / spread : 0;
  return z > 1.96 ? 'more' : z < -1.96 ? 'fewer' : 'same';
}

async function getReport(subjects = new Map(), names = {}) {
  const PERIOD = 90;
  const PEOPLE = `
    visits AS MATERIALIZED (SELECT session_id, ${DAY} AS d FROM events WHERE ${ON_DAD} AND session_id IS NOT NULL AND at > NOW() - INTERVAL '${PERIOD} days' GROUP BY 1, 2),
    first AS (SELECT session_id, MIN(d) AS d FROM visits GROUP BY 1),
    heard AS (SELECT session_id, COUNT(DISTINCT joke_id)::int AS n FROM events WHERE kind = 'punchline' AND place IN ('dad', 'car', 'game', 'nonstop', 'subject') AND at > NOW() - INTERVAL '${PERIOD} days' GROUP BY 1)`;
  // from: when to start counting. Only people whose days to come back are over
  const back = from => `EXISTS (SELECT 1 FROM visits v WHERE v.session_id = p.session_id AND v.d > ${from} AND v.d <= ${from} + ${BACK})`;
  const ripe = from => `${from} + ${BACK} < ${TODAY}`;
  const [{ rows: [people] }, { rows: features }, { rows: tips }, { rows: groups }, { rows: subjectVotes }, launches, learning] = await Promise.all([
    pool.query(`WITH ${PEOPLE} SELECT COUNT(*)::int AS visitors, COUNT(*) FILTER (WHERE ${ripe('p.d')})::int AS ripe, COUNT(*) FILTER (WHERE ${ripe('p.d')} AND ${back('p.d')})::int AS back FROM first p`),
    // Each feature: who used it, and whether they came back after that. others: who heard a joke but never used it
    pool.query(`WITH ${PEOPLE},
      uses AS MATERIALIZED (SELECT session_id, ${WHICH} AS id, MIN(${DAY}) AS d, COUNT(*)::int AS n FROM events WHERE ${USES} AND at > NOW() - INTERVAL '${PERIOD} days' GROUP BY 1, 2),
      users AS (SELECT p.id, COUNT(*)::int AS people, SUM(p.n)::int AS times, COUNT(*) FILTER (WHERE ${ripe('p.d')})::int AS ripe,
          COUNT(*) FILTER (WHERE ${ripe('p.d')} AND ${back('p.d')})::int AS back, AVG(COALESCE(h.n, 0))::float8 AS jokes
        FROM uses p LEFT JOIN heard h USING (session_id) WHERE p.id IS NOT NULL GROUP BY 1),
      others AS (SELECT f.id, COUNT(*) FILTER (WHERE ${ripe('p.d')})::int AS ripe, COUNT(*) FILTER (WHERE ${ripe('p.d')} AND ${back('p.d')})::int AS back, AVG(h.n)::float8 AS jokes
        FROM UNNEST($1::text[]) f(id) CROSS JOIN first p JOIN heard h USING (session_id)
        WHERE NOT EXISTS (SELECT 1 FROM uses u WHERE u.session_id = p.session_id AND u.id = f.id) GROUP BY 1)
      SELECT id, COALESCE(u.people, 0) AS people, COALESCE(u.times, 0) AS times, COALESCE(u.ripe, 0) AS ripe, COALESCE(u.back, 0) AS back, u.jokes,
        COALESCE(o.ripe, 0) AS others_ripe, COALESCE(o.back, 0) AS others_back, o.jokes AS others_jokes
      FROM UNNEST($1::text[]) f(id) LEFT JOIN users u USING (id) LEFT JOIN others o USING (id)`, [FEATURES.map(f => f.id)]),
    pool.query(TAKEN),
    // The people who got to the moment of a suggestion, with and without one
    pool.query(`WITH ${PEOPLE}, p AS (SELECT session_id, CASE WHEN BOOL_OR(kind = 'tip_show') THEN 'tips' ELSE 'none' END AS id, MIN(${DAY}) AS d
        FROM events WHERE kind IN ('tip_show', 'tip_hold') AND at > NOW() - INTERVAL '${PERIOD} days' GROUP BY 1)
      SELECT id, COUNT(*)::int AS people, COUNT(*) FILTER (WHERE ${ripe('p.d')})::int AS ripe, COUNT(*) FILTER (WHERE ${ripe('p.d')} AND ${back('p.d')})::int AS back, AVG(COALESCE(h.n, 0))::float8 AS jokes
      FROM p LEFT JOIN heard h USING (session_id) GROUP BY 1`),
    pool.query(`SELECT joke_id, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE rating <> 'not')::int AS liked FROM user_ratings WHERE counted AND rating <> 'skip' AND joke_id = ANY($1) GROUP BY 1`, [[...subjects.keys()]]),
    Promise.all(LAUNCHES.map(async l => ({ ...l, ...await beforeAfter(l.day) }))),
    isOn()
  ]);
  const bySubject = {};
  for (const v of subjectVotes) { const s = bySubject[subjects.get(v.joke_id)] ||= { n: 0, liked: 0 }; s.n += v.n; s.liked += v.liked; }
  const tip = new Map(tips.map(t => [t.id, t])), group = id => groups.find(g => g.id === id) || { people: 0, ripe: 0, back: 0, jokes: null };
  const [withTips, without] = [group('tips'), group('none')];
  return {
    on: learning, enough: ENOUGH, back_days: BACK, min_voters: MIN_VOTERS, people,
    features: FEATURES.map(({ id, name }) => { const f = features.find(x => x.id === id); return { ...f, name, verdict: compare(f.back, f.ripe, f.others_back, f.others_ripe) }; }),
    tips: TIPS.map(({ id, name, tip: [text, button] }) => ({ id, name, text, button, ...{ shown: 0, pressed: 0, took: 0 }, ...tip.get(id) })),
    groups: { tips: withTips, none: without, verdict: compare(withTips.back, withTips.ripe, without.back, without.ripe) },
    subjects: Object.entries(bySubject).map(([id, s]) => ({ id, name: names[id] || id, ...s })).sort((a, b) => b.liked / b.n - a.liked / a.n),
    launches
  };
}

// The two weeks before a launch against the ones after it, or as many days as there are
async function beforeAfter(day, days = 14) {
  const { rows } = await pool.query(`
    WITH w AS (SELECT LEAST(${days}, ${TODAY} - $1::date + 1) AS days),
      v AS (SELECT session_id, ${DAY} AS d, BOOL_OR(${ON_DAD}) AS dad, COUNT(*) FILTER (WHERE kind = 'punchline')::int AS jokes,
          COUNT(*) FILTER (WHERE kind = 'rate' AND item <> 'skip' AND place = 'dad')::int AS rated, COUNT(*) FILTER (WHERE kind = 'rate' AND item IN ('funny', 'really') AND place = 'dad')::int AS liked
        FROM events WHERE session_id IS NOT NULL AND at > $1::date - INTERVAL '${days + 2} days' AND at < $1::date + INTERVAL '${days + 2} days' GROUP BY 1, 2)
    SELECT d >= $1::date AS after, COUNT(*)::int AS visits, COUNT(DISTINCT session_id)::int AS visitors, SUM(jokes)::int AS jokes, SUM(rated)::int AS rated, SUM(liked)::int AS liked
    FROM v, w WHERE dad AND d >= $1::date - w.days AND d < $1::date + w.days GROUP BY 1`, [day]);
  const side = after => rows.find(r => r.after === after) || { visits: 0, visitors: 0, jokes: 0, rated: 0, liked: 0 };
  return { before: side(false), after: side(true) };
}

// The jokes that votes moved most, each with its votes. before: the list as it was
async function getMoved(before, size = 6) {
  const all = await getVotes(), after = new Map((await inOrder(before)).map((j, i) => [j.id, i]));
  const moved = before.map((j, i) => ({ joke: j.id, name: String(j.story).replace(/\s+/g, ' ').slice(0, 90), by: i - after.get(j.id), ...all.get(j.id) })).filter(m => m.n >= MIN_VOTERS && m.by);
  const pick = (list, sign) => list.filter(m => m.by * sign > 0).sort((a, b) => sign * (b.by - a.by)).slice(0, size);
  return { up: pick(moved, 1), down: pick(moved, -1) };
}

module.exports = { FEATURES, LAUNCHES, MIN_VOTERS, reorder, tasteOf, chooseTip, draw, inGroup, compare, inOrder, getTaste, getProfile, getReport, getMoved, isOn, setOn };
