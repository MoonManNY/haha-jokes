// Email digest sender — configure via Railway environment variables:
//   SMTP_HOST   e.g. smtp.gmail.com
//   SMTP_PORT   e.g. 587
//   SMTP_SECURE true or false
//   SMTP_USER   your sending email address
//   SMTP_PASS   your app password or SMTP password
//   APP_URL     e.g. https://haha.com (used in email links)

const nodemailer = require('nodemailer');

function getTransport() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error(
      'Email not configured. Set SMTP_HOST, SMTP_USER, SMTP_PASS in Railway environment variables.'
    );
  }
  return nodemailer.createTransport({
    host:   process.env.SMTP_HOST,
    port:   parseInt(process.env.SMTP_PORT  || '587'),
    secure: process.env.SMTP_SECURE === 'true',
    auth:   { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}

function isEmailConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function jokeBlock(j, rank) {
  const title    = String(j.title || j.category).replace(/</g,'&lt;');
  const story    = j.story.split('\n\n')[0].replace(/</g,'&lt;').replace(/\n/g,'<br>');
  const punchline = String(j.punchline).replace(/</g,'&lt;');
  const base     = process.env.APP_URL || '';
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

async function sendDigest(subscribers, topJokes) {
  const transport  = getTransport();
  const base       = process.env.APP_URL || '';
  const jokesHtml  = topJokes.slice(0, 5).map((j, i) => jokeBlock(j, i + 1)).join('');

  const html = `<!DOCTYPE html>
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
    To unsubscribe reply with "unsubscribe".
  </p>
</body>
</html>`;

  const results = [];
  for (const sub of subscribers) {
    try {
      await transport.sendMail({
        from:    `HaHa.com <${process.env.SMTP_USER}>`,
        to:      sub.email,
        subject: "This Week's Funniest Jokes on HaHa.com",
        html
      });
      results.push({ email: sub.email, ok: true });
    } catch (err) {
      results.push({ email: sub.email, ok: false, error: err.message });
    }
  }
  return results;
}

async function sendRestoreCode(email, code) {
  await getTransport().sendMail({
    from:    `HaHa.com <${process.env.SMTP_USER}>`,
    to:      email,
    subject: 'Your HaHa.com restore code',
    text:    `Your code to restore your HaHa.com progress is: ${code}\n\n` +
             `It works once and expires in 15 minutes.\n` +
             `If you didn't ask for this, you can ignore this email.`
  });
}

module.exports = { sendDigest, sendRestoreCode, isEmailConfigured };
