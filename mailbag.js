// How many emails may still go out today. Resend's free plan sends 100 a day for both sites together, and whoever
// waits for a login link must get it, so the other emails (the daily joke, the weekly email, jokes to friends)
// leave FOR_WAITING of them alone. On a bigger plan, put its number in EMAILS_A_DAY.
// Only the kind and the time of an email are kept, for two days: never who it went to.
const { pool, inTransaction } = require('./db');
const { report } = require('./error-reports');

const A_DAY = () => Number(process.env.EMAILS_A_DAY || 100);
const FOR_WAITING = 40;
const WARN_AT = .7;
const WAITING = ['login', 'welcome']; // somebody is looking at their inbox right now

// all, others: emails of the last 24 hours, and how many of those nobody was waiting for
const mayGo = (kind, { all, others }, most = A_DAY()) => all < most && (WAITING.includes(kind) || others < most - FOR_WAITING);
const nearlyFull = (all, most = A_DAY()) => all >= most * WARN_AT;

const initMailbag = () => pool.query(`CREATE TABLE IF NOT EXISTS emails_sent (id BIGSERIAL PRIMARY KEY, kind TEXT NOT NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);

let warned = 0;
// Books one email and returns its number. Throws what Resend would say if there is no room, so that the daily and
// the weekly email stop and try again later. Counting must never stop an email: if it fails, the email goes out.
async function book(kind) {
  let id, all;
  try {
    ({ id, all } = await inTransaction(async client => {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('emails_sent'))");
      await client.query("DELETE FROM emails_sent WHERE sent_at < NOW() - INTERVAL '2 days'");
      const { rows: [sent] } = await client.query(`SELECT COUNT(*)::int AS all, (COUNT(*) FILTER (WHERE kind <> ALL($1)))::int AS others
        FROM emails_sent WHERE sent_at > NOW() - INTERVAL '1 day'`, [WAITING]);
      if (!mayGo(kind, sent)) return { all: sent.all };
      const { rows: [row] } = await client.query('INSERT INTO emails_sent (kind) VALUES ($1) RETURNING id', [kind]);
      return { id: row.id, all: sent.all + 1 };
    }));
  } catch (e) {
    console.error('[Mailbag] Could not count an email:', e.message);
    return null;
  }
  if (nearlyFull(all) && Date.now() - warned > 864e5) {
    warned = Date.now();
    report({ name: 'EmailsRunningLow', message: `${all} of ${A_DAY()} emails went out in the last 24 hours` }, { where: 'emails', tags: { side: 'server' } });
  }
  if (!id) throw Object.assign(new Error('No more emails today'), { code: 'daily_quota_exceeded', status: 429 });
  return id;
}
// It was refused, so it doesn't count
const unbook = id => id && pool.query('DELETE FROM emails_sent WHERE id = $1', [id]).catch(() => {});
const isFull = err => /quota_exceeded/.test(err?.code);

module.exports = { initMailbag, book, unbook, isFull, mayGo, nearlyFull, FOR_WAITING };
