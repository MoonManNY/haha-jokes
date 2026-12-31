// The members' room. Everything in it comes from /api/members.
(() => {
  const $ = id => document.getElementById(id);
  const sid = localStorage.getItem('haha_sid') || '';
  const headers = { 'X-Session-ID': sid, 'Content-Type': 'application/json' };
  // Entities already in imported jokes (&quot; …) are kept, as on the rest of the site
  const esc = s => String(s ?? '').replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const paragraphs = story => esc(story).split(/\n{2,}/).map(p => p.trim()).filter(Boolean).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  const tell = (item, more) => document.dispatchEvent(new CustomEvent('haha-note', { detail: ['club', { item, place: 'members', ...more }] }));
  const day = when => new Date(when).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

  async function ask(url, body) {
    try {
      const r = await fetch(url, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
      return await r.json();
    } catch (e) { return { error: 'Connection error. Please try again.' }; }
  }

  const HELLO = ['Your usual couch is free. We moved the cat.', 'The other members pretended not to look up.', 'Please wipe your feet. Not on the other members.',
    'We kept your seat warm. Do not ask how.', 'The snacks are imaginary, but there is plenty.', 'Everybody stood up when you came in. The fire alarm helped.'];

  async function start() {
    const d = await ask('/api/members');
    if (d.error) {
      $('door').innerHTML = `<p role="status">The door is stuck. ${esc(d.error)}</p><button class="gold">Push again</button>`;
      $('door').querySelector('button').onclick = start;
      return;
    }
    if (!d.member) {
      $('door').innerHTML = `${clubSeal('door')}<h1>Members only.</h1><p>The doorman has never seen your face. To be fair, he's a coat rack. Join with your email: it's free, and there's no password.</p>
        <a class="gold" href="/?club">Join the club</a>`;
      return;
    }
    $('door').hidden = true;
    $('inside').hidden = false;
    // Another greeting each day
    $('hello').textContent = `Welcome back, ${d.name}. ${HELLO[Math.floor(Date.now() / 864e5) % HELLO.length]}`;
    if (d.daily) showDaily(d.daily);
    showVote(d.vote);
    if (d.film) showFilm(d.film);
    showCard(d);
    tell('room');
  }

  // ── Today's joke ──────────────────────────────────────────
  const FACES = [['not', '😑', 'Not Funny'], ['funny', '😄', 'Funny'], ['really', '🤣', 'Really Funny']];
  const THANKS = { not: "Noted. Tomorrow's will be different. We can't promise better.", funny: "Noted. We'll look for its cousin tomorrow.", really: "We're framing that. Come back tomorrow for the next one." };

  function showDaily({ joke, because, rating }) {
    const box = $('daily');
    box.hidden = false;
    box.dataset.joke = joke.id;
    box.innerHTML = `<h2>Today's joke, picked for you</h2>
      <p class="small">${because ? `Because you laughed at “${esc(because)}”. We noticed. We're not judging.` : 'We don\'t know your taste yet, so the cat picked this one. Rate more jokes and we\'ll do better.'}</p>
      <div class="story"><strong>${esc(joke.title || joke.category)}</strong>${paragraphs(joke.story)}</div>
      ${joke.punchline ? `<button class="reveal">Show the punchline</button><div class="punch" tabindex="-1" hidden>${esc(joke.punchline)}</div>` : ''}
      <div class="rates" role="group" aria-label="Rate this joke">${FACES.map(([id, face, name]) => `<button data-rate="${id}"><em aria-hidden="true">${face}</em>${name}</button>`).join('')}</div>
      <p role="status"></p>`;
    const rates = box.querySelector('.rates'), punch = box.querySelector('.punch'), reveal = box.querySelector('.reveal'), say = box.querySelector('[role=status]');
    const mark = r => rates.querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.rate === r); b.setAttribute('aria-pressed', b.dataset.rate === r); });
    const uncover = () => { if (reveal) reveal.hidden = true; if (punch) punch.hidden = false; rates.hidden = false; };
    rates.hidden = !!punch;
    mark(rating);
    if (THANKS[rating]) { uncover(); say.textContent = THANKS[rating]; }
    if (reveal) reveal.onclick = () => { uncover(); punch.focus(); tell('punchline', { joke: joke.id }); };
    rates.onclick = async e => {
      const rate = e.target.closest('button')?.dataset.rate;
      if (!rate) return;
      mark(rate);
      const r = await ask(`/api/jokes/${joke.id}/rate`, { rating: rate });
      say.textContent = r.ok ? THANKS[rate] : r.error || 'That didn\'t work. Please try again.';
      if (r.ok) tell('rate ' + rate, { joke: joke.id });
    };
  }

  // ── The vote ──────────────────────────────────────────────
  function showVote(v) {
    const box = $('vote'), names = v.toFilm.map(t => `<b>${esc(t)}</b>`).join(' and ');
    box.hidden = !v.jokes && !names;
    if (box.hidden) return;
    const crew = names ? `<p class="small">Already with the film crew: ${names}.</p>` : '';
    if (!v.jokes) {
      box.innerHTML = `<h2>Which joke should we film next?</h2><p>You picked ${names}, and the film crew is still looking for the camera. The next vote opens when they've caught up.</p>`;
      return;
    }
    const chosen = v.jokes.find(j => j.id === v.mine);
    if (chosen) {
      box.innerHTML = `<h2>Which joke should we film next?</h2><p role="status" tabindex="-1">You voted for <b>${esc(chosen.title)}</b>. The vote closes on ${day(v.ends)}. Until then, the committee is locked in with one sandwich.</p>
        <button class="link">I was pressured. Vote again</button>${crew}`;
      box.querySelector('.link').onclick = () => showVote({ ...v, mine: null });
      return;
    }
    box.innerHTML = `<h2>Which joke should we film next?</h2><p>Open a joke to read all of it, then pick one. One member, one vote, until ${day(v.ends)}. Bribes go in the usual plant pot.</p>
      ${v.jokes.map(j => `<details class="choice" data-joke="${j.id}"><summary>${esc(j.title)}<span class="start">${esc(j.hint)}</span><span class="more">Read the whole joke</span></summary>
        <div class="story">${paragraphs(j.story)}</div><div class="punch">${esc(j.punchline)}</div>
        <button class="gold pick" data-id="${j.id}" aria-label="Film this one: ${esc(j.title)}">Film this one</button></details>`).join('')}<p role="status"></p>${crew}`;
    box.querySelectorAll('.choice').forEach(d => d.ontoggle = () => { if (d.open) tell('read choice', { joke: Number(d.dataset.joke) }); });
    box.querySelectorAll('.pick').forEach(btn => btn.onclick = async () => {
      const joke = Number(btn.dataset.id);
      box.querySelectorAll('.pick').forEach(b => { b.disabled = true; });
      const r = await ask('/api/members/vote', { round: v.round, joke });
      if (r.ok) { showVote({ ...v, mine: joke }); box.querySelector('[role=status]').focus(); return tell('vote', { joke }); }
      box.querySelectorAll('.pick').forEach(b => { b.disabled = false; });
      box.querySelector('[role=status]').textContent = r.error || 'That didn\'t work. Please try again.';
    });
  }

  // ── The video ─────────────────────────────────────────────
  function showFilm(f) {
    $('film').hidden = false;
    $('film').dataset.joke = f.joke;
    $('film').innerHTML = `<h2>${f.until ? 'You saw it first' : 'Now playing in the back room'}</h2>
      <video controls playsinline preload="none" poster="${esc(f.poster)}" src="${esc(f.url)}" aria-label="${esc(f.title)}"></video>
      <p><b>${esc(f.title)}.</b> ${f.until ? `Everybody else gets it on ${day(f.until)}. Please act surprised.` : 'Our newest one. The next one will be here before anybody else sees it.'}</p>`;
  }

  // ── The membership card ───────────────────────────────────
  const SMALL_PRINT = ['Entitles the bearer to absolutely nothing,', 'at participating locations.'];

  function showCard({ name, hasNickname }) {
    $('card').innerHTML = `<h2>Your membership card</h2>
      <div class="card"><div><b style="color:inherit">HaHa.com members' club</b><strong>${esc(name)}</strong><span>${SMALL_PRINT.join(' ')}</span></div>${clubSeal('card')}</div>
      <button class="gold">Show it off</button>
      <p class="small" role="status">Shares a picture of the card. It shows your nickname, never your email.${hasNickname ? '' : ' We made this name up. You can pick your own under Me.'}</p>`;
    const btn = $('card').querySelector('button'), say = $('card').querySelector('[role=status]');
    // Drawn beforehand: Safari only opens its share sheet right after the press
    let file = null;
    const ready = picture(name).then(blob => { file = new File([blob], 'haha-members-club.png', { type: 'image/png' }); }).catch(() => {});
    btn.onclick = async () => {
      if (!file) await ready;
      if (!file) { say.textContent = 'The printer is jammed. Please try again later, or take a screenshot.'; return; }
      tell('share card');
      const what = { files: [file], text: 'I joined an ultra exclusive club. ' + location.origin };
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.(what)) {
        try { await navigator.share(what); } catch (e) { if (e.name !== 'AbortError') save(); }
      } else save();
    };
    function save() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      say.textContent = 'The card is in your downloads. Show it to somebody who will be jealous.';
    }
  }

  async function picture(name) {
    const canvas = document.createElement('canvas');
    canvas.width = 1200; canvas.height = 630;
    const c = canvas.getContext('2d'), serif = "Georgia, 'Times New Roman', serif", sans = "'Segoe UI', system-ui, sans-serif";
    for (let x = 0; x < 1200; x += 66) { // the velvet
      const g = c.createLinearGradient(x, 0, x + 66, 0);
      g.addColorStop(0, '#5d0a24'); g.addColorStop(.5, '#a3123a'); g.addColorStop(1, '#5d0a24');
      c.fillStyle = g; c.fillRect(x, 0, 66, 630);
    }
    c.fillStyle = '#ffcf6b';
    c.beginPath(); c.roundRect(60, 60, 1080, 510, 36); c.fill();
    c.fillStyle = '#3a0a19';
    c.font = `800 36px ${sans}`;
    c.fillText("HaHa.com members' club", 110, 150);
    let size = 84;
    do c.font = `900 ${size}px ${serif}`; while (c.measureText(name).width > 640 && (size -= 4) > 28);
    c.fillText(name, 110, 320);
    c.font = `400 30px ${sans}`;
    SMALL_PRINT.forEach((line, i) => c.fillText(line, 110, 450 + i * 44));
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(clubSeal('print'));
    await img.decode();
    c.translate(945, 315); c.rotate(8 * Math.PI / 180);
    c.drawImage(img, -150, -150, 300, 300);
    return new Promise((ok, no) => canvas.toBlob(b => b ? ok(b) : no(), 'image/png'));
  }

  // Logged in or out in another tab
  addEventListener('storage', e => { if (e.key === 'haha_sid') location.reload(); });
  start();
})();
