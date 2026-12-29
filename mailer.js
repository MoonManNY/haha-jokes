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
    err.status = res.status;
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

const html = s => String(s).replace(/</g, '&lt;').replace(/\n/g, '<br>');

// A joke with buttons that save a rating for the person the token belongs to
const rateUrl = (base, token, joke, rating) => `${base}/rate/${token}/${joke.id}/${rating}`;
function rateableJoke(joke, base, token, heading) {
  const button = (rating, label) =>
    `<a href="${rateUrl(base, token, joke, rating)}" style="display:inline-block;margin:4px;padding:10px 16px;border:1px solid #55557a;border-radius:50px;color:#fff;font-size:14px;font-weight:700;text-decoration:none">${label}</a>`;
  return `
    <div style="margin:32px 0 0;padding:20px;background:#1a1a2e;border-radius:12px;border-left:4px solid #ff3c6e;text-align:left">
      <div style="font-size:12px;color:#a594ff;text-transform:uppercase;letter-spacing:1px;margin-bottom:10px">${heading}</div>
      <div style="color:#d0d0e0;font-size:15px;line-height:1.7;margin-bottom:12px">${html(joke.story)}</div>
      <div style="color:#ffb347;font-size:15px;line-height:1.6;font-style:italic;font-weight:700">${html(joke.punchline)}</div>
      <div style="text-align:center;margin-top:20px">
        ${button('really', '&#x1F923; Really Funny')}${button('funny', '&#x1F604; Funny')}${button('not', '&#x1F611; Not Funny')}
      </div>
    </div>`;
}

// The weekly email for one subscriber. base: the site's address, used for links.
// climb: set when they moved up the leaderboard; its joke may be null.
async function sendDigestEmail(sub, jokes, base, climb) {
  const unsubscribeUrl = `${base}/unsubscribe/${sub.unsub_token}`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const climbHtml = climb ? `
  <div style="margin:0 0 36px;padding:28px 16px;background:#15152a;border:1px solid #ffb347;border-radius:16px;text-align:center;font-family:system-ui,sans-serif">
    <div style="font-size:44px">&#x1F3C6;</div>
    <h2 style="color:#fff;font-size:24px;margin:8px 0 12px">You're now #${climb.rank}!</h2>
    <p style="color:#d0d0e0;font-size:16px;line-height:1.6;margin:0">
      Congratulations, you moved up ${plural(climb.places, 'place')} on the leaderboard.
      You rated ${plural(climb.added, 'more joke')} since your last email, ${climb.count} in all.
    </p>${climb.joke && sub.confirm_token ? rateableJoke(climb.joke, base, sub.confirm_token, 'Your prize: a bonus joke') : ''}
    <p style="margin:24px 0 0"><a href="${base}/leaderboard" style="color:#a594ff;font-size:15px;font-weight:700">See the leaderboard</a></p>
  </div>` : '';
  await sendEmail({
    to:      [sub.email],
    subject: climb ? `You moved up to #${climb.rank} on HaHa.com!` : "This Week's Funniest Jokes on HaHa.com",
    headers: {
      'List-Unsubscribe':      `<${unsubscribeUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    },
    html: `<!DOCTYPE html>
<html>
<body style="background:#08080f;padding:32px 16px;max-width:600px;margin:0 auto">${climbHtml}
  <div style="text-align:center;margin-bottom:28px">
    <div style="font-size:52px">&#x1F602;</div>
    <h1 style="color:#fff;font-size:26px;margin:8px 0;font-family:system-ui,sans-serif">This Week's Funniest Jokes</h1>
    <p style="color:#8888a8;font-size:14px;font-family:system-ui,sans-serif">
      Picked from the jokes HaHa.com visitors like most.
    </p>
  </div>
  ${jokes.map((j, i) => jokeBlock(j, i + 1, base)).join('')}
  <hr style="border:none;border-top:1px solid #222;margin:32px 0">
  <p style="color:#8888a8;font-size:12px;text-align:center;font-family:system-ui,sans-serif">
    You subscribed at <a href="${base}" style="color:#a594ff">HaHa.com</a>.
    <a href="${unsubscribeUrl}" style="color:#a594ff">Unsubscribe</a>
  </p>
</body>
</html>`
  });
}

// Welcome email for a digest signup. The digest only starts once the link is confirmed.
// base: the site's address. joke may be null.
async function sendWelcome(email, base, token, joke) {
  const confirmUrl = `${base}/confirm/${token}`;
  // Imported jokes can contain entities, which plain text would show as they are
  const plain = s => String(s).replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const jokeText = joke ? `Here's one to start with:\n\n${plain(joke.story)}\n\n${plain(joke.punchline)}\n\n` +
    `Rate it:\nReally funny: ${rateUrl(base, token, joke, 'really')}\nFunny: ${rateUrl(base, token, joke, 'funny')}\nNot funny: ${rateUrl(base, token, joke, 'not')}\n\n` : '';
  const jokeHtml = joke ? rateableJoke(joke, base, token, "Here's one to start with") : '';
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
  });
}

async function sendLoginLink(email, base, token) {
  const url = `${base}/login/${token}`;
  await sendEmail({
    to:      [email],
    subject: 'Your HaHa.com login link',
    text:    `Click to log in to HaHa.com:\n${url}\n\n` +
             `The link works once, for the next hour. Open it on the device you want to use.\n\n` +
             `Didn't ask for this? You can ignore this email.`,
    html: `<!DOCTYPE html>
<html>
<body style="background:#08080f;padding:32px 16px;margin:0">
  <div style="max-width:520px;margin:0 auto;text-align:center;font-family:system-ui,sans-serif">
    <div style="font-size:52px">&#x1F602;</div>
    <h1 style="color:#fff;font-size:26px;margin:8px 0 16px">Log in to HaHa.com</h1>
    <p style="color:#b8b8cc;font-size:16px;line-height:1.6;margin:0 0 28px">
      Your jokes and streak are waiting.
    </p>
    <a href="${url}" style="display:inline-block;background:#ff3c6e;color:#fff;text-decoration:none;padding:14px 40px;border-radius:50px;font-weight:800;font-size:16px">Log in</a>
    <p style="color:#8888a8;font-size:13px;line-height:1.6;margin:32px 0 0">
      The link works once, for the next hour. Open it on the device you want to use.<br>
      Didn't ask for this? You can ignore this email.
    </p>
  </div>
</body>
</html>`
  });
}

module.exports = { sendDigestEmail, sendWelcome, sendLoginLink, isEmailConfigured };
