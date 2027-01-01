// Who reads the recordings and acts in the videos, and which of them may be used for new ones.
//
// characters.json lists everybody made for videos, also the ones no video uses yet. A voice or character
// that John switches off keeps everything it has; only new recordings and videos leave it out. Whoever
// makes those reads GET /api/performers/off first.
const { pool } = require('./db');
const { clips } = require('./joke-audio');
const videos = require('./joke-video.json');
const characters = require('./characters.json');
const dates = require('./media-dates.json'); // when the files came to the site; newer ones get the date they are first seen

const added = new Map(Object.entries(dates).flatMap(([at, files]) => files.map(f => [f, at])));
const voices = [...new Set([...clips.map(c => c.voice), ...characters.map(c => c.voice).filter(Boolean)])];
const KINDS = { voice: voices, character: characters.map(c => c.name) };

async function initPerformers() {
  // Every recording and video that was ever on the site, also after it is taken off
  await pool.query(`
    CREATE TABLE IF NOT EXISTS media_items (
      file        TEXT PRIMARY KEY,
      kind        TEXT NOT NULL,
      external_id TEXT NOT NULL,
      performer   TEXT,
      seconds     DOUBLE PRECISION,
      words       TEXT,
      added_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      removed_at  TIMESTAMPTZ
    )
  `);
  // One line for each time a switch is pressed. The last one counts.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS performer_switches (
      id    BIGSERIAL PRIMARY KEY,
      kind  TEXT NOT NULL,
      name  TEXT NOT NULL,
      is_on BOOLEAN NOT NULL,
      at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  // One line for each time John ticks or unticks "make a recording" or "make a video" on a joke. The last one counts.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS media_wishes (
      id      BIGSERIAL PRIMARY KEY,
      joke_id INTEGER NOT NULL,
      kind    TEXT NOT NULL,
      style   TEXT,
      wanted  BOOLEAN NOT NULL,
      at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS media_wishes_joke ON media_wishes (joke_id, kind, id DESC)');
  const items = [
    ...clips.map(c => ['recording', c.file, c.id, c.voice, c.seconds, `${c.setup} ${c.last}`]),
    ...videos.map(v => ['video', v.file, v.id, v.character || null, v.seconds, v.words || null])
  ];
  const col = i => items.map(x => x[i]);
  await pool.query(`
    INSERT INTO media_items (kind, file, external_id, performer, seconds, words, added_at)
    SELECT k, f, e, p, s, w, COALESCE(a, NOW()) FROM UNNEST($1::text[], $2::text[], $3::text[], $4::text[], $5::float8[], $6::text[], $7::timestamptz[]) t(k, f, e, p, s, w, a)
    ON CONFLICT (file) DO UPDATE SET kind = EXCLUDED.kind, external_id = EXCLUDED.external_id, performer = EXCLUDED.performer,
      seconds = EXCLUDED.seconds, words = EXCLUDED.words, removed_at = NULL
  `, [...[0, 1, 2, 3, 4, 5].map(col), items.map(x => added.get(x[1]) || null)]);
  await pool.query('UPDATE media_items SET removed_at = NOW() WHERE removed_at IS NULL AND file <> ALL($1)', [col(1)]);
}

async function switchedOff() {
  const { rows } = await pool.query(`
    SELECT kind, name, at FROM (SELECT DISTINCT ON (kind, name) * FROM performer_switches ORDER BY kind, name, id DESC) s WHERE NOT is_on ORDER BY name`);
  return {
    voices: rows.filter(r => r.kind === 'voice').map(r => r.name),
    characters: rows.filter(r => r.kind === 'character').map(r => r.name)
  };
}

async function switchPerformer(kind, name, on) {
  if (!KINDS[kind]?.includes(name)) return { error: 'Unknown voice or character' };
  await pool.query('INSERT INTO performer_switches (kind, name, is_on) VALUES ($1, $2, $3)', [kind, name, on]);
  return switchedOff();
}

// What John asked for, newest first. Made = a newer recording or video of that joke came to the site since.
async function wishes(jokeId = null) {
  const { rows } = await pool.query(`
    SELECT w.joke_id AS joke, j.external_id, w.kind, w.style, w.at AS asked, COALESCE(j.safe_title, j.title) AS title,
      j.is_archived = 0 AND j.is_held = 0 AND j.is_low = 0 AS on_site,
      (SELECT MIN(added_at) FROM media_items m WHERE m.external_id = j.external_id AND m.kind = w.kind AND m.added_at > w.at) AS made,
      EXISTS (SELECT 1 FROM media_items m WHERE m.external_id = j.external_id AND m.kind = 'recording' AND m.removed_at IS NULL) AS has_recording
    FROM (SELECT DISTINCT ON (joke_id, kind) * FROM media_wishes WHERE $1::int IS NULL OR joke_id = $1 ORDER BY joke_id, kind, id DESC) w
    JOIN jokes j ON j.id = w.joke_id WHERE w.wanted ORDER BY w.at DESC`, [jokeId]);
  return rows;
}

const STYLES = { recording: [null], video: ['simple', 'filmed'] };
async function wish(jokeId, kind, style, wanted) {
  if (!Object.hasOwn(STYLES, kind) || (wanted && !STYLES[kind].includes(style))) return { error: 'Unknown kind of recording or video' };
  const { rowCount } = await pool.query(`
    INSERT INTO media_wishes (joke_id, kind, style, wanted) SELECT id, $2, $3, $4 FROM jokes WHERE id = $1`, [jokeId, kind, wanted ? style : null, wanted]);
  return rowCount ? { wishes: await wishes(jokeId) } : { error: 'This joke is not there any more' };
}

module.exports = { wishes, wish, initPerformers, switchedOff, switchPerformer, voices, characters, videos };
