// The weekly email: the top jokes, plus congratulations and a bonus joke for people who moved up
// the leaderboard since their last one. Sent from the admin page, or on Mondays when switched on.
const {
  getDigestRecipients, claimDigest, releaseDigest, saveDigestStanding, getDigestJokes,
  getStandings, isLeaderboardOpen, getWelcomeJoke, getAutoDigestSlot
} = require('./db');
const { sendDigestEmail, isEmailConfigured } = require('./mailer');

let running = false;

// slot: when this send was due. Anyone emailed since `skipIfSince` is left out, so an interrupted
// send can be picked up again without emailing anybody twice.
async function sendDigest(base, slot = new Date(), skipIfSince = slot) {
  if (!isEmailConfigured()) throw new Error('Email not configured. Set RESEND_API_KEY in Railway environment variables.');
  if (running) return { sent: 0, message: 'The weekly email is already being sent' };
  running = true;
  try {
    const subs = await getDigestRecipients(slot, skipIfSince);
    if (!subs.length) return { sent: 0, message: 'No confirmed subscribers yet' };
    const jokes     = await getDigestJokes(slot);
    const standings = await getStandings(subs.map(s => s.session_id).filter(Boolean));
    const open      = await isLeaderboardOpen(); // no congratulations while visitors can't see it
    const results   = [];
    let quotaError  = null;
    for (const sub of subs) {
      if (quotaError) { results.push({ email: sub.email, ok: false, error: quotaError }); continue; }
      if (!await claimDigest(sub.id, skipIfSince)) continue; // unsubscribed or already sent meanwhile
      try {
        const now = standings.get(sub.session_id);
        let climb = null;
        // Only their own rating counts as moving up, not other people leaving the list
        if (open && now && sub.last_rank && now.rank < sub.last_rank && now.count > sub.last_count) {
          climb = {
            rank: now.rank, places: sub.last_rank - now.rank, count: now.count, added: now.count - sub.last_count,
            joke: await getWelcomeJoke(sub.session_id, jokes.map(j => j.id))
          };
        }
        await sendDigestEmail(sub, jokes, base, climb);
        results.push({ email: sub.email, ok: true });
        await saveDigestStanding(sub.id, now);
      } catch (err) {
        results.push({ email: sub.email, ok: false, error: err.message });
        if (/quota_exceeded/.test(err.code)) quotaError = err.message; // no point trying the rest
        // Refused for now, so it can be tried again. After a timeout it may have gone out: leave it.
        if (err.status === 429 || err.status >= 500) await releaseDigest(sub.id, sub.last_digest_at);
      }
      await new Promise(r => setTimeout(r, 150)); // Resend allows 10 requests a second
    }
    return { sent: results.filter(r => r.ok).length, total: results.length, results };
  } finally {
    running = false;
  }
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
    } catch (e) { console.error('[Digest] Weekly email failed:', e.message); }
  };
  check();
  setInterval(check, everyMs);
}

module.exports = { sendDigest, startDigestSchedule };
