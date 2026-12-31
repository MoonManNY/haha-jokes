// The Weekly email and Sent emails pages of the admin page. weekly.js on the server keeps the emails.
// api() and esc() come from admin.html; $, num, many, pct, empty and box from admin-dashboard.js, which loads after this.
let mail = null, mailUndo = null;
const mailDay = slot => new Date(slot).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric' });
const mailApi = (act, body = {}) => api('POST', `/api/admin/weekly/${act}`, { slot: mail?.slot, ...body }).catch(() => ({ error: 'No connection. Please try again.' }));

async function loadMail() {
  const r = await api('GET', '/api/admin/weekly').catch(e => ({ error: e.message }));
  if (r.error) { $('weeklyBody').innerHTML = $('sentBody').innerHTML = empty(`The weekly email could not be loaded. ${esc(r.error)}`); return false; }
  mail = r;
  return true;
}
async function openMail() { if (await loadMail()) drawMail(); }
async function openSent(slot) { if (await loadMail()) drawSent(slot); }

function mailState() {
  const day = mailDay(mail.slot);
  if (mail.skipped) return ['Skipped', `The email of ${day} will not go out. These jokes wait for the week after.`];
  if (mail.mode === 'off') return ['Not sent by itself', 'It only goes out when you press Send it now.'];
  if (mail.approved) return ['You said yes', `It goes out ${day} at 9 AM New York time.`];
  if (mail.mode === 'yes') return ['Waiting for your yes', `Without it, nothing goes out on ${day}.`];
  return ['Ready to review', `It goes out ${day} at 9 AM New York time, also if you do nothing.`];
}
const PART = { spoken: 'Spoken joke, opens the email', video: 'Video joke', joke: '' };

function drawMail(said = '', bad = false) {
  const [title, text] = mailState(), jokes = mail.parts.filter(j => j.part === 'joke');
  const joke = j => `<div class="w-joke">
    <div class="w-text">${PART[j.part] ? `<span class="d-tag good">${PART[j.part]}${j.seconds ? `, ${Math.round(j.seconds)} seconds` : ''}</span>` : ''}
      <strong>${esc(j.title)}</strong>
      <details${j.part === 'joke' ? '' : ' open'}><summary>Read it</summary><div class="joke-text">${esc(j.story)}</div><p class="joke-last">${esc(j.punchline)}</p></details>
      ${j.file ? `<audio controls preload="none" src="${esc(j.file)}"></audio>` : ''}</div>
    <div class="pills">
      ${j.part === 'joke' && j !== jokes[0] ? `<button class="pill" onclick="changeMail('up', { id: ${j.id} })" aria-label="Move ${esc(j.title)} up">Move up</button>` : ''}
      <button class="pill red" onclick="changeMail('out', { id: ${j.id} })" aria-label="Take out ${esc(j.title)}">${j.part === 'joke' ? 'Take out' : 'Use another one'}</button>
    </div></div>`;
  $('weeklyBody').innerHTML = `
    <h2 class="d-big">${esc(mailDay(mail.slot))}</h2>
    <p style="margin-top:6px"><span class="d-tag ${mail.approved ? 'good' : mail.skipped ? 'bad' : ''}">${title}</span> ${esc(text)} ${many(mail.readers, 'reader')} confirmed so far.</p>
    <div class="pills" style="margin-top:16px">
      ${mail.approved || mail.skipped || mail.mode === 'off' ? '' : `<button class="pill on" onclick="changeMail('yes')">Looks good, send it Monday</button>`}
      <button class="pill" onclick="testMail()">Send me a test</button>
      <button class="pill" onclick="changeMail('skip', { on: ${!mail.skipped} })">${mail.skipped ? 'Don\'t skip it after all' : 'Skip this week'}</button>
      <button class="pill" onclick="sendMailNow()">Send it now</button>
      <a class="pill" href="#sent">See sent emails</a></div>
    <p class="d-msg" id="mailMsg" role="status" ${bad ? 'style="color:#ff9b9b"' : ''}>${esc(said)}${mailUndo ? ' <button class="pill" onclick="undoMail()">Undo</button>' : ''}</p>
    <div class="w-two"><div>
      <label class="w-label" for="mailSubject">Subject line</label>
      <div class="w-subject"><input id="mailSubject" maxlength="150" value="${esc(mail.subject)}"/><button class="pill" onclick="changeMail('subject', { subject: $('mailSubject').value })">Save</button></div>
      <p class="d-soft">${mail.own_subject ? 'You wrote this one. Save it empty to go back to the title of the first joke.' : 'It follows the title of the first joke until you write your own.'}</p>
      <h3 class="w-label">The jokes</h3>
      <p class="d-soft">Only jokes that are clean and fit for all ages are picked. A joke you take out never comes back by itself.</p>
      ${mail.parts.map(joke).join('') || empty('There are no jokes for this email.')}
      ${mail.parts.some(j => j.part === 'video') ? '' : `<p class="d-soft" style="margin-top:14px">A video joke joins by itself when the site has more than ${mail.videos_needed - 1} videos. It has ${mail.videos} now.</p>`}
      <h3 class="w-label">Every Monday</h3>
      ${[['auto', 'Send it at 9 AM, also if I did not look'], ['yes', 'Send it only after I said yes'], ['off', 'Don\'t send it by itself']].map(([k, t]) =>
        `<label class="w-mode"><input type="radio" name="mailMode" ${mail.mode === k ? 'checked' : ''} onchange="changeMail('mode', { mode: '${k}' })"/> ${t}</label>`).join('')}
    </div><div>
      <h3 class="w-label">What readers get</h3>
      <iframe class="w-preview" title="Preview of the weekly email" sandbox="allow-popups allow-popups-to-escape-sandbox" src="/api/admin/weekly/preview?slot=${encodeURIComponent(mail.slot)}&amp;at=${Date.now()}"></iframe>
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
          ['Played the spoken joke', w.played == null ? '–' : num(w.played)], ['Rated a joke in it', w.rated == null ? '–' : num(w.rated)], ['Unsubscribed that week', w.left_us == null ? '–' : num(w.left_us)]]
          .map(([n, v]) => `<div class="d-row"><span>${n}</span><b>${v}</b></div>`).join('')}
      </div><div>${w.jokes.map(j => `<div class="d-row"><span><a href="#joke/${j.id}">${esc(j.title)}</a></span><b>${{ spoken: 'spoken', video: 'video' }[j.part] || ''}</b></div>`).join('')}
        <div class="pills" style="margin-top:12px"><a class="pill" target="_blank" rel="noopener" href="/api/admin/weekly/sent?slot=${encodeURIComponent(w.slot)}">See the email</a></div></div></div>
    </details>`).join('') : empty('No weekly email has gone out yet. After the first one you see here who got it, how many came to the site and which jokes were in it.'));
}
