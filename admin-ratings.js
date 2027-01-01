// What the people who run the site think of a joke. Kept apart from visitors' votes: it never counts in a score.
// Every press is a new line, so an older opinion is never lost. The newest line of each admin counts.
const { pool } = require('./db');
const RATINGS = ['not', 'funny', 'really'];

// The name typed beside the password when the browser asked for it. Everybody has the same password today,
// so this says who somebody says they are; it doesn't prove it.
function adminName(req) {
  const [, code] = /^Basic (.+)$/.exec(req.headers.authorization || '') || [];
  return Buffer.from(code || '', 'base64').toString().split(':')[0].replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0, 40) || 'admin';
}

const initAdminRatings = () => pool.query(`
  CREATE TABLE IF NOT EXISTS admin_ratings (
    id      SERIAL PRIMARY KEY,
    joke_id INTEGER NOT NULL,
    admin   TEXT NOT NULL,
    rating  TEXT,
    at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS admin_ratings_joke ON admin_ratings (joke_id, id DESC);
`);

// The rating each admin gives a joke now. No rating: taken back.
const ratingsOf = async joke => (await pool.query(`
  SELECT admin, rating, at FROM (SELECT DISTINCT ON (LOWER(admin)) * FROM admin_ratings WHERE joke_id = $1 ORDER BY LOWER(admin), id DESC) r
  WHERE rating IS NOT NULL ORDER BY at DESC`, [joke])).rows;

async function getRatings(joke, admin) {
  const all = await ratingsOf(joke), same = r => r.admin.toLowerCase() === admin.toLowerCase();
  return { admin, mine: all.find(same)?.rating || null, others: all.filter(r => !same(r)) };
}

async function rateAsAdmin(joke, admin, rating) {
  if (rating !== null && !RATINGS.includes(rating)) return { error: 'Unknown rating' };
  const { rowCount } = await pool.query('INSERT INTO admin_ratings (joke_id, admin, rating) SELECT id, $2, $3 FROM jokes WHERE id = $1', [joke, admin, rating]);
  return rowCount ? getRatings(joke, admin) : { error: 'This joke is no longer in the database' };
}

module.exports = { adminName, initAdminRatings, ratingsOf, getRatings, rateAsAdmin };
