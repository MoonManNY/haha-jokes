// What visitors write to us with the quiet "Leave a comment" button: ideas, things that are broken, or a hello.
// The button and the thank-you are in public/comment.js. John reads them on the admin page, under Comments.
const { pool } = require('./db');
const { device } = require('./counter');

const KINDS = ['idea', 'broken', 'hello'];
// new: not read yet. later: an idea to use one day. done: dealt with
const STATES = ['new', 'later', 'done'];
const LONGEST = 2000;

const initComments = () => pool.query(`
  CREATE TABLE IF NOT EXISTS comments (
    id     SERIAL PRIMARY KEY,
    at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    site   TEXT NOT NULL,
    kind   TEXT,
    said   TEXT NOT NULL,
    email  TEXT,
    page   TEXT,
    device TEXT,
    state  TEXT NOT NULL DEFAULT 'new'
  )
`);

// What arrives from the browser, made safe to keep. Null if nothing was written.
function cleanComment(body, { site, agent }) {
  const { said, kind, page } = body || {};
  const text = typeof said === 'string' ? said.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, LONGEST) : '';
  if (!text) return null;
  const d = device(agent);
  return { site, said: text, kind: KINDS.includes(kind) ? kind : null,
    page: typeof page === 'string' && /^\/[\w\-/]{0,80}$/.test(page) ? page : null, device: `${d.device}, ${d.system}, ${d.browser}` };
}

const saveComment = (c, email) => pool.query('INSERT INTO comments (site, kind, said, email, page, device) VALUES ($1, $2, $3, $4, $5, $6)',
  [c.site, c.kind, c.said, email || null, c.page, c.device]);

const getComments = async () => (await pool.query('SELECT * FROM comments ORDER BY id DESC LIMIT 1000')).rows;
const countNew = async site => (await pool.query("SELECT COUNT(*)::int AS n FROM comments WHERE state = 'new' AND ($1::text IS NULL OR site = $1)", [site || null])).rows[0].n;
const setState = async (id, state) => STATES.includes(state) && (await pool.query('UPDATE comments SET state = $2 WHERE id = $1', [id, state])).rowCount > 0;
const deleteComment = async id => (await pool.query('DELETE FROM comments WHERE id = $1', [id])).rowCount > 0;

module.exports = { initComments, cleanComment, saveComment, getComments, countNew, setState, deleteComment, KINDS, LONGEST };
