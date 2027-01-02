// A daily copy of the whole database for John's Google Drive.
//
// The site doesn't have a Google password. A small script in John's own Google account asks this site for
// the copy once a day and saves it. The admin page writes that script, with a fresh key inside. Only a
// fingerprint of the key is kept here, so making a new script stops the old one.
//
// The copy is a zipped text file: a first line with the date and the columns of every table, one line for
// each row, and a last line with the number of rows. restore-backup.js puts it back.
const crypto = require('crypto');
const zlib = require('zlib');
const { once } = require('events');
const { pool } = require('./db');

const FORMAT = 'haha-backup-1';
// Links that log somebody in for a few minutes. Useless later, and nobody should find them in a file.
const LEFT_OUT = ['login_links', 'heavy_readers', 'emails_sent'];
const BATCH = 1000;
const q = name => `"${name.replace(/"/g, '""')}"`;
const fingerprint = key => crypto.createHash('sha256').update(key).digest('hex');

async function makeBackup() {
  const client = await pool.connect();
  let broken;
  try {
    // One moment in time for all tables, also while people are rating
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const { rows: tables } = await client.query(`
      SELECT c.relname AS name, array_agg(a.attname::text ORDER BY a.attnum) AS columns
      FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r' AND c.relname <> ALL($1)
      GROUP BY c.relname ORDER BY c.relname`, [LEFT_OUT]);
    const zip = zlib.createGzip();
    const parts = [];
    zip.on('data', part => parts.push(part));
    const ended = once(zip, 'end');
    const write = async text => { if (!zip.write(text)) await once(zip, 'drain'); };

    await write(JSON.stringify({ format: FORMAT, made: new Date().toISOString(), tables }) + '\n');
    const counts = {};
    for (const { name } of tables) {
      counts[name] = 0;
      await client.query(`DECLARE backup_rows NO SCROLL CURSOR FOR SELECT row_to_json(t)::text AS row FROM ${q(name)} t`);
      for (;;) {
        const { rows } = await client.query(`FETCH ${BATCH} FROM backup_rows`);
        if (!rows.length) break;
        counts[name] += rows.length;
        // Postgres writes line breaks inside texts as \n, so every row stays on its own line
        await write(rows.map(r => `${name}\t${r.row}\n`).join(''));
      }
      await client.query('CLOSE backup_rows');
    }
    await write(JSON.stringify({ end: true, counts }) + '\n');
    zip.end();
    await ended;
    return { file: Buffer.concat(parts), counts };
  } catch (e) { broken = e; throw e; }
  finally {
    await client.query('ROLLBACK').catch(e => { broken = e; });
    client.release(broken);
  }
}

// ── The key and the last copy ─────────────────────────────────
const setting = async key => (await pool.query('SELECT value FROM app_settings WHERE key = $1', [key])).rows[0]?.value;
const saveSetting = (key, value) => pool.query(
  'INSERT INTO app_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, value]);

async function newKey() {
  const key = crypto.randomBytes(32).toString('hex');
  await saveSetting('backup_key', fingerprint(key));
  return key;
}
async function isKey(key) {
  const saved = await setting('backup_key');
  return !!saved && !!key && crypto.timingSafeEqual(Buffer.from(saved), Buffer.from(fingerprint(key)));
}
// What the admin page tells about the last copy
const noteBackup = (bytes, counts, ms) => saveSetting('backup_last', JSON.stringify({
  at: new Date().toISOString(), bytes, seconds: Math.round(ms / 100) / 10,
  rows: Object.values(counts).reduce((a, b) => a + b, 0),
  jokes: counts.jokes, ratings: counts.user_ratings, subscribers: counts.email_subscribers
}));

async function backupStatus() {
  const [key, last] = [await setting('backup_key'), await setting('backup_last')];
  return { ready: !!key, last: last ? JSON.parse(last) : null };
}

// ── The script for script.google.com ──────────────────────────
const driveScript = (site, key) => `// Saves a daily copy of HaHa.com in your Google Drive, in the folder "HaHa.com backups".
// Keep this private: the key below opens the whole database.
const SITE = ${JSON.stringify(site)};
const KEY = ${JSON.stringify(key)};
const FOLDER = 'HaHa.com backups';
const KEEP_DAYS = 14;    // every daily copy
const KEEP_MONTHS = 12;  // and the first copy of each month

// Run this one once. It saves the first copy and starts the daily one.
function start() {
  saveBackup();
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('saveBackup').timeBased().everyDays(1).atHour(4).inTimezone('America/New_York').create();
  console.log('Done. A new copy will be saved every night between 4 and 5 AM New York time.');
}

function saveBackup() {
  const answer = UrlFetchApp.fetch(SITE + '/api/backup', { headers: { Authorization: 'Bearer ' + KEY }, muteHttpExceptions: true });
  if (answer.getResponseCode() !== 200) throw new Error('No backup today. The site answered ' + answer.getResponseCode() + ': ' + answer.getContentText().slice(0, 200));
  const bytes = answer.getContent();
  const size = Number(new Map(Object.entries(answer.getHeaders()).map(([k, v]) => [k.toLowerCase(), v])).get('x-backup-size'));
  if (bytes.length !== size) throw new Error('No backup today. Only ' + bytes.length + ' of ' + size + ' bytes arrived.');

  const day = Utilities.formatDate(new Date(), 'America/New_York', 'yyyy-MM-dd');
  const found = DriveApp.getFoldersByName(FOLDER);
  const folder = found.hasNext() ? found.next() : DriveApp.createFolder(FOLDER);
  const file = folder.createFile(Utilities.newBlob(bytes, 'application/gzip', 'haha-backup-' + day + '.jsonl.gz'));
  console.log('Saved ' + file.getName() + ' (' + (bytes.length / 1e6).toFixed(1) + ' MB)');
  tidy(folder, file.getId());
}

// Moves old copies to the trash. It only touches files in this folder that this script named.
function tidy(folder, newest) {
  const copies = [];
  for (const files = folder.getFiles(); files.hasNext();) {
    const file = files.next();
    const day = (/^haha-backup-(\\d{4}-\\d{2}-\\d{2})\\.jsonl\\.gz$/.exec(file.getName()) || [])[1];
    if (day) copies.push({ file, day });
  }
  copies.sort((a, b) => a.day < b.day ? -1 : 1);
  const ago = days => Utilities.formatDate(new Date(Date.now() - days * 864e5), 'America/New_York', 'yyyy-MM-dd');
  const months = new Set();
  copies.forEach(({ file, day }) => {
    const first = !months.has(day.slice(0, 7));
    months.add(day.slice(0, 7));
    const keep = day >= ago(KEEP_DAYS) || (first && day >= ago(KEEP_MONTHS * 31));
    if (!keep && file.getId() !== newest) file.setTrashed(true);
  });
}
`;

module.exports = { FORMAT, LEFT_OUT, makeBackup, newKey, isKey, noteBackup, backupStatus, driveScript, q };
