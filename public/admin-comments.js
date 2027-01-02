// The Comments page of the admin: what visitors wrote with the "Leave a comment" button on both sites.
// Only the name adminComments is shared with the other scripts of the page.
const adminComments = (() => {
  const SITES = { haha: 'HaHa.com', laughdad: 'LaughDad.com' }, KINDS = { idea: '💡 An idea', broken: '🔧 Something is broken', hello: '👋 Just saying' };
  const VIEWS = { new: ['New', 'Nobody left a new comment. The button is at the bottom of both sites, and hard to find on purpose.'], later: ['Ideas for later', 'Press "Keep for later" on a comment you may want to use one day.'], done: ['Done', 'Nothing here yet.'] };
  const el = id => document.getElementById(id);
  let all = null, view = 'new', site = '';
  const pill = (on, press, text) => `<button class="pill${on ? ' on' : ''}" aria-pressed="${on}" onclick="${press}">${text}</button>`;
  function draw() {
    el('commentCount').textContent = `${all.filter(c => c.state === 'new').length} new`;
    const here = all.filter(c => !site || c.site === site), shown = here.filter(c => c.state === view);
    el('commentViews').innerHTML = Object.entries(VIEWS).map(([k, [name]]) => pill(k === view, `adminComments.pick('${k}')`, `${name} (${here.filter(c => c.state === k).length})`)).join('');
    el('commentSites').innerHTML = [['', 'Both sites'], ...Object.entries(SITES)].map(([k, name]) => pill(k === site, `adminComments.from('${k}')`, name)).join('');
    const move = (c, state, text, look) => c.state === state ? '' : `<button class="btn btn-sm ${look}" onclick="adminComments.move(${c.id}, '${state}')">${text}</button>`;
    el('commentList').innerHTML = shown.map(c => `
    <div class="report-card comment-card">
      <div class="rc-top"><div class="rc-title">${esc(SITES[c.site] || c.site)}</div>${c.kind ? `<span class="rc-reason"${c.kind === 'broken' ? '' : ' style="color:#d3d3e6;background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.18)"'}>${esc(KINDS[c.kind] || c.kind)}</span>` : ''}</div>
      <div class="rc-joke">${esc(c.said)}</div>
      <div class="rc-meta">${esc([new Date(c.at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/New_York' }), c.page && (c.page === '/' ? 'front page' : `page ${c.page}`), c.device].filter(Boolean).join(' · '))}</div>
      ${c.email ? `<div class="rc-meta">May write back: <a href="mailto:${esc(encodeURIComponent(c.email).replace('%40', '@'))}">${esc(c.email)}</a></div>` : ''}
      <div class="btn-row" style="margin:0">${move(c, 'done', '✅ Done', 'btn-restore')}${move(c, 'later', '💡 Keep for later', 'btn-edit')}${move(c, 'new', '↩️ Back to new', 'btn-archive')}
        <button class="btn btn-sm btn-delete" onclick="adminComments.drop(${c.id})">🗑️ Delete</button></div>
    </div>`).join('') || `<div class="empty">${VIEWS[view][1]}</div>`;
  }
  async function load() {
    const d = await api('GET', '/api/admin/comments').catch(() => ({ error: true }));
    if (d.error) { el('commentList').innerHTML = '<div class="empty">Could not load the comments. Please open this page again.</div>'; return; }
    all = d;
    draw();
  }
  const change = async work => {
    const d = await work().catch(() => ({ error: true }));
    el('commentMsg').textContent = d.error ? "That didn't work. Please try again." : '';
    await load();
    if (!d.error) loadDashboard(); // its number of new comments
  };
  return {
    load,
    show(arg) { if (SITES[arg]) { site = arg; view = 'new'; } load(); },
    pick(v) { view = v; draw(); },
    from(s) { site = s; draw(); },
    move: (id, state) => change(() => api('POST', `/api/admin/comments/${id}`, { state })),
    drop: id => confirm('Delete this comment for good?') && change(() => api('DELETE', `/api/admin/comments/${id}`))
  };
})();
