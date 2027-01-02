// Sends email through Resend's HTTPS API (Railway blocks SMTP on its cheaper plans).
// Configure via Railway environment variables:
//   RESEND_API_KEY  required — a Resend key with "Sending access"
//   EMAIL_FROM      optional — sender; its domain must be verified in Resend
//   APP_URL         optional — e.g. https://haha.com (used in email links)

const { plain } = require('./share-image');
const { weeklyEmail } = require('./weekly-email');
const { asShown } = require('./whole');
const { dadEmail } = require('./dad-email');
const { HAHA } = require('./brands');
const mailbag = require('./mailbag');

const DEFAULT_FROM = 'HaHa.com <jokes@mail.haha.com>';

function isEmailConfigured() {
  return !!process.env.RESEND_API_KEY;
}

// kind: 'login' and 'welcome' have emails kept for them (mailbag.js)
async function sendEmail(message, kind = 'other') {
  if (!isEmailConfigured()) {
    throw new Error('Email not configured. Set RESEND_API_KEY in Railway environment variables.');
  }
  const booked = await mailbag.book(kind);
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
    await mailbag.unbook(booked);
    const body = await res.json().catch(() => ({}));
    const err  = new Error(body.message || `Resend returned ${res.status}`);
    err.code   = body.name;
    err.status = res.status;
    throw err;
  }
}

const fromBrand = brand => brand.from ? { from: brand.from } : {};

const html = s => String(s).replace(/</g, '&lt;').replace(/\n/g, '<br>');

// A joke with buttons that save a rating for the person the token belongs to
const rateUrl = (base, token, joke, rating) => `${base}/rate/${token}/${joke.id}/${rating}`;
// note: a short line under the buttons
function rateableJoke(joke, base, token, heading, note = '') {
  const button = (rating, label) =>
    `<a href="${rateUrl(base, token, joke, rating)}" style="display:inline-block;margin:4px;padding:10px 16px;border:1px solid #55557a;border-radius:50px;color:#fff;font-size:14px;font-weight:700;text-decoration:none">${label}</a>`;
  joke = asShown(joke);
  return `
    <div style="margin:32px 0 0;padding:20px;background:#1a1a2e;border-radius:12px;border-left:4px solid #ff3c6e;text-align:left">
      <div style="font-size:12px;color:#a594ff;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px">${heading}</div>
      <div style="color:#d0d0e0;font-size:15px;line-height:1.7;margin-bottom:12px">${html(joke.story)}</div>
      ${joke.punchline ? `<div style="color:#ffb347;font-size:15px;line-height:1.6;font-style:italic;font-weight:700">${html(joke.punchline)}</div>` : ''}
      <div style="text-align:center;margin-top:20px">
        ${button('really', '&#x1F923; Really Funny')}${button('funny', '&#x1F604; Funny')}${button('not', '&#x1F611; Not Funny')}
      </div>${note ? `
      <div style="text-align:center;margin-top:12px;color:#b8b8cc;font-size:13px">${note}</div>` : ''}
    </div>`;
}

// The weekly email for one subscriber (weekly-email.js). email: its jokes and subject (weekly.js).
// climb: set when they moved up the leaderboard; its joke may be null.
async function sendDigestEmail(sub, email, base, climb, campaign) {
  const unsubscribeUrl = `${base}/unsubscribe/${sub.unsub_token}`;
  await sendEmail({
    to:      [sub.email],
    headers: {
      'List-Unsubscribe':      `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    },
    ...weeklyEmail({ base, email, sub, climb, campaign })
  });
}

// The same email to one address, for John to look at. Its buttons save nothing.
async function sendTestDigest(to, email, base, campaign) {
  const { subject, ...rest } = weeklyEmail({ base, email, campaign });
  await sendEmail({ to: [to], ...rest, subject: `Test: ${subject}` });
}

const RATING_CONFIRMS = 'Rating this joke also signs you up for the weekly email';

// Welcome email for a digest signup. The digest only starts once the link is confirmed or the joke rated.
// base: the site's address. joke may be null.
async function sendWelcome(email, base, token, joke) {
  const confirmUrl = `${base}/confirm/${token}`;
  joke = asShown(joke);
  const jokeText = joke ? `Here's one to start with:\n\n${plain(joke.story)}\n\n${joke.punchline && plain(joke.punchline) + '\n\n'}` +
    `Rate it (${RATING_CONFIRMS}):\nReally funny: ${rateUrl(base, token, joke, 'really')}\nFunny: ${rateUrl(base, token, joke, 'funny')}\nNot funny: ${rateUrl(base, token, joke, 'not')}\n\n` : '';
  const jokeHtml = joke ? rateableJoke(joke, base, token, "Here's one to start with", RATING_CONFIRMS) : '';
  await sendEmail({
    to:      [email],
    subject: 'Welcome to HaHa.com! Please confirm your email',
    text:    `Welcome to HaHa.com!\n\n` +
             `Please confirm that you'd like the 5 funniest jokes in your inbox every week:\n${confirmUrl}\n\n` +
             jokeText +
             `Didn't sign up? Either someone mistyped their email, or a friend thinks you've been a little stiff ` +
             `lately and could use some weekly humor. We're not taking sides.\n\n` +
             `Ignore this email and we won't sign you up. Your friend may still have concerns.`,
    html: `<!DOCTYPE html>
<html>
<body style="background:#08080f;padding:32px 16px;margin:0">
  <div style="max-width:520px;margin:0 auto;text-align:center;font-family:system-ui,sans-serif">
    <div style="font-size:52px">&#x1F602;</div>
    <h1 style="color:#fff;font-size:26px;margin:8px 0 16px">Welcome to HaHa.com!</h1>
    <p style="color:#b8b8cc;font-size:16px;line-height:1.6;margin:0 0 28px">
      One quick step: please confirm that you'd like the 5 funniest jokes in your inbox every week.
    </p>
    <a href="${confirmUrl}" style="display:inline-block;background:#ff3c6e;color:#fff;text-decoration:none;padding:14px 32px;border-radius:50px;font-weight:800;font-size:16px">Confirm my email</a>${jokeHtml}
    <p style="color:#8888a8;font-size:13px;line-height:1.6;margin:32px 0 0">
      Didn't sign up? Either someone mistyped their email, or a friend thinks you've been a little stiff lately and could use some weekly humor. We're not taking sides.<br><br>
      Ignore this email and we won't sign you up. Your friend may still have concerns.
    </p>
  </div>
</body>
</html>`
  }, 'welcome');
}

// animal: what an icon on an iPhone shows while it waits. It isn't in the email: only the icon knows it.
// dad: asked for on /dad, so the link leads back there.
async function sendLoginLink(email, base, token, animal, dad, brand = HAHA, daily = false) {
  const look = brand === HAHA ? { back: '#08080f', soft: '#b8b8cc', faint: '#8888a8', button: '#ff3c6e', face: '&#x1F602;' }
    : { back: '#245a61', soft: '#ffffff', faint: '#d5e3e4', button: '#b8262b', face: '&#x1F468;' };
  const url = `${base}/login/${token}${dad ? '?to=dad' : ''}`;
  const where = animal ? 'Then tap the animal your HaHa.com icon is showing.' : 'Open it on the device you want to use.';
  await sendEmail({
    ...fromBrand(brand),
    to:      [email],
    subject: `Your ${brand.name} login link`,
    text:    `${daily ? 'Click to log in and get a dad joke by email every morning' : `Click to log in to ${brand.name}`}:\n${url}\n\n` +
             `The link works once, for the next hour. ${where}\n\n` +
             `Didn't ask for this? You can ignore this email.`,
    html: `<!DOCTYPE html>
<html>
<body style="background:${look.back};padding:32px 16px;margin:0">
  <div style="max-width:520px;margin:0 auto;text-align:center;font-family:system-ui,sans-serif">
    <div style="font-size:52px">${look.face}</div>
    <h1 style="color:#fff;font-size:26px;margin:8px 0 16px">Log in to ${brand.name}</h1>
    <p style="color:${look.soft};font-size:16px;line-height:1.6;margin:0 0 28px">
      ${daily ? 'One click, and Dad emails you a joke every morning. You can stop him any time.' : dad ? 'Dad is holding the garage door open for you.' : 'Your jokes and streak are waiting.'}
    </p>
    <a href="${url}" style="display:inline-block;background:${look.button};color:#fff;text-decoration:none;padding:14px 40px;border-radius:50px;font-weight:800;font-size:16px">${daily ? 'Log in and start' : 'Log in'}</a>
    <p style="color:${look.faint};font-size:13px;line-height:1.6;margin:32px 0 0">
      The link works once, for the next hour. ${where}<br>
      Didn't ask for this? You can ignore this email.
    </p>
  </div>
</body>
</html>`
  }, 'login');
}

// A joke somebody sends to a friend. sender: the nickname of a logged-in visitor. Their address
// stays private, so it is not in here either, and neither is anything else they typed.
// Built from tables with plain colors behind the gradients, because Outlook knows little else.
// pageUrl: the page with the jokes the sender liked, if they have one.
async function sendJokeToFriend(to, sender, joke, base, token, pageUrl) {
  joke = asShown(joke);
  const safe  = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lines = s => safe(String(s).trim()).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
  const stopUrl = `${base}/unsubscribe/friend/${token}`;
  const feltUrl = rating => `${base}/?felt=${rating}&from=${token}`;
  const joinUrl = `${base}/?join=1`;
  const setupSize = plain(joke.story).length < 160 ? 23 : 18;
  const cell = (url, label, color, pad = 34) => `<td bgcolor="${color}" style="border-radius:50px"><a href="${url.replace(/&/g, '&amp;')}" style="display:inline-block;padding:15px ${pad}px;white-space:nowrap;color:#ffffff;font-size:17px;font-weight:800;text-decoration:none">${label}</a></td>`;
  const buttons = cells => `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr>
          ${cells}
        </tr></table>`;
  await sendEmail({
    to:      [to],
    subject: `${sender} sent you a joke 😂`,
    headers: {
      'List-Unsubscribe':      `<${stopUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    },
    text: `${sender} thought this would make you laugh:\n\n` +
          `${plain(joke.story)}\n\n${joke.punchline && plain(joke.punchline) + '\n\n'}` +
          `Did it? Tap one and get another joke:\nFunny: ${feltUrl('funny')}\nNot funny: ${feltUrl('not')}\n\n` +
          (pageUrl ? `See the jokes ${sender} likes: ${pageUrl}\n\n` : '') +
          `Join HaHa.com for free and get the 5 funniest jokes every week: ${joinUrl}\n\n` +
          `You got this one email because ${sender} typed in your address. You are not signed up for anything. Nobody reads replies to this email.\n` +
          `Never get jokes from friends through HaHa.com again: ${stopUrl}`,
    html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"></head>
<body style="margin:0;padding:0;background:#08080f">
<div style="display:none;max-height:0;overflow:hidden">Careful if you're drinking something.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#08080f" style="font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif"><tr><td align="center" style="padding:32px 14px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px">
    <tr><td align="center" style="padding-bottom:26px">
      <div style="font-size:54px;line-height:1.2">&#x1F602;</div>
      <h1 style="margin:10px 0 6px;color:#ffffff;font-size:27px;line-height:1.3">${safe(sender)} sent you a joke</h1>
      <div style="color:#b8b8cc;font-size:16px">through HaHa.com, because you should laugh today.</div>
    </td></tr>
    <tr><td bgcolor="#ff3c6e" style="height:6px;line-height:6px;font-size:0;border-radius:20px 20px 0 0;background-image:linear-gradient(90deg,#7b61ff,#ff3c6e,#ffb347)">&nbsp;</td></tr>
    <tr><td bgcolor="#1a1a34" style="padding:32px 28px 34px;border-radius:0 0 20px 20px">
      <div style="color:#ffffff;font-size:${setupSize}px;line-height:1.6">${lines(joke.story)}</div>
      ${!joke.punchline ? '<div style="height:30px"></div>' : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 30px"><tr>
        <td bgcolor="#ffb347" style="padding:20px 22px;border-radius:14px;color:#2a1600;font-size:20px;font-weight:800;line-height:1.5">${lines(joke.punchline)}</td>
      </tr></table>`}
      <div style="color:#ffffff;font-size:16px;font-weight:700;text-align:center;padding-bottom:14px">Did it make you laugh?</div>
      ${buttons(`${cell(feltUrl('funny'), '&#x1F602; Funny', '#ff3c6e', 24)}<td width="10" style="width:10px;font-size:0">&nbsp;</td>${cell(feltUrl('not'), '&#x1F610; Not funny', '#3a3a66', 20)}`)}${pageUrl ? `
      <div style="padding-top:22px;text-align:center"><a href="${pageUrl}" style="color:#b8a9ff;font-size:16px;font-weight:700">See the jokes ${safe(sender)} likes</a></div>` : ''}
    </td></tr>
    <tr><td align="center" style="padding:34px 16px 30px">
      <div style="color:#ffffff;font-size:20px;font-weight:800;margin-bottom:8px">Want more where that came from?</div>
      <div style="color:#b8b8cc;font-size:16px;line-height:1.6;margin-bottom:20px">Join HaHa.com for free and get the 5 funniest jokes in your inbox every week.</div>
      ${buttons(cell(joinUrl, 'Join for free', '#6a4ff0'))}
    </td></tr>
    <tr><td align="center" style="border-top:1px solid #2a2a44;padding:22px 10px 0;color:#8f8fae;font-size:13px;line-height:1.7">
      You got this one email because ${safe(sender)} typed in your address. You are not signed up for anything. Nobody reads replies to this email.<br>
      <a href="${stopUrl}" style="color:#a594ff">Don't send me jokes from friends</a>
    </td></tr>
  </table>
</td></tr></table>
</body>
</html>`
  });
}

// The same from /dad, with Dad in it
const sendDadJoke = (to, sender, joke, base, token, brand = HAHA) => sendEmail({ to: [to], ...fromBrand(brand), ...dadEmail(sender, joke, base, token, brand) });

module.exports = { sendEmail, sendJokeToFriend, sendDadJoke, sendDigestEmail, sendTestDigest, sendWelcome, sendLoginLink, isEmailConfigured };
