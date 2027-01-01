// Runs the page behind the rating buttons in the weekly email (email-rating.js on the server builds it).
(() => {
  const { token, jokes, preview } = window.SHOW;
  const RATINGS = [['not', '😑', 'Not funny'], ['funny', '😄', 'Funny'], ['really', '🤣', 'Really funny']];
  const SAID = {
    really: ['Really funny!', 'The comedian is taking a bow. It may last a while.'],
    funny: ['Funny!', 'The comedian is trying to look as if this happens every night.'],
    not: ['Not funny.', 'The comedian is calling their mother. She laughed.']
  };
  const at = id => document.getElementById(id);
  const make = (tag, props = {}, ...inside) => { const el = Object.assign(document.createElement(tag), props); el.append(...inside.filter(Boolean)); return el; };
  const first = jokes[0], rest = jokes.slice(1), shown = jokes.map(j => j.id);
  first.rating = window.SHOW.rating;

  // auto: nobody has touched the page yet, so the server may say no
  async function save(joke, rating, state, auto) {
    if (preview) { state.textContent = 'This is a test email, so nothing is saved.'; return true; }
    state.className = 'state';
    state.textContent = 'Saving…';
    try {
      const r = await fetch(`/rate/${encodeURIComponent(token)}/${joke.id}/${rating}${auto ? '?auto=1' : ''}`, { method: 'POST', headers: { Accept: 'application/json' } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      state.textContent = d.saved ? 'Your rating is saved.' : 'Tap your rating to save it.';
      return d.saved;
    } catch (e) {
      state.className = 'state bad';
      state.textContent = "That didn't save. Please tap your rating again.";
      return false;
    }
  }

  function rates(joke, onRate) {
    const row = make('div', { className: 'rates', role: 'group', ariaLabel: `Rate ${joke.title}` });
    const draw = () => row.childNodes.forEach((b, i) => b.setAttribute('aria-pressed', joke.rating === RATINGS[i][0]));
    for (const [key, face, name] of RATINGS) {
      row.append(make('button', { type: 'button', onclick: () => { joke.rating = key; draw(); onRate(key); } }, make('span', { ariaHidden: 'true', textContent: face }), name));
    }
    draw();
    return row;
  }

  // ── The joke they tapped in the email ───────────────────────
  const state = make('p', { className: 'state', role: 'status' });
  const face = make('span', { className: 'big', ariaHidden: 'true' }), title = make('h1'), line = make('p', { className: 'about' });
  function verdict() {
    face.textContent = RATINGS.find(r => r[0] === first.rating)[1];
    face.classList.remove('pop'); void face.offsetWidth; face.classList.add('pop');
    [title.textContent, line.textContent] = SAID[first.rating];
  }
  let saved = false, waited = false;
  at('verdict').append(face, title, line, rates(first, r => { saved = true; verdict(); save(first, r, state).then(ending); }),
    make('p', { className: 'state', textContent: `You rated: ${first.title}` }), state);
  verdict();

  const signs = ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel'];
  function saveOnce(auto) {
    if (saved) return;
    saved = true;
    save(first, first.rating, state, auto === true).then(ok => { if (!ok && auto === true) saved = false; }); // then the first touch saves it
  }
  // Browsers report a mouse move of their own when a page opens, so the mouse has to go somewhere
  let mouse = null;
  function alive(e) {
    if (!e.isTrusted) return;
    if (e.type === 'pointermove') {
      mouse ||= [e.clientX, e.clientY];
      if (Math.hypot(e.clientX - mouse[0], e.clientY - mouse[1]) < 12) return;
    }
    saveOnce();
  }
  if (preview) saveOnce();
  else {
    signs.forEach(s => addEventListener(s, alive, { passive: true }));
    let seconds = 0;
    const clock = setInterval(() => {
      if (saved || waited) return clearInterval(clock);
      if (document.visibilityState === 'visible' && !navigator.webdriver && ++seconds >= 3) { waited = true; saveOnce(true); }
    }, 1000);
  }

  // ── The others ──────────────────────────────────────────────
  // hide: the punchline waits behind a curtain. Those of the written jokes stood in the email already.
  function card(joke, hide, onRate) {
    const note = make('p', { className: 'state', role: 'status' });
    const last = joke.punchline && make('p', { className: 'last', textContent: joke.punchline, hidden: hide });
    const curtain = last && hide && make('button', { type: 'button', className: 'curtain', textContent: 'Open the curtain', onclick: () => { last.hidden = false; curtain.remove(); } });
    const sound = joke.audio && make('audio', { controls: true, preload: 'none', src: joke.audio, onended: () => curtain?.click() });
    sound?.setAttribute('aria-label', `Listen to ${joke.title}, ${joke.seconds} seconds`);
    return make('article', {}, make('h3', { textContent: joke.title }), make('p', { className: 'text', textContent: joke.story }), sound, curtain, last,
      rates(joke, r => { if (curtain?.isConnected) curtain.click(); save(joke, r, note).then(() => onRate?.(r)); }), note);
  }
  if (rest.length) {
    at('rest').append(make('div', { className: 'head' }, make('h2', { textContent: rest.length === 1 ? 'One more comedian is waiting' : `${['', '', 'Two', 'Three', 'Four', 'Five', 'Six'][rest.length] || rest.length} more comedians are waiting` }),
      make('p', { textContent: 'The other jokes from your email. Be honest, they can take it. Mostly.' })),
    ...rest.map(j => card(j, j.unheard && !j.rating, ending)));
  }

  // ── And one more, as long as they like ──────────────────────
  const endTitle = make('h2'), endLine = make('p'), encore = make('div', { id: 'encore' });
  const again = make('button', { type: 'button', className: 'go', onclick: more });
  at('end').append(endTitle, endLine, encore, again);
  function ending() {
    const left = jokes.filter(j => !j.rating).length, laughs = jokes.filter(j => ['funny', 'really'].includes(j.rating)).length;
    if (encore.childNodes.length) return;
    endTitle.textContent = left ? 'Want a joke that isn\'t in the email?' : rest.length ? 'The whole show is rated' : 'The show never really ends';
    endLine.textContent = left ? 'We kept some backstage.' : rest.length ? `You laughed at ${laughs} of ${jokes.length}. ${laughs === jokes.length ? 'You are our favorite audience.' : laughs ? 'The others will practice.' : 'We are moving to another town.'}` : 'We kept some good ones backstage.';
    again.textContent = 'Encore!';
  }
  ending();
  async function more() {
    again.disabled = true;
    again.textContent = 'Somebody is walking on stage…';
    try {
      const r = await fetch(`/rate/${encodeURIComponent(token)}/encore?not=${shown.slice(-60).join()}`), joke = await r.json();
      if (!r.ok) throw new Error(joke.error);
      shown.push(joke.id);
      endTitle.textContent = 'Encore!';
      endLine.textContent = 'This one was not in the email.';
      encore.replaceChildren(card(joke, true));
      encore.querySelector('button').focus({ preventScroll: true });
      at('end').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      again.textContent = 'Another one!';
    } catch (e) {
      endLine.textContent = 'The next comedian is stuck in traffic. Please try again.';
      again.textContent = 'Try again';
    }
    again.disabled = false;
  }
})();
