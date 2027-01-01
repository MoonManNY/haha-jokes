// The Weekly email and Sent emails pages of the admin page. weekly.js on the server keeps the emails.
// api() and esc() come from admin.html; $, num, many, pct, empty and box from admin-dashboard.js, which loads after this.
// mailAt: which of the two planned emails is open, 0 for the next one
let mail = null, mailAt = 0, mailUndo = null;
const mailDay = (slot, weekday = 'long', month = 'long') => new Date(slot).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday, month, day: 'numeric' });
const mailApi = (act, body = {}) => api('POST', `/api/admin/weekly/${act}`, { slot: mail?.emails[mailAt].slot, ...body }).catch(() => ({ error: 'No connection. Please try again.' }));

async function loadMail() {
  const r = await api('GET', '/api/admin/weekly').catch(e => ({ error: e.message }));
  if (r.error) {
    for (const at of [$('weeklyBody'), $('sentBody'), $('dashMail')]) if (at) at.innerHTML = empty(`The weekly email could not be loaded. ${esc(r.error)}`);
    return false;
  }
  mail = r;
  return true;
}
async function openMail(which) { mailAt = which === '2' ? 1 : 0; mailUndo = null; if (await loadMail()) drawMail(); }
async function openSent(slot) { if (await loadMail()) drawSent(slot); }

function mailState(m) {
  const day = mailDay(m.slot);
  if (m.skipped) return ['Skipped', `The email of ${day} will not go out. These jokes wait for a later week.`, 'bad'];
  if (mail.mode === 'off') return ['Not sent by itself', mailAt ? 'It waits until you send it.' : 'It only goes out when you press Send it now.', ''];
  if (m.approved) return ['You said yes', `It goes out ${day} at 9 AM New York time.`, 'good'];
  if (mail.mode === 'yes') return ['Waiting for your yes', `Without it, nothing goes out on ${day}.`, ''];
  return ['Ready to review', `It goes out ${day} at 9 AM New York time, also if you do nothing.`, ''];
}
const PART = { spoken: 'Spoken joke, opens the email', video: 'Video joke', joke: '' };
const mailText = j => `<div class="joke-text">${esc(j.story)}</div><p class="joke-last">${esc(j.punchline)}</p>${j.file ? `<audio controls preload="none" src="${esc(j.file)}"></audio>` : ''}`;

// ── On the dashboard: both planned emails, side by side ───────
function plannedMail(said = '', bad = false) {
  if (!mail) return '<div class="spinner"></div>';
  return `<div class="d-two w-plan">${mail.emails.map((m, i) => { const [state, , look] = mailState(m); return `<section class="d-box">
      <h3>${esc(mailDay(m.slot))} <span class="d-tag ${look}">${state}</span></h3>
      <p class="d-soft">${esc(m.subject)}</p>
      ${m.parts.map(j => `<div class="w-line"><details><summary>${esc(j.title)}${j.part === 'joke' ? '' : ` <small>${j.part === 'spoken' ? 'spoken' : 'video'}</small>`}</summary>${mailText(j)}</details>
        <button class="pill" onclick="replaceHere(${i}, ${j.id})" aria-label="Replace ${esc(j.title)}">Replace</button></div>`).join('')}
      <div class="pills" style="margin-top:14px">${m.approved || m.skipped || mail.mode === 'off' ? '' : `<button class="pill on" onclick="approveHere(${i})">Looks good</button>`}<a class="pill" href="#weekly/${i + 1}">See the whole email</a></div>
    </section>`; }).join('')}</div>
    <p class="d-msg" id="planMsg" role="status" ${bad ? 'style="color:#ff9b9b"' : ''}>${esc(said)}${mailUndo ? ' <button class="pill" onclick="undoHere()">Undo</button>' : ''}</p>`;
}
async function loadPlannedMail() { if (await loadMail() && $('dashMail')) $('dashMail').innerHTML = plannedMail(); }
async function changeHere(which, act, body) {
  document.querySelectorAll('#dashMail button').forEach(b => { b.disabled = true; });
  mailAt = which;
  const r = await mailApi(act, body);
  mailUndo = r.undo ? { ...r.undo, which } : null;
  if (!await loadMail()) return;
  await loadDashboard(); // the count at the top changes too
  if ($('dashMail')) $('dashMail').innerHTML = plannedMail(r.error || r.said || '', !!r.error);
}
const replaceHere = (which, id) => changeHere(which, 'out', { id });
const approveHere = which => changeHere(which, 'yes');
const undoHere = () => changeHere(mailUndo.which, 'back', { id: mailUndo.back, instead: mailUndo.instead });

// ── The Weekly email page: one of them in full ────────────────
function drawMail(said = '', bad = false) {
  const m = mail.emails[mailAt], [title, text, look] = mailState(m), jokes = m.parts.filter(j => j.part === 'joke');
  const joke = j => `<div class="w-joke">
    <div class="w-text">${PART[j.part] ? `<span class="d-tag good">${PART[j.part]}${j.seconds ? `, ${Math.round(j.seconds)} seconds` : ''}</span>` : ''}
      <strong>${esc(j.title)}</strong>
      <details${j.part === 'joke' ? '' : ' open'}><summary>Read it</summary>${mailText(j)}</details></div>
    <div class="pills">
      ${j.part === 'joke' && j !== jokes[0] ? `<button class="pill" onclick="changeMail('up', { id: ${j.id} })" aria-label="Move ${esc(j.title)} up">Move up</button>` : ''}
      <button class="pill red" onclick="changeMail('out', { id: ${j.id} })" aria-label="Replace ${esc(j.title)}">Replace</button>
    </div></div>`;
  $('weeklyBody').innerHTML = `
    <div class="pills" style="margin-bottom:18px">${mail.emails.map((e, i) => `<a class="pill${i === mailAt ? ' on' : ''}" href="#weekly/${i + 1}"${i === mailAt ? ' aria-current="true"' : ''}>${esc(mailDay(e.slot))}</a>`).join('')}<a class="pill" href="#sent">Sent emails</a></div>
    <p><span class="d-tag ${look}">${title}</span> ${esc(text)} ${many(mail.readers, 'reader')} confirmed so far.</p>
    <div class="pills" style="margin-top:16px">
      ${m.approved || m.skipped || mail.mode === 'off' ? '' : `<button class="pill on" onclick="changeMail('yes')">Looks good, send it ${esc(mailDay(m.slot, undefined, 'short'))}</button>`}
      <button class="pill" onclick="testMail()">Send me a test</button>
      <button class="pill" onclick="changeMail('skip', { on: ${!m.skipped} })">${m.skipped ? 'Don\'t skip it after all' : 'Skip this week'}</button>
      ${mailAt ? '' : '<button class="pill" onclick="sendMailNow()">Send it now</button>'}</div>
    <p class="d-msg" id="mailMsg" role="status" ${bad ? 'style="color:#ff9b9b"' : ''}>${esc(said)}${mailUndo ? ' <button class="pill" onclick="undoMail()">Undo</button>' : ''}</p>
    <div class="w-two"><div>
      <label class="w-label" for="mailSubject">Subject line</label>
      <div class="w-subject"><input id="mailSubject" maxlength="150" value="${esc(m.subject)}"/><button class="pill" onclick="changeMail('subject', { subject: $('mailSubject').value })">Save</button></div>
      <p class="d-soft">${m.own_subject ? 'You wrote this one. Save it empty to go back to the title of the first joke.' : 'It follows the title of the first joke until you write your own.'}</p>
      <h3 class="w-label">The jokes</h3>
      <p class="d-soft">Only clean jokes that suit all ages are picked. A joke you replace never comes back by itself.</p>
      ${m.parts.map(joke).join('') || empty('There are no jokes for this email.')}
      ${m.parts.some(j => j.part === 'video') ? '' : `<p class="d-soft" style="margin-top:14px">A video joke joins by itself when the site has more than ${mail.videos_needed - 1} videos. It has ${mail.videos} now.</p>`}
      <h3 class="w-label">Every Monday</h3>
      ${[['auto', 'Send it at 9 AM, also if I did not look'], ['yes', 'Send it only after I said yes'], ['off', 'Don\'t send it by itself']].map(([k, t]) =>
        `<label class="w-mode"><input type="radio" name="mailMode" ${mail.mode === k ? 'checked' : ''} onchange="changeMail('mode', { mode: '${k}' })"/> ${t}</label>`).join('')}
    </div><div>
      <h3 class="w-label">What readers get</h3>
      <iframe class="w-preview" title="Preview of the weekly email" sandbox="allow-popups allow-popups-to-escape-sandbox" src="/api/admin/weekly/preview?slot=${encodeURIComponent(m.slot)}&amp;at=${Date.now()}"></iframe>
    </div></div>`;
}

async function changeMail(act, body) {
  document.querySelectorAll('#weeklyBody button').forEach(b => { b.disabled = true; });
  const r = await mailApi(act, body);
  mailUndo = r.undo || null;
  if (!await loadMail()) return;
  drawMail(r.error || r.said || '', !!r.error);
  loadDashboard();
}
const undoMail = () => changeMail('back', { id: mailUndo.back, instead: mailUndo.instead });

function mailSays(text) { $('mailMsg').textContent = text; }
async function testMail() {
  let to = '';
  try { to = localStorage.getItem('haha_test_mail') || ''; } catch (e) {}
  $('mailMsg').innerHTML = `<label for="testTo">Send the test to</label> <span class="w-subject"><input id="testTo" type="email" autocomplete="email" value="${esc(to)}" placeholder="you@example.com"/><button class="pill on" onclick="sendTestMail()">Send the test</button></span>`;
  $('testTo').focus();
}
async function sendTestMail() {
  const email = $('testTo').value.trim();
  mailSays('Sending…');
  const r = await mailApi('test', { email });
  if (!r.error) try { localStorage.setItem('haha_test_mail', email); } catch (e) {}
  mailSays(r.error || `The test is on its way to ${email}. Its buttons don't save ratings.`);
}
function sendMailNow() {
  $('mailMsg').innerHTML = `This sends the email to ${many(mail.readers, 'reader')} right away. <button class="pill red" onclick="reallySendMail()">Yes, send it now</button> <button class="pill" onclick="drawMail()">No</button>`;
}
async function reallySendMail() {
  document.querySelectorAll('#weeklyBody button').forEach(b => { b.disabled = true; });
  mailSays('Sending. This can take a minute…');
  const r = await mailApi('send');
  mailUndo = null;
  if (await loadMail()) drawMail(r.error || r.message || `Sent to ${num(r.sent)} of ${many(r.total, 'reader')}.`, !!r.error);
}

function drawSent(open) {
  const rows = mail.sent;
  $('sentBody').innerHTML = `<div class="pills" style="margin-bottom:16px"><a class="pill on" href="#weekly">Review the next email</a></div>` + (rows.length ? rows.map((w, i) => `
    <details class="d-box w-sent" ${open ? String(new Date(w.slot).getTime()) === open ? 'open' : '' : i ? '' : 'open'}><summary><strong>${esc(w.subject || 'Weekly email')}</strong><small>${esc(mailDay(w.slot))}, sent to ${many(w.sent, 'reader')}</small></summary>
      <div class="d-two"><div>
        ${[['Sent to', num(w.sent)], ...(w.refused ? [['Could not be delivered', num(w.refused)]] : []), ['Came to the site from it', w.came == null ? '–' : `${num(w.came)}, ${pct(w.came, w.sent)}`],
          ['Played the spoken joke', w.played == null ? '–' : num(w.played)], ['Ratings of its jokes', w.rated == null ? '–' : num(w.rated)], ['Unsubscribed that week', w.left_us == null ? '–' : num(w.left_us)]]
          .map(([n, v]) => `<div class="d-row"><span>${n}</span><b>${v}</b></div>`).join('')}
      </div><div>${w.jokes.map(j => `<div class="d-row"><span><a href="#joke/${j.id}">${esc(j.title)}</a></span><b>${{ spoken: 'spoken', video: 'video' }[j.part] || ''}</b></div>`).join('')}
        <div class="pills" style="margin-top:12px"><a class="pill" target="_blank" rel="noopener" href="/api/admin/weekly/sent?slot=${encodeURIComponent(w.slot)}">See the email</a></div></div></div>
    </details>`).join('') : empty('No weekly email has gone out yet. After the first one you see here who got it, how many came to the site and which jokes were in it.'));
}
