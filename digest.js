// Sends the weekly email: the jokes chosen in weekly.js, plus congratulations and a bonus joke for people who
// moved up the leaderboard since their last one. Sent from the admin page, or on Mondays when switched on.
const {
  getDigestRecipients, claimDigest, releaseDigest, saveDigestStanding,
  getStandings, isLeaderboardOpen, getWelcomeJoke, getAutoDigestSlot,
  saveDigestResult, getDigestState
} = require('./db');
const { sendDigestEmail, isEmailConfigured } = require('./mailer');
const weekly = require('./weekly');
const { weeklyEmail } = require('./weekly-email');
const { report } = require('./error-reports');

let running = false;

// slot: when this send was due. Anyone emailed since `skipIfSince` is left out, so an interrupted
// send can be picked up again without emailing anybody twice. now: John sends next Monday's email today.
async function sendDigest(base, slot = new Date(), skipIfSince = slot, { now = false } = {}) {
  if (!isEmailConfigured()) throw new Error('Email not configured. Set RESEND_API_KEY in Railway environment variables.');
  if (running) return { sent: 0, message: 'The weekly email is already being sent' };
  running = true;
  try {
    const subs = await getDigestRecipients(slot, skipIfSince);
    if (!subs.length) await keepResult(slot, []);
    if (!subs.length) return { sent: 0, message: 'No confirmed subscribers yet' };
    if (now) await weekly.takeForNow(slot);
    const email    = await weekly.getEmail(slot);
    const campaign = weekly.campaign(slot);
    if (!email.parts.length) throw new Error('There are no jokes for the weekly email');
    await weekly.startSending(slot, email.subject, weeklyEmail({ base, email, campaign }).html);
    const standings = await getStandings(subs.map(s => s.session_id).filter(Boolean));
    const open      = await isLeaderboardOpen(); // no congratulations while visitors can't see it
    const results   = [];
    let quotaError  = null;
    for (const sub of subs) {
      if (quotaError) { results.push({ email: sub.email, ok: false, error: quotaError, later: true }); continue; }
      if (!await claimDigest(sub.id, skipIfSince)) continue; // unsubscribed or already sent meanwhile
      try {
        const now = standings.get(sub.session_id);
        let climb = null;
        // Only their own rating counts as moving up, not other people leaving the list
        if (open && now && sub.last_rank && now.rank < sub.last_rank && now.count > sub.last_count) {
          climb = {
            rank: now.rank, places: sub.last_rank - now.rank, count: now.count, added: now.count - sub.last_count,
            joke: await getWelcomeJoke(sub.session_id, email.parts.map(j => j.id))
          };
        }
        await sendDigestEmail(sub, email, base, climb, campaign);
        results.push({ email: sub.email, ok: true });
        await saveDigestStanding(sub.id, now);
      } catch (err) {
        results.push({ email: sub.email, ok: false, error: err.message, later: err.status === 429 || err.status >= 500 });
        if (/quota_exceeded/.test(err.code)) quotaError = err.message; // no point trying the rest
        // Refused for now, so it can be tried again. After a timeout it may have gone out: leave it.
        if (err.status === 429 || err.status >= 500) await releaseDigest(sub.id, sub.last_digest_at);
      }
      await new Promise(r => setTimeout(r, 150)); // Resend allows 10 requests a second
    }
    await weekly.addSent(slot, results.filter(r => r.ok).length, results.filter(r => !r.ok && !r.later).length)
      .catch(e => console.error('[Digest] Could not note how many were sent:', e.message));
    await keepResult(slot, results);
    return { sent: results.filter(r => r.ok).length, total: results.length, results };
  } finally {
    running = false;
  }
}

// Adds up how this week's send went, as it can take several tries. waiting: people the next try can still reach.
function addResult(before, slot, results) {
  const sameWeek = before && new Date(before.slot) >= slot;
  if (sameWeek && !results.length) return before; // nobody left to email says nothing new
  return {
    slot:    (sameWeek ? new Date(before.slot) : slot).toISOString(),
    sent:    (sameWeek ? before.sent : 0) + results.filter(r => r.ok).length,
    refused: (sameWeek ? before.refused : 0) + results.filter(r => !r.ok && !r.later).length,
    waiting: results.filter(r => r.later).length
  };
}

async function keepResult(slot, results) {
  try {
    const { result } = await getDigestState();
    const next = addResult(result, slot, results);
    if (next !== result) await saveDigestResult(next);
    const failed = results.filter(r => !r.ok);
    if (failed.length) {
      await report({ name: 'WeeklyEmailError', message: `${failed.length} of ${results.length} weekly emails failed: ${failed[0].error}` },
        { where: 'weekly email', tags: { side: 'server' } });
    }
  } catch (e) { console.error('[Digest] Could not note how it went:', e.message); }
}

// Whether the Monday email should have gone out by now and didn't: an hour after 9 AM nothing was sent,
// people are still waiting for it, or everybody's was refused.
function isDigestMissed({ slot, now, due, result }) {
  if (!due || now < new Date(slot.getTime() + 3600e3)) return false;
  if (!result || new Date(result.slot) < slot) return true;
  return result.waiting > 0 || (result.refused > 0 && result.sent === 0);
}

// Checks every few minutes whether a Monday send is due. Does nothing until it is switched on.
function startDigestSchedule(base, everyMs = 5 * 60 * 1000) {
  const check = async () => {
    try {
      const slot = await getAutoDigestSlot();
      if (!slot || !isEmailConfigured()) return;
      if (!base) return console.warn('[Digest] Set APP_URL so the weekly email can link to the site');
      // Also skips people who got one from the admin page in the 3 days before
      const r = await sendDigest(base, slot, new Date(slot.getTime() - 3 * 24 * 3600 * 1000));
      if (r.total) console.log(`[Digest] Weekly email sent to ${r.sent} of ${r.total}`);
    } catch (e) {
      console.error('[Digest] Weekly email failed:', e.message);
      report(e, { where: 'weekly email', tags: { side: 'server' } });
    }
  };
  check();
  setInterval(check, everyMs);
}

module.exports = { sendDigest, startDigestSchedule, addResult, isDigestMissed };
