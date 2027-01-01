// How the weekly email looks: a comedy club, John's choice of 2026-12-31. Built from tables with plain colors,
// because mail programs know little else. The stage is a picture, with its words in the alt text.
const { plain } = require('./share-image');
const { safeTitle } = require('./titles');
const { asShown } = require('./whole');
const { audioFor } = require('./joke-audio');
const { videoFor } = require('./joke-video');
const { RATINGS, PREVIEW } = require('./email-rating');

const NIGHT = '#1c0613', VELVET = '#a3123a', GOLD = '#ffcf6b';
const BODY = "'Atkinson Hyperlegible',Verdana,Arial,sans-serif";
const SHOW = "Ultra,Rockwell,Georgia,serif"; // Apple's mail loads Ultra, the others show the next one
const HEAD = `font-family:${SHOW};font-weight:bold;line-height:1.3;margin:0`;
const COUNT = ['No jokes', 'One joke', 'Two jokes', 'Three jokes', 'Four jokes', 'Five jokes', 'Six jokes'];

const safe  = s => plain(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lines = s => safe(String(s).trim()).replace(/\n\s*\n+/g, '<br><br>').replace(/\n/g, '<br>');
const many  = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const titleOf = j => safeTitle(j) || j.category;

const button = (url, label, { back = GOLD, ink = NIGHT, line = back, size = 19, wide = false, pad = '16px 28px' } = {}) =>
  `<table role="presentation" ${wide ? 'width="100%"' : ''} cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${back}" style="border-radius:6px;border:2px solid ${line}"><a href="${safe(url)}" style="display:block;padding:${pad};color:${ink};font-family:${BODY};font-size:${size}px;font-weight:bold;text-decoration:none">${label}</a></td></tr></table>`;
const row = (inner, { back = NIGHT, pad = '40px 32px 0', align = 'left' } = {}) =>
  `<tr><td class="side" bgcolor="${back}" align="${align}" style="padding:${pad};font-family:${BODY};font-size:18px;line-height:1.6;color:#fbeee4">${inner}</td></tr>`;

// sub: the reader, or null for a preview: its rating buttons show everything and save nothing.
// climb: set when they moved up the leaderboard; its joke may be null.
// campaign: the day of the email, so that visits can be counted for each one.
function weeklyEmail({ base, email, sub = null, climb = null, campaign }) {
  const tag = `utm_source=weekly-email&utm_campaign=${campaign}`;
  const site = `${base}/?${tag}`, jokeUrl = j => `${base}/?joke=${j.id}&${tag}`;
  const rate = (j, rating) => `${base}/rate/${sub ? sub.confirm_token : PREVIEW}/${j.id}/${rating}`;
  const stopUrl = sub ? `${base}/unsubscribe/${sub.unsub_token}` : site;
  const { spoken, video } = email, jokes = email.jokes.map(asShown);
  const total = jokes.length + (spoken ? 1 : 0), clip = spoken && audioFor(spoken), film = video && videoFor(video);
  const seconds = clip && many(Math.round(clip.seconds), 'second');
  const headline = `${COUNT[total] || `${total} jokes`} walk${total === 1 ? 's' : ''} into your inbox`;
  const subject = climb ? `You moved up to #${climb.rank} on HaHa.com!` : email.subject;

  // The same three as on the site, side by side, also on a small phone
  const ratings = j => !sub?.confirm_token && sub ? '' : `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px;max-width:440px"><tr>${
    Object.entries(RATINGS).map(([key, [face, name]]) => `<td width="33%" align="center" bgcolor="${NIGHT}" style="border:2px solid #c98a9b;border-radius:8px"><a href="${safe(rate(j, key))}" style="display:block;padding:9px 2px 10px;color:#ffffff;font-family:${BODY};font-size:15px;line-height:1.35;font-weight:bold;text-decoration:none"><span style="font-size:24px">${face}</span><br>${name}</a></td>`)
      .join('<td width="8" style="font-size:0;line-height:0">&nbsp;</td>')}</tr></table>`;
  const jokeRow = (j, title) => row(`<h2 style="${HEAD};font-size:23px;color:#ffffff">${safe(title)}</h2>
    <div style="padding-top:12px">${lines(j.story)}</div>${j.punchline ? `
    <div style="padding-top:18px;font-size:22px;line-height:1.45;font-weight:bold;color:${GOLD}">${lines(j.punchline)}</div>` : ''}
    ${ratings(j)}`);

  const climbRows = !climb ? '' : row(`<h2 style="${HEAD};font-size:28px;color:${GOLD}">You're now #${climb.rank}!</h2>
    <div style="padding:12px 0 22px">Congratulations, you moved up ${many(climb.places, 'place')} on the leaderboard. You rated ${many(climb.added, 'more joke')} since your last email, ${climb.count} in all.</div>
    <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td>${button(`${base}/leaderboard?${tag}`, 'See the leaderboard', { size: 17, pad: '12px 24px' })}</td></tr></table>`,
    { pad: '38px 32px 34px', align: 'center' }) + (climb.joke ? jokeRow(asShown(climb.joke), 'Your prize: a bonus joke') + row('&nbsp;', { pad: '14px 0' }) : '');

  const stage = total === 5
    ? `<tr><td bgcolor="${NIGHT}" style="font-size:0;line-height:0"><img src="${base}/email/stage.png" width="640" alt="${headline}" style="display:block;width:100%;height:auto;border:0;${HEAD};font-size:30px;color:${GOLD};text-align:center"></td></tr>`
    : row(`<h1 style="${HEAD};font-size:36px;color:${GOLD}">${headline}</h1>`, { align: 'center' });

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<title>${safe(subject)}</title>
<style>@font-face{font-family:Ultra;font-weight:bold;src:url(${base}/looks/ultra.woff2) format('woff2')}
@font-face{font-family:'Atkinson Hyperlegible';src:url(${base}/looks/atkinson.woff2) format('woff2')}
@media(max-width:480px){.side{padding-left:22px!important;padding-right:22px!important}}</style></head>
<body style="margin:0;padding:0;background:#120309">
<div style="display:none;max-height:0;overflow:hidden">${spoken ? 'One of them talks.' : 'Fresh from HaHa.com.'}${'&#847;&zwnj;&nbsp;'.repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#120309"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:640px">
${climbRows}${stage}
${row(spoken ? 'One of them talks.' : 'Fresh from HaHa.com.', { pad: '6px 32px 38px', align: 'center' })}
${spoken ? row(`<h2 style="${HEAD};font-size:25px;color:#ffffff">${safe(titleOf(spoken))}</h2>
    <div style="padding:14px 0 26px;font-size:19px;color:#ffffff">${lines(spoken.story)}</div>
    ${button(jokeUrl(spoken), '&#9654;&#65038;&nbsp; Hear the punchline', { wide: true, size: 20 })}
    <div style="padding-top:14px;text-align:center;font-size:16px;color:#ffe3e3">${seconds}, out loud, on HaHa.com. Maybe not during the meeting.</div>`, { back: VELVET, pad: '36px 32px 34px' }) : ''}
${film ? row(`<h2 style="${HEAD};font-size:25px;color:${GOLD}">Now on the big screen</h2>
    <div style="padding:8px 0 22px">${safe(titleOf(video))}. ${many(Math.round(film.seconds), 'second')}, no popcorn needed.</div>
    <a href="${safe(jokeUrl(video))}"><img src="${base}${film.poster}" width="300" alt="Watch the joke ${safe(titleOf(video))}" style="display:block;width:300px;max-width:100%;height:auto;margin:0 auto 22px;border:6px solid ${GOLD};border-radius:10px;color:#ffffff"></a>
    <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td>${button(jokeUrl(video), '&#9654;&#65038;&nbsp; Watch it on HaHa.com')}</td></tr></table>`) : ''}
${jokes.map(j => jokeRow(j, titleOf(j))).join('\n')}
${row(`<div style="${HEAD};font-size:23px;color:#ffffff;padding-bottom:18px">The show never really ends</div>
    <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td>${button(site, 'Get another joke')}</td></tr></table>`, { pad: '52px 32px 44px', align: 'center' })}
<tr><td class="side" bgcolor="#120309" align="center" style="border-top:4px solid ${GOLD};padding:28px 32px 36px;font-family:${BODY};font-size:15px;line-height:1.6;color:#d9c0c9">
    <div style="padding-bottom:16px">You get this email every week because you signed up at <a href="${safe(site)}" style="color:${GOLD}">HaHa.com</a>. Leaving early? No hard feelings.</div>
    <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td>${button(stopUrl, 'Unsubscribe', { back: '#120309', ink: '#ffffff', line: '#c98a9b', size: 16, pad: '12px 26px' })}</td></tr></table>
</td></tr>
</table></td></tr></table>
</body>
</html>`;

  const jokeText = j => `${plain(titleOf(j))}\n\n${plain(j.story)}${j.punchline ? `\n\n${plain(j.punchline)}` : ''}${sub && !sub.confirm_token ? '' : `\n\n${Object.entries(RATINGS).map(([key, [, name]]) => `${name}: ${rate(j, key)}`).join('\n')}`}`;
  const text = [
    climb && `You're now #${climb.rank} on the HaHa.com leaderboard! You moved up ${many(climb.places, 'place')}.${climb.joke ? `\n\nYour prize, a bonus joke:\n\n${jokeText(asShown(climb.joke))}` : ''}`,
    headline,
    spoken && `${plain(titleOf(spoken))}\n\n${plain(spoken.story)}\n\nHear the punchline (${seconds}): ${jokeUrl(spoken)}`,
    film && `Watch a joke, ${plain(titleOf(video))}: ${jokeUrl(video)}`,
    ...jokes.map(jokeText),
    `Get another joke: ${site}`,
    `You get this email every week because you signed up at HaHa.com.\nUnsubscribe: ${stopUrl}`
  ].filter(Boolean).join('\n\n----------\n\n');

  return { subject, html, text };
}

module.exports = { weeklyEmail };
