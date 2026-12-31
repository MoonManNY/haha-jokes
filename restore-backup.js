// Puts a backup from Google Drive back into a database. It REPLACES everything in the tables it holds.
//
//   DATABASE_URL=... node restore-backup.js haha-backup-2027-01-01.jsonl.gz            only checks the file
//   DATABASE_URL=... node restore-backup.js haha-backup-2027-01-01.jsonl.gz --replace  puts it back
//
// For a new, empty database, start the site on it once first: that makes the tables. Stop the site while
// this runs. Either everything is put back or nothing is.
const fs = require('fs');
const zlib = require('zlib');
const { StringDecoder } = require('string_decoder');
const { FORMAT, q } = require('./backup');
const { pool } = require('./db');

const BATCH = 500;

// Reads the whole file and calls onRows(table, rows) for each batch. Fails unless the file is complete.
async function readBackup(file, onRows = async () => {}) {
  let head, end, name, rows = [];
  const counts = {};
  const flush = async () => { if (rows.length) await onRows(name, rows, head); rows = []; };
  const unzip = zlib.createGunzip();
  const source = fs.createReadStream(file);
  source.on('error', e => unzip.destroy(e));
  let rest = '';
  const decoder = new StringDecoder('utf8');
  const line = async text => {
    if (end) throw new Error('The backup has lines after its end');
    if (!head) {
      head = JSON.parse(text);
      if (head.format !== FORMAT) throw new Error('This is not a HaHa.com backup');
      return;
    }
    if (text.startsWith('{')) { end = JSON.parse(text); return; }
    const tab = text.indexOf('\t'), table = text.slice(0, tab);
    if (!head.tables.some(t => t.name === table)) throw new Error(`Unknown table ${table}`);
    if (table !== name || rows.length >= BATCH) { await flush(); name = table; }
    rows.push(text.slice(tab + 1));
    counts[table] = (counts[table] || 0) + 1;
  };
  for await (const part of source.pipe(unzip)) {
    const all = (rest + decoder.write(part)).split('\n');
    rest = all.pop();
    for (const text of all) await line(text);
  }
  await flush();
  if (!end?.end || rest) throw new Error('The backup is not complete');
  for (const [table, n] of Object.entries(end.counts)) {
    if ((counts[table] || 0) !== n) throw new Error(`${table} should have ${n} rows and has ${counts[table] || 0}`);
  }
  return { made: head.made, tables: head.tables, counts: end.counts };
}

async function restore(file) {
  const { made, tables, counts } = await readBackup(file); // before anything is emptied
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role = replica'); // tables may point at each other
    await client.query(`TRUNCATE ${tables.map(t => q(t.name)).join(', ')}`);
    await readBackup(file, async (name, rows, head) => {
      const columns = head.tables.find(t => t.name === name).columns.map(q).join(', ');
      await client.query(`INSERT INTO ${q(name)} (${columns}) SELECT ${columns} FROM json_populate_recordset(NULL::${q(name)}, $1::json)`,
        [`[${rows.join(',')}]`]);
    });
    // New rows go on counting after the highest number that was put back
    const { rows: counters } = await client.query(`
      SELECT c.relname AS name, a.attname AS col, pg_get_serial_sequence(quote_ident(c.relname), a.attname) AS seq
      FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
      WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'`);
    for (const c of counters.filter(c => c.seq && counts[c.name] !== undefined)) {
      await client.query(`SELECT setval($1, COALESCE(MAX(${q(c.col)}), 0) + 1, false) FROM ${q(c.name)}`, [c.seq]);
    }
    for (const { name } of tables) {
      const { rows: [{ n }] } = await client.query(`SELECT COUNT(*)::int AS n FROM ${q(name)}`);
      if (n !== counts[name]) throw new Error(`${name} should have ${counts[name]} rows and has ${n}`);
    }
    await client.query('COMMIT');
    return { made, counts };
  } catch (e) { await client.query('ROLLBACK'); throw e; }
  finally { client.release(); }
}

if (require.main === module) {
  const [file, how] = process.argv.slice(2);
  if (!file) { console.log('Usage: node restore-backup.js <file> [--replace]'); process.exit(1); }
  (how === '--replace' ? restore(file) : readBackup(file))
    .then(({ made, counts }) => {
      console.table(counts);
      console.log(how === '--replace' ? `Put back the copy of ${made}.` : `The copy of ${made} is complete. Nothing was changed; add --replace to put it back.`);
    })
    .catch(e => { console.error(e.message); process.exitCode = 1; })
    .finally(() => pool.end());
}

module.exports = { readBackup, restore };
