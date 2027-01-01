// Which look of the dad pages a visitor sees. The open ones are switched on at /admin/laughdad. With more than one
// open, a new visitor gets one by chance and keeps it, and the pages note it (public/counter.js), so that the
// dashboard can compare them. ?look=straight picks an open look for good. A look that isn't open is only tried on:
// it stays until the browser closes, for whoever has the link, and is not compared.
const crypto = require('crypto');
const { pool } = require('../db');
const { LOOKS, isLook, wear } = require('.');

const KEY = 'dad_looks_open';
const ROBOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp/i;
let open = ['garage'];

async function initDadLooks() {
  const { rows: [r] } = await pool.query('SELECT value FROM app_settings WHERE key = $1', [KEY]);
  const saved = r ? JSON.parse(r.value).filter(isLook) : [];
  if (saved.length) open = saved;
}
const openDadLooks = () => Object.values(LOOKS).map(l => ({ id: l.id, name: l.name, on: open.includes(l.id) }));
async function switchDadLook(id, on) {
  if (!isLook(id)) return { error: 'There is no such look' };
  const next = Object.keys(LOOKS).filter(l => l === id ? on : open.includes(l));
  if (!next.length) return { error: 'One look has to stay on' };
  await pool.query('INSERT INTO app_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [KEY, JSON.stringify(next)]);
  open = next;
  return { ok: true };
}

const cookie = (req, name) => (new RegExp(`(?:^|;\\s*)${name}=([\\w.]+)`).exec(req.headers?.cookie || '') || [])[1];

// The look for this visit, or null when the visitor was sent on to the address without ?look=
function dadLook(req, res) {
  // Kept for this browser only, so no cache in between may hand it to somebody else
  res.set({ 'Cache-Control': 'private, no-cache', Vary: 'Cookie' });
  const keep = (name, value, maxAge) => res.cookie(name, value, { sameSite: 'lax', secure: req.secure, ...(maxAge && { maxAge }) });
  const YEAR = 365 * 864e5, asked = req.query.look;
  if (isLook(asked)) {
    if (open.includes(asked)) { keep('dad_look', asked + '.picked', YEAR); res.clearCookie('dad_try'); } else keep('dad_try', asked);
    const url = new URL(req.originalUrl, 'http://x');
    url.searchParams.delete('look'); // so that nobody copies it with the address
    res.redirect(302, url.pathname.replace(/^\/+/, '/') + url.search);
    return null;
  }
  const trying = cookie(req, 'dad_try');
  if (isLook(trying) && !open.includes(trying)) return wear(trying, 'try', Object.keys(LOOKS));
  const [mine, picked] = (cookie(req, 'dad_look') || '').split('.');
  if (open.includes(mine)) return wear(mine, picked ? 'picked' : 'given', open);
  if (open.length === 1 || ROBOT.test(req.get('user-agent') || '')) return wear(open[0], 'given', open);
  const id = open[crypto.randomInt(open.length)];
  keep('dad_look', id, YEAR);
  return wear(id, 'given', open);
}

// For the dashboard: how the looks that visitors got by chance are doing
const LOOK_SCORES = `
  WITH seen AS (SELECT who, MIN(extra->>'look') AS look FROM ld WHERE kind = 'page' AND extra->>'look_how' = 'given' AND d > (NOW() AT TIME ZONE 'America/New_York')::date - $1::int
      GROUP BY who HAVING COUNT(DISTINCT extra->>'look') = 1),
    did AS (SELECT who, COUNT(*) FILTER (WHERE kind = 'punchline') AS jokes, COUNT(*) FILTER (WHERE kind = 'rate' AND item <> 'not') AS groans,
      COUNT(DISTINCT d) AS days, BOOL_OR(kind = 'share') AS shared FROM ld WHERE d > (NOW() AT TIME ZONE 'America/New_York')::date - $1::int GROUP BY who)
  SELECT look AS id, COUNT(*)::int AS people, AVG(jokes)::float8 AS jokes, AVG(groans)::float8 AS groans,
    COUNT(*) FILTER (WHERE days > 1)::int AS back, COUNT(*) FILTER (WHERE shared)::int AS shared FROM seen JOIN did USING (who) GROUP BY look`;

module.exports = { initDadLooks, openDadLooks, switchDadLook, dadLook, LOOK_SCORES };
