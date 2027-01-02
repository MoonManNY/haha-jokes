// The dashboard on the admin page. It also gives each section of the page its own place: the menu and
// every number lead to one of them, by the part of the address after #:
//   #overview, #visitors, #jokes ...    the sections in admin.html
//   #number/visitors                    what is behind a number
//   #joke/123, #recording/123, #video/123   everything about one joke, recording or video
// api() and esc() come from admin.html.
const $ = id => document.getElementById(id);
const num = n => Number(n || 0).toLocaleString('en-US');
const many = (n, one, more = one + 's') => `${num(n)} ${n === 1 ? one : more}`;
const pct = (part, all) => all ? Math.round(100 * part / all) + '%' : '–';
const NY = { timeZone: 'America/New_York' };
const when = at => new Date(at).toLocaleString('en-US', { ...NY, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  ...(new Date(at).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
const shortDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const length = s => s < 60 ? many(Math.round(s), 'second') : s < 3600 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${(s / 3600).toFixed(1)} hours`;
const plainRow = (name, value, href) => `<div class="d-row"><span>${href ? `<a href="${href}">${esc(name)}</a>` : esc(name)}</span><b>${esc(value)}</b></div>`;
const box = (title, inner) => `<div class="d-box"><h3>${title}</h3>${inner}</div>`;
const empty = text => `<p class="d-soft">${text}</p>`;

// ── The numbers ───────────────────────────────────────────────
let dash = null, days = 7, media = null;
try { days = Number(localStorage.getItem('haha_dash_days')) || 7; } catch (e) {}

const PLACES = { play: 'Play', search: 'Search', laughs: 'My Laughs', favorites: 'Favorites beside the page', share: 'A shared link', likes: 'Somebody\'s page of favorites', daily: 'Joke of the day page', jokes: 'Topic pages for Google' };
const placeName = p => PLACES[p] || String(p || 'unknown').replace(/^top /, 'Top: ').replace(/^\w/, c => c.toUpperCase());
const list = (rows, value = r => num(r.n)) => rows?.length ? rows.map(r => plainRow(r.name ?? 'unknown', value(r), r.joke && `#joke/${r.joke}`)).join('') : empty('Nothing yet.');
const partOf = r => `${num(r.n)}, ${pct(r.part, r.n)}`;
const HOUR = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

// Each: name, value, sub (the small line), what (the explanation), boxes, and where to deal with it
function numbers() {
  const d = dash, p = d.people[days] || {}, t = d.totals, m = d.media, prior = { 1: 'yesterday', 7: 'the week before', 30: 'the month before' }[days];
  const than = key => { const a = p[key] || 0, b = p[key + '_before'] || 0; return !b ? '' : a === b ? `same as ${prior}` : `${num(Math.abs(a - b))} ${a > b ? 'more' : 'fewer'} than ${prior}`; };
  const shares = (p.links || 0) + (p.mailed || 0), slot = new Date(d.digest.slot).toLocaleDateString('en-US', { ...NY, weekday: 'short', month: 'short', day: 'numeric' });
  const members = d.history.members, gain = key => { const h = d.history[key]; const old = h && h.length > 7 && h[h.length - 8][1]; return old === false || old === undefined ? '' : `${t[key] >= old ? '+' : ''}${num(t[key] - old)} in a week`; };
  return {
    people: {
      visitors: { name: 'Visitors', value: num(p.visitors), sub: than('visitors') || 'counted once a day', chart: 'visitors', what: 'People who opened the main page. You and robots are left out.',
        boxes: [['Where they came from, 30 days', list(d.tops.sources)], ['Their devices, 30 days', list(d.tops.devices)], ['Their time zones, 30 days', list(d.tops.countries)], ['When they come, their own time', list(d.tops.hours, r => many(r.n, 'visit')).replace(/<span>(\d+)<\/span>/g, (_, h) => `<span>${HOUR(+h)}</span>`)]], to: ['visitors', 'Visitors'] },
      returning: { name: 'Came back', value: num(p.returning), sub: p.visitors ? `${pct(p.returning, p.visitors)} of visitors` : 'seen before', what: 'Visitors who had been here on an earlier day. This is the best sign that people like the site.', to: ['looks', 'Looks'] },
      phones: { name: 'On a phone', value: pct(p.phones, p.visitors), sub: p.visitors ? `${num(p.phones)} of ${many(p.visitors, 'visitor')}` : 'of visitors', what: 'How many visitors use a phone or tablet.', boxes: [['Their devices, 30 days', list(d.tops.devices)]], to: ['visitors', 'Visitors'] },
      visit: { name: 'Length of a visit', value: p.visit_seconds == null ? '–' : length(p.visit_seconds), sub: p.visits ? `the middle one of ${many(p.visits, 'visit')}` : 'no visits yet', counted: 1, what: 'Half of the visits are longer than this and half are shorter.', boxes: [['The last thing people press before they leave', list(d.tops.leaving)], ['Pressed most', list(d.tops.presses)], ['Pressed in vain, or many times in a row', list(d.tops.angry)]] },
      seen: { name: 'Jokes seen', value: num(p.seen), sub: p.play_jokes ? `punchline reached: ${pct(p.punchlines, p.play_jokes)}` : 'opened by visitors', chart: 'seen', counted: 1, what: 'Every time a joke opened for somebody, on the play page or through a link.', boxes: [['Seen most, 30 days', list(d.tops.seen)]], to: ['jokes', 'Jokes'] },
      rated: { name: 'Jokes rated', value: num(p.rated), sub: than('rated') || `by ${many(p.raters || 0, 'person', 'people')}`, chart: 'rated', what: 'Every time somebody says how funny a joke is. Skipped jokes are left out.',
        boxes: [['What they said', [['Really funny', p.really], ['Funny', p.liked - p.really], ['Not funny', p.not_funny], ['Skipped', p.skipped], ['Not counted, looked like a program', p.left_out]].map(([n, v]) => plainRow(n, num(v || 0))).join('')], ['By category, 30 days: ratings, and how many were good', list(d.tops.categories, share)]], to: ['leaderboard', 'Leaderboard'] },
      liked: { name: 'Found it funny', value: pct(p.liked, p.rated), sub: p.rated ? `${num(p.liked)} of ${many(p.rated, 'rating')}` : 'no ratings yet', what: 'The share of ratings that were Funny or Really funny. If this drops, the jokes on the site need work.', boxes: [['By category, 30 days: ratings, and how many were good', list(d.tops.categories, share)]], to: ['categories', 'Categories'] },
      shares: { name: 'Jokes shared', value: num(shares), sub: shares ? `${num(p.links)} by link, ${num(p.mailed)} by email` : 'by link or email', chart: 'shares', what: 'Jokes that visitors sent to somebody.', boxes: [['Shared most, 30 days', list(d.tops.shared)]], to: ['jokes', 'Jokes'] },
      listens: { name: 'Recordings played', value: num(p.listens), sub: p.listens ? `${pct(p.heard, p.listens)} to the end` : 'with the Listen button', chart: 'listens', what: 'How often visitors played a recorded joke, and how many heard it to the end.', to: ['recordings', 'Recordings'] },
      watches: { name: 'Videos played', value: num(p.watches), sub: p.watches ? `${pct(p.watched, p.watches)} to the end` : 'with the Watch button', chart: 'watches', counted: 1, what: 'How often visitors played a joke video.', boxes: [['Played most, 30 days: plays, and how many to the end', list(d.tops.watched, share)]], to: ['videos', 'Videos'] },
      searches: { name: 'Searches', value: num(p.searches), sub: 'what people look for', chart: 'searches', counted: 1, what: 'What visitors type in the search box. Words with no result show which jokes are missing.', boxes: [['Searched most, 30 days', list(d.tops.words)], ['Found nothing, 30 days', list(d.tops.nothing)]], to: ['jokes', 'Jokes'] }
    },
    members: {
      weekly: { name: 'Weekly email readers', value: num(t.weekly_readers), sub: gain('weekly_readers') || 'confirmed', history: 'weekly_readers', what: 'People who confirmed that they want the weekly email.', boxes: [['All sign-ups', list(d.tops.signups)]], to: ['subscribers', 'Email subscribers'] },
      members: { name: 'Members who log in', value: num(t.members), sub: gain('members') || 'with their email', history: 'members', what: 'People who logged in with their email, so their ratings are saved.', boxes: [['What they set up', plainRow('Chose a nickname', num(t.nicknames)) + plainRow('Opened a page with their favorites', num(t.pages_open)) + plainRow('Following somebody', num(t.follows))]], to: ['nicknames', 'Nicknames'] },
      email: { name: 'Next weekly email', value: d.digest.mode === 'off' ? 'Off' : d.digest.skipped ? 'Skipped' : slot, sub: { auto: '9 AM New York time, by itself', yes: d.digest.approved ? 'you said yes' : 'waits for your yes', off: 'not sent by itself' }[d.digest.mode], href: '#weekly' },
      leaderboard: { name: 'Leaderboard', value: t.raters >= d.goal ? 'Open' : `${num(t.raters)} of ${d.goal}`, sub: t.raters >= d.goal ? `${many(t.raters, 'person', 'people')} on it` : 'people needed before it opens', history: 'raters', what: `Visitors see the leaderboard once ${d.goal} people have rated a joke.`, to: ['leaderboard', 'Leaderboard'] }
    },
    media: {
      recordings: { name: 'Jokes with a voice', value: num(m.recording?.n), sub: `${length(m.recording?.seconds || 0)} of listening`, href: '#recordings' },
      videos: { name: 'Joke videos', value: num(m.video?.n), sub: `${length(m.video?.seconds || 0)} of watching`, href: '#videos' },
      to_make: { name: 'To record or film', value: num(d.to_make.length), sub: d.to_make.length ? `${many(d.to_make.filter(k => k === 'recording').length, 'recording')}, ${many(d.to_make.filter(k => k !== 'recording').length, 'video')}` : 'tick a joke to add it', href: '#to-make' },
      voices: { name: 'Voice actors', value: num(d.voices.all), sub: d.voices.off.length ? `${d.voices.off.length} switched off` : 'all on for new recordings', href: '#voices' },
      characters: { name: 'Video characters', value: num(d.characters.all), sub: d.characters.off.length ? `${d.characters.off.length} switched off` : 'all on for new videos', href: '#characters' }
    },
    jokes: {
      live: { name: 'Jokes on the site', value: num(t.jokes_live), sub: `${num(t.jokes_live_adult)} of them 18+`, history: 'jokes_live', what: 'Jokes that visitors can get, 18+ included. Hidden, removed and unchecked ones are left out.', boxes: [['By category', list(d.tops.collection)], ['Where they came from', list(d.tops.origins)]], to: ['jokes', 'Jokes'] },
      read: { name: 'Read and rated by Claude', value: num(d.read), sub: `${num(Math.max(0, t.jokes_total - d.read))} not read`, history: 'jokes_read', what: 'Claude reads each joke once, rates it from 1 to 10 and fixes the text if needed. Some are left out on purpose, such as the removed Chuck Norris jokes.', to: ['repairs', 'Repairs and ratings'] },
      low: { name: 'Hidden, not funny enough', value: num(t.jokes_low), sub: d.bar ? `under your ${d.bar} line` : 'no line is set', history: 'jokes_low', what: 'Jokes rated under your quality line. They are hidden, not deleted, and you can move the line.', to: ['repairs', 'Repairs and ratings'] },
      waiting: { name: 'Imported, not checked', value: num(t.jokes_waiting), sub: 'not on the site', history: 'jokes_waiting', what: 'Imported jokes that nobody sees until they are checked.', to: ['jokes/where=waiting', 'Jokes'] },
      removed: { name: 'Taken off by you', value: num(t.jokes_removed), sub: 'you can put them back', history: 'jokes_removed', what: 'Jokes you took off the site by hand.', to: ['jokes/where=mine', 'Jokes'] }
    },
    health: {
      speed: { name: 'Time until the page shows', value: p.speed == null ? '–' : `${(p.speed / 1000).toFixed(1)} s`, sub: p.speed == null ? 'not measured yet' : p.speed < 2500 ? 'fast (good is under 2.5)' : 'slow (good is under 2.5)', counted: 1, what: 'Measured on the visitors\' own phones and computers. Half of them wait longer, half shorter.' },
      troubles: { name: 'Things that went wrong', value: num(p.troubles), sub: 'for visitors', counted: 1, what: 'Buttons or pages that gave a visitor an error, or a lost connection.', boxes: [['What it was, 30 days', list(d.tops.troubles)]], out: ['https://errors.betterstack.com/', 'Open Better Stack'] },
      up: { name: 'The site right now', value: 'Up', sub: 'checked every 3 minutes', what: 'You could open this page, so the site is up. Better Stack also checks it every 3 minutes and emails you when it is down.', out: ['https://uptime.betterstack.com/', 'Open Better Stack'] },
      size: { name: 'Database', value: `${Math.round(t.database_bytes / 1e6)} MB`, sub: 'everything we keep', history: 'database_bytes', scale: 1e6, unit: ' MB', what: 'All jokes, ratings, members and counts together. Hosting costs are in Railway.', out: ['https://railway.com/dashboard', 'Open Railway'] }
    }
  };
}
const NEEDS = [
  ['weekly', 'Weekly emails to review', 'The next two are planned', '#weekly'],
  ['repairs', 'Repairs to approve', 'Jokes Claude cleaned up', '#repairs', () => loadScans('repairs')],
  ['duplicates', 'Possible duplicates', 'Pairs that look the same', '#duplicates'],
  ['ask', 'Keep or hide?', 'Claude was not sure', '#repairs', () => loadScans('ask')],
  ['reports', 'Reports from visitors', 'Somebody flagged a joke', '#reports'],
  ['comments', 'New comments', 'Ideas, bugs and hellos from visitors', '#comments'],
  ['sent_in', 'Jokes sent in by visitors', 'Waiting for your yes', '#jokes/where=pending'],
  ['held', 'Held back', 'A child and sexual words in one joke', '#jokes/where=held'],
  ['later', 'Decide later', 'You put these aside', '#repairs', () => loadScans('pending')]
];

const card = (key, n) => `<a class="d-num" href="${n.href || '#number/' + key}"><i>${esc(n.name)}</i><b>${esc(n.value)}</b><small>${esc(n.sub)}</small></a>`;
const periodPills = () => `<div class="pills">${[[1, 'Today'], [7, '7 days'], [30, '30 days']].map(([n, t]) =>
  `<button class="pill${n === days ? ' on' : ''}" aria-pressed="${n === days}" onclick="setDays(${n})">${t}</button>`).join('')}</div>`;
const since = () => dash.counting_since ? `Marked numbers have been counted since ${when(dash.counting_since).split(',')[0]}` : 'Counting has just started';

function showDashboard() {
  const at = $('dashBody');
  if (!dash) { at.innerHTML = '<div class="spinner"></div>'; return; }
  const n = numbers(), needs = NEEDS.map((x, i) => [...x, i]).filter(([k]) => dash.needs[k] > 0), done = NEEDS.filter(([k]) => dash.needs[k] === 0).map(x => x[1]);
  const total = needs.reduce((a, [k]) => a + dash.needs[k], 0);
  const group = g => `<div class="d-grid">${Object.entries(n[g]).map(([k, v]) => card(k, v.counted ? { ...v, sub: v.sub + ' *' } : v)).join('')}</div>`;
  at.innerHTML = `
    <div class="d-head"><h2 class="d-big">${total ? `${many(total, 'thing')} need${total === 1 ? 's' : ''} you` : 'Nothing needs you'}</h2></div>
    ${needs.length ? `<div class="d-grid needs">${needs.map(([k, name, sub, href, , i]) => `<a class="d-need" href="${href}" onclick="openNeed(${i})"><b>${num(dash.needs[k])}</b><span>${name}<small>${sub}</small></span></a>`).join('')}</div>` : ''}
    ${done.length ? `<p class="d-soft" style="margin-top:10px">Nothing waiting in: ${done.join(', ')}</p>` : ''}
    <div class="d-head"><h2>Next weekly emails</h2><div class="pills"><a class="pill" href="#sent">See what we sent</a></div></div><div id="dashMail">${plannedMail()}</div>
    <div class="d-head"><h2>Visitors and laughs</h2>${periodPills()}</div>${group('people')}
    <p class="d-soft" style="margin-top:8px">* ${since()}.</p>
    <div class="d-head"><h2>Members and email</h2></div>${group('members')}
    <div class="d-head"><h2>Recordings and videos</h2></div>${group('media')}
    <div class="d-head"><h2>Joke collection</h2></div>${group('jokes')}
    <div class="d-head"><h2>Is the site healthy?</h2></div>${group('health')}`;
}
function openNeed(i) { NEEDS[i][4]?.(); }
function setDays(n) { days = n; try { localStorage.setItem('haha_dash_days', n); } catch (e) {} route(true); }

function chart(points, scale = 1, unit = '') {
  const top = Math.max(1, ...points.map(p => p[1]));
  return `<div class="d-chart" role="img" aria-label="${points.map(p => `${shortDay(p[0])}: ${num(p[1] / scale)}${unit}`).join(', ')}">${points.map(([d, v]) =>
    `<div style="--h:${100 * v / top}%" tabindex="0" data-tip="${shortDay(d)}: ${num(Math.round(v / scale))}${unit}"></div>`).join('')}</div>
    <div class="d-ends"><span>${shortDay(points[0][0])}</span><span>${shortDay(points[points.length - 1][0])}</span></div>`;
}
const lastDays = values => values.map((v, i) => [new Date(Date.now() - (values.length - 1 - i) * 864e5).toLocaleDateString('en-CA', NY), v]);

function showNumber(key) {
  const at = $('one');
  if (!dash) { at.innerHTML = '<div class="spinner"></div>'; return; }
  const n = Object.values(numbers()).map(g => g[key]).find(Boolean);
  if (!n) return location.replace('#overview');
  const inPeriod = numbers().people[key] || ['speed', 'troubles'].includes(key);
  const points = n.chart ? lastDays(dash.daily[n.chart]) : n.history ? dash.history[n.history] : null;
  at.innerHTML = `${back()}<h2 class="d-big">${esc(n.name)}</h2>${inPeriod ? `<div style="margin:12px 0">${periodPills()}</div>` : ''}
    <div class="d-value">${esc(n.value)}</div><p class="d-soft">${esc(n.sub)}</p><p style="margin-top:10px;max-width:65ch">${n.what}${n.counted ? ` ${since().replace('Marked numbers have', 'This has')}.` : ''}</p>
    ${points?.length > 1 ? `<h3 style="margin-top:22px;font-size:.98rem">${n.chart ? 'Each of the last 30 days' : 'Day by day'}</h3>${chart(points, n.scale, n.unit)}` : n.history ? `<p class="d-soft" style="margin-top:14px">We have kept this number for each day since the counter started, so a chart appears here from the second day.</p>` : ''}
    ${n.boxes ? `<div class="d-two">${n.boxes.map(([t, h]) => box(t, h)).join('')}</div>` : ''}
    <div class="pills" style="margin-top:18px">${n.to ? `<a class="pill on" href="#${n.to[0]}">Open ${n.to[1]}</a>` : ''}${n.out ? `<a class="pill on" href="${n.out[0]}" target="_blank" rel="noopener">${n.out[1]}</a>` : ''}</div>`;
}
const back = () => `<div class="pills" style="margin-bottom:18px"><button class="pill" onclick="history.length > 1 ? history.back() : location.hash = 'overview'">‹ Back</button><a class="pill" href="#overview">Dashboard</a></div>`;

async function loadDashboard() {
  const d = await api('GET', '/api/admin/dashboard').catch(e => ({ error: e.message }));
  if (d.error) { $('dashBody').innerHTML = `<div class="empty">The numbers could not be loaded. ${esc(d.error)}</div>`; return; }
  dash = d;
  if (/^#?(overview|number\/.*)?$/.test(location.hash)) route(true);
}

// ── One joke, recording or video ──────────────────────────────
let item = null;
const RATING = { funny: 'Funny', clever: 'Clever', surprise: 'Surprise', retell: 'Good to retell', wide: 'For many people', edge: 'Edgy' };
const ENDS = { really: 'Rated Really funny', funny: 'Rated Funny', not: 'Rated Not funny', skip: 'Skipped', replaced: 'Went to another joke', 'changed filter': 'Changed the filter', 'more like this': 'Asked for more like this' };
const FIXES = ['Fix spelling and grammar', 'Make it shorter', 'Make it funnier', 'Better punchline', 'Better title', 'Make it cleaner', 'Update old words'];
const player = m => m.kind === 'video' ? `<video class="big-video" controls playsinline preload="none" poster="/video/${esc(m.file.replace(/\.mp4$/, '.jpg'))}" src="/video/${esc(m.file)}"></video>`
  : `<audio controls preload="none" src="/audio/${esc(m.file)}" style="width:100%"></audio>`;
const playAs = (joke, m, name = m.kind === 'video' ? 'Play it big and rate it' : 'Play it and rate it') => `<button class="pill on" data-joke="${joke}" data-play="${m.kind}" data-url="/${m.kind === 'video' ? 'video' : 'audio'}/${esc(m.file)}" onclick="playJoke(this)">${name}</button>`;

function stateOf(j) {
  if (j.is_pending) return ['Sent in, waiting for you', ''];
  if (j.is_waiting) return ['Imported, not checked', ''];
  if (j.is_held) return ['Held back', 'bad'];
  if (j.removed_at) return ['Taken off by you', 'bad'];
  if (j.is_archived) return ['Not on the site', 'bad'];
  if (j.is_low) return ['Hidden, under your line', 'bad'];
  return [j.is_nsfw ? 'On the site, 18+' : 'On the site', 'good'];
}

async function showItem(kind, id) {
  const at = $('one');
  if (item?.joke.id !== Number(id)) at.innerHTML = '<div class="spinner"></div>';
  const d = await api('GET', `/api/admin/item/${Number(id)}`).catch(e => ({ error: e.message }));
  if (location.hash !== `#${kind}/${id}`) return; // somebody went on already
  if (d.error) { at.innerHTML = `${back()}<div class="empty">${d.error === 'Not found' ? 'This joke is no longer in the database. Its history is still on the History page.' : esc(d.error)}</div>`; return; }
  item = d;
  voicePlayer.pause(); // its button is about to go
  if (kind === 'joke') at.innerHTML = jokePage(d); else at.innerHTML = mediaPage(d, kind);
}
const refresh = () => { const [kind, id] = location.hash.slice(1).split('/'); if (['joke', 'recording', 'video'].includes(kind)) showItem(kind, id); loadReports(); };
// How far up the gauge of the dad jokes page people went, 1 (Funny) to 5 (Peak dad)
const groanRow = votes => { const sum = k => votes.reduce((n, v) => n + (v[k] || 0), 0), n = sum('groans'); return n ? plainRow('Groan gauge', `${(sum('groan_sum') / n).toFixed(1)} of 5, from ${num(n)} on the dad jokes page`) : ''; };
const votesOf = d => Object.fromEntries(['really', 'funny', 'not', 'skip'].map(k => [k, d.votes.find(v => v.name === k)?.n || 0]));
const tile = (name, value, sub) => `<div class="d-num" style="cursor:default"><i>${name}</i><b>${value}</b><small>${sub}</small></div>`;
const title = j => j.safe_title || j.title || j.category;

// The two boxes to tick on a joke's page. They save at once; the recording and video work reads the list.
const STYLES = { simple: ['Simple, with moving words', 'Free. Made from the recording.'], filmed: ['Filmed with a character', 'About 22 to 35 credits. You approve the storyboard first.'] };
let making = null;
function makeBox(d, say = '') {
  making = d;
  const has = kind => d.media.find(m => m.kind === kind && !m.removed_at), open = kind => d.wishes.find(w => w.kind === kind && !w.made);
  const rec = has('recording'), vid = has('video'), askRec = open('recording'), askVid = open('video');
  const row = (kind, name, about, on) => `<label class="w-mode"><input type="checkbox" id="make-${kind}"${on ? ' checked' : ''} onchange="askFor('${kind}', this.checked)"/><span><strong>${name}</strong><small class="d-soft" style="display:block">${about}${on ? ` Asked for ${when(on.asked)}.` : ''}</small></span></label>`;
  return `<div class="d-box" id="makeBox" style="margin-top:12px"><h3>Ask for a new one</h3>
    ${row('recording', 'Make a voice recording', `${rec ? `It already has one, read by ${esc(rec.performer || 'somebody')}. Tick this to get another.` : 'About 1 credit.'}`, askRec)}
    ${row('video', 'Make a video', vid ? `It already has one, with ${esc(vid.performer || 'somebody')}. Tick this to get another.` : 'You choose which kind.', askVid)}
    ${askVid ? `<div role="radiogroup" aria-label="Kind of video" style="margin-left:30px">${Object.entries(STYLES).map(([k, [name, about]]) => `<label class="w-mode"><input type="radio" name="makeStyle" id="make-${k}"${askVid.style === k ? ' checked' : ''} onchange="askFor('video', true, '${k}')"/><span>${name}<small class="d-soft" style="display:block">${about}${k === 'simple' && !rec && !askRec ? ' This joke has no recording yet, so that is made first (about 1 credit).' : ''}</small></span></label>`).join('')}</div>` : ''}
    <p class="d-msg" id="makeMsg" role="status">${esc(say)}</p><p class="d-soft">A tick puts the joke on the list <a href="#to-make" class="m-who">To record or film</a>. Nothing is made or paid for right away.</p></div>`;
}
async function askFor(kind, wanted, style = 'simple') {
  const d = making, pressed = document.activeElement?.id;
  document.querySelectorAll('#makeBox input').forEach(i => { i.disabled = true; });
  const r = await api('POST', `/api/admin/jokes/${d.joke.id}/wish`, { kind, wanted, style: kind === 'video' ? style : null }).catch(e => ({ error: e.message }));
  if (making !== d || !$('makeBox')) return;
  if (!r.error) d.wishes = r.wishes;
  $('makeBox').outerHTML = makeBox(d, r.error ? `That was not saved. ${r.error}` : wanted ? 'Saved. It is on the list.' : 'Saved. It is off the list.');
  if (r.error) $('makeMsg').style.color = '#ff9b9b';
  $(pressed)?.focus();
  loadDashboard();
}
async function showToMake(say = '') {
  const at = $('toMakeBody'), all = await api('GET', '/api/admin/wishes').catch(e => ({ error: e.message }));
  if (all.error) { at.innerHTML = `<div class="empty">Could not load the list. ${esc(all.error)}</div>`; return; }
  const line = w => `<div class="d-line"><time>${when(w.made || w.asked)}</time><div><a href="#${w.made ? w.kind : 'joke'}/${w.joke}">${esc(w.title || `Joke ${w.joke}`)}</a>${w.on_site ? '' : '<small>This joke is not on the site.</small>'}${w.made ? '' : `<br/><button class="pill" style="margin-top:8px" onclick="offList(${w.joke}, '${w.kind}', this)">Take it off the list</button>`}</div></div>`;
  const part = (name, about, rows) => `<div class="d-box" style="margin-top:14px"><h3>${name} (${num(rows.length)})</h3><p class="d-soft">${about}</p>${rows.map(line).join('') || empty('Nothing on the list.')}</div>`;
  const open = all.filter(w => !w.made), made = all.filter(w => w.made).sort((a, b) => new Date(b.made) - new Date(a.made));
  at.innerHTML = `<p class="d-msg" role="status">${esc(say)}</p>${part('Voice recordings', 'About 1 credit each.', open.filter(w => w.kind === 'recording'))}
    ${part('Simple videos, with moving words', 'Free, made from the recording. A joke without a recording gets one first.', open.filter(w => w.style === 'simple'))}
    ${part('Videos filmed with a character', 'About 22 to 35 credits each. You approve the storyboard before filming.', open.filter(w => w.style === 'filmed'))}
    ${part('Made', 'A joke moves here by itself when its new recording or video is on the site.', made.slice(0, 60))}`;
}
async function offList(id, kind, btn) {
  btn.disabled = true;
  const r = await api('POST', `/api/admin/jokes/${id}/wish`, { kind, wanted: false }).catch(e => ({ error: e.message }));
  await showToMake(r.error ? `That was not saved. ${r.error}` : 'It is off the list.');
  loadDashboard();
}

// What the second, stricter reading found
function secondLook(x) {
  const meter = (n, v) => `<div class="meter"><span>${n}</span><i style="--w:${10 * v}%"></i><b>${Number(v)}</b></div>`, row = (n, v) => v ? plainRow(n, v) : '';
  return box('Second look', meter('Strict score', x.score) + meter('The ending works', x.lands) + meter('People know the situation', x.relate)
    + row('How well known', { 1: 'fresh', 2: 'familiar', 3: 'nearly everybody knows it' }[x.known]) + row('Play on words', x.pun ? `“${x.word}”, ${x.pun}` : 'none')
    + row('Weak points', x.flags?.join(', ') || 'none found') + row('Seen on Reddit', x.posts && `${many(x.posts, 'time')}, at most ${many(x.best, 'vote')}`));
}

// Plays the recording right here, without the play window. Plays in the admin page are never counted.
const hearHere = m => m.kind === 'video' ? '' : `<button class="pill on hear-here" data-url="/audio/${esc(m.file)}" onclick="hear(this)"><span class="go" aria-hidden="true">▶</span> Listen <small>${length(m.seconds)}, ${esc(m.performer || 'recording')}</small></button>`;

function jokePage(d) {
  const j = d.joke, s = d.scan || j.scan || {}, v = votesOf(d), rated = v.really + v.funny + v.not, seen = d.seen, [state, tone] = stateOf(j);
  const listens = d.listens.reduce((a, l) => a + l.presses, 0), heard = d.listens.reduce((a, l) => a + l.finished, 0), video = d.plays.find(p => p.kind === 'video');
  const shares = d.shares.reduce((a, x) => a + x.n, 0), live = d.media.filter(m => !m.removed_at);
  const fact = (n, x) => x === null || x === undefined || x === '' || (Array.isArray(x) && !x.length) ? '' : plainRow(n, Array.isArray(x) ? x.join(', ') : x);
  return `${back()}<p class="d-soft">Joke number ${j.id}</p>
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:4px 0 16px"><h2 class="d-big">${esc(title(j))}</h2><span class="d-tag ${tone}">${state}</span></div>
    <div class="d-two" style="margin-top:0">
      <div>${live.map(hearHere).join('')}<div class="joke-text">${esc(j.story)}</div><p class="joke-last">${esc(j.punchline)}</p>
        ${live.filter(m => m.kind === 'video').map(m => `<div class="here">${player(m)}</div>`).join('')}
        <div class="pills" style="margin-top:18px">
          <button class="pill on" onclick="openEdit(${j.id})">Edit the text</button>
          ${d.can_tidy ? `<button class="pill" onclick="tidy(${j.id})">Fix the spacing now</button>` : ''}
          ${j.is_archived ? `<button class="pill" onclick="onSite(${j.id}, true)">Put it on the site</button>` : `<button class="pill red" onclick="onSite(${j.id}, false)">Take it off the site</button>`}
          ${live.map(m => playAs(j.id, m)).join('\n          ')}
        </div><p class="d-msg" id="itemMsg" role="status"></p>
        ${d.sites.haha ? `<div class="pills"><a class="pill" href="/admin/visit/haha?joke=${j.id}" target="_blank" rel="noopener">See it on HaHa.com ↗</a>${d.sites.laughdad ? `
          <a class="pill" href="/admin/visit/laughdad?joke=${j.id}" target="_blank" rel="noopener">See it on LaughDad.com ↗</a>` : ''}</div>
        <p class="d-soft" style="margin-top:8px">The real page, as a new visitor gets it. Nothing you do there is counted or saved.</p>` : ''}</div>
      ${askBox({ ...j, talk: d.asks.filter(a => !a.taken_back).reverse() })}
    </div>
    <div class="d-grid" style="margin-top:16px">
      ${tile('Seen', num(seen.shown + seen.in_lists), seen.people ? `by ${many(seen.people, 'person', 'people')} *` : 'not yet *')}
      ${tile('Rated', num(rated), v.skip ? `skipped ${many(v.skip, 'time')}` : 'by visitors')}
      ${tile('Liked it', pct(v.really + v.funny, rated), rated ? `${num(v.really + v.funny)} of ${num(rated)}` : 'no votes yet')}
      ${tile('Claude\'s rating', j.quality == null ? '–' : Number(j.quality).toFixed(1), d.rank ? `number ${num(d.rank.place)} of ${num(d.rank.of)}` : 'not read yet')}
      ${tile('Shared', num(shares), d.brought ? `brought ${many(d.brought, 'visit')}` : 'by link or email')}
      ${tile('Reported', num(d.reports.length), 'by visitors')}
    </div>
    <p class="d-soft" style="margin-top:8px">* Views have been counted since Dec 31, 2026.${j.times_shown ? ` Before that and since, it was rated or skipped ${many(j.times_shown, 'time')}.` : ''}</p>
    <div class="d-head"><h2>Its recording and video</h2></div>
    ${live.length ? `<div class="d-grid" style="grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr))">${live.map(m => `<a class="d-link" style="gap:12px;align-items:center" href="#${m.kind}/${j.id}">${m.kind === 'video' ? `<img src="/video/${esc(m.file.replace(/\.mp4$/, '.jpg'))}" alt="" width="42" height="56" style="object-fit:cover;border-radius:7px"/>` : d.pics[0] ? art(d.pics[0], ' width="48" height="48"') : '<span style="font-size:1.6rem" aria-hidden="true">🎧</span>'}
      <span>${m.kind === 'video' ? 'Acted' : 'Read'} by ${esc(m.performer || 'somebody')}<small>${length(m.seconds)}, ${m.kind === 'video' ? `played ${many(video?.plays || 0, 'time')}` : `played ${many(listens, 'time')}, ${num(heard)} to the end`}</small></span></a>`).join('')}</div>` : empty('None yet.')}
    ${makeBox(d)}
    <div class="d-two">
      ${s.ratings ? box(`Claude's ratings`, Object.entries(RATING).map(([k, n]) => `<div class="meter"><span>${n}</span><i style="--w:${10 * s.ratings[k]}%"></i><b>${Number(s.ratings[k])}</b></div>`).join('')) : ''}
      ${j.details ? secondLook(j.details) : ''}
      ${j.age_scores ? box('How funny for each age', ['8 to 12', '13 to 17', '18 to 34', '35 to 54', '55 and over'].map((n, i) => j.age_scores[i] == null ? plainRow(n, 'not suitable') : `<div class="meter"><span>${n}</span><i style="--w:${10 * j.age_scores[i]}%"></i><b>${Number(j.age_scores[i])}</b></div>`).join('')
        + fact('Size of the laugh', { 1: 'a smile', 2: 'a laugh', 3: 'a big laugh' }[j.laugh]) + fact('You need to know', j.refs || 'nothing special') + fact('Fine for the emails', j.email_ok == null ? null : j.email_ok ? 'yes' : 'no')) : ''}
      ${box('What visitors said', [['Really funny', v.really], ['Funny', v.funny], ['Not funny', v.not], ['Skipped', v.skip]].map(([n, x]) => plainRow(n, num(x))).join('') + groanRow(d.votes))}
      ${box('How people read it', (seen.shown || seen.in_lists ? fact('Looked at it for (middle)', seen.on_screen == null ? null : length(seen.on_screen / 1000)) + fact('Time to the punchline (middle)', seen.to_punchline == null ? null : length(seen.to_punchline / 1000))
        + fact('Reached the punchline', seen.on_play ? pct(seen.punchlines, seen.on_play) : null) + fact('Stopped for a while', num(seen.pauses)) + fact('Copied the text', num(seen.copied)) + fact('Asked for more like it', num(seen.more_like)) : empty('Nobody has seen it since counting started.')))}
      ${box('What the admins said', d.admin_says.length ? d.admin_says.map(r => plainRow(r.admin, `${SAID[r.rating]}, ${when(r.at)}`)).join('') : empty('No rating yet. Press play to give yours.'))}
      ${d.ends.length ? box('What they did next', d.ends.map(e => plainRow(ENDS[e.name] || e.name, num(e.n))).join('')) : ''}
      ${d.places.length ? box('Where they saw it', d.places.map(e => plainRow(placeName(e.name), num(e.n))).join('')) : ''}
      ${box('About this joke', fact('Category', j.category) + fact('Claude\'s categories', s.categories) + fact('Where it came from', j.source) + fact('Its number there', j.external_id) + fact('Added', when(j.created))
        + fact('Kind of humor', s.humor) + fact('Form', s.format) + fact('Topics', s.topics) + fact('Tone', s.tone) + fact('Suits', { all: 'all ages', teen: 'teens and up', adult: 'adults' }[s.age]) + fact('Sensitive', s.sensitive)
        + fact('Words', s.words) + fact('Time to tell it', s.seconds && length(s.seconds)) + fact('Punchline', j.no_punch ? 'none, shown as one text' : null) + fact('Read by Claude', s.scanned && shortDay(s.scanned)))}
      ${s.idea || j.explainer ? box('Why it is funny', `${j.explainer ? `<p>${esc(j.explainer)}</p>` : ''}${s.idea ? `<p class="d-soft" style="margin-top:8px">In one line: ${esc(s.idea)}</p>` : ''}`) : ''}
      ${j.similar_to ? box('Looks like another joke', plainRow(`Joke ${j.similar_to}`, `${Math.round(j.similarity * 100)}% the same`, `#joke/${j.similar_to}`)) : ''}
      ${d.reports.length ? box('Reports', d.reports.map(r => plainRow(r.reason || 'no reason given', `${when(r.at)}${r.resolved ? ', dealt with' : ''}`)).join('') + '<div class="pills" style="margin-top:10px"><a class="pill" href="#reports">Open Reports</a></div>') : ''}
    </div>
    <div class="d-box" style="margin-top:14px"><h3>Its history</h3>${itemHistory(d)}</div>`;
}

const Q = 'Question: ';
const REASONS = ['Offensive or hateful', 'Duplicate joke', 'Broken or incomplete', 'Spam or low quality'];
const askedText = note => note.startsWith(Q) ? `You asked: ${note.slice(Q.length)}` : isReview(note) ? 'Claude was asked to look into a report' : `You wanted: ${note}`;
const isReview = note => note.startsWith('Review:');
const VERDICT = { fine: ['Nothing wrong', 'good'], repair: ['Needs a repair', ''], remove: ['Better off the site', 'bad'] };
const TWICE = 'Claude answers twice a day, around 3:45 in the morning and in the afternoon, New York time';
// What Claude found and everything John and Claude said about one joke, on its own page and on a reported
// joke. After a press, act() shows that place again.
function askBox(j, plain) {
  const id = j.joke_id || j.id, talk = j.talk, waits = j.repair === 'waiting', mine = talk.find(t => !t.answered && !isReview(t.note));
  const said = (who, html) => `<div class="say ${who}"><b>${who === 'you' ? 'You' : 'Claude'}</b>${html}</div>`;
  const turns = talk.map(t => {
    const v = VERDICT[t.verdict], text = t.answer || (t.repaired ? 'Here is a new version.' : '');
    return (isReview(t.note) ? '' : said('you', esc(t.note.replace(Q, '')))) + (t.answered ? said('claude', `${v ? `<span class="d-tag ${v[1]}">${v[0]}</span> ` : ''}${esc(text)}`)
      : `<p class="d-soft">${isReview(t.note) ? 'Claude will look into this report by itself.' : `Sent ${when(t.asked)}.`} ${TWICE}.</p>`);
  }).join('');
  const last = talk.filter(t => t.answered).pop();
  const html = `${turns}
    ${waits ? `<div class="ask-new"><strong>Claude's new version</strong><div class="cmp joke-text">${compare(`${j.story}\n\n${j.punchline}`, `${j.new_story}\n\n${j.new_punchline}`)[1]}</div>
      <p class="d-soft" style="margin-top:10px">Green words are new. The old text is kept in the joke's history.</p>
      <div class="pills"><button class="pill on" onclick="scanDo(${id}, 'approve', 'The new version is on the joke.', this)">Use it</button><button class="pill" onclick="scanDo(${id}, 'skip', 'The old text stays.', this)">Keep the old one</button></div></div>` : ''}
    ${plain && last?.verdict === 'remove' ? (j.is_archived ? '<p class="d-soft">The joke is off the site.</p>' : `<div class="pills"><button class="pill red" onclick="onSite(${id}, false, this)">Take it off the site</button></div>`) : ''}
    ${mine ? `<div class="pills"><button class="pill" onclick="sendAsk(${id}, 'back', this)">Take my message back</button></div>
      <details style="margin-top:10px"><summary class="d-soft" style="cursor:pointer">Change my message</summary>${askForm(j, mine.note.replace(Q, ''))}</details>` : askForm(j)}`;
  return plain ? `<div class="ask"><strong>Claude about this joke</strong>${html}</div>` : box('Claude about this joke', html);
}
const known = j => (j.reason || '').split(', ').filter(r => REASONS.includes(r)).join(', ');
const askForm = (j, text = '') => `<div class="ask-form">
  <textarea class="d-note" maxlength="980" aria-label="Your question, or what to change" placeholder="${j.talk.some(t => t.answered) ? 'Reply to Claude, or say what to change.' : 'Ask a question, like: why is this funny? Or say what to change.'}">${esc(text)}</textarea>
  <div class="pills"><button class="pill on" onclick="sendAsk(${j.joke_id || j.id}, 'question', this)">Ask Claude</button><button class="pill on" onclick="sendAsk(${j.joke_id || j.id}, 'repair', this)"${known(j) ? ` data-reason="${esc(known(j))}"` : ''}>Have it repaired</button></div>
  <details style="margin-top:10px"><summary class="d-soft" style="cursor:pointer">Ideas for a repair</summary><div class="pills" style="margin-top:8px">${FIXES.map(f => `<button class="pill" onclick="addFix(this)">${f}</button>`).join('')}</div></details>
  <p class="d-soft" style="margin-top:10px">Free. ${TWICE}. A new text shows on the site only after you approve it. Write only about the joke, because these messages aren't private.</p></div>`;
function addFix(btn) { const t = btn.closest('.ask-form').querySelector('textarea'); t.value = (t.value.trim() ? t.value.trim().replace(/[.]?$/, '. ') : '') + btn.textContent + '.'; t.focus(); }

async function act(work, done, btn) {
  const report = btn?.closest('.report-card')?.id;
  if (btn) btn.disabled = true;
  const r = await work.catch(e => ({ error: e.message }));
  if (report) {
    if (!r.error) { await loadReports(); loadDashboard(); }
    else btn.disabled = false;
    const say = document.querySelector(`#${report} .rc-say`);
    if (say) say.textContent = r.error ? `That did not work. ${r.error}` : done;
    return;
  }
  if (btn) btn.disabled = false;
  if (r.error) { const m = $('itemMsg'); if (m) { m.style.color = '#ff9b9b'; m.textContent = r.error; } return; }
  await showItem(...location.hash.slice(1).split('/'));
  if ($('itemMsg')) $('itemMsg').textContent = done;
  loadDashboard();
}
const tidy = id => act(api('POST', `/api/admin/jokes/${id}/tidy`), 'The spacing is fixed.');
const onSite = (id, on, btn) => act(api('POST', `/api/admin/jokes/${id}/archive`, { archive: !on }), on ? 'It is back on the site.' : 'It is off the site. You can put it back on the joke\'s page.', btn);
const scanDo = (id, what, done, btn) => act(api('POST', `/api/admin/scans/${id}/${what}`), done, btn);
function sendAsk(id, what, btn) {
  const t = btn.closest('.ask-form')?.querySelector('textarea'), words = t?.value.trim();
  if (what === 'question' && !words) { t.placeholder = 'Write your question here first.'; return t.focus(); }
  const note = what === 'back' ? '' : what === 'question' ? Q + words
    : words || `Repair this joke.${btn.dataset.reason ? ` A visitor reported it as: ${btn.dataset.reason}.` : ''}`;
  act(api('POST', `/api/admin/scans/${id}/ask`, { note }), what === 'back' ? 'Taken back.' : `Sent. ${TWICE}.`, btn);
}
function putBack(changeId) {
  const c = item.changes.find(x => +x.id === changeId), text = Object.fromEntries(Object.entries(c.was).filter(([k]) => ['title', 'story', 'punchline'].includes(k)));
  if (confirm('Put the text from before this change back on the joke? You can undo that here too.')) act(api('PATCH', `/api/admin/jokes/${item.joke.id}`, text), 'The earlier text is back.');
}

// ── What was said, beside the joke as it is written ───────────
// Compares words only: capitals, quotation marks and punctuation don't count as a difference.
function compare(written, spoken) {
  const split = t => String(t).trim().split(/(\s+)/), bare = w => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const parts = [split(written), split(spoken)], words = parts.map(p => p.map((w, i) => [bare(w), i]).filter(([w]) => w));
  const [a, b] = words, len = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) len[i][j] = a[i][0] === b[j][0] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  const same = [new Set(), new Set()];
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i][0] === b[j][0]) { same[0].add(a[i++][1]); same[1].add(b[j++][1]); }
    else if (len[i][j + 1] >= len[i + 1][j]) j++; else i++;
  }
  const html = [0, 1].map(k => parts[k].map((w, i) => bare(w) && !same[k].has(i) ? `<${k ? 'ins' : 'del'}>${esc(w)}</${k ? 'ins' : 'del'}>` : esc(w)).join('').replace(/<\/(ins|del)>(\s+)<\1>/g, '$2'));
  return [...html, { written: a.length, spoken: b.length, same: same[1].size }];
}

function mediaPage(d, kind) {
  const m = d.media.find(x => x.kind === kind && !x.removed_at) || d.media.find(x => x.kind === kind), j = d.joke;
  if (!m) return `${back()}<div class="empty">This joke has no ${kind}.</div>`;
  const audio = kind === 'recording', p = d.plays.find(x => x.kind === (audio ? 'audio' : 'video')) || {}, daysOf = d.listens;
  const plays = audio ? daysOf.reduce((a, l) => a + l.presses, 0) : p.plays || 0, ends = audio ? daysOf.reduce((a, l) => a + l.finished, 0) : p.ends || 0;
  const stops = Array.from({ length: 10 }, (_, i) => d.stops.find(s => s.kind === (audio ? 'audio' : 'video') && s.tenth === i)?.n || 0), most = Math.max(...stops);
  const [w, s, n] = m.words ? compare(`${j.story}\n\n${j.punchline}`, m.words) : [], verb = audio ? 'Read' : 'Acted';
  return `${back()}<p class="d-soft">${audio ? 'Recording' : 'Video'} of joke number ${j.id}</p>
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:4px 0 16px"><h2 class="d-big">${esc(title(j))}</h2>${m.removed_at ? `<span class="d-tag bad">Taken off ${when(m.removed_at)}</span>` : ''}</div>
    <div class="d-two" style="margin-top:0"><div>${m.removed_at ? empty('The file is no longer on the site. Its data is kept.') : `${audio ? '' : player(m)}<div class="pills" style="margin:0 0 14px">${playAs(d.joke.id, m, audio ? '▶ Play it and rate it' : '▶ Play it big and rate it')}</div>${audio ? player(m) : ''}`}${audio && d.pics.length ? `<div style="display:flex;gap:20px;margin-top:16px">${d.pics.map((p, i) => `<figure style="margin:0;text-align:center">${art(p, ' width="96" height="96"')}<figcaption class="d-soft">${i ? 'With the last word' : 'During the story'}</figcaption></figure>`).join('')}</div>` : ''}</div>
      ${box('About it', plainRow(`${verb} by`, m.performer || 'unknown', m.performer && `#${audio ? 'voices' : 'characters'}`) + plainRow('Length', length(m.seconds)) + plainRow('Added', when(m.added_at)) + plainRow('File', m.file)
        + plainRow('The joke', title(j), `#joke/${j.id}`) + d.media.filter(x => x.kind !== kind && !x.removed_at).map(x => plainRow(x.kind === 'video' ? 'Its video' : 'Its recording', x.performer, `#${x.kind}/${j.id}`)).join(''))}</div>
    <div class="d-grid" style="margin-top:14px">${tile('Played', num(plays), p.people ? `by ${many(p.people, 'person', 'people')} *` : 'by visitors')}${tile('To the end', pct(ends, plays), `${num(ends)} of ${num(plays)}`)}
      ${tile('Paused', num(p.pauses), 'times *')}${tile('Had to wait or failed', num((p.waits || 0) + (p.errors || 0)), 'slow connection *')}${audio ? '' : tile('Without sound', num(p.muted), 'plays *')}</div>
    <p class="d-soft" style="margin-top:8px">* Counted since Dec 31, 2026.</p>
    <div class="d-head"><h2>How the ${audio ? 'spoken' : 'video\'s'} words differ from the written joke</h2></div>
    ${m.words ? `<p>${n.same === n.spoken && n.same === n.written ? 'Word for word the same.' : `${many(n.spoken, 'word')} spoken, ${num(n.written)} written. ${pct(n.same, n.spoken)} of the spoken words are in the written joke, in the same order.`}</p>
      <div class="d-two cmp">${box('As written on the site', `<div class="joke-text">${w}</div><p class="d-soft" style="margin-top:10px"><del>Marked</del> words are not spoken.</p>`)}${box(`As ${esc(m.performer || 'the voice')} says it`, `<div class="joke-text">${s}</div><p class="d-soft" style="margin-top:10px"><ins>Marked</ins> words are new.</p>`)}</div>` : empty('We don\'t have the words of this one.')}
    <div class="d-two">${box('Where people stop', most ? `<div class="d-chart" style="height:90px">${stops.map((x, i) => `<div style="--h:${100 * x / most}%" tabindex="0" data-tip="${length(m.seconds * i / 10)}: ${num(x)}"></div>`).join('')}</div><div class="d-ends"><span>Start</span><span>End</span></div>` : empty('Nobody has stopped it halfway yet.'))}
      ${audio && daysOf.length ? box('Plays by day', daysOf.slice(-14).reverse().map(l => plainRow(shortDay(l.day), `${num(l.presses)}, ${num(l.finished)} to the end`)).join('')) : ''}</div>`;
}

// ── Recordings, videos, voices and characters ─────────────────
const voicePlayer = new Audio();
let playingBtn = null;
const rest = () => { if (playingBtn) playingBtn.querySelector('.go').textContent = '▶'; playingBtn = null; };
voicePlayer.addEventListener('ended', rest);
voicePlayer.addEventListener('pause', rest);
document.addEventListener('play', e => { if (e.target.matches('video')) voicePlayer.pause(); }, true);
function hear(btn) {
  if (playingBtn === btn) return voicePlayer.pause();
  voicePlayer.pause(); rest();
  document.querySelectorAll('.m-pic video, .big-video').forEach(v => v.pause());
  voicePlayer.src = btn.dataset.url;
  playingBtn = btn; btn.querySelector('.go').textContent = '❚❚';
  voicePlayer.play().catch(e => { if (e.name !== 'AbortError') { rest(); btn.title = 'This recording could not be played'; } });
}
function watch(btn) {
  voicePlayer.pause();
  document.querySelectorAll('.m-pic video').forEach(v => v.pause());
  const v = document.createElement('video');
  Object.assign(v, { src: btn.dataset.url, controls: true, playsInline: true, autoplay: true });
  const box = document.createElement('div');
  box.className = 'm-pic'; box.style.cssText = 'flex-basis:150px;height:266px'; box.append(v);
  btn.replaceWith(box);
}
const still = f => `/video/${f.replace(/\.mp4$/, '.jpg')}`;
const art = (name, size = '') => `<img class="art" src="/pics/${esc(name)}.webp" alt="" loading="lazy"${size}/>`; // the picture visitors see while the recording plays
const playButton = (i, pic) => i.removed_at ? `<div class="m-pic">${esc((i.performer || '?')[0])}</div>` : `<button class="m-pic" data-url="/${i.kind === 'video' ? 'video' : 'audio'}/${esc(i.file)}" ${i.joke ? `data-joke="${i.joke}" data-play="${i.kind}"` : ''} onclick="${i.joke ? 'playJoke' : i.kind === 'video' ? 'watch' : 'hear'}(this)" aria-label="Play ${esc(i.title || i.file)}">
  ${i.art ? art(i.art) : pic || i.kind === 'video' ? `<img src="${esc(pic || still(i.file))}" alt="" loading="lazy"/>` : esc((i.performer || '?')[0])}<span class="go" aria-hidden="true">▶</span></button>`;
const mediaCard = i => `<div class="m-card${i.removed_at ? ' off' : ''}">${playButton(i)}<div class="m-info"><strong><a href="#${i.kind}/${i.joke}">${esc(i.title || i.file)}</a></strong>${esc(i.about || '')}
  <small><span class="m-who">${esc(i.performer || '')}</span> · ${length(i.seconds)}${i.written ? ` · ${many(i.written, 'word')} written` : ''}</small><small>Played ${many(i.presses, 'time')}${i.presses ? `, ${pct(i.finished, i.presses)} to the end` : ''}${i.removed_at ? ' · taken off' : i.on_site ? '' : ' · joke not on the site'}</small></div></div>`;

async function needMedia(at) {
  if (!media) { at.innerHTML = '<div class="spinner"></div>'; media = await api('GET', '/api/admin/media').catch(e => ({ error: e.message })); }
  if (media.error) { at.innerHTML = `<div class="empty">Could not load these. ${esc(media.error)}</div>`; media = null; return false; }
  return true;
}
const view = { q: '', sort: 'new', group: '', who: '', open: new Set(), shown: {} };
try { Object.assign(view, JSON.parse(localStorage.getItem('haha_media_view') || '{}')); } catch (e) {}
const by = (value, way) => (a, b) => { const x = value(a), y = value(b); return x == null || y == null ? (x == null) - (y == null) : way * (x - y); }; // without a number: last
const SORTS = {
  new: ['Newest first', () => 0], most: ['Most played first', by(i => i.presses, -1)], end: ['Heard or seen to the end', (a, b) => by(i => i.finished / i.presses || 0, -1)(a, b) || b.presses - a.presses],
  long: ['Longest to play first', by(i => i.seconds, -1)], short: ['Shortest to play first', by(i => i.seconds, 1)],
  words: ['Longest written joke first', by(i => i.written, -1)], few: ['Shortest written joke first', by(i => i.written, 1)], title: ['A to Z', (a, b) => (a.title || '').localeCompare(b.title || '')]
};
// Ranges: the first one whose limit is above the number. Their order is the order of the sections.
const range = (limits, unit) => n => { const at = limits.findIndex(l => n < l), i = at < 0 ? limits.length : at; return [i, !i ? `Under ${limits[0]} ${unit}` : at < 0 ? `${limits[i - 1]} ${unit} or more` : `${limits[i - 1]} to ${limits[i] - 1} ${unit}`]; };
const GROUPINGS = {
  seconds: ['Length', i => range([10, 15, 20, 30, 60], 'seconds')(Math.round(i.seconds))], written: ['Length of the written joke', i => i.written ? range([25, 50, 100, 200], 'words')(i.written) : [9, 'Not known']],
  who: ['Voice or character', i => [0, i.performer || 'Not known']], category: ['Category', i => [0, i.category || 'No category']]
};
const options = (all, now) => Object.entries(all).map(([k, [n]]) => `<option value="${k}"${k === now ? ' selected' : ''}>${n}</option>`).join('');
function setView(change) {
  if ('group' in change) view.open = new Set();
  Object.assign(view, change, { shown: {} });
  try { localStorage.setItem('haha_media_view', JSON.stringify({ sort: view.sort, group: view.group })); } catch (e) {}
  drawMedia();
}
async function showMedia(kind, who = '') {
  const at = $(kind + 'Body');
  if (!await needMedia(at)) return;
  who = decodeURIComponent(who);
  if (view.who !== who || view.kind !== kind) Object.assign(view, { who, kind, q: '', open: new Set(), shown: {} });
  if (!SORTS[view.sort]) view.sort = 'new';
  if (!GROUPINGS[view.group]) view.group = '';
  const one = kind === 'recordings' ? 'recording' : 'video', all = media.items.filter(i => i.kind === one), names = [...new Set(all.map(i => i.performer).filter(Boolean))].sort();
  at.innerHTML = `${one === 'recording' ? `<div class="pills" style="margin-bottom:12px"><a class="pill${who ? '' : ' on'}" href="#recordings">All</a>${names.map(n => `<a class="pill${n === who ? ' on' : ''}" href="#recordings/${encodeURIComponent(n)}">${esc(n)}</a>`).join('')}</div>` : ''}
    <div class="toolbar"><input class="search-box" type="search" placeholder="Search title, joke number or ${one === 'video' ? 'character' : 'voice'}" aria-label="Search" value="${esc(view.q)}" oninput="setView({ q: this.value })"/>
      <label class="m-pick">Sort <select onchange="setView({ sort: this.value })">${options(SORTS, view.sort)}</select></label>
      <label class="m-pick">Group by <select onchange="setView({ group: this.value })"><option value="">No groups</option>${options(GROUPINGS, view.group)}</select></label></div>
    <div class="m-found"><p class="d-soft" id="${kind}Found" role="status"></p><div class="pills" id="${kind}Fold"></div></div><div id="${kind}List"></div>`;
  drawMedia();
}
// One list of cards, the first 60 of it until somebody asks for more
const cards = (items, key) => { const n = view.shown[key] || 60; return `<div class="m-list">${items.slice(0, n).map(mediaCard).join('')}</div>${items.length > n ? `<div class="pills" style="margin-top:14px"><button class="pill" data-key="${esc(key)}" onclick="view.shown[this.dataset.key] = ${n + 60}; drawMedia()">Show more</button></div>` : ''}`; };
let sections = [];
function drawMedia() {
  const kind = view.kind, one = kind === 'recordings' ? 'recording' : 'video', q = view.q.trim().toLowerCase();
  const found = media.items.filter(i => i.kind === one && (!view.who || i.performer === view.who) && (!q || (/^(joke )?#?\d+$/.test(q) && i.joke === Number(q.replace(/\D/g, ''))) || `${i.title} ${i.about} ${i.performer}`.toLowerCase().includes(q))).sort(SORTS[view.sort][1]);
  voicePlayer.pause();
  $(kind + 'Found').textContent = `${many(found.length, one)}, ${length(found.reduce((a, i) => a + i.seconds, 0))} in all`;
  const named = new Map();
  if (view.group) for (const i of found) { const [place, name] = GROUPINGS[view.group][1](i); if (!named.has(name)) named.set(name, { place, name, items: [] }); named.get(name).items.push(i); }
  sections = [...named.values()].sort((a, b) => a.place - b.place || a.name.localeCompare(b.name));
  $(kind + 'Fold').innerHTML = view.group && found.length ? '<button class="pill" onclick="foldAll(true)">Open all</button><button class="pill" onclick="foldAll(false)">Close all</button>' : '';
  $(kind + 'List').innerHTML = !view.group ? cards(found, '') : sections.map((s, n) => `<details class="m-group"${view.open.has(s.name) ? ' open' : ''} ontoggle="fold(this, ${n})"><summary><strong>${esc(s.name)}</strong><span>${many(s.items.length, one)}, ${length(s.items.reduce((a, i) => a + i.seconds, 0))}</span></summary><div>${view.open.has(s.name) ? cards(s.items, s.name) : ''}</div></details>`).join('');
}
// The cards of a section are made when it opens, so a long list stays quick
function fold(at, n) {
  const s = sections[n], inside = at.lastElementChild;
  if (!s || at.open === view.open.has(s.name)) return;
  view.open[at.open ? 'add' : 'delete'](s.name);
  if (!at.open && inside.contains(playingBtn)) voicePlayer.pause();
  inside.innerHTML = at.open ? cards(s.items, s.name) : '';
}
function foldAll(open) { view.open = new Set(open ? sections.map(s => s.name) : []); drawMedia(); }
const toggle = (kind, name) => { const on = !media.off[kind + 's'].includes(name); return `<button class="switch" role="switch" aria-checked="${on}" data-kind="${kind}" data-name="${esc(name)}" onclick="flip(this)">${on ? 'On for new ones' : 'Off for new ones'}</button>`; };
async function flip(btn) {
  const { kind, name } = btn.dataset, on = btn.getAttribute('aria-checked') !== 'true';
  btn.disabled = true;
  const r = await api('POST', '/api/admin/performers', { kind, name, on }).catch(e => ({ error: e.message }));
  btn.disabled = false;
  if (r.error) return alert(r.error);
  media.off = r;
  btn.setAttribute('aria-checked', on); btn.textContent = on ? 'On for new ones' : 'Off for new ones';
  btn.closest('.m-card').classList.toggle('off', !on);
  loadDashboard();
}
const sums = items => items.reduce((a, i) => ({ plays: a.plays + i.presses, ends: a.ends + i.finished, seconds: a.seconds + i.seconds }), { plays: 0, ends: 0, seconds: 0 });
async function showVoices() {
  const at = $('voicesBody');
  if (!await needMedia(at)) return;
  const rows = media.voices.map(name => {
    const recs = media.items.filter(i => i.kind === 'recording' && i.performer === name), cast = media.characters.filter(c => c.voice === name), vids = media.items.filter(i => i.kind === 'video' && cast.some(c => c.name === i.performer));
    return { name, recs, vids, cast };
  }).sort((a, b) => b.recs.length - a.recs.length || a.name.localeCompare(b.name));
  at.innerHTML = `<div class="m-list">${rows.map(({ name, recs, vids, cast }) => {
    const s = sums(recs), sample = recs.find(i => !i.removed_at) || vids[0];
    return `<div class="m-card${media.off.voices.includes(name) ? ' off' : ''}">${sample ? playButton({ ...sample, performer: name, art: null }) : `<div class="m-pic">${esc(name[0])}</div>`}<div class="m-info"><strong>${esc(name)}</strong>
      ${recs.length ? `<a class="m-who" href="#recordings/${encodeURIComponent(name)}">${many(recs.length, 'recording')}</a>, ${length(s.seconds)}` : ''}${recs.length && vids.length ? '<br/>' : ''}${vids.map(v => `${toVideo(v, `Voice of ${v.performer}`)}`).join('<br/>')}
      <small>${recs.length ? `Played ${many(s.plays, 'time')}${s.plays ? `, ${pct(s.ends, s.plays)} to the end` : ''}` : 'Only in a video so far'}</small>${toggle('voice', name)}</div></div>`;
  }).join('')}</div>`;
}
const toVideo = (v, words) => v.joke ? `<a class="m-who" href="#video/${v.joke}">${esc(words)}</a>` : `<span class="m-who">${esc(words)}</span>`;
async function showCharacters() {
  const at = $('charactersBody');
  if (!await needMedia(at)) return;
  at.innerHTML = `<div class="m-list">${media.characters.map(c => {
    const vids = media.items.filter(i => i.kind === 'video' && i.performer === c.name), pic = c.pic || (vids[0] && still(vids[0].file));
    return `<div class="m-card${media.off.characters.includes(c.name) ? ' off' : ''}">${vids[0] ? playButton(vids[0], pic) : `<div class="m-pic">${pic ? `<img src="${esc(pic)}" alt="" loading="lazy"/>` : esc(c.name[0])}</div>`}<div class="m-info"><strong>${esc(c.name)}</strong>${esc(c.kind)}
      <small>${c.voice ? `Voice: ${esc(c.voice)}` : vids.length ? 'Voice made with the video' : 'No voice yet'}</small><small>${vids.map(v => `${toVideo(v, v.title || 'A joke not on the site')}, played ${many(v.presses, 'time')}`).join('<br/>') || 'Not in a video yet'}</small>${toggle('character', c.name)}</div></div>`;
  }).join('')}</div>`;
}

// ── History ───────────────────────────────────────────────────
const FIELD = { title: 'title', safe_title: 'title', story: 'setup', punchline: 'punchline', category: 'category', no_punch: 'with or without a punchline' };
const STATE = { is_archived: ['put on the site', 'taken off the site'], is_low: ['back above your line', 'hidden, under your line'], is_held: ['released', 'held back'], is_nsfw: ['no longer 18+', 'marked 18+'], is_pending: ['decided', 'sent in'], is_waiting: ['checked', 'waiting to be checked'] };
function changeText(became, fields = Object.keys(became)) {
  const words = [...new Set(fields.map(f => FIELD[f]).filter(Boolean))], states = fields.filter(f => STATE[f]).map(f => became[f] === undefined ? null : STATE[f][became[f] ? 1 : 0]).filter(Boolean);
  return [words.length && `${words.join(', ').replace(/, ([^,]*)$/, ' and $1')} changed`, ...states].filter(Boolean).join('; ') || (fields.includes('removed_at') ? became.removed_at ? 'taken off by you' : 'put back by you' : 'changed');
}
const ACTIONS = [[/jokes\/:id\/rating/, 'You rated a joke'], [/jokes-many\/:id\/undo/, 'You undid a change to many jokes'], [/jokes-many/, 'You changed many jokes at once'], [/joke-lists/, 'You saved or removed a list of jokes'], [/jokes\/:id\/wish/, 'You changed what to record or film for a joke'], [/jokes\/:id\/archive/, 'You put a joke on or off the site'], [/jokes\/:id\/adult/, 'You changed whether a joke is 18+'], [/jokes\/:id\/tidy/, 'You pressed Fix the spacing on a joke'], [/scans\/:id\/ask|owner\/jokes\/:id/, 'You wrote or decided something about a joke'],
  [/scans\/bulk/, 'You decided about a whole list'], [/scans\/undo-all/, 'You undid all repairs'], [/scans\/:id/, 'You decided about a repair or rating'], [/duplicates/, 'You worked on duplicates'], [/reports/, 'You dealt with a report'], [/quality/, 'You moved the quality line'],
  [/auto-digest|weekly\/mode/, 'You switched the Monday email'], [/digest|weekly\/send/, 'You sent the weekly email'], [/weekly\/test/, 'You sent yourself a test of the weekly email'], [/admin\/weekly/, 'You changed the next weekly email'], [/looks/, 'You switched a look'], [/admin\/club/, "You changed the members' club"], [/categories/, 'You combined or split categories'], [/line-breaks/, 'You ran the clean-up'], [/nicknames/, 'You removed a nickname'], [/performers/, 'You switched a voice or character'],
  [/backup/, 'You made a backup script'], [/scrape/, 'You looked for new jokes'], [/^DELETE/, 'You deleted a joke'], [/hand-edits/, 'You undid a hidden or translated joke']];
const jokeLink = id => id ? ` <a href="#joke/${id}">Joke ${id}</a>` : '';
function lineText(l) {
  const i = l.info || {}, n = l.n;
  if (l.what === 'changed') return n === 1 ? `${jokeLink(l.joke)}: ${esc(changeText(i.became || {}, i.fields))}` : `${many(n, 'joke')}: ${esc(changeText(i.became || {}, i.fields))}`;
  if (l.what === 'added') return `${many(n, 'joke')} added from ${esc(i.source || 'unknown')}${n === 1 ? jokeLink(l.joke) : ''}`;
  if (l.what === 'deleted') return `Joke deleted for good<small>${esc(i.text)}</small>`;
  if (l.what === 'media_on' || l.what === 'media_off') return `${many(n, i.kind)} ${l.what === 'media_on' ? 'added' : 'taken off'}<small>${esc((i.who || []).filter(Boolean).join(', '))}</small>`;
  if (l.what === 'switch') return `${esc(i.name)} (${i.kind}) switched ${i.on ? 'on' : 'off'} for new ones`;
  return `${(ACTIONS.find(([re]) => re.test(i.item)) || [, `You used ${esc(i.item)}`])[1]}${jokeLink(l.joke)}`;
}
let historyShow = 'all';
async function showHistory(show = historyShow, before) {
  historyShow = show;
  const at = $('historyBody');
  if (!before) at.innerHTML = `<div class="pills">${[['all', 'Everything'], ['jokes', 'Jokes'], ['media', 'Recordings and videos'], ['you', 'What you did']].map(([k, n]) => `<button class="pill${k === show ? ' on' : ''}" onclick="showHistory('${k}')">${n}</button>`).join('')}</div><div id="historyList" style="margin-top:12px"><div class="spinner"></div></div><div class="pills" id="historyMore" style="margin-top:14px"></div>`;
  const d = await api('GET', `/api/admin/history?show=${show}${before ? `&before=${encodeURIComponent(before)}` : ''}`).catch(e => ({ error: e.message }));
  if (show !== historyShow) return;
  const list = $('historyList');
  if (!before) list.innerHTML = '';
  if (d.error) { list.insertAdjacentHTML('beforeend', `<div class="empty">Could not load the history. ${esc(d.error)}</div>`); return; }
  list.insertAdjacentHTML('beforeend', d.lines.map(l => `<div class="d-line"><time>${when(l.at)}</time><div>${lineText(l)}</div></div>`).join('') || empty('Nothing yet.'));
  $('historyMore').innerHTML = d.more ? `<button class="pill" onclick="showHistory(historyShow, '${d.lines[d.lines.length - 1].at}')">Show older</button>` : '';
}
function itemHistory(d) {
  const lines = [
    { at: d.joke.created, html: `Added from ${esc(d.joke.source)}` },
    ...(d.joke.scan?.scanned ? [{ at: d.joke.scan.scanned + 'T12:00:00Z', day: 1, html: `Read and rated by Claude${d.joke.quality == null ? '' : `: ${Number(d.joke.quality).toFixed(1)}`}` }] : []),
    ...d.media.flatMap(m => [{ at: m.added_at, html: `${m.kind === 'video' ? 'Video' : 'Recording'} by ${esc(m.performer || 'somebody')} added` }, ...(m.removed_at ? [{ at: m.removed_at, html: `${m.kind === 'video' ? 'Video' : 'Recording'} taken off` }] : [])]),
    ...d.changes.map(c => { const texts = Object.keys(c.was).filter(k => ['title', 'story', 'punchline'].includes(k));
      return { at: c.at, html: `${esc(changeText(c.became).replace(/^\w/, x => x.toUpperCase()))}${texts.length ? `<details><summary class="d-soft" style="cursor:pointer">See the text from before</summary><small>${texts.map(k => esc(c.was[k])).join('\n\n')}</small><button class="pill" style="margin-top:8px" onclick="putBack(${c.id})">Put this back</button></details>` : ''}` }; }),
    ...d.asks.flatMap(a => [{ at: a.asked, html: `${esc(askedText(a.note))}${a.taken_back ? ' (taken back)' : ''}` },
      ...(a.answered ? [{ at: a.answered, html: `${a.repaired ? 'Claude wrote a new version' : isReview(a.note) ? 'Claude looked into the report' : 'Claude answered'}${a.answer ? `: ${esc(a.answer)}` : ''}` }] : [])]),
    ...d.wishes.map(w => ({ at: w.asked, html: `You asked for ${w.kind === 'recording' ? 'a recording' : w.style === 'filmed' ? 'a filmed video' : 'a simple video'}` })),
    ...d.reports.map(r => ({ at: r.at, html: `Reported by a visitor: ${esc(r.reason || 'no reason given')}` }))
  ].sort((a, b) => new Date(b.at) - new Date(a.at));
  return lines.map(l => `<div class="d-line"><time>${l.day ? shortDay(l.at.slice(0, 10)) : when(l.at)}</time><div>${l.html}</div></div>`).join('') + '<p class="d-soft" style="margin-top:10px">Changes to the text have been noted since Dec 31, 2026.</p>';
}

// ── The play window ───────────────────────────────────────────
// Shows the joke's card from HaHa.com in a frame (/admin/stage/ID), with rating buttons for the admin under it.
// The whole page, as visitors get it: /admin/visit
const SAID = { really: 'Really funny', funny: 'Funny', not: 'Not funny' };
let onStage = null; // the joke in the window, and the play buttons of the list it came from
function playJoke(btn) {
  voicePlayer.pause();
  document.querySelectorAll('video, audio').forEach(v => v.pause());
  const line = [...document.querySelectorAll('[data-play]')].filter(b => b.offsetParent && b.closest('section') === btn.closest('section')).map(b => ({ id: +b.dataset.joke, play: b.dataset.play, url: b.dataset.url }))
    .filter((x, i, l) => l.findIndex(y => y.id === x.id) === i);
  const n = Math.max(0, line.findIndex(x => x.id === +btn.dataset.joke));
  line[n] = { id: +btn.dataset.joke, play: btn.dataset.play, url: btn.dataset.url }; // a joke can have both
  stageShow(line, n);
  if (!$('stageWin').open) $('stageWin').showModal();
}
async function stageShow(line, n) {
  const { id, play, url } = line[n], video = play === 'video';
  onStage = { line, n, id };
  $('stageWin').classList.toggle('big', video); // a video is upright: it fills the height, with the buttons beside it
  $('stageWin').innerHTML = `<div class="st-top"><h2 id="stageName">Joke ${id}</h2><button class="pill" onclick="$('stageWin').close()">Close</button></div>
    ${video ? `<video controls autoplay playsinline poster="${esc(url.replace(/\.mp4$/, '.jpg'))}" src="${esc(url)}"></video>` : `<iframe src="/admin/stage/${id}?play=audio" title="The joke&#39;s card on HaHa.com" allow="autoplay"></iframe>`}
    <div class="st-side">    <div class="st-rate" id="stageRate" role="group" aria-label="Your rating as admin">${Object.entries({ not: '😑', funny: '😄', really: '🤣' }).map(([k, e]) => `<button data-rate="${k}" aria-pressed="false" onclick="stageRate('${k}')"><em aria-hidden="true">${e}</em>${SAID[k]}</button>`).join('')}</div>
    <p class="d-msg" id="stageMsg" role="status"></p>
    <div class="pills">${line.length > 1 ? `<button class="pill" onclick="stageGo(-1)"${n ? '' : ' disabled'}>‹ Previous</button><button class="pill" onclick="stageGo(1)"${n < line.length - 1 ? '' : ' disabled'}>Next ›</button>` : ''}<a class="pill" href="#joke/${id}" onclick="$('stageWin').close()">Everything about it</a></div></div>`;
  $('stageWin').querySelector('video')?.play().catch(() => {}); // it has a play button of its own
  const [r, d] = await Promise.all([api('GET', `/api/admin/jokes/${id}/rating`), api('GET', `/api/admin/jokes/${id}`)]).catch(e => [{ error: e.message }, {}]);
  if (onStage?.id !== id) return;
  if (d.title) $('stageName').textContent = d.title;
  stageSaid(r);
}
const stageGo = by => stageShow(onStage.line, onStage.n + by);
function stageSaid(r) {
  $('stageMsg').style.color = r.error ? '#ff9b9b' : '';
  if (r.error) { $('stageMsg').textContent = `That did not work. ${r.error}`; return; }
  onStage.mine = r.mine;
  $('stageRate').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.rate === r.mine); b.setAttribute('aria-pressed', b.dataset.rate === r.mine); });
  $('stageMsg').textContent = `${r.mine ? `Your rating, saved as "${r.admin}".` : `Rate it as "${r.admin}".`} Visitors' votes are not changed.${r.others.length ? ` ${r.others.map(o => `${o.admin}: ${SAID[o.rating]}`).join('. ')}.` : ''}`;
}
// Pressing the same one again takes it back
async function stageRate(rating) {
  const id = onStage.id, r = await api('POST', `/api/admin/jokes/${id}/rating`, { rating: rating === onStage.mine ? null : rating }).catch(e => ({ error: e.message }));
  if (onStage?.id === id) stageSaid(r);
  if (!r.error) onStage.rated = true;
}
$('stageWin').addEventListener('close', () => { $('stageWin').innerHTML = ''; onStage = null; if (/^#joke\//.test(location.hash)) refresh(); loadJokes(); }); // an empty window is a silent one

// ── Pages and menu ────────────────────────────────────────────
// Every element with data-menu starts a page and gets a line in the menu, so a new section only needs an id
// and data-menu. What follows it belongs to its page, up to the next one.
const pages = {};
const MORE = { overview: showDashboard, weekly: openMail, sent: openSent, jokes: arg => jokesPage.show(arg), recordings: who => showMedia('recordings', who), videos: () => showMedia('videos'), 'to-make': () => showToMake(), voices: showVoices, characters: showCharacters, history: () => showHistory(), comments: site => adminComments.show(site) };
const UNDER = { joke: 'jokes', recording: 'recordings', video: 'videos', number: 'overview' };
(() => {
  const menu = $('menu'), btn = $('menuBtn');
  for (const section of [...document.querySelectorAll('[data-menu]')]) {
    const page = document.createElement('section');
    section.before(page);
    for (let el = section; el && (el === section || !el.dataset?.menu) && el.id !== 'one';) { const next = el.nextElementSibling; page.append(el); el = next; }
    const link = document.createElement('a'), badge = section.querySelector('.count-badge');
    link.href = '#' + section.id;
    link.textContent = section.dataset.menu;
    if (badge) {
      const count = link.appendChild(document.createElement('small')), copy = () => { count.textContent = badge.textContent; };
      copy();
      new MutationObserver(copy).observe(badge, { childList: true, characterData: true, subtree: true });
    }
    $('menuList').append(link);
    pages[section.id] = { page, link, name: section.dataset.menu };
  }
  // LaughDad.com is a business of its own, with a dashboard of its own
  const dad = Object.assign(document.createElement('a'), { href: '/admin/laughdad', textContent: 'LaughDad.com ›' });
  pages.overview.link.after(dad);
  const open = on => { menu.classList.toggle('open', on); btn.setAttribute('aria-expanded', on); };
  btn.addEventListener('click', () => open(!menu.classList.contains('open')));
  document.addEventListener('click', e => { if (!menu.contains(e.target) || e.target.closest('a')) open(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') open(false); });
})();

function route(stay) {
  const [name, arg = ''] = location.hash.slice(1).split('/'), one = ['joke', 'recording', 'video', 'number'].includes(name);
  const id = one ? UNDER[name] : pages[name] ? name : 'overview';
  voicePlayer.pause();
  if (stay !== true) document.querySelectorAll('.wrap video, .wrap audio').forEach(v => v.pause());
  for (const [k, p] of Object.entries(pages)) {
    p.page.hidden = one || k !== id;
    p.link.classList.toggle('on', k === id);
    if (k === id) p.link.setAttribute('aria-current', 'page'); else p.link.removeAttribute('aria-current');
  }
  $('menuNow').textContent = pages[id].name;
  $('one').hidden = !one;
  if (name === 'number') showNumber(arg); else if (one) showItem(name, arg); else MORE[id]?.(arg);
  if (stay !== true) scrollTo(0, 0);
}
addEventListener('hashchange', route);
route();
loadDashboard();
loadPlannedMail();
loadReports(); // here, because it needs askBox
adminComments.load();
