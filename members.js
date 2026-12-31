// The members' club: the invitation to log in, and the members' room (/members) with a daily joke,
// a vote on the next joke to film, and new videos before everybody else sees them.
//
// The invitation is a fair test. At the moment somebody would get it, half of the visitors do and the
// other half just goes on reading. Both halves are written down, so the admin page can compare them.
const crypto = require('crypto');
const { pool, getJokeLike, getNextJoke } = require('./db');
const { early, newest, isFilmed } = require('./joke-video');
const { withSafeTitle } = require('./titles');
const { asShown } = require('./whole');

const ENOUGH = 1100;     // people in each half before a difference in coming back is more than luck
const WARN_AT = 200;     // enough to notice that the invitation chases people away
const CHOICES = 3;       // jokes in a vote
const TO_FILM = 2;       // no new vote while this many winners are still waiting for their video
const NY = "AT TIME ZONE 'America/New_York'";
const TODAY = `(NOW() ${NY})::date`;
const LIVE = 'j.is_archived = 0 AND j.is_held = 0 AND j.is_low = 0 AND j.is_nsfw = 0';

async function initMembers() {
  // shown: whether they got the invitation. in_test: half and half was on, so it counts in the comparison
  await pool.query(`
    CREATE TABLE IF NOT EXISTS club_invites (
      session_id TEXT PRIMARY KEY,
      at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      joke_id    INTEGER,
      shown      BOOLEAN NOT NULL,
      in_test    BOOLEAN NOT NULL,
      answer     TEXT
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS club_daily (
      session_id TEXT NOT NULL,
      day        DATE NOT NULL,
      joke_id    INTEGER NOT NULL REFERENCES jokes(id) ON DELETE CASCADE,
      because    INTEGER,
      PRIMARY KEY (session_id, day)
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS film_rounds (
      id      SERIAL PRIMARY KEY,
      jokes   INTEGER[] NOT NULL,
      ends_at TIMESTAMPTZ NOT NULL,
      closed  BOOLEAN NOT NULL DEFAULT FALSE,
      winner  INTEGER,
      dropped BOOLEAN NOT NULL DEFAULT FALSE
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS film_votes (
      round_id   INTEGER NOT NULL REFERENCES film_rounds(id) ON DELETE CASCADE,
      session_id TEXT NOT NULL,
      joke_id    INTEGER NOT NULL,
      PRIMARY KEY (round_id, session_id)
    )
  `);
  const { rows: [r] } = await pool.query("SELECT value FROM app_settings WHERE key = 'club_invite'");
  if (MODES.includes(r?.value)) mode = r.value;
}

// ── The invitation ────────────────────────────────────────────
const MODES = ['off', 'test', 'all'];
let mode = 'test'; // unless the admin page says otherwise

async function setMode(to) {
  if (!MODES.includes(to)) return false;
  await pool.query(`
    INSERT INTO app_settings (key, value) VALUES ('club_invite', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [to]);
  mode = to;
  return true;
}

// Always the same half for the same browser, without having to ask the database
const firstHalf = sessionId => (crypto.createHash('sha256').update('club-invite:' + sessionId).digest()[0] & 1) === 1;

// What the page should do when the moment comes: 'show' the invitation, only 'count' it, or null for nothing
async function inviteFor(sessionId) {
  if (mode === 'off') return null;
  const { rowCount } = await pool.query(`
    SELECT 1 FROM club_invites WHERE session_id = $1
    UNION ALL SELECT 1 FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL LIMIT 1
  `, [sessionId]);
  return rowCount ? null : mode === 'all' || firstHalf(sessionId) ? 'show' : 'count';
}

async function noteInvite(sessionId, jokeId) {
  const plan = await inviteFor(sessionId);
  if (!plan) return;
  await pool.query(`
    INSERT INTO club_invites (session_id, joke_id, shown, in_test) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING
  `, [sessionId, jokeId, plan === 'show', mode === 'test']);
}

// 'later' is Not now, 'email' is somebody who asked for the link
const ANSWERS = ['later', 'email'];
const noteAnswer = (sessionId, answer) => pool.query(`
  UPDATE club_invites SET answer = $2 WHERE session_id = $1 AND shown AND answer IS DISTINCT FROM 'email'
`, [sessionId, answer]);

// Logging in gives the browser the account's session id (see looks.moveVisitor)
async function moveMember(from, to) {
  if (!from || !to || from === to) return;
  const { rowCount: other } = await pool.query('SELECT 1 FROM email_subscribers WHERE session_id = $1 AND logged_in_at IS NOT NULL', [from]);
  if (other) return;
  await pool.query('UPDATE club_invites SET session_id = $2 WHERE session_id = $1 AND NOT EXISTS (SELECT 1 FROM club_invites WHERE session_id = $2)', [from, to]);
  await pool.query('DELETE FROM club_invites WHERE session_id = $1', [from]);
}

const forgetInvite = sessionId => pool.query('DELETE FROM club_invites WHERE session_id = $1', [sessionId]);

async function getInviteReport() {
  const { rows } = await pool.query(`
    WITH p AS (
      SELECT i.*, (i.at ${NY})::date AS day,
        EXISTS (SELECT 1 FROM email_subscribers e WHERE e.session_id = i.session_id AND e.logged_in_at >= i.at) AS joined
      FROM club_invites i WHERE i.in_test
    ), s AS (
      SELECT p.*, ${TODAY} - day > 7 AS week_over,
        EXISTS (SELECT 1 FROM visits v WHERE v.session_id = p.session_id AND v.day > p.day AND v.day <= p.day + 7) AS back,
        (SELECT COUNT(*) FROM user_ratings r WHERE r.session_id = p.session_id AND r.rating <> 'skip' AND r.joke_id IS DISTINCT FROM p.joke_id
          AND r.rated_at > p.at AND (r.rated_at::timestamptz ${NY})::date = p.day) AS more,
        p.at < NOW() - INTERVAL '1 hour' AS settled,
        NOT p.joined AND p.answer IS DISTINCT FROM 'email' AND NOT EXISTS (SELECT 1 FROM user_ratings r WHERE r.session_id = p.session_id
          AND r.joke_id IS DISTINCT FROM p.joke_id AND r.rated_at > p.at) AS gone
      FROM p
    )
    SELECT shown, COUNT(*)::int AS people, COUNT(*) FILTER (WHERE joined)::int AS joined,
           COUNT(*) FILTER (WHERE answer = 'later')::int AS later,
           COUNT(*) FILTER (WHERE settled)::int AS settled, COUNT(*) FILTER (WHERE settled AND gone)::int AS gone,
           ROUND(AVG(more), 1)::float AS more,
           COUNT(*) FILTER (WHERE week_over)::int AS week_over, COUNT(*) FILTER (WHERE week_over AND back)::int AS back
    FROM s GROUP BY shown
  `);
  const half = shown => rows.find(r => r.shown === shown) || { shown, people: 0, joined: 0, later: 0, settled: 0, gone: 0, more: null, week_over: 0, back: 0 };
  const seen = half(true), not = half(false);
  return { mode, seen, not, enough: ENOUGH, ...verdict(seen, not) };
}

// In plain words, and only as sure as the numbers are
function verdict(seen, not) {
  const rate = (n, of) => of ? n / of : 0;
  if (Math.min(seen.settled, not.settled) >= WARN_AT && rate(seen.gone, seen.settled) >= 2 * rate(not.gone, not.settled) && seen.gone >= 20) {
    return { state: 'hurts', words: 'Twice as many people leave at the invitation as at an ordinary joke. Better switch it off.' };
  }
  if (Math.min(seen.week_over, not.week_over) < ENOUGH) {
    return { state: 'early', words: `Too early to say: wait until each half has ${ENOUGH.toLocaleString('en-US')} people whose week is over.` };
  }
  // The usual test for two shares: a difference of two standard errors is hardly ever luck
  const a = rate(seen.back, seen.week_over), b = rate(not.back, not.week_over);
  const all = (seen.back + not.back) / (seen.week_over + not.week_over);
  const error = Math.sqrt(all * (1 - all) * (1 / seen.week_over + 1 / not.week_over));
  if (Math.abs(a - b) < 1.96 * error || a === b) return { state: 'same', words: 'No real difference in how many people come back. The invitation does no harm.' };
  return a > b ? { state: 'helps', words: 'It helps: more people come back after seeing the invitation.' }
    : { state: 'hurts', words: 'It hurts: fewer people come back after seeing the invitation. Better switch it off.' };
}

// ── The joke of the day for one member ────────────────────────
const getJoke = async id => (await pool.query(`SELECT * FROM jokes j WHERE id = $1 AND ${LIVE}`, [id])).rows[0] || null;

async function pickDaily(sessionId) {
  // Something like a joke they laughed at lately, another one each day
  const { rows: liked } = await pool.query(`
    SELECT id FROM (
      SELECT j.id, r.rating FROM user_ratings r JOIN jokes j ON j.id = r.joke_id
      WHERE r.session_id = $1 AND r.rating IN ('funny', 'really') AND ${LIVE} ORDER BY r.rated_at DESC LIMIT 30
    ) l ORDER BY rating = 'really' DESC, RANDOM() LIMIT 3
  `, [sessionId]);
  for (const { id } of liked) {
    const joke = await getJokeLike(id, sessionId);
    if (joke) return { id: joke.id, because: id };
  }
  const joke = await getNextJoke(sessionId, null);
  return joke && { id: joke.id, because: null };
}

async function getDaily(sessionId) {
  for (let tries = 0; tries < 2; tries++) {
    const { rows: [today] } = await pool.query(`SELECT * FROM club_daily WHERE session_id = $1 AND day = ${TODAY}`, [sessionId]);
    if (today) {
      const joke = await getJoke(today.joke_id);
      if (joke) {
        const { rows: [r] } = await pool.query('SELECT rating FROM user_ratings WHERE session_id = $1 AND joke_id = $2', [sessionId, joke.id]);
        const because = today.because && await getJoke(today.because);
        return { joke, because: because ? withSafeTitle(asShown(because)).title || null : null, rating: r?.rating || null };
      }
      // It was taken off the site during the day
      await pool.query(`DELETE FROM club_daily WHERE session_id = $1 AND day = ${TODAY}`, [sessionId]);
    }
    const pick = await pickDaily(sessionId);
    if (!pick) return null;
    await pool.query(`
      INSERT INTO club_daily (session_id, day, joke_id, because) VALUES ($1, ${TODAY}, $2, $3) ON CONFLICT DO NOTHING
    `, [sessionId, pick.id, pick.because]);
  }
  return null;
}

// ── The vote on the next joke to film ─────────────────────────
// Half a minute at most when spoken, and long enough that the hint doesn't tell the whole story
const SHORT_ENOUGH = 'LENGTH(j.story) >= 130 AND LENGTH(j.story) + LENGTH(j.punchline) <= 420';

async function candidates(n, not = [], db = pool) {
  const { rows } = await db.query(`
    SELECT j.* FROM jokes j
    WHERE ${LIVE} AND j.quality >= 8 AND j.punchline <> '' AND NOT COALESCE(j.no_punch, FALSE) AND ${SHORT_ENOUGH}
      AND j.id <> ALL($1::int[]) AND NOT EXISTS (SELECT 1 FROM film_rounds f WHERE j.id = ANY(f.jokes))
    ORDER BY RANDOM() LIMIT 60
  `, [not]);
  return rows.filter(j => !isFilmed(j) && asShown(j).punchline).slice(0, n).map(j => j.id);
}

// Winners without a video yet, the oldest first
async function getToFilm(db = pool) {
  const { rows } = await db.query(`
    SELECT f.id AS round, j.* FROM film_rounds f JOIN jokes j ON j.id = f.winner WHERE NOT f.dropped AND ${LIVE} ORDER BY f.id
  `);
  return rows.filter(j => !isFilmed(j));
}

// The vote that is open now, or null. A vote ends on Friday at noon in New York. Whoever comes by first
// after that closes it and opens the next one, so nothing has to run on a timer.
async function currentRound() {
  const open = async db => (await db.query('SELECT * FROM film_rounds WHERE NOT closed ORDER BY id DESC LIMIT 1')).rows[0];
  const now = await open(pool);
  if (now && now.ends_at > new Date()) return now;
  if (!now && (await getToFilm()).length >= TO_FILM) return null;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('film_rounds'))");
    let round = await open(client);
    if (round && round.ends_at <= new Date()) {
      // Most votes wins. When it's a tie, the one that stood first.
      await client.query(`
        UPDATE film_rounds f SET closed = TRUE, winner = (
          SELECT v.joke_id FROM film_votes v WHERE v.round_id = f.id AND v.joke_id = ANY(f.jokes)
          GROUP BY v.joke_id ORDER BY COUNT(*) DESC, array_position(f.jokes, v.joke_id) LIMIT 1
        ) WHERE id = $1
      `, [round.id]);
      round = null;
    }
    if (!round && (await getToFilm(client)).length < TO_FILM) {
      const jokes = await candidates(CHOICES, [], client);
      if (jokes.length === CHOICES) {
        ({ rows: [round] } = await client.query(`
          INSERT INTO film_rounds (jokes, ends_at)
          SELECT $1, (CASE WHEN friday < (NOW() ${NY}) + INTERVAL '2 days' THEN friday + INTERVAL '7 days' ELSE friday END) ${NY}
          FROM (SELECT date_trunc('week', NOW() ${NY}) + INTERVAL '4 days 12 hours' AS friday) f
          RETURNING *
        `, [jokes]));
      }
    }
    await client.query('COMMIT');
    return round || null;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// The start of the story. The whole joke opens with a press, so that the punchline stays a surprise until then.
function hint(story) {
  const text = String(story).replace(/\s+/g, ' ').trim();
  if (text.length <= 90) return text;
  return text.slice(0, 90).replace(/\s+\S*$/, '').replace(/[,;:.\s-]+$/, '') + '…';
}

async function roundJokes(round) {
  const { rows } = await pool.query(`SELECT * FROM jokes j WHERE id = ANY($1::int[]) AND ${LIVE} ORDER BY array_position($1::int[], id)`, [round.jokes]);
  return rows.map(j => { const s = withSafeTitle(asShown(j)); return { id: j.id, title: s.title || s.category, hint: hint(s.story), story: s.story, punchline: s.punchline }; });
}

const titleOf = joke => { const s = withSafeTitle(asShown(joke)); return s.title || s.category; };

async function getVote(sessionId) {
  const round = await currentRound(), toFilm = (await getToFilm()).map(titleOf);
  if (!round) return { jokes: null, toFilm };
  const { rows: [mine] } = await pool.query('SELECT joke_id FROM film_votes WHERE round_id = $1 AND session_id = $2', [round.id, sessionId]);
  const jokes = await roundJokes(round);
  return { round: round.id, jokes: jokes.length > 1 ? jokes : null, mine: mine && jokes.some(j => j.id === mine.joke_id) ? mine.joke_id : null, ends: round.ends_at, toFilm };
}

// False when that vote is over or the joke isn't in it
async function vote(sessionId, roundId, jokeId) {
  const { rowCount } = await pool.query(`
    INSERT INTO film_votes (round_id, session_id, joke_id)
    SELECT id, $2, $3 FROM film_rounds WHERE id = $1 AND NOT closed AND ends_at > NOW() AND $3 = ANY(jokes)
    ON CONFLICT (round_id, session_id) DO UPDATE SET joke_id = EXCLUDED.joke_id
  `, [roundId, sessionId, jokeId]);
  return rowCount > 0;
}

// ── For the admin page ────────────────────────────────────────
async function getClubReport() {
  const [invite, round, toFilm] = [await getInviteReport(), await currentRound(), await getToFilm()];
  let voting = null;
  if (round) {
    const { rows } = await pool.query('SELECT joke_id, COUNT(*)::int AS n FROM film_votes WHERE round_id = $1 GROUP BY 1', [round.id]);
    voting = { ends: round.ends_at, jokes: (await roundJokes(round)).map(j => ({ ...j, votes: rows.find(r => r.joke_id === j.id)?.n || 0 })) };
  }
  return { invite, voting, toFilm: toFilm.map(j => ({ round: j.round, id: j.id, title: titleOf(j) })) };
}

// Puts another joke in the vote in place of this one. Whoever voted for it can vote again.
async function swapCandidate(jokeId) {
  const round = await currentRound();
  if (!round?.jokes.includes(jokeId)) return false;
  const [other] = await candidates(1, round.jokes);
  if (!other) return false;
  await pool.query('UPDATE film_rounds SET jokes = array_replace(jokes, $2, $3) WHERE id = $1', [round.id, jokeId, other]);
  await pool.query('DELETE FROM film_votes WHERE round_id = $1 AND joke_id = $2', [round.id, jokeId]);
  return true;
}

const dropWinner = async roundId => (await pool.query('UPDATE film_rounds SET dropped = TRUE WHERE id = $1 AND winner IS NOT NULL', [roundId])).rowCount > 0;

// ── The video at the top of the shelf ─────────────────────────
// One that only members can see, or else the newest one that everybody has
async function getFilm() {
  const video = early() || newest();
  if (!video) return null;
  const { rows: [joke] } = await pool.query(`SELECT * FROM jokes j WHERE external_id = $1 AND ${LIVE}`, [video.id]);
  return joke ? { joke: joke.id, title: titleOf(joke), url: video.url, poster: video.poster, seconds: video.seconds, until: video.until } : null;
}

module.exports = {
  initMembers, inviteFor, noteInvite, ANSWERS, noteAnswer, moveMember, forgetInvite, setMode, verdict, firstHalf, hint,
  getDaily, getVote, vote, getFilm, getClubReport, swapCandidate, dropWinner
};
