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

module.exports = { dadEmail };
