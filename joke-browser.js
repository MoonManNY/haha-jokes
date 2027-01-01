// The Jokes section of the admin page: one short line for every joke, so that the page can filter, sort, group and
// count all of them by itself, and the buttons that change many jokes at once.
const { promisify } = require('util');
const gzip = promisify(require('zlib').gzip);
const { pool, inTransaction } = require('./db');
const { categoryName } = require('./categories');
const pics = require('./joke-pics.json');

const MOST = 1000; // jokes in one go
const OPEN_WISH = (kind, joke = 'j') => `(SELECT w.wanted AND NOT EXISTS (SELECT 1 FROM media_items m WHERE m.external_id = ${joke}.external_id AND m.kind = w.kind AND m.added_at > w.at)
  FROM media_wishes w WHERE w.joke_id = ${joke}.id AND w.kind = '${kind}' ORDER BY w.id DESC LIMIT 1)`;

async function initJokeBrowser() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_lists (
      id      SERIAL PRIMARY KEY,
      name    TEXT NOT NULL,
      filters TEXT NOT NULL,
      at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  // What the jokes were before a button changed many of them, for undo
  await pool.query(`
    CREATE TABLE IF NOT EXISTS joke_bulk (
      id     SERIAL PRIMARY KEY,
      what   TEXT NOT NULL,
      before JSONB NOT NULL,
      at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      undone TIMESTAMPTZ
    )
  `);
}

// Where a joke is. The first one that fits counts.
const WHERE = `CASE WHEN j.is_pending = 1 THEN 'pending' WHEN j.is_waiting = 1 THEN 'waiting' WHEN j.is_archived = 1 THEN CASE WHEN j.source = 'api.chucknorris.io' THEN 'chuck' ELSE 'off' END
  WHEN j.is_held = 1 THEN 'held' WHEN j.is_low = 1 THEN 'low' ELSE 'site' END`;

// Every joke as a row of values, in the order of COLUMNS: names on each of them would double the size
const COLUMNS = ['id', 'title', 'category', 'source', 'quality', 'words', 'humor', 'where', 'adult', 'kids', 'voice', 'video', 'pic', 'really', 'funny', 'not', 'seen', 'reports', 'mine', 'whole', 'asked', 'admin'];
async function getIndex() {
  const { rows } = await pool.query(`
    SELECT j.id, COALESCE(NULLIF(j.title, ''), LEFT(j.story, 60)) AS title, j.category, j.source, ROUND(j.quality::numeric, 2)::float8 AS quality,
      ARRAY_LENGTH(REGEXP_SPLIT_TO_ARRAY(TRIM(j.story || ' ' || COALESCE(j.punchline, '')), '\\s+'), 1) AS words, s.data->'humor' AS humor, ${WHERE} AS "where",
      j.is_nsfw AS adult, (n.age_scores[1] IS NOT NULL AND j.is_nsfw = 0)::int AS kids, r.performer AS voice, v.performer AS video, j.external_id,
      j.really_count AS really, j.funny_count AS funny, j.not_count AS not, COALESCE(e.n, 0) AS seen, COALESCE(p.n, 0) AS reports, (j.removed_at IS NOT NULL)::int AS mine, COALESCE(j.no_punch, FALSE)::int AS whole,
      (j.id IN (SELECT joke_id FROM media_wishes) AND COALESCE(${OPEN_WISH('recording')}, FALSE))::int + 2 * (j.id IN (SELECT joke_id FROM media_wishes) AND COALESCE(${OPEN_WISH('video')}, FALSE))::int AS asked, COALESCE(a.n, 0) AS admin
    FROM jokes j LEFT JOIN joke_scans s ON s.joke_id = j.id LEFT JOIN joke_notes n ON n.joke_id = j.id
    LEFT JOIN (SELECT external_id, MIN(performer) AS performer FROM media_items WHERE kind = 'recording' AND removed_at IS NULL GROUP BY 1) r ON r.external_id = j.external_id
    LEFT JOIN (SELECT external_id, MIN(COALESCE(performer, 'somebody')) AS performer FROM media_items WHERE kind = 'video' AND removed_at IS NULL GROUP BY 1) v ON v.external_id = j.external_id
    LEFT JOIN (SELECT joke_id, COUNT(*)::int AS n FROM events WHERE kind IN ('joke', 'seen') GROUP BY 1) e ON e.joke_id = j.id
    LEFT JOIN (SELECT joke_id, COUNT(*)::int AS n FROM reports WHERE resolved = 0 GROUP BY 1) p ON p.joke_id = j.id
    LEFT JOIN (SELECT DISTINCT ON (joke_id) joke_id, CASE rating WHEN 'really' THEN 3 WHEN 'funny' THEN 2 WHEN 'not' THEN 1 END AS n FROM admin_ratings ORDER BY joke_id, id DESC) a ON a.joke_id = j.id
    ORDER BY j.id DESC`);
  const { rows: lists } = await pool.query('SELECT id, name, filters FROM joke_lists ORDER BY id DESC');
  for (const r of rows) r.pic = r.voice ? pics[r.external_id]?.[0] : null;
  return { columns: COLUMNS, jokes: rows.map(r => COLUMNS.map(c => r[c] ?? 0)), lists, most: MOST };
}

// More than a megabyte as text, about a fifth of that packed
async function sendIndex(req, res) {
  const body = JSON.stringify(await getIndex());
  res.set({ 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', Vary: 'Accept-Encoding' });
  if (!req.acceptsEncodings('gzip')) return res.send(body);
  res.set('Content-Encoding', 'gzip').send(await gzip(body));
}

// A joke's number, as people type it: 6222, #6222 or joke 6222
const numberIn = text => { const n = Number(/^(?:joke)?\s*#?\s*(\d{1,9})$/i.exec(String(text).trim())?.[1]); return n || null; };

// The jokes with these words anywhere in their text, or with this number
async function findJokes(words) {
  const q = String(words || '').trim().slice(0, 200);
  if (!q) return [];
  const { rows } = await pool.query(`
    SELECT id FROM jokes WHERE title ILIKE $1 OR story ILIKE $1 OR punchline ILIKE $1 OR category ILIKE $1 OR source ILIKE $1 OR id = $2`,
    [`%${q.replace(/[\\%_]/g, '\\$&')}%`, numberIn(q)]);
  return rows.map(r => r.id);
}

async function saveList(name, filters) {
  name = String(name || '').trim().slice(0, 60);
  filters = String(filters || '').slice(0, 1000);
  if (!name) return { error: 'The list needs a name' };
  const { rows: [list] } = await pool.query('INSERT INTO joke_lists (name, filters) VALUES ($1, $2) RETURNING id, name, filters', [name, filters]);
  return list;
}
const dropList = async id => ({ dropped: (await pool.query('DELETE FROM joke_lists WHERE id = $1', [id])).rowCount });

// ── Many jokes at once ────────────────────────────────────────
// Each: which jokes it changes, and the columns it sets. $2 is the value that came with the button.
const LOOKED_AT = 'is_pending = 0, is_waiting = 0, is_held = 0';
const CHANGES = {
  off: ['is_archived = 0', `is_archived = 1, removed_at = NOW(), ${LOOKED_AT}`],
  on: ['is_archived = 1', `is_archived = 0, removed_at = NULL, ${LOOKED_AT}`],
  category: ['category IS DISTINCT FROM $2', 'category = $2']
};
const KEPT = ['category', 'is_archived', 'is_pending', 'is_waiting', 'is_held', 'removed_at'];
const WISHES = { recording: ['recording', null], simple: ['video', 'simple'], filmed: ['video', 'filmed'] };

async function changeMany(ids, what, value) {
  ids = [...new Set((Array.isArray(ids) ? ids : []).map(Number))].filter(n => Number.isInteger(n) && n > 0);
  if (!ids.length || ids.length > MOST) return { error: `Tick 1 to ${MOST} jokes` };
  return inTransaction(async client => {
    const keep = async before => (await client.query('INSERT INTO joke_bulk (what, before) VALUES ($1, $2) RETURNING id', [what, JSON.stringify(before)])).rows[0].id;
    if (Object.hasOwn(WISHES, what)) {
      const [kind, style] = WISHES[what];
      // Not for a joke that has one or is on the list already
      const { rows } = await client.query(`
        INSERT INTO media_wishes (joke_id, kind, style, wanted) SELECT j.id, $2::text, $3::text, TRUE FROM jokes j
        WHERE j.id = ANY($1::int[]) AND NOT EXISTS (SELECT 1 FROM media_items m WHERE m.external_id = j.external_id AND m.kind = $2::text AND m.removed_at IS NULL) AND ${OPEN_WISH(kind)} IS NOT TRUE
        RETURNING joke_id AS id`, [ids, kind, style]);
      return { changed: rows.length, left: ids.length - rows.length, undo: rows.length ? await keep(rows) : null };
    }
    if (!Object.hasOwn(CHANGES, what)) return { error: 'Unknown button' };
    const [which, set] = CHANGES[what], params = [ids];
    if (what === 'category') {
      if (!String(value || '').trim()) return { error: 'Choose a category' };
      params.push(categoryName(String(value).slice(0, 60)));
    }
    const { rows: before } = await client.query(`SELECT id, ${KEPT.join(', ')} FROM jokes WHERE id = ANY($1::int[]) AND ${which} ORDER BY id FOR UPDATE`, params);
    if (before.length) await client.query(`UPDATE jokes SET ${set} WHERE id = ANY($1::int[])`, [before.map(j => j.id), ...params.slice(1)]);
    return { changed: before.length, left: ids.length - before.length, undo: before.length ? await keep(before) : null };
  });
}

async function undoMany(id) {
  return inTransaction(async client => {
    const { rows: [bulk] } = await client.query('UPDATE joke_bulk SET undone = NOW() WHERE id = $1 AND undone IS NULL RETURNING what, before', [id]);
    if (!bulk) return { error: 'This was undone already' };
    if (Object.hasOwn(WISHES, bulk.what)) {
      const [kind] = WISHES[bulk.what];
      await client.query('INSERT INTO media_wishes (joke_id, kind, wanted) SELECT j.id, $2, FALSE FROM jokes j WHERE j.id = ANY($1::int[])', [bulk.before.map(j => j.id), kind]);
      return { changed: bulk.before.length };
    }
    // Only what the button changed, so a later edit of anything else stays
    const columns = bulk.what === 'category' ? ['category'] : KEPT.filter(c => c !== 'category');
    const { rowCount } = await client.query(`
      UPDATE jokes j SET ${columns.map(c => `${c} = b.${c}`).join(', ')}
      FROM jsonb_to_recordset($1::jsonb) AS b(id int, category text, is_archived int, is_pending int, is_waiting int, is_held int, removed_at timestamptz) WHERE j.id = b.id`, [JSON.stringify(bulk.before)]);
    return { changed: rowCount };
  });
}

module.exports = { initJokeBrowser, sendIndex, getIndex, findJokes, numberIn, saveList, dropList, changeMany, undoMany, MOST };
