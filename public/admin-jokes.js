// The Jokes section of the admin page. It loads one short line for every joke once, and filters, sorts, groups and counts
// them here. #jokes is the start page; #jokes/where=site&cat=Animals is a list, so Back and bookmarks work.
// Uses the helpers of admin.html and admin-dashboard.js ($, api, esc, num, many, when, player ...).
const jokesPage = (() => {
  const at = () => $('jokesBody');
  let all = null, byId = new Map(), lists = [], most = 1000, loading = null, stale = false;
  let S = {}, last = null, open = new Set(), more = {}, picked = new Set(), seen = null, current = null, words = null, catSort = 'n', step = '', undo = null, editing = null;

  // ── Filters ─────────────────────────────────────────────────
  // Each: its name, then key -> [name, test]. They combine.
  const F = {
    where: ['Where', { site: ['On the site', j => j.where === 'site'], low: ['Hidden, not funny enough', j => j.where === 'low'], held: ['Held back for you to check', j => j.where === 'held'], pending: ['Sent in by visitors', j => j.where === 'pending'],
      waiting: ['Imported, not checked', j => j.where === 'waiting'], off: ['Not on the site', j => j.where === 'off'], mine: ['Taken off by you', j => j.mine], chuck: ['Hidden Chuck Norris jokes', j => j.where === 'chuck'] }],
    cat: ['Category', {}],
    rate: ['Rating', { r95: ['9.5 and up', j => j.quality >= 9.5], r9: ['9 and up', j => j.quality >= 9], r8: ['8 and up', j => j.quality >= 8], mid: ['7.25 to 8', j => j.quality >= 7.25 && j.quality < 8], near: ['7 to 7.25', j => j.quality >= 7 && j.quality < 7.25],
      bad: ['Under 7', j => j.quality && j.quality < 7], none: ['Not rated', j => !j.quality] }],
    len: ['Length', { xs: ['Under 25 words', j => j.words < 25], s: ['25 to 49 words', j => j.words >= 25 && j.words < 50], m: ['50 to 99 words', j => j.words >= 50 && j.words < 100], l: ['100 words or more', j => j.words >= 100] }],
    hum: ['Kind of humor', {}],
    media: ['Recording or video', { norec: ['No recording', j => !j.voice], rec: ['Has a recording', j => j.voice], recno: ['Recording, but no video', j => j.voice && !j.video], vid: ['Has a video', j => j.video], asked: ['You asked for one', j => j.asked] }],
    who: ['Suits', { kids: ['Fine for ages 8 to 12', j => j.kids], grown: ['Not for children', j => !j.kids && !j.adult], adult: ['18+', j => j.adult] }],
    vis: ['Visitors', { reported: ['Reported, still open', j => j.reports], liked: ['Mostly funny (3 votes or more)', j => votes(j) >= 3 && j.not * 2 <= votes(j)], disliked: ['Mostly not funny (3 votes or more)', j => votes(j) >= 3 && j.not * 2 > votes(j)], unseen: ['Not seen since Dec 31, 2026', j => !j.seen] }],
    adm: ['Admin rating', { really: ['Really funny', j => j.admin === 3], funny: ['Funny', j => j.admin === 2], not: ['Not funny', j => j.admin === 1], none: ['Not rated by an admin', j => !j.admin] }],
    form: ['Punchline', { has: ['With a punchline', j => !j.whole], whole: ['Lists and others without one', j => j.whole] }],
    src: ['Came from', {}]
  };
  const votes = j => j.really + j.funny + j.not;
  const cap = s => s.replace(/^\w/, c => c.toUpperCase());
  const ORDER = { best: ['Best rated first', (a, b) => b.quality - a.quality], worst: ['Lowest rated first', (a, b) => (a.quality || 99) - (b.quality || 99)], long: ['Longest first', (a, b) => b.words - a.words], short: ['Shortest first', (a, b) => a.words - b.words],
    fresh: ['Newest first', (a, b) => b.id - a.id], seen: ['Seen most first', (a, b) => b.seen - a.seen], voted: ['Most votes first', (a, b) => votes(b) - votes(a)], az: ['A to Z', (a, b) => a.title.localeCompare(b.title)] };
  const TIERS = [[9.5, '9.5 and up'], [9, '9 to 9.5'], [8, '8 to 9'], [7.25, '7.25 to 8'], [7, '7 to 7.25'], [.01, 'Under 7'], [0, 'Not rated']];
  const LENGTHS = [[25, 'Under 25 words'], [50, '25 to 49 words'], [100, '50 to 99 words'], [200, '100 to 199 words'], [Infinity, '200 words or more']];
  const SECTIONS = {
    cat: ['Category', j => [0, j.category]], rate: ['Rating', j => { const i = TIERS.findIndex(t => j.quality >= t[0]); return [i, TIERS[i][1]]; }],
    len: ['Length', j => { const i = LENGTHS.findIndex(l => j.words < l[0]); return [i, LENGTHS[i][1]]; }], hum: ['Kind of humor', j => [0, cap((j.humor || [])[0] || 'not known')]],
    voice: ['Voice', j => [j.voice ? 0 : 1, j.voice || 'No recording']], where: ['Where', j => { const keys = Object.keys(F.where[1]); return [keys.indexOf(j.where), F.where[1][j.where][0]]; }]
  };
  const LISTS = [
    ['Best without a recording', 'To record next', 'where=site&rate=r9&media=norec'], ['Recorded, no video yet', 'Top jokes to film next', 'where=site&rate=r9&media=recno'],
    ['Short and strong', 'Quick clips and Instagram', 'where=site&rate=r9&len=xs'], ['Long stories', '100 words or more', 'where=site&len=l'],
    ['Reported', 'By visitors, still open', 'vis=reported'], ['Mostly not funny', 'For visitors, 3 votes or more', 'vis=disliked&sort=voted'],
    ['Nobody saw these', 'Since counting started Dec 31, 2026', 'where=site&vis=unseen'], ['Almost made it', 'Rated 7 to 7.25, hidden', 'where=low&rate=near'],
    ['Fine for children', 'Ages 8 to 12', 'where=site&who=kids'], ['18+ section', 'Shown only to adults', 'where=site&who=adult'],
    ['Newest on the site', 'Last added first', 'where=site&sort=fresh'], ['Everything', 'Hidden ones too', 'sort=fresh']
  ];
  const KEYS = [...Object.keys(F), 'q', 'sort', 'group'];
  const read = text => { const p = new URLSearchParams(text), s = { sort: 'best', group: '', name: p.get('name') || '' }; for (const k of KEYS) if (p.get(k)) s[k] = p.get(k);
    for (const k in F) if (s[k] && !F[k][1][s[k]]) delete s[k]; if (!ORDER[s.sort]) s.sort = 'best'; if (!SECTIONS[s.group]) s.group = ''; return s; };
  const write = s => { const p = new URLSearchParams(); for (const k of KEYS) if (s[k] && !(k === 'sort' && s[k] === 'best')) p.set(k, s[k]); if (s.name) p.set('name', s.name); return p.toString() || 'sort=best'; };
  const fits = (j, s, skip) => { for (const k in F) if (k !== skip && s[k] && !F[k][1][s[k]][1](j)) return false; return true; };
  const count = text => { const s = read(text); return all.reduce((n, j) => n + fits(j, s), 0); };
  const pickers = (o, now) => Object.entries(o).map(([k, [n]]) => `<option value="${esc(k)}"${k === now ? ' selected' : ''}>${esc(n)}</option>`).join('');

  // ── Loading ─────────────────────────────────────────────────
  function load() {
    return loading ||= api('GET', '/api/admin/jokes-index').then(d => {
      if (d.error) throw new Error(d.error);
      all = d.jokes.map(r => Object.fromEntries(d.columns.map((c, i) => [c, r[i]])));
      byId = new Map(all.map(j => [j.id, j])); lists = d.lists; most = d.most; stale = false;
      for (const [k, values, name] of [['cat', j => [j.category], v => v], ['hum', j => j.humor || [], cap], ['src', j => [j.source], v => v]]) {
        const names = [...new Set(all.flatMap(values))].filter(Boolean).sort((a, b) => a.localeCompare(b));
        F[k][1] = Object.fromEntries(names.map(v => [v, [name(v), j => values(j).includes(v)]]));
      }
      for (const id of picked) if (!byId.has(id)) picked.delete(id);
      $('jokeCount').textContent = `${num(all.length)} jokes`;
    }).finally(() => { loading = null; });
  }
  const here = () => /^#jokes(\/|$)/.test(location.hash);

  async function show(arg = '') {
    const same = arg === last;
    if (!same) { open = new Set(); more = {}; seen = null; current = null; picked.clear(); step = ''; undo = null; words = null; }
    last = arg;
    if (!all || stale) {
      if (!all) at().innerHTML = '<div class="spinner"></div>';
      try { await load(); } catch (e) { at().innerHTML = `<div class="empty">Could not load the jokes. ${esc(e.message)}</div>`; return; }
      if (last !== arg || !here()) return;
    }
    if (!arg) return home();
    S = read(arg);
    if (S.q && words?.q !== S.q) await find();
    if (last !== arg) return;
    frame();
    if (seen) see(seen);
  }
  // Something changed a joke, here or in another section
  async function changed() {
    stale = true;
    if (!here() || !all) return;
    await load().catch(() => {});
    if (!here()) return;
    if (!last) home(); else { draw(); if (seen) await see(seen, true); }
  }
  // Somebody who types a number wants that joke, also when it is hidden or doesn't fit the filters
  const typed = () => byId.get(Number(/^(?:joke)?\s*#?\s*(\d+)$/i.exec(S.q || '')?.[1]));
  async function find() {
    const q = S.q;
    const r = await api('GET', `/api/admin/jokes-find?q=${encodeURIComponent(q)}`).catch(e => ({ error: e.message }));
    words = { q, ids: new Set(r.ids || []), error: r.error };
    if (typed()) { seen = typed().id; current = null; }
  }

  // ── Start page ──────────────────────────────────────────────
  const tileTo = (text, name, value, small, extra = '') => `<a class="d-num jb-tile" href="#jokes/${esc(text)}"><i>${esc(name)}</i>${value === null ? '' : `<b>${num(value)}</b>`}<small>${esc(small)}</small>${extra}</a>`;
  const COLORS = { site: '#1f9d63', low: '#7b61ff', chuck: '#2f7fd1', off: '#d2691e', held: '#e0b020', pending: '#e0559a', waiting: '#8a8aa8' };
  function home() {
    bar();
    const live = all.filter(j => j.where === 'site'), places = Object.keys(COLORS).map(k => [k, all.filter(j => j.where === k).length]).filter(p => p[1]), of = new Map();
    for (const j of live) { const c = of.get(j.category) || { name: j.category, n: 0, sum: 0, rated: 0, voice: 0 }; c.n++; if (j.quality) { c.sum += j.quality; c.rated++; } if (j.voice) c.voice++; of.set(j.category, c); }
    const avg = c => c.rated ? c.sum / c.rated : 0, sorts = { n: ['Most jokes', (a, b) => b.n - a.n], q: ['Best rated', (a, b) => avg(b) - avg(a)], r: ['Fewest recorded', (a, b) => a.voice / a.n - b.voice / b.n], az: ['A to Z', (a, b) => a.name.localeCompare(b.name)] };
    const cats = [...of.values()].sort(sorts[catSort][1]);
    at().innerHTML = `<form class="jb-find" id="jbFind"><input class="search-box" type="search" id="jbWords" aria-label="Search all jokes" placeholder="Search words, a title or a joke number" autocomplete="off"/><button class="pill on">Search</button></form>
      <div class="pills" style="margin-top:12px"><a class="pill" href="#jokes/where=site">Browse everything on the site</a><button class="pill" id="jbLucky">Show me a random joke</button></div>
      ${lists.length ? `<div class="d-head"><h2>Your lists</h2></div><div class="d-grid">${lists.map(l => `<div class="jb-own">${tileTo(l.filters, l.name, count(l.filters), 'Saved by you')}<button class="jb-x" data-drop="${l.id}" aria-label="Remove the list ${esc(l.name)}">✕</button></div>`).join('')}</div>` : ''}
      <div class="d-head"><h2>Ready-made lists</h2></div><div class="d-grid">${LISTS.map(([n, small, t]) => tileTo(`${t}&name=${encodeURIComponent(n)}`, n, count(t), small)).join('')}</div>
      <div class="d-head"><h2>Where every joke is</h2></div><div class="jb-where" aria-hidden="true">${places.map(([k, n]) => `<i style="background:${COLORS[k]};width:${100 * n / all.length}%"></i>`).join('')}</div>
      <div class="d-grid" style="margin-top:12px">${places.map(([k, n]) => tileTo(`where=${k}`, F.where[1][k][0], n, pct(n, all.length), `<span class="jb-dot" style="background:${COLORS[k]}"></span>`)).join('')}</div>
      <div class="d-head"><h2>Categories</h2><label class="m-pick">Sort <select id="jbCats">${pickers(sorts, catSort)}</select></label></div><p class="d-soft">Jokes on the site. The purple bar shows how many have a recording.</p>
      <div class="d-grid" style="margin-top:12px">${cats.map(c => tileTo(`where=site&cat=${encodeURIComponent(c.name)}`, c.name, c.n, `${c.rated ? `rated ${avg(c).toFixed(1)}, ` : ''}${num(c.voice)} recorded`, `<span class="jb-bar"><i style="width:${100 * c.voice / c.n}%"></i></span>`)).join('')}</div>
      <div class="pills" style="margin-top:26px"><button class="pill" id="jbScrape">Look for new jokes now</button></div><p class="d-msg" id="jbMsg" role="status"></p>`;
    $('jbFind').onsubmit = e => { e.preventDefault(); const q = $('jbWords').value.trim(); if (q) location.hash = `jokes/${write({ q, sort: 'best' })}`; };
    $('jbCats').onchange = e => { catSort = e.target.value; home(); $('jbCats').focus({ preventScroll: true }); };
    $('jbLucky').onclick = () => { if (live.length) location.hash = `joke/${live[Math.floor(Math.random() * live.length)].id}`; };
    $('jbScrape').onclick = async e => { e.target.disabled = true; $('jbMsg').textContent = 'Looking. New ones wait under "Imported, not checked" until Claude has read them.'; await api('POST', '/api/admin/scrape').catch(() => {}); setTimeout(changed, 20000); };
  }

  // ── A list ──────────────────────────────────────────────────
  const nameOf = s => s.name || (s.q ? `Search: ${s.q}` : s.cat || (s.where ? F.where[1][s.where][0] : 'Jokes'));
  function frame() {
    at().innerHTML = `<div class="jb-top"><a class="pill" href="#jokes">‹ All lists</a><h2 class="d-big">${esc(nameOf(S))}</h2><button class="pill" id="jbKeep">Save this list</button></div>
      <form class="jb-find" id="jbSave" hidden><input class="search-box" id="jbName" maxlength="60" aria-label="Name of the list" placeholder="Name it, like: Animal jokes to film" autocomplete="off"/><button class="pill on">Save</button></form>
      <form class="jb-find" id="jbFind"><input class="search-box" type="search" id="jbWords" aria-label="Search in this list" placeholder="Search words, a title or a joke number" value="${esc(S.q || '')}" autocomplete="off"/><button class="pill">Search</button></form>
      <p class="d-msg" id="jbMsg" role="status"></p><div class="jb-filters" id="jbFilters"></div><div class="pills" id="jbChips"></div><div class="jb-split"><div id="jbList"></div><aside id="jbSee"></aside></div>`;
    $('jbKeep').onclick = () => { $('jbSave').hidden = !$('jbSave').hidden; $('jbName').focus(); };
    $('jbSave').onsubmit = async e => { e.preventDefault(); const r = await api('POST', '/api/admin/joke-lists', { name: $('jbName').value, filters: write({ ...S, name: $('jbName').value.trim() }) }).catch(x => ({ error: x.message }));
      if (r.error) return say(r.error, true); lists.unshift(r); $('jbSave').hidden = true; say('Saved. You find it under "Your lists" on the start page of this section.'); };
    $('jbFind').onsubmit = async e => { e.preventDefault(); const q = $('jbWords').value.trim(); if (q) S.q = q; else { delete S.q; words = null; } if (q) await find(); moved(); if (typed()) see(seen); };
    draw(); side();
  }
  // The filters changed: a list with a name of its own is now a different one
  function moved() { S.name = ''; more = {}; last = write(S); history.replaceState(null, '', `#jokes/${last}`); const h = at().querySelector('.jb-top h2'); if (h) h.textContent = nameOf(S); draw(); }
  function say(text, bad, undoId) { const m = $('jbMsg'); if (!m) return; m.style.color = bad ? '#ff9b9b' : ''; m.innerHTML = `${esc(text)}${undoId ? ` <button class="pill" data-undo="${undoId}">Undo</button>` : ''}`; }

  let found = [], sections = [];
  function draw() {
    const base = S.q ? all.filter(j => words?.ids.has(j.id)) : all, select = (k, n, inner, on) => `<label class="jb-f${on ? ' on' : ''}">${n}<select data-f="${k}" id="jb-${k}">${inner}</select></label>`;
    $('jbFilters').innerHTML = Object.entries(F).map(([k, [name, o]]) => {
      const rest = base.filter(j => fits(j, S, k)), c = Object.fromEntries(Object.keys(o).map(v => [v, rest.reduce((n, j) => n + !!o[v][1](j), 0)]));
      return select(k, name, `<option value="">All (${num(rest.length)})</option>` + Object.entries(o).filter(([v]) => c[v] || S[k] === v).map(([v, [t]]) => `<option value="${esc(v)}"${S[k] === v ? ' selected' : ''}>${esc(t)} (${num(c[v])})</option>`).join(''), S[k]);
    }).join('') + select('sort', 'Sort', pickers(ORDER, S.sort)) + select('group', 'Group by', `<option value="">No groups</option>${pickers(SECTIONS, S.group)}`, S.group);
    const on = Object.keys(F).filter(k => S[k]);
    $('jbChips').innerHTML = [...on.map(k => [k, F[k][1][S[k]][0]]), ...(S.q ? [['q', `"${S.q}"`]] : [])].map(([k, n]) => `<button class="jb-chip" data-off="${k}" aria-label="Remove the filter ${esc(n)}">${esc(n)} ✕</button>`).join('') + (on.length + !!S.q > 1 ? '<button class="jb-chip jb-clear" data-off="*">Clear all</button>' : '');
    found = base.filter(j => fits(j, S)).sort(ORDER[S.sort][1]);
    const exact = typed();
    if (exact) { found = [exact, ...found.filter(j => j !== exact)]; if (S.group) open.add(SECTIONS[S.group][1](exact)[1]); }
    const rated = found.filter(j => j.quality), voiced = found.filter(j => j.voice).length, by = new Map();
    if (S.group) for (const j of found) { const [place, name] = SECTIONS[S.group][1](j); if (!by.has(name)) by.set(name, { place, name, jokes: [] }); by.get(name).jokes.push(j); }
    sections = [...by.values()].sort((a, b) => a.place - b.place || a.name.localeCompare(b.name));
    const ticked = found.length > 0 && found.slice(0, most).every(j => picked.has(j.id));
    $('jbList').innerHTML = `<div class="m-found"><p role="status"><b>${many(found.length, 'joke')}</b> <span class="d-soft">${rated.length ? `rated ${(rated.reduce((a, j) => a + j.quality, 0) / rated.length).toFixed(1)} on average, ` : ''}${num(voiced)} recorded</span></p>
      ${S.group && found.length ? '<div class="pills"><button class="pill" data-fold="1">Open all</button><button class="pill" data-fold="">Close all</button></div>' : ''}${found.length ? `<label class="jb-all"><input type="checkbox" id="jbAll"${ticked ? ' checked' : ''}/> Tick ${found.length > most ? `the first ${num(most)}` : `all ${num(found.length)}`}</label>` : ''}</div>`
      + (words?.error && S.q ? `<div class="empty">The search did not work. ${esc(words.error)}</div>` : !found.length ? '<div class="empty">No joke fits all of these. Remove a filter above.</div>'
        : !S.group ? rows(found, '') : sections.map((s, n) => `<details class="m-group jb-group"${open.has(s.name) ? ' open' : ''} data-n="${n}"><summary><strong>${esc(s.name)}</strong><span>${many(s.jokes.length, 'joke')}, ${num(s.jokes.filter(j => j.voice).length)} recorded</span></summary><div>${open.has(s.name) ? rows(s.jokes, s.name) : ''}</div></details>`).join(''));
    // The jokes of a section are drawn when it opens, so a long list stays quick
    $('jbList').querySelectorAll('details').forEach(d => { d.ontoggle = () => { const s = sections[d.dataset.n]; if (d.open === open.has(s.name)) return; open[d.open ? 'add' : 'delete'](s.name); d.lastElementChild.innerHTML = d.open ? rows(s.jokes, s.name) : ''; }; });
    bar();
  }
  const rows = (jokes, key) => { const n = more[key] || 40; return `<div class="jb-list">${jokes.slice(0, n).map(row).join('')}</div>${jokes.length > n ? `<div class="pills" style="margin-top:12px"><button class="pill" data-more="${esc(key)}">Show more (${num(jokes.length - n)} left)</button></div>` : ''}`; };
  const row = j => `<div class="jb-j${j.id === seen ? ' on' : ''}" id="jb${j.id}"><label><input type="checkbox" data-tick="${j.id}" aria-label="Tick ${esc(j.title)}"${picked.has(j.id) ? ' checked' : ''}/></label><span class="jb-art" aria-hidden="true">${j.pic ? `<img src="/pics/${esc(j.pic)}.webp" alt="" width="30" height="30" loading="lazy"/>` : esc((j.category || '?')[0])}</span>
    <button data-see="${j.id}"><strong>${esc(j.title)}</strong><small>${esc([j.category, many(j.words, 'word'), j.voice && `read by ${j.voice}`, j.video && 'video', j.adult && '18+', j.reports && 'reported', votes(j) && many(votes(j), 'vote'), S.where !== j.where && j.where !== 'site' && F.where[1][j.where][0]].filter(Boolean).join(' · '))}</small></button><em title="Claude's rating">${j.quality ? j.quality.toFixed(1) : '–'}</em></div>`;

  // ── Reading one beside the list ─────────────────────────────
  function side() {
    const box = $('jbSee');
    if (!box) return;
    if (!seen) { box.innerHTML = '<div class="d-box d-soft jb-hint">Press a joke to read it here, without leaving the list. The up and down arrow keys go to the next one.</div>'; return; }
    const top = `<div class="jb-steps"><span class="d-soft">Joke ${seen}</span><button class="pill" data-go="-1" aria-label="Previous joke">↑</button><button class="pill" data-go="1" aria-label="Next joke">↓</button><button class="pill" data-go="0">Close</button></div>`;
    if (!current) { box.innerHTML = `<div class="d-box jb-see">${top}<div class="spinner"></div></div>`; return; }
    if (current.error) { box.innerHTML = `<div class="d-box jb-see">${top}<div class="empty">${current.error === 'Not found' ? 'This joke is no longer in the database.' : esc(current.error)}</div></div>`; return; }
    const d = current, j = d.joke, [state, tone] = stateOf(j), media = d.media.filter(m => !m.removed_at), i = byId.get(j.id) || {}, v = votesOf(d), n = v.really + v.funny + v.not;
    const button = (what, name, on) => `<button class="pill${on ? ' on' : ''}" data-do="${what}">${name}</button>`;
    box.innerHTML = `<div class="d-box jb-see">${top}<h3>${esc(j.title || 'No title')}</h3><p><span class="d-tag ${tone}">${state}</span></p>
      <div class="joke-text">${esc(j.story)}</div><p class="joke-last">${esc(j.punchline)}</p>
      ${media.map(m => `<div style="margin-top:12px"><p class="d-soft">${m.kind === 'video' ? 'Acted' : 'Read'} by ${esc(m.performer || 'somebody')}, ${length(m.seconds)}</p>${playAs(j.id, m.kind, m.kind === 'video' ? '▶ Play the video' : '▶ Play the recording')}</div>`).join('')}
      <div style="margin:14px 0">${plainRow('Category', j.category)}${plainRow("Claude's rating", j.quality == null ? 'not rated' : Number(j.quality).toFixed(1))}${plainRow('Visitors', n ? `${pct(v.really + v.funny, n)} of ${many(n, 'vote')} funny` : 'no votes yet')}${plainRow('Seen', many(d.seen.shown + d.seen.in_lists, 'time'))}${plainRow('Came from', j.source)}
      ${j.similar_to ? plainRow(`Looks like joke ${j.similar_to}`, `${Math.round(j.similarity * 100)}% the same`, `#joke/${j.similar_to}`) : ''}${d.reports.some(r => !r.resolved) ? plainRow('Reported', d.reports.filter(r => !r.resolved).map(r => r.reason || 'no reason given').join(', '), '#reports') : ''}</div>
      <div class="pills"><a class="pill on" href="#joke/${j.id}">Everything about it</a>${button('edit', 'Edit')}
      ${j.is_pending ? button('on', 'Approve') + button('off', 'Reject') : j.is_archived ? button('on', 'Put it on the site') : j.is_low && !j.is_held ? button('show', 'Show it anyway') + button('off', 'Take it off the site') : button('off', 'Take it off the site')}
      ${j.is_held || !j.is_nsfw ? button('adult', '18+') : ''}${j.is_held || j.is_nsfw ? button('everyone', 'Fine for everyone') : ''}
      ${i.voice || i.asked & 1 ? '' : button('wish', 'Ask for a recording')}<button class="pill red" data-do="delete">Delete</button></div>
      ${j.is_held ? '<p class="d-soft" style="margin-top:10px">It has both sexual words and a child in it, so nobody sees it on the site. Many of these are harmless.</p>' : ''}<p class="d-msg" id="jbSay" role="status"></p></div>`;
  }
  async function see(id, again) {
    if (seen !== id) current = null;
    seen = id; if (!again) voicePlayer.pause();
    at().querySelectorAll('.jb-j.on').forEach(e => e.classList.remove('on'));
    const line = $('jb' + id);
    if (line) { line.classList.add('on'); if (!again) line.scrollIntoView({ block: 'nearest' }); }
    if (!current) side();
    const d = await api('GET', `/api/admin/item/${id}`).catch(e => ({ error: e.message }));
    if (seen !== id || !here()) return;
    current = d; side();
  }
  const close = () => { seen = null; current = null; at().querySelectorAll('.jb-j.on').forEach(e => e.classList.remove('on')); side(); };
  function go(by) { const ids = [...at().querySelectorAll('.jb-j')].map(e => +e.id.slice(2)), next = ids[ids.indexOf(seen) + by]; if (next !== undefined) see(next); }
  const ONE = { on: id => api('POST', `/api/admin/jokes/${id}/archive`, { archive: false }), off: id => api('POST', `/api/admin/jokes/${id}/archive`, { archive: true }), show: id => api('POST', `/api/admin/scans/${id}/show`),
    adult: id => api('POST', `/api/admin/jokes/${id}/adult`, { adult: true }), everyone: id => api('POST', `/api/admin/jokes/${id}/adult`, { adult: false }), wish: id => api('POST', `/api/admin/jokes/${id}/wish`, { kind: 'recording', wanted: true }), delete: id => api('DELETE', `/api/admin/jokes/${id}`) };
  const DONE = { on: 'It is on the site.', off: 'It is off the site. You can put it back here.', show: 'It is on the site.', adult: 'It is in the 18+ section now.', everyone: 'It is with the regular jokes now.', wish: 'It is on the list "To record or film".' };
  async function one(what, btn) {
    const id = seen;
    if (what === 'edit') return openEdit(id);
    if (what === 'delete' && !confirm(`Permanently delete joke ${id}?\n\nThis cannot be undone and will remove all ratings for it. The site still remembers the text, so the same joke is not added again.`)) return;
    btn.disabled = true;
    const r = await ONE[what](id).catch(e => ({ error: e.message }));
    const bad = r.error ? `That did not work. ${r.error}` : what === 'show' && !r.changed ? 'That did not work. Open "Everything about it" instead.' : '';
    if (!bad && what === 'delete') { close(); say('The joke is deleted.'); }
    if (!bad) { await changed(); loadDashboard(); }
    if ($('jbSay') && seen === id) { $('jbSay').style.color = bad ? '#ff9b9b' : ''; $('jbSay').textContent = bad || DONE[what]; }
    btn.disabled = false;
  }

  // ── Many at once ────────────────────────────────────────────
  const MANY = { recording: ['Ask for recordings', n => `Put ${n} on the list for a recording? About 1 credit each, once they are made.`, 'on the list for a recording'],
    simple: ['Simple, with moving words', n => `Put ${n} on the list for a simple video? Free, made from the recording.`, 'on the list for a simple video'], filmed: ['Filmed with a character', n => `Put ${n} on the list for a filmed video? About 22 to 35 credits each. You approve each storyboard first.`, 'on the list for a filmed video'],
    category: ['Move them', null, 'moved'], off: ['Take off the site', n => `Take ${n} off the site? You can undo this.`, 'off the site'], on: ['Put on the site', n => `Put ${n} on the site? Ones under your quality line stay hidden.`, 'put on the site'] };
  function bar() {
    const b = $('jbBar');
    b.hidden = !picked.size || !last || !here();
    if (b.hidden) return;
    const n = many(picked.size, 'joke'), button = (what, name = MANY[what][0], on) => `<button class="pill${on ? ' on' : ''}" data-many="${what}">${name}</button>`, back = '<button class="pill" data-step="">Cancel</button>';
    b.innerHTML = step === 'video' ? `<b>Which kind of video?</b><button class="pill" data-step="simple">${MANY.simple[0]}</button><button class="pill" data-step="filmed">${MANY.filmed[0]}</button>${back}`
      : step === 'category' ? `<label class="m-pick">Move ${n} to <select id="jbMove">${pickers(F.cat[1])}</select></label>${button('category', 'Move them', true)}${back}`
      : step ? `<b>${MANY[step][1](n)}</b>${button(step, 'Yes', true)}${back}`
      : `<b>${n} ticked</b>${[['recording', MANY.recording[0]], ['video', 'Ask for videos'], ['category', 'Change category'], ['off', MANY.off[0]], ['on', MANY.on[0]]].map(([k, name]) => `<button class="pill" data-step="${k}">${name}</button>`).join('')}<button class="pill" data-none>Untick all</button>`;
  }
  async function manyAtOnce(what, btn) {
    const value = what === 'category' ? $('jbMove').value : undefined;
    btn.disabled = true;
    const r = await api('POST', '/api/admin/jokes-many', { ids: [...picked], what, value }).catch(e => ({ error: e.message }));
    step = '';
    if (r.error) { bar(); return say(`That did not work. ${r.error}`, true); }
    picked.clear();
    await changed(); loadDashboard();
    say(`${cap(many(r.changed, 'joke'))} ${MANY[what][2]}${what === 'category' ? ` to ${value}` : ''}.${r.left ? ` ${num(r.left)} stayed the same, because ${what === 'off' ? 'they were off already' : what === 'on' ? 'they were not taken off' : what === 'category' ? 'they were there already' : 'they have one or are on the list'}.` : ''}`, false, r.undo);
    $('jbMsg')?.scrollIntoView({ block: 'center' });
  }

  // ── Events ──────────────────────────────────────────────────
  addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || !b.closest('#jokesBody, #jbBar')) return;
    const d = b.dataset;
    if (d.see) see(+d.see);
    else if (d.go) +d.go ? go(+d.go) : close();
    else if (d.do) one(d.do, b);
    else if ('more' in d) { more[d.more] = (more[d.more] || 40) + 100; draw(); }
    else if ('fold' in d) { open = new Set(d.fold ? sections.map(s => s.name) : []); draw(); }
    else if (d.off) { if (d.off === '*') { for (const k in F) delete S[k]; delete S.q; } else delete S[d.off]; if (!S.q) { words = null; $('jbWords').value = ''; } moved(); }
    else if (d.undo) { b.disabled = true; const r = await api('POST', `/api/admin/jokes-many/${d.undo}/undo`).catch(x => ({ error: x.message })); if (!r.error) { await changed(); loadDashboard(); } say(r.error ? `That did not work. ${r.error}` : `Undone for ${many(r.changed, 'joke')}.`, r.error); }
    else if (d.drop) { b.disabled = true; const r = await api('DELETE', `/api/admin/joke-lists/${d.drop}`).catch(() => ({ error: 1 })); if (!r.error) lists = lists.filter(l => l.id !== +d.drop); home(); if (r.error) say('That did not work.', true); }
    else if ('step' in d) { step = d.step; bar(); }
    else if (d.many) manyAtOnce(d.many, b);
    else if ('none' in d) { picked.clear(); step = ''; draw(); }
  });
  addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (!t.closest?.('#jokesBody')) return;
    if (d.f) { if (t.value) S[d.f] = t.value; else if (d.f === 'group') S.group = ''; else delete S[d.f]; if (d.f === 'group') open = new Set(); moved(); $(`jb-${d.f}`)?.focus(); }
    else if (d.tick) { if (t.checked && picked.size >= most) { t.checked = false; return say(`At most ${num(most)} at once.`, true); } picked[t.checked ? 'add' : 'delete'](+d.tick); step = ''; bar(); }
    else if (t.id === 'jbAll') { picked = new Set(t.checked ? found.slice(0, most).map(j => j.id) : []); step = ''; at().querySelectorAll('[data-tick]').forEach(i => { i.checked = picked.has(+i.dataset.tick); }); bar(); }
  });
  addEventListener('keydown', e => {
    if (!seen || !here() || $('modalBg').classList.contains('open') || /^(INPUT|SELECT|TEXTAREA|VIDEO|AUDIO)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); go(e.key === 'ArrowDown' ? 1 : -1); }
    if (e.key === 'Escape') close();
  });
  addEventListener('hashchange', () => { if (!here()) $('jbBar').hidden = true; });
  return { show, changed };
})();
const loadJokes = () => jokesPage.changed();
