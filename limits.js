// How much one address may read and vote, so that a program can't copy all the jokes or decide what is funny.
//
// A person never notices any of this. Several people can share one address (a family, an office, a school), so
// the limits are far above what one person does. Everything is kept in memory, except for the few addresses that
// read very many jokes in a day (heavy-readers.js writes those down for a month, and both privacy pages say so).
const dns = require('dns').promises;

const MINUTE = 60 * 1000, DAY = 24 * 60 * MINUTE;
const MOST = 200000; // things to remember at most, in each list

// ── Reading ───────────────────────────────────────────────────
// Counts different jokes, so searching the same words again costs nothing. A day ends at midnight in New York.
const JOKES_A_DAY = 500; // John, January 1, 2027: "maybe start with 500"
const HEAVY = 200;       // from here on John sees the address on the admin page
const clock = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayOf = now => clock.format(now);
function makeReading(most = JOKES_A_DAY) {
  let seen = new Map(), total = 0, day;
  const find = (address, now) => {
    if (dayOf(now) !== day || total > MOST * 5) { seen = new Map(); total = 0; day = dayOf(now); }
    if (!seen.has(address)) seen.set(address, { jokes: new Set(), visitors: new Set(), refused: 0, ip: address });
    return seen.get(address);
  };
  return {
    // With a joke: whether that one would be too many. Jokes already read today stay open.
    full(address, now = Date.now(), joke) {
      const { jokes } = find(address, now);
      return jokes.size >= most && !jokes.has(joke);
    },
    note(address, ids, { visitor, ip, now = Date.now() } = {}) {
      const a = find(address, now), before = a.jokes.size;
      for (const id of ids) if (Number.isInteger(id)) a.jokes.add(id);
      total += a.jokes.size - before;
      if (visitor && a.visitors.size < 1000) a.visitors.add(visitor);
      if (ip) a.ip = ip;
    },
    refuse(address, now = Date.now()) { find(address, now).refused++; },
    // Who read a lot today
    heavy(now = Date.now()) {
      find('', now);
      return [...seen].filter(([, a]) => a.jokes.size >= Math.min(HEAVY, most))
        .map(([address, a]) => ({ day, address, ip: a.ip, jokes: a.jokes.size, visitors: a.visitors.size, refused: a.refused }));
    }
  };
}

// ── Voting ────────────────────────────────────────────────────
// A vote that looks wrong is kept for the visitor who gave it, but doesn't count for the joke or the leaderboard.
// The visitor isn't told: a program that gets an error only learns how to get around it.
const SAME_JOKE = 3;       // visitors from one address who may vote on the same joke in a day
const A_MINUTE = 25;       // votes by one visitor: nobody reads a joke in two seconds for a whole minute
const A_MINUTE_HERE = 100; // and by everybody at one address
const A_DAY_HERE = 1500;
function makeVotes() {
  let since = 0, jokes, visitors, addresses;
  const lastMinute = (list, key, now) => {
    const times = (list.get(key) || []).filter(at => now - at < MINUTE).slice(-A_MINUTE_HERE);
    times.push(now);
    list.set(key, times);
    return times.length;
  };
  // Whether this vote counts
  return (address, visitor, jokeId, now = Date.now()) => {
    if (now - since > DAY || jokes.size > MOST || visitors.size > MOST) {
      since = now;
      [jokes, visitors, addresses] = [new Map(), new Map(), new Map()];
    }
    const key = `${address} ${jokeId}`, who = jokes.get(key) || new Set();
    if (who.size <= SAME_JOKE) who.add(visitor);
    jokes.set(key, who);
    const here = addresses.get(address) || { day: 0, minute: new Map() };
    here.day++;
    addresses.set(address, here);
    const mine = lastMinute(visitors, visitor, now), ours = lastMinute(here.minute, '', now);
    return who.size <= SAME_JOKE && mine <= A_MINUTE && ours <= A_MINUTE_HERE && here.day <= A_DAY_HERE;
  };
}

// ── Search engines ────────────────────────────────────────────
// Google and Bing may read as much as they like. Anybody can call themselves Googlebot, so their address has to
// belong to them, in both directions. Only asked about an address that has reached a limit.
const ENGINES = /\.(googlebot\.com|search\.msn\.com|applebot\.apple\.com)$/;
const engines = new Map();
async function ask(ip, lookUp) {
  for (const name of await lookUp.reverse(ip)) {
    if (!ENGINES.test(name)) continue;
    const back = await (ip.includes(':') ? lookUp.resolve6(name) : lookUp.resolve4(name));
    if (back.includes(ip)) return true;
  }
  return false;
}
async function isSearchEngine(address, lookUp = dns) {
  const ip = String(address || '').replace(/^::ffff:/, '');
  if (!engines.has(ip)) {
    if (engines.size > 5000) engines.clear();
    let timer;
    const late = new Promise(done => { timer = setTimeout(done, 2000, false); });
    engines.set(ip, Promise.race([ask(ip, lookUp).catch(() => false), late]).finally(() => clearTimeout(timer)));
  }
  return engines.get(ip);
}

// Companies that collect text to train AI. These follow robots.txt. Search engines, and AI that looks something up
// for somebody and links to us, stay welcome. Google-Extended is about AI only and changes nothing in Google Search.
const NO_TRAINING = ['GPTBot', 'ClaudeBot', 'CCBot', 'Google-Extended', 'Applebot-Extended', 'Bytespider', 'meta-externalagent'];

module.exports = { makeReading, makeVotes, isSearchEngine, NO_TRAINING, JOKES_A_DAY, HEAVY };
