// The email with a dad joke that a visitor of /dad sends to somebody, usually their dad. Dad asks the question,
// waits while you scroll past him, and has the punchline underneath. Its picture is public/email/dad.png.
// Same rules as the joke email in mailer.js: the sender's nickname, never their address, and nothing they typed.
// Built from tables with plain colors, because Outlook knows little else.
const { plain } = require('./share-image');
const { asShown } = require('./whole');
const { HAHA } = require('./brands');

const SLAB = "Rockwell,'Roboto Slab','Bookman Old Style',Georgia,serif";

function dadEmail(sender, joke, base, token, brand = HAHA) {
  joke = asShown(joke);
  const safe  = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lines = s => safe(String(s).trim()).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
  const stopUrl = `${base}/unsubscribe/friend/${token}`;
  const feltUrl = rating => `${base}${brand.dad}?felt=${rating}&from=${token}`;
  const moreUrl = `${base}${brand.dad}`;
  const size = plain(joke.story).length < 160 ? 25 : 19;
  const button = (url, label, color, ink, pad) => `<td bgcolor="${color}" style="border-radius:10px"><a href="${url.replace(/&/g, '&amp;')}" style="display:inline-block;padding:15px ${pad}px;white-space:nowrap;color:${ink};font-size:18px;font-weight:bold;text-decoration:none">${label}</a></td>`;
  const row = cells => `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr>${cells}</tr></table>`;
  return {
    subject: `${sender} sent you a dad joke`,
    headers: {
      'List-Unsubscribe':      `<${stopUrl}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'
    },
    text: `${sender} sent you a dad joke. Sorry.\n\n` +
          `${plain(joke.story)}\n\n${joke.punchline && `(Take your time. Dad has all day.)\n\n${plain(joke.punchline)}\n\n`}` +
          `Was it funny? Tap one and ${sender} finds out if you laughed:\nFunny: ${feltUrl('funny')}\nNot funny: ${feltUrl('not')}\n\n` +
          `See more dad jokes: ${moreUrl}\n\n` +
          `You got this one email because ${sender} typed in your address. You are not signed up for anything. Nobody reads replies to this email.\n` +
          `Never get jokes from friends through ${brand.name} again: ${stopUrl}`,
    html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#245a61">
<!-- The blanks keep the punchline out of the line that an inbox shows next to the subject -->
<div style="display:none;max-height:0;overflow:hidden">He has been waiting all day to tell it.${'&#847;&zwnj;&nbsp;'.repeat(120)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#245a61" style="font-family:${SLAB}"><tr><td align="center" style="padding:28px 12px 36px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px">
    <tr><td align="center" style="padding:0 6px 22px">
      <h1 style="margin:0 0 4px;color:#ffffff;font-size:29px;line-height:1.25">${safe(sender)} sent you a dad joke</h1>
      <div style="color:#ffffff;font-size:18px">Sorry in advance.</div>
    </td></tr>
    <tr><td bgcolor="#fffdf6" style="padding:28px 24px;border-radius:18px;color:#1f2a2c;font-size:${size}px;line-height:1.4">${lines(joke.story)}</td></tr>
    <tr><td style="font-size:0;line-height:0"><img src="${base}/email/dad.png" width="540" alt="Dad waits while you think about it." style="display:block;width:100%;max-width:540px;height:auto;border:0;color:#ffffff;font-size:18px;line-height:1.5"></td></tr>
    ${!joke.punchline ? '' : `<tr><td bgcolor="#f6c915" align="center" style="padding:24px 22px;color:#1f2a2c;font-size:24px;font-weight:bold;line-height:1.35">${lines(joke.punchline)}</td></tr>`}
    <tr><td bgcolor="#1f4c52" align="center" style="padding:28px 14px 32px;border-radius:0 0 18px 18px">
      <div style="color:#ffffff;font-size:20px;font-weight:bold;padding-bottom:16px">Did you groan?</div>
      ${row(`${button(feltUrl('funny'), 'It was funny', '#b8262b', '#ffffff', 24)}<td width="10" style="width:10px;font-size:0">&nbsp;</td>${button(feltUrl('not'), 'Not funny', '#ffffff', '#1f2a2c', 20)}`)}
      <div style="color:#ffffff;font-size:16px;line-height:1.5;padding-top:14px">${safe(sender)} finds out if you laughed, and never if you didn't.</div>
    </td></tr>
    <tr><td align="center" style="padding:32px 10px 30px">
      <div style="color:#ffffff;font-size:22px;font-weight:bold;padding-bottom:6px">He knows more of them.</div>
      <div style="color:#ffffff;font-size:17px;line-height:1.5;padding-bottom:20px">He tells them out loud, too. Nobody has managed to stop him.</div>
      ${row(button(moreUrl, 'See more dad jokes', '#f6c915', '#1f2a2c', 30))}
    </td></tr>
    <tr><td align="center" style="border-top:1px solid #4d7a80;padding:20px 8px 0;color:#d5e3e4;font-size:14px;line-height:1.6">
      <a href="${base}" style="color:#ffffff;font-size:20px;font-weight:bold;text-decoration:none">${brand === HAHA ? '&#x1F602; ' : ''}${brand.name}</a><br><br>
      You got this one email because ${safe(sender)} typed in your address. You are not signed up for anything. Nobody reads replies to this email.<br>
      <a href="${stopUrl}" style="color:#ffffff">Don't send me jokes from friends</a>
    </td></tr>
  </table>
</td></tr></table>
</body>
</html>`
  };
}

// ── The joke that comes every morning ─────────────────────────
// Today's joke is all there, with the punchline under Dad's picture. A second joke has only its question: Dad finishes
// it on his page, and going there counts for the days in a row. John's choice, January 2, 2027.
const SUBJECTS = ["He's been up since five.", "He's been rehearsing it.", "He's already laughing.", 'He says this is the good one.',
  'Your mother has heard it.', 'He told it to the mailman.', 'The dog liked it.'];

// days: what getDays in dad-daily.js says about this person
function streakLine({ row, top }) {
  if (!row) return ['Day 1 starts today.', 'Stop by for a joke, come back tomorrow, and Dad starts counting.'];
  const next = `Stop by for a joke today and it's ${row + 1}.`;
  return [row === 1 ? 'You heard one yesterday.' : `${row} days in a row.`,
    top ? `${next} You're in the top ${top}% of everybody who puts up with Dad.` : row < 3 ? next : `${next} Dad brings it up at dinner parties.`];
}

function dailyEmail({ joke, second = null, base, token, brand = HAHA, day, days }) {
  joke = asShown(joke);
  const safe  = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const lines = s => safe(String(s).trim()).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
  const stopUrl = `${base}/unsubscribe/daily/${token}`;
  const pageOf = j => `${base}${brand.dad}?joke=${j.id}&daily=${token}`;
  const hearUrl = `${pageOf(joke)}&play=1`, restUrl = second && `${pageOf(second)}&second=1`;
  const button = (url, text, color) => `<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${color}" style="border-radius:10px"><a href="${url.replace(/&/g, '&amp;')}" style="display:inline-block;padding:16px 30px;color:#1f2a2c;font-size:21px;font-weight:bold;text-decoration:none">${text}</a></td></tr></table>`;
  const date = new Date(day + 'T12:00:00Z'), weekday = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const [streak, more] = streakLine(days);
  // The last seven days, today at the end and still open
  const week = days.week.map((done, i) => `<td width="40" height="40" align="center" bgcolor="${done ? '#f6c915' : '#245a61'}" style="width:40px;height:40px;border-radius:8px;${done ? '' : 'border:2px dashed #7fa3a7;'}color:${done ? '#1f2a2c' : '#ffffff'};font-size:${i === 6 && !done ? 13 : 18}px;font-weight:bold">${done ? '&#10003;' : i === 6 ? 'today' : '&nbsp;'}</td>`)
    .join('<td width="6" style="width:6px;font-size:0">&nbsp;</td>');
  return {
    subject: `${weekday}'s dad joke. ${SUBJECTS[Math.floor(date / 864e5) % SUBJECTS.length]}`,
    headers: { 'List-Unsubscribe': `<${stopUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    text: `Good morning. It's Dad.\n\n${plain(joke.story)}\n\n` +
          `${joke.punchline && `(Take your time. Dad has all day.)\n\n.\n\n.\n\n.\n\n${plain(joke.punchline)}\n\n`}` +
          `Hear Dad tell it: ${hearUrl}\n\n` +
          `${second ? `One more. Dad only finishes this one in person.\n\n${plain(second.story)}\n\nGet the punchline: ${restUrl}\n\n` : ''}${streak} ${more}\n\n` +
          `You get one dad joke every morning because you asked for it. Nobody reads replies to this email.\nStop the daily joke: ${stopUrl}`,
    html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#245a61">
<div style="display:none;max-height:0;overflow:hidden">He put on a clean cap for this.${'&#847;&zwnj;&nbsp;'.repeat(120)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#245a61" style="font-family:${SLAB}"><tr><td align="center" style="padding:28px 12px 36px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px">
    <tr><td align="center" style="padding:0 6px 22px">
      <h1 style="margin:0 0 4px;color:#ffffff;font-size:29px;line-height:1.25">Good morning. It's Dad.</h1>
      <div style="color:#ffffff;font-size:18px">Here's your joke for ${weekday}.</div>
    </td></tr>
    <tr><td bgcolor="#fffdf6" style="padding:28px 24px;border-radius:18px;color:#1f2a2c;font-size:${plain(joke.story).length < 160 ? 25 : 19}px;line-height:1.4">${lines(joke.story)}</td></tr>
    <tr><td style="font-size:0;line-height:0"><img src="${base}/email/dad.png" width="540" alt="Dad waits while you think about it." style="display:block;width:100%;max-width:540px;height:auto;border:0;color:#ffffff;font-size:18px;line-height:1.5"></td></tr>
    ${!joke.punchline ? '' : `<tr><td bgcolor="#f6c915" align="center" style="padding:24px 22px;color:#1f2a2c;font-size:24px;font-weight:bold;line-height:1.35">${lines(joke.punchline)}</td></tr>`}
    <tr><td bgcolor="#1f4c52" align="center" style="padding:24px 16px 28px">${button(hearUrl, 'Hear Dad tell it', '#ffffff')}</td></tr>
    ${!second ? '' : `<tr><td bgcolor="#1f4c52" align="center" style="padding:0 16px 30px">
      <div style="border-top:2px dashed #7fa3a7;padding:24px 0 16px;color:#ffffff;font-size:17px;line-height:1.5"><b style="color:#f6c915;font-size:23px">One more.</b><br>Dad only finishes this one in person.</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="#fffdf6" style="padding:22px 20px;border-radius:14px;color:#1f2a2c;font-size:${plain(second.story).length < 160 ? 22 : 18}px;line-height:1.4">${lines(second.story)}</td></tr></table>
      <div style="height:18px;line-height:18px;font-size:0">&nbsp;</div>
      ${button(restUrl, 'Get the punchline', '#f6c915')}
    </td></tr>`}
    <tr><td bgcolor="#173f45" align="center" style="padding:24px 12px 28px;border-radius:0 0 18px 18px">
      <div style="color:#f6c915;font-size:23px;font-weight:bold;padding-bottom:14px">${streak}</div>
      <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr>${week}</tr></table>
      <div style="color:#ffffff;font-size:17px;line-height:1.5;padding-top:14px">${more}</div>
    </td></tr>
    <tr><td align="center" style="padding:28px 8px 0;color:#d5e3e4;font-size:14px;line-height:1.6">
      <a href="${base}${brand.dad}" style="color:#ffffff;font-size:20px;font-weight:bold;text-decoration:none">${brand === HAHA ? '&#x1F602; ' : ''}${brand.name}</a><br><br>
      You get one dad joke every morning because you asked for it. Nobody reads replies to this email.<br>
      <a href="${stopUrl}" style="color:#ffffff">Stop the daily joke</a>
    </td></tr>
  </table>
</td></tr></table>
</body>
</html>`
  };
}

module.exports = { dadEmail, dailyEmail, streakLine };
