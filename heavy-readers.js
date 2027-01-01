// The internet addresses that read very many jokes in a day, for the admin page: a school, or somebody copying us.
//
// This is the only place where the site writes an internet address down. Both privacy pages say so: change them
// together with HEAVY (limits.js) and DAYS. The backups leave this table out (backup.js).
const dns = require('dns').promises;
const { pool } = require('./db');

const DAYS = 30;

const initHeavy = () => pool.query(`
  CREATE TABLE IF NOT EXISTS heavy_readers (
    day      DATE    NOT NULL,
    address  TEXT    NOT NULL,
    name     TEXT,
    jokes    INTEGER NOT NULL,
    visitors INTEGER NOT NULL,
    refused  INTEGER NOT NULL,
    PRIMARY KEY (day, address)
  )
`);

// The name an address has on the internet, such as proxy.some-school.edu. Many have none.
const names = new Map();
async function nameOf(ip) {
  if (names.size > 1000) names.clear();
  if (!names.has(ip)) {
    let timer;
    const late = new Promise(done => { timer = setTimeout(done, 2000, null); });
    names.set(ip, await Promise.race([dns.reverse(ip).then(all => all[0] || null, () => null), late]));
    clearTimeout(timer);
  }
  return names.get(ip);
}

// A restart of the site begins counting again, so a smaller number never replaces a bigger one
async function saveHeavy(readers) {
  for (const r of readers) {
    await pool.query(`
      INSERT INTO heavy_readers (day, address, name, jokes, visitors, refused) VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (day, address) DO UPDATE SET name = COALESCE(EXCLUDED.name, heavy_readers.name),
        jokes = GREATEST(heavy_readers.jokes, EXCLUDED.jokes), visitors = GREATEST(heavy_readers.visitors, EXCLUDED.visitors),
        refused = GREATEST(heavy_readers.refused, EXCLUDED.refused)
    `, [r.day, r.address, await nameOf(r.ip), r.jokes, r.visitors, r.refused]);
  }
  await pool.query("DELETE FROM heavy_readers WHERE day < (NOW() AT TIME ZONE 'America/New_York')::date - $1::int", [DAYS]);
}

// A guess for John, from the name and from how many browsers there were. Anybody can name their own address as
// they like, so it is only a hint.
function guess(name, visitors) {
  const n = String(name || '').toLowerCase().replace(/\.$/, '');
  if (/\.(googlebot\.com|search\.msn\.com|applebot\.apple\.com)$/.test(n)) return 'Looks like a search engine, which is welcome';
  if (/\.(edu|k12\.[a-z]{2}\.us)$|\.(edu|ac|sch)\.[a-z]{2}$|school|college|univ/.test(n)) return 'Looks like a school or university';
  if (/amazonaws|googleusercontent|cloudapp|azure|digitalocean|linode|ovh|hetzner|your-server\.de|contabo|vultr|hosting|vps/.test(n)) return 'A rented computer, so probably a program';
  if (!visitors) return 'No browser of ours, so probably a program';
  return visitors > 5 ? 'Several people' : 'One or a few browsers';
}

async function getHeavy() {
  const { rows } = await pool.query('SELECT day::text, address, name, jokes, visitors, refused FROM heavy_readers ORDER BY day DESC, jokes DESC, refused DESC LIMIT 200');
  return rows.map(r => ({ ...r, guess: guess(r.name, r.visitors) }));
}

module.exports = { initHeavy, saveHeavy, getHeavy, guess, DAYS };
