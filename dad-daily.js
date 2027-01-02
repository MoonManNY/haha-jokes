// The daily dad joke: one email every morning for whoever asked, the days in a row that somebody heard a dad joke,
// and a pat on the back for people who rate a lot of them.
//
// Numbers like "top 10%" are always true: they compare with everybody else, and stay away until there are
// enough people to compare with. Until then the page says something silly without a number.
const { pool, getMildJokes } = require('./db');
const { dailyEmail } = require('./dad-email');
const { sendEmail, isEmailConfigured } = require('./mailer');
const { report } = require('./error-reports');
const { HAHA, LAUGHDAD } = require('./brands');
const { picks } = require('./dad-list');

const TODAY = "(NOW() AT TIME ZONE 'America/New_York')::date";
const HOURS = [7, 12];    // sent from 7 AM in New York, and not after noon if something was wrong until then
const ENOUGH = 20;        // people to compare with before we say "top X%"
// Emails a day. Resend's free plan allows 100 in total, and login links and jokes to friends need their share.
// 0 switches the daily email off.
const LIMIT = () => Number(process.env.DAD_DAILY_LIMIT ?? 40);

async function initDaily() {
  // One joke for everybody each day, so that two people can groan about the same one
  await pool.query(`CREATE TABLE IF NOT EXISTS dad_daily_jokes (day DATE PRIMARY KEY, joke_id INTEGER NOT NULL)`);
  await pool.query('ALTER TABLE dad_daily_jokes ADD COLUMN IF NOT EXISTS second_id INTEGER');
  // The days on which somebody heard a dad joke, by their own calendar
  await pool.query(`CREATE TABLE IF NOT EXISTS dad_days (session_id TEXT NOT NULL, day DATE NOT NULL, PRIMARY KEY (session_id, day))`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_dad_days_day ON dad_days(day)`);
}

// ── Today's joke ──────────────────────────────────────────────
// isLive: whether a joke is still on the site. suitable: the ones that may go in an email, best first. A random one of the best 40 that nobody got yet;
// once all were sent, the one that was sent longest ago.
function freshOne(ids, rows) {
  const last = new Map(rows.flatMap(r => [[r.joke_id, r.day], [r.second_id, r.day]]));
  const fresh = ids.filter(i => !last.has(i)).slice(0, 40);
  return fresh.length ? fresh[Math.floor(Math.random() * fresh.length)] : ids.reduce((a, b) => last.get(a) <= last.get(b) ? a : b);
}
const sentJokes = async () => (await pool.query('SELECT day::text, joke_id, second_id FROM dad_daily_jokes ORDER BY day')).rows;
let kept = null;
async function todaysDaily(isLive, suitable) {
  const { rows: [{ day }] } = await pool.query(`SELECT ${TODAY}::text AS day`);
  if (kept?.day === day && isLive(kept.id)) return kept.id;
  const rows = await sentJokes();
  let id = rows.find(r => r.day === day)?.joke_id;
  if (!id || !isLive(id)) { // none yet, or the joke was removed in the meantime
    const ids = (await suitable()).map(j => j.id);
    if (!ids.length) return null;
    const next = freshOne(ids, rows);
    ({ rows: [{ joke_id: id }] } = await pool.query(`
      INSERT INTO dad_daily_jokes (day, joke_id) VALUES ($1, $2)
      ON CONFLICT (day) DO UPDATE SET joke_id = CASE WHEN dad_daily_jokes.joke_id IS NOT DISTINCT FROM $3 THEN EXCLUDED.joke_id ELSE dad_daily_jokes.joke_id END
      RETURNING joke_id`, [day, next, id ?? null]));
  }
  kept = { day, id };
  return id;
}
// The other joke in the email, whose punchline is only on the site. Also the same for everybody. Null if there is none.
async function secondDaily(isLive, suitable) {
  const { rows: [{ day }] } = await pool.query(`SELECT ${TODAY}::text AS day`);
  const rows = await sentJokes(), now = rows.find(r => r.day === day);
  if (!now) return null;
  if (now.second_id && now.second_id !== now.joke_id && isLive(now.second_id)) return now.second_id;
  const ids = (await suitable()).map(j => j.id).filter(id => id !== now.joke_id);
  if (!ids.length) return null;
  const id = freshOne(ids, rows);
  await pool.query('UPDATE dad_daily_jokes SET second_id = $2 WHERE day = $1', [day, id]);
  return id;
}

// ── Days in a row ─────────────────────────────────────────────
// day: today on the visitor's own calendar, which can be a day off from ours
const isDay = day => /^\d{4}-\d{2}-\d{2}$/.test(day) && Math.abs(Date.parse(day) - Date.now()) < 2 * 864e5;
const noteDay = (sessionId, day) => pool.query('INSERT INTO dad_days (session_id, day) VALUES ($1, $2) ON CONFLICT DO NOTHING', [sessionId, day]);

// days: 'YYYY-MM-DD', any order. The row still counts the day after, because today isn't over yet.
function countDays(days, today) {
  const at = new Set(days.map(d => Date.parse(d) / 864e5)), now = Date.parse(today) / 864e5;
  let last = at.has(now) ? now : now - 1, row = 0;
  while (at.has(last - row)) row++;
  return { row, today: at.has(now), week: [6, 5, 4, 3, 2, 1, 0].map(ago => at.has(now - ago)) };
}

// What share of everybody got at least this far, in whole percents. Null if that says nothing.
function topShare(mine, everybody) {
  if (everybody.length < ENOUGH) return null;
  const share = Math.ceil(100 * everybody.filter(n => n >= mine).length / everybody.length);
  return share <= 50 ? Math.max(1, share) : null;
}

// Everybody's numbers, read at most every ten minutes
const remember = read => { let last = null; return async () => {
  if (!last || Date.now() - last.at > 600e3) last = { at: Date.now(), list: await read() };
  return last.list;
}; };
const everybodysRows = remember(async () => (await pool.query(`
  WITH d AS (SELECT session_id, day, day - (ROW_NUMBER() OVER (PARTITION BY session_id ORDER BY day))::int AS run FROM dad_days),
       r AS (SELECT session_id, COUNT(*)::int AS n, MAX(day) AS last FROM d GROUP BY session_id, run)
  SELECT COALESCE(MAX(n) FILTER (WHERE last >= ${TODAY} - 1), 0) AS n FROM r GROUP BY session_id HAVING MAX(last) > ${TODAY} - 30
`)).rows.map(r => r.n));
const DAD_RATINGS = `FROM user_ratings r JOIN jokes j ON j.id = r.joke_id WHERE r.rating <> 'skip' AND (j.category = 'Dad Jokes' OR j.external_id = ANY($1))`;
const everybodysRatings = remember(async () => (await pool.query(`SELECT COUNT(*)::int AS n ${DAD_RATINGS} AND r.counted GROUP BY r.session_id`, [picks])).rows.map(r => r.n));

async function getDays(sessionId, today) {
  const { rows } = await pool.query('SELECT day::text FROM dad_days WHERE session_id = $1 ORDER BY day DESC LIMIT 4000', [sessionId]);
  const days = countDays(rows.map(r => r.day), today);
  return { ...days, top: days.row >= 3 ? topShare(days.row, await everybodysRows()) : null };
}

// How many dad jokes somebody rated, and how that compares
async function getRater(sessionId) {
  const { rows: [{ n }] } = await pool.query(`SELECT COUNT(*)::int AS n ${DAD_RATINGS} AND r.session_id = $2`, [picks, sessionId]);
  return { count: n, top: topShare(n, await everybodysRatings()) };
}

// Logging in brings the days of this browser along, unless they are another account's
async function moveDays(from, to) {
  if (!from || !to || from === to) return;
  const { rowCount: other } = await pool.query('SELECT 1 FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL', [from]);
  if (other) return;
  await pool.query('INSERT INTO dad_days (session_id, day) SELECT $2, day FROM dad_days WHERE session_id = $1 ON CONFLICT DO NOTHING', [from, to]);
  await forgetDays(from);
}
const forgetDays = sessionId => pool.query('DELETE FROM dad_days WHERE session_id = $1', [sessionId]);

// ── The email ─────────────────────────────────────────────────
async function isFull() {
  const { rows: [{ n }] } = await pool.query('SELECT COUNT(*)::int AS n FROM dad_daily');
  if (n < LIMIT()) return false;
  report({ name: 'DadDailyFull', message: `The daily dad joke is full: ${n} people, and the limit is ${LIMIT()}` }, { where: 'daily dad joke', tags: { side: 'server' } });
  return true;
}
const getDaily = async sessionId => (await pool.query(
  'SELECT 1 FROM dad_daily d JOIN email_subscribers s ON s.id = d.subscriber_id WHERE s.session_id = $1 AND s.logged_in_at IS NOT NULL', [sessionId])).rowCount > 0;
const stopDaily = token => pool.query('DELETE FROM dad_daily WHERE token = $1', [token]);
// Whose email it was. Mail apps open links in a browser of their own, where nobody is logged in.
const dailyReader = async token => (await pool.query(
  'SELECT s.session_id FROM dad_daily d JOIN email_subscribers s ON s.id = d.subscriber_id WHERE d.token = $1', [token])).rows[0]?.session_id || null;

let running = false;
// jokes(): { joke, second }, today's joke and the one that is finished on the site. site: where HaHa.com lives
async function sendDaily(jokes, site) {
  if (running || !isEmailConfigured() || !LIMIT()) return null;
  running = true;
  try {
    const { rows: [{ day, hour }] } = await pool.query(`SELECT ${TODAY}::text AS day, EXTRACT(HOUR FROM NOW() AT TIME ZONE 'America/New_York')::int AS hour`);
    if (hour < HOURS[0] || hour >= HOURS[1]) return null;
    const { rows: people } = await pool.query(`
      SELECT d.subscriber_id AS id, d.token, d.brand, d.last_day::text, s.email, s.session_id FROM dad_daily d JOIN email_subscribers s ON s.id = d.subscriber_id
      WHERE d.last_day < $1 ORDER BY d.since LIMIT $2`, [day, LIMIT()]);
    if (!people.length) return null;
    const { joke, second } = await jokes();
    if (!joke) throw new Error('There is no joke for the daily email');
    const failed = [];
    let sent = 0;
    for (const p of people) {
      const { rowCount } = await pool.query('UPDATE dad_daily SET last_day = $2 WHERE subscriber_id = $1 AND last_day < $2', [p.id, day]);
      if (!rowCount) continue; // stopped or sent meanwhile
      try {
        const brand = p.brand === LAUGHDAD.id ? LAUGHDAD : HAHA;
        await sendEmail({ ...(brand.from && { from: brand.from }), to: [p.email],
          ...dailyEmail({ joke, second, base: brand.site || site, token: p.token, brand, day, days: await getDays(p.session_id, day) }) });
        sent++;
      } catch (e) {
        failed.push(e.message);
        // Refused for now: the next round tries again. After a timeout it may have gone out, so leave it.
        if (e.status === 429 || e.status >= 500) await pool.query('UPDATE dad_daily SET last_day = $2 WHERE subscriber_id = $1', [p.id, p.last_day]);
        if (/quota_exceeded/.test(e.code)) break;
      }
      await new Promise(r => setTimeout(r, 150)); // Resend allows 10 requests a second
    }
    if (failed.length) report({ name: 'DadDailyError', message: `${failed.length} of ${people.length} daily dad jokes failed: ${failed[0]}` }, { where: 'daily dad joke', tags: { side: 'server' } });
    return { sent, failed: failed.length };
  } finally { running = false; }
}

function startDaily(jokes, site, everyMs = 5 * 60 * 1000) {
  const check = () => sendDaily(jokes, site).then(r => r && console.log(`[Daily dad joke] Sent ${r.sent}, failed ${r.failed}`))
    .catch(e => { console.error('[Daily dad joke]', e.message); report(e, { where: 'daily dad joke', tags: { side: 'server' } }); });
  setTimeout(check, 30 * 1000);
  setInterval(check, everyMs);
}

// Jokes that may go in an email (John's rule, mild.js)
const mayBeEmailed = async () => new Set((await getMildJokes(320)).map(j => j.id));

module.exports = { initDaily, todaysDaily, secondDaily, isDay, noteDay, countDays, topShare, getDays, getRater, moveDays, forgetDays,
  isFull, getDaily, stopDaily, dailyReader, sendDaily, startDaily, mayBeEmailed, HOURS };
