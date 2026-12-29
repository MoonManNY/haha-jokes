// Sends email through Resend's HTTPS API (Railway blocks SMTP on its cheaper plans).
// Configure via Railway environment variables:
//   RESEND_API_KEY  required — a Resend key with "Sending access"
//   EMAIL_FROM      optional — sender; its domain must be verified in Resend
//   APP_URL         optional — e.g. https://haha.com (used in email links)

const DEFAULT_FROM = 'HaHa.com <jokes@mail.haha.com>';

function isEmailConfigured() {
  return !!process.env.RESEND_API_KEY;
}

async function sendEmail(message) {
  if (!isEmailConfigured()) {
    throw new Error('Email not configured. Set RESEND_API_KEY in Railway environment variables.');
  }
  const res = await fetch(process.env.RESEND_API_URL || 'https://api.resend.com/emails', {
    method:  'POST',
    headers: {
      Authorization:  `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'User-Agent':   'haha-jokes/1.0'
    },
    body:   JSON.stringify({ from: process.env.EMAIL_FROM || DEFAULT_FROM, ...message }),
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err  = new Error(body.message || `Resend returned ${res.status}`);
    err.code   = body.name;
    throw err;
  }
}

function jokeBlock(j, rank, base) {
  const title    = String(j.title || j.category).replace(/</g,'&lt;');
  const story    = j.story.split('\n\n')[0].replace(/</g,'&lt;').replace(/\n/g,'<br>');
  const punchline = String(j.punchline).replace(/</g,'&lt;');
  return `
  <div style="margin:20px 0;padding:20px;background:#1a1a2e;border-radius:12px;border-left:4px solid #ff3c6e;font-family:system-ui,sans-serif">
    <div style="font-size:11px;color:#7b61ff;text-transform:uppercase;letter-spacing:1px;margin-bottom:8px">#${rank} &middot; ${String(j.category).replace(/</g,'&lt;')}</div>
    <div style="font-size:18px;font-weight:800;color:#fff;margin-bottom:10px">${title}</div>
    <div style="color:#b0b0cc;line-height:1.7;margin-bottom:12px">${story}</div>
    <div style="color:#ffb347;font-style:italic;border-left:3px solid #ffb347;padding-left:12px;font-weight:700">${punchline}</div>
    <div style="margin-top:14px">
      <a href="${base}/?joke=${j.id}" style="color:#7b61ff;font-size:13px;text-decoration:none">Read on HaHa.com &#8594;</a>
    </div>
  </div>`;
}

// base: the site's address, used for links in the email
async function sendDigest(subscribers, topJokes, base) {
  if (!isEmailConfigured()) throw new Error('Email not configured. Set RESEND_API_KEY in Railway environment variables.');
  const jokesHtml  = topJokes.slice(0, 5).map((j, i) => jokeBlock(j, i + 1, base)).join('');

  const htmlFor = unsubscribeUrl => `<!DOCTYPE html>
<html>
<body style="background:#08080f;padding:32px 16px;max-width:600px;margin:0 auto">
  <div style="text-align:center;margin-bottom:28px">
    <div style="font-size:52px">&#x1F602;</div>
    <h1 style="color:#fff;font-size:26px;margin:8px 0;font-family:system-ui,sans-serif">This Week's Funniest Jokes</h1>
    <p style="color:#7777aa;font-size:14px;font-family:system-ui,sans-serif">
      The HaHa.com community has voted — here are the top jokes of the week.
    </p>
  </div>
  ${jokesHtml}
  <hr style="border:none;border-top:1px solid #222;margin:32px 0">
  <p style="color:#444;font-size:12px;text-align:center;font-family:system-ui,sans-serif">
    You subscribed at <a href="${base}" style="color:#7b61ff">HaHa.com</a>.
    <a href="${unsubscribeUrl}" style="color:#7b61ff">Unsubscribe</a>
  </p>
</body>
</html>`;

  const results = [];
  let quotaError = null;
  for (const sub of subscribers) {
    if (quotaError) { results.push({ email: sub.email, ok: false, error: quotaError }); continue; }
    const unsubscribeUrl = `${base}/unsubscribe/${sub.unsub_token}`;
    try {
      await sendEmail({
        to:      [sub.email],
        subject: "This Week's Funniest Jokes on HaHa.com",
        html:    htmlFor(unsubscribeUrl),
        headers: {
          'List-Unsubscribe':      `<${unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
        }
      });
      results.push({ email: sub.email, ok: true });
    } catch (err) {
      results.push({ email: sub.email, ok: false, error: err.message });
      if (/quota_exceeded/.test(err.code)) quotaError = err.message; // no point trying the rest
    }
    await new Promise(r => setTimeout(r, 150)); // Resend allows 10 requests a second
  }
  return results;
}

async function sendRestoreCode(email, code) {
  await sendEmail({
    to:      [email],
    subject: 'Your HaHa.com restore code',
    text:    `Your code to restore your HaHa.com progress is: ${code}\n\n` +
             `It works once and expires in 15 minutes.\n` +
             `If you didn't ask for this, you can ignore this email.`
  });
}

module.exports = { sendDigest, sendRestoreCode, isEmailConfigured };
