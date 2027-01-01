// Who may use the admin page: the lock after wrong passwords, and the key behind everything the site signs.
//
// Five different wrong passwords from one address close the admin page for that address: 15 minutes, then an hour,
// four hours and a day. The same wrong password sent again counts once, because a browser repeats what it was told.
// Everything here is kept in memory only, so no address is ever written down.
const crypto = require('crypto');

const TRIES = 5;
const MINUTE = 60 * 1000, DAY = 24 * 60 * MINUTE;
const LOCKS = [15 * MINUTE, 60 * MINUTE, 240 * MINUTE, DAY];
// So many wrong passwords in an hour, from everywhere together, means that somebody guesses from many addresses.
// Then only a browser that has been on the admin page before may try.
const TRIES_EVERYWHERE = 100;
const MOST = 20000; // addresses to remember

const digest = text => crypto.createHash('sha256').update(text).digest('hex');
const same = (a, b) => crypto.timingSafeEqual(Buffer.from(digest(a)), Buffer.from(digest(b)));

// The address a visitor comes from. Somebody with IPv6 has billions of them, all starting with the same four groups.
function addressOf(ip) {
  const v6 = String(ip || '').toLowerCase().split('%')[0];
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (v4 || !v6.includes(':')) return v4 ? v4[1] : v6;
  const [start, end] = v6.split('::').map(half => half ? half.split(':') : []);
  const groups = end ? [...start, ...Array(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end] : start;
  return groups.slice(0, 4).map(g => g.replace(/^0+(?=.)/, '')).join(':');
}

function makeLock() {
  const known = new Map(); // address -> { guesses, locks, until, last }
  let everywhere = [];     // when the wrong passwords of the last hour came

  const find = (address, now) => {
    const a = known.get(address);
    if (a && now - Math.max(a.last, a.until) > DAY) { known.delete(address); return null; }
    return a || null;
  };
  const tidy = now => {
    for (const address of known.keys()) find(address, now);
    for (const address of known.keys()) { if (known.size <= MOST) break; known.delete(address); }
  };

  return {
    // Milliseconds until this address may try again, 0 when it may
    wait(address, now = Date.now()) {
      return Math.max(0, (find(address, now)?.until || 0) - now);
    },
    wrong(address, guess, now = Date.now()) {
      const a = find(address, now) || { guesses: new Set(), locks: 0, until: 0, last: now };
      const mark = digest(guess);
      if (a.guesses.has(mark)) return;
      a.guesses.add(mark);
      a.last = now;
      if (a.guesses.size >= TRIES) {
        a.until = now + LOCKS[Math.min(a.locks, LOCKS.length - 1)];
        a.locks++;
        a.guesses = new Set();
      }
      known.delete(address); // the newest stand last
      known.set(address, a);
      if (known.size > MOST) tidy(now);
      everywhere.push(now);
    },
    right(address) { known.delete(address); },
    // Whether somebody seems to guess from many addresses
    busy(now = Date.now()) {
      everywhere = everywhere.filter(at => now - at < 60 * MINUTE);
      return everywhere.length >= TRIES_EVERYWHERE;
    }
  };
}

// ── Signing ───────────────────────────────────────────────────
// What the site signs (the admin's cookie, the links to the members' videos) needs a secret that nobody can guess.
// It is made once and kept in the database. A new admin password still makes everything signed before useless.
let secret = crypto.randomBytes(32).toString('hex');
async function initSecret(pool) {
  await pool.query("INSERT INTO app_settings (key, value) VALUES ('signing_secret', $1) ON CONFLICT DO NOTHING", [secret]);
  secret = (await pool.query("SELECT value FROM app_settings WHERE key = 'signing_secret'")).rows[0].value;
}
const sign = text => crypto.createHmac('sha256', `${secret}:${process.env.ADMIN_PASSWORD || ''}`).update(text).digest('hex');

const waitText = ms => {
  const minutes = Math.ceil(ms / MINUTE), hours = Math.ceil(minutes / 60);
  return minutes <= 1 ? 'a minute' : minutes <= 90 ? `${minutes} minutes` : `${hours} hours`;
};

module.exports = { makeLock, addressOf, same, sign, initSecret, waitText };
