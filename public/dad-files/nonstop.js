// The browser's side of /dad/nonstop (the page is made by nonstop.js on the server). Dad starts by himself. A browser
// only lets a page make noise after a tap, or on a site it knows well. Until then the same show runs without sound,
// word for word in the same time, and the first tap anywhere starts the joke again, out loud.
(() => {
  const $ = id => document.getElementById(id);
  const show = $('show'), dad = $('dad'), cover = $('cover'), pic = $('pic');
  const { jokes, heard: known, member, taste } = JSON.parse($('jokes').textContent);
  const byId = new Map(jokes.map(j => [j.id, j]));
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const tell = (kind, more) => document.dispatchEvent(new CustomEvent('haha-note', { detail: [kind, { place: 'nonstop', ...more }] }));
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; };
  // A list in random order, that starts over when it is empty
  const bag = list => { let left = []; return () => { if (!left.length) left = list.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]); return left.pop(); }; };

  let toastOff;
  function toast(text) { $('toast').textContent = text; clearTimeout(toastOff); toastOff = setTimeout(() => { $('toast').textContent = ''; }, 3500); }

  // ── What you heard ──────────────────────────────────────────
  // haha_nonstop: how often you heard them all, and what you heard since. What you heard on the other
  // dad pages (heard.js) and what the server knows count the first time around.
  const numbers = s => (s || '').split(',').map(Number);
  const [round, mine] = (store.get('haha_nonstop') || '0:').split(':');
  let rounds = Number(round) || 0;
  const before = dadHeard.start(known, member, taste);
  const heard = new Set([...numbers(mine), ...(rounds ? [] : [...before])].filter(id => byId.has(id)));
  const keep = () => store.set('haha_nonstop', `${rounds}:${[...heard].join()}`);
  function hear(id) {
    if (heard.has(id)) return;
    heard.add(id);
    keep();
    dadHeard.add(id);
    tell('punchline', { joke: id, item: out ? 'sound' : 'silent' });
  }

  // ── What Dad says in between ────────────────────────────────
  const FIRST = ['Okay, one more.', 'Last one. I promise.', 'I lied. One more.', 'That reminds me...'];
  const between = bag(['Oh! Oh! Wait.', 'I\'m just getting warmed up.', 'This one\'s even better.', 'Sit back down.', 'Where are you going?', 'Your mother loves this one.',
    'I told this one at work.', 'Okay, this is the good one.', 'You\'ll be telling this one tomorrow.', 'Don\'t touch the thermostat.', 'Hold my coffee.', 'Here\'s a classic.',
    'Stop me if you\'ve heard it.', 'No, don\'t stop me.', 'I\'ve got all day.', 'This one got me thrown out of a wedding.', 'Speaking of which...', 'Anyway.', 'Dinner can wait.',
    'I thought of this one in the shower.', 'Are you writing these down?', 'Who sent you here? I like them.', 'They don\'t make them like this anymore.', 'One more, then bed.',
    'You smiled. I saw it.', 'Was that a groan?', 'My father told me this one.', 'I do birthdays, too.', 'The dog liked this one.', 'You can\'t ground me. I\'m Dad.',
    'Okay, serious question.', 'This next one is free.', 'I practiced this one on the lawn mower.', 'You had that coming.', 'I can do this all night.']);
  const MOMS = bag(['Your mother has one, too.', 'Mom wants a turn.', 'Honey, tell them yours.', 'Move over, says Mom.']);
  const COUNTS = { 10: 'That\'s ten. You\'re still here?', 25: 'Twenty-five. I\'m so proud.', 50: 'Fifty! I\'m putting you in the will.', 100: 'One hundred. You\'re a dad now.', 200: 'Two hundred. Call somebody.', 300: 'Three hundred. I\'m running low on coffee.' };
  const GROANS = bag(['Ugh.', 'Daaad!', 'Oh no.', 'Noooo.', 'Make it stop.', 'Really?', 'Boooo.', 'Why?', 'Groan.', 'I can\'t.', 'Ha. No.', 'Dad, please.', 'Not again.', 'Who let him in?', 'Okay, good one.', 'Help.']);
  const HELD = bag(['Paws? The dog has four. Now let me finish.', 'You put your father on hold. I\'ll hum.', 'You can pause the joke. You can\'t pause the dad.',
    'Good idea. I\'ll go check the thermostat.', 'Was it something I said?', 'I\'m not mad. I\'m just paused.', 'Take your time. I\'ll think of more.', 'Bathroom break? You should have gone before we left.']);
  // Until the browser lets him be heard
  const MUTED = bag(['Is this thing on?', 'Can you hear me? Tap the screen.', 'Hello? I\'m on mute again.', 'I\'m talking, you know. Tap me.', 'How do I unmute this thing?', 'Somebody tap the screen. It\'s a great joke.']);
  const FINALLY = bag(['Finally. I\'ll start over.', 'Oh, now it works. From the top.', 'That\'s better. Where was I?']);
  const kinds = bag(['door', 'tape', 'drawer', 'paint', 'shirt']), moves = bag(['bob', 'swing', 'drive', 'drop', 'grow']), scenes = bag([0, 1, 2, 3, 4, 5, 6]);

  // ── One joke ────────────────────────────────────────────────
  // Opened by a link of ours: to-nonstop.js has a voice ready that may speak at once
  let host = null;
  try { if (parent !== window && parent.dadNonstop) { host = parent.dadNonstop; host.started = true; document.querySelectorAll('a').forEach(a => { a.target = '_top'; }); } } catch (e) {}
  const voice = host?.voice || new Audio(), media = (host ? parent : window).navigator.mediaSession;
  voice.preload = 'auto';
  let out = false;     // whether the browser lets us be heard
  let joke, next, words = [], clock = 0, told = 0, unheard = 0, failed = 0;
  let state = 'off';   // tell: the joke runs. after: the laugh and what comes between. held: paused
  let turn = 0;        // goes up at every change, so that nothing late joins in

  function choose() {
    const now = joke?.id;
    let left = jokes.filter(j => !heard.has(j.id) && j.id !== now);
    const over = !left.length;
    if (over) { heard.clear(); rounds++; if (now) heard.add(now); keep(); left = jokes.filter(j => j.id !== now); }
    const soon = left.filter(j => !j.late);
    if (soon.length) left = soon;
    if (!now) { const quick = left.filter(j => j.seconds <= 8 && !j.mom); if (quick.length) left = quick; } // short, and by Dad: the first one decides whether they stay
    return { joke: dadHeard.mix(left), over };
  }
  // Brings the next recording and its pictures in before they are needed
  function prepare() {
    const n = next = choose();
    n.joke.pics?.forEach(src => { new Image().src = src; });
    fetch(n.joke.url).then(r => r.ok ? r.blob() : Promise.reject()).then(b => { n.blob = b; }).catch(() => {});
  }

  function fit() {
    const box = $('words');
    let small = 14, big = Math.min(innerWidth * .105, innerHeight * .1, 92);
    const fits = size => { box.style.fontSize = size + 'px'; return box.scrollHeight <= box.clientHeight && box.scrollWidth <= box.clientWidth; };
    if (fits(big)) return;
    for (let i = 0; i < 8; i++) { const mid = (small + big) / 2; if (fits(mid)) small = mid; else big = mid; }
    fits(small);
  }
  addEventListener('resize', () => joke && fit());
  document.fonts?.ready.then(() => joke && fit());

  function build(j) {
    joke = j;
    words = [];
    const line = (cls, text, from) => {
      const p = make('p', cls);
      text.split(/\s+/).forEach((w, i) => { const b = make('b', '', w); b.at = (j.times[from + i] ?? j.times[j.times.length - 1]) / 100; words.push(b); p.append(b, ' '); });
      return p;
    };
    $('words').replaceChildren(line('setup', j.setup, 0), line('last', j.last, j.setup.split(/\s+/).length));
    $('groans').replaceChildren();
    show.dataset.phase = 'setup';
    show.dataset.scene = scenes();
    show.dataset.joke = j.id;
    document.querySelector('meta[name=theme-color]').content = getComputedStyle(show).getPropertyValue('--bg').trim();
    dad.dataset.who = j.mom ? 'mom' : 'dad';
    dad.dataset.mood = 'talk';
    pic.hidden = !j.pics;
    if (j.pics) { pic.src = j.pics[0]; pic.dataset.move = moves(); }
    // No total and no time left: a number would sound like a limit (John)
    $('count').textContent = told ? `Joke ${told + 1}. He's ${pick(['just warming up', 'on a roll', 'not done', 'feeling good', 'enjoying this'])}.` : 'Just one quick joke';
    document.title = told ? `Joke ${told + 1} of the quick joke | ${document.body.dataset.name}` : document.title;
    if (media) media.metadata = new MediaMetadata({ title: told ? 'Another dad joke' : 'One quick dad joke', artist: j.mom ? 'Mom' : 'Dad', album: document.body.dataset.name });
    fit();
    tell('joke', { joke: j.id, item: out ? 'sound' : 'silent' });
  }

  let clip;
  function play() { // also starts the joke that is on the screen again
    const mine = ++turn, j = joke;
    state = 'tell';
    clock = 0;
    last = asked = performance.now();
    words.forEach(b => b.classList.remove('on'));
    show.dataset.phase = 'setup';
    dad.dataset.mood = 'talk';
    if (clip) URL.revokeObjectURL(clip);
    clip = next?.joke === j && next.blob ? URL.createObjectURL(next.blob) : null;
    voice.src = clip || j.url;
    dadMouth(dad, clip ? next.blob : j.url, () => out ? voice.currentTime : clock);
    const started = voice.play();
    started?.then(() => {
      if (mine !== turn) return voice.pause();
      out = true;
      asked = 0;
      failed = unheard = 0;
      $('sound').hidden = true;
      tell('audio_play', { joke: j.id, at: 0 });
      // Ready for the one after this, now that this one has what it needs
      prepare();
    }).catch(e => {
      if (mine !== turn) return;
      if (e.name === 'NotAllowedError') { silent(); prepare(); }
      else if (e.name !== 'AbortError') broken();
    });
  }
  function silent() {
    out = false;
    clock = asked = 0;
    last = performance.now();
    $('sound').hidden = false;
  }
  function broken() {
    if (++failed < 3) { prepare(); return after(0); }
    failed = 0;
    hold('Dad lost his voice. Is the internet on?');
  }
  pic.onerror = () => { pic.hidden = true; }; // a joke without its picture is better than a broken one
  voice.onerror = () => { if (out && state === 'tell') { turn++; broken(); } };

  // Words, pictures and groans follow the voice, or a clock when there is none
  let last = 0, asked = 0; // asked: when we asked the browser for sound. It gets a moment to answer.
  function frame(now) {
    requestAnimationFrame(frame);
    const passed = Math.min(100, now - last);
    last = now;
    if (state !== 'tell' || (!out && asked && now - asked < 1500)) return;
    if (!out) clock += passed / 1000;
    draw(out ? voice.currentTime : clock);
    if (!out && clock >= joke.seconds + .3) finish();
  }
  function draw(t) {
    for (const b of words) if (t >= b.at && !b.classList.contains('on')) b.classList.add('on');
    if (t >= joke.punch && show.dataset.phase === 'setup') { show.dataset.phase = 'punch'; hear(joke.id); }
    if (t >= words[words.length - 1].at && show.dataset.phase === 'punch') {
      show.dataset.phase = 'ha';
      if (joke.pics) pic.src = joke.pics[1];
    }
  }
  function groan() {
    const wide = innerWidth > innerHeight;
    // Around the picture, and on a phone also next to Dad, where the button for the sound was
    const spots = wide ? [[37, 13], [39, 31], [78, 14], [80, 32]] : [[3, 11], [64, 12], ...(out ? [[50, 69], [54, 79]] : [])];
    $('groans').replaceChildren(...spots.map(s => [Math.random(), s]).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, [x, y]], i) => {
      const s = make('span', '', GROANS());
      s.style.cssText = `left:${x}%;top:${y}%;--r:${Math.round(Math.random() * 18 - 9)}deg;animation-delay:${.15 + i * .28}s`;
      return s;
    }));
  }
  voice.onended = () => { if (state === 'tell' && out) { tell('audio_end', { joke: joke.id }); finish(); } };

  function finish() {
    draw(1e4);
    hear(joke.id);
    told++;
    dad.dataset.mood = 'grin';
    if (document.hidden) return go(); // somebody listens with the screen off: no time for pictures
    groan();
    sting();
    if (!out && ++unheard >= 12) return hold('Hello? Is anybody there?');
    after(1700);
  }

  // ── From one joke to the next ───────────────────────────────
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function go() { if (!next || next.joke === joke) prepare(); const j = next.joke; build(j); play(); }
  async function after(ms) {
    const mine = ++turn;
    state = 'after';
    await wait(ms);
    if (mine !== turn) return;
    if (!next || next.joke === joke) prepare();
    $('line').textContent = next.over ? 'Those were so good, I\'ll tell them again.' : !out ? MUTED() : told && COUNTS[told] || (next.joke.mom && !joke.mom && Math.random() < .5 ? MOMS() : told <= FIRST.length && FIRST[told - 1]) || between();
    cover.dataset.kind = kinds();
    cover.className = 'in';
    whoosh();
    await wait(1750);
    if (mine !== turn) return;
    build(next.joke);
    cover.className = 'out';
    await wait(260);
    if (mine !== turn) return;
    setTimeout(() => { if (cover.className === 'out') cover.className = ''; }, 300);
    play();
  }

  function hold(text) {
    turn++;
    state = 'held';
    voice.pause();
    cover.className = '';
    dad.dataset.mood = 'flat';
    $('heldText').textContent = text;
    $('held').hidden = false;
    $('goOn').focus({ preventScroll: true });
    sleepy();
  }
  function goOn() {
    $('held').hidden = true;
    unheard = 0;
    wake();
    // In the middle of a joke: that joke again. After its end: the next one.
    if (show.dataset.phase === 'setup' || !heard.has(joke.id)) play(); else go();
  }
  $('goOn').onclick = goOn;
  let paused = 0;
  const stop = () => { tell('nonstop_pause', { joke: joke.id, item: String(told) }); hold(paused++ ? HELD() : 'Hey! You\'re pausing dad jokes. Who raised you?'); };
  function skip() {
    tell('skip', { joke: joke.id });
    hear(joke.id);
    if (state === 'held') $('held').hidden = true;
    voice.pause();
    dad.dataset.mood = 'flat';
    unlock();
    after(0);
  }
  $('pause').onclick = stop;
  $('skip').onclick = skip;
  $('send').onclick = async () => {
    const url = `${location.origin}${document.body.dataset.nonstop}`, text = 'Dad has one quick joke for you. Just one.';
    try {
      if (navigator.share) { await navigator.share({ text, url }); tell('share', { item: 'app' }); }
      else { await navigator.clipboard.writeText(`${text}\n${url}`); tell('share', { item: 'copy' }); toast('Copied. Paste it in a message, and look innocent.'); }
    } catch (e) { if (e.name !== 'AbortError') toast('That didn\'t work. Copy the address at the top instead.'); }
  };

  // A tap in the middle of a transition has no joke to start. This little nothing, played during the tap, lets the voice speak from then on.
  const NOTHING = 'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA';
  function unlock() {
    noise()?.resume();
    if (out) return;
    voice.src = NOTHING;
    voice.play().then(() => { out = true; $('sound').hidden = true; }).catch(() => {});
  }
  // The first tap anywhere brings the sound
  function loud() {
    noise()?.resume();
    unheard = 0;
    wake();
    if (state === 'tell') {
      tell('nonstop_sound', { joke: joke.id, item: String(told) });
      toast(FINALLY());
      play();
    } else if (state === 'after') unlock();
  }
  document.addEventListener('click', e => {
    if (e.target.closest('a,.bench,#held')) { noise()?.resume(); return; }
    if (!out) loud(); else if (state !== 'held') stop();
  });
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const on = e.target.closest?.('button,a');
    if (e.key === 'ArrowRight') skip();
    else if (e.key === ' ' && !on) { e.preventDefault(); if (state === 'held') goOn(); else if (!out) loud(); else stop(); }
    else if (!out && !on && e.key.length === 1) loud();
  });
  try {
    media.setActionHandler('play', () => state === 'held' && goOn());
    media.setActionHandler('pause', stop);
    media.setActionHandler('nexttrack', skip);
  } catch (e) {}

  // The screen stays on while Dad talks
  let lock;
  const wake = () => navigator.wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {});
  const sleepy = () => { lock?.release().catch(() => {}); lock = null; };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state !== 'held') wake(); });

  // ── The band ────────────────────────────────────────────────
  // Made here, so there is nothing to load: drums mostly, and now and then a sad trombone, crickets or a slide whistle
  let sounds = host?.band;
  const noise = () => { try { return sounds ||= new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } };
  const stings = bag(['drums', 'drums', 'drums', 'drums', 'trombone', 'crickets', 'whistle', 'drums']);
  function band(volume) {
    const a = noise();
    if (!a || !out) return null;
    a.resume();
    const g = a.createGain(), at = a.currentTime + .05;
    g.gain.value = volume;
    g.connect(a.destination);
    const tone = (type, from, to, t, long, loudness, through = g) => {
      const o = a.createOscillator(), v = a.createGain();
      o.type = type;
      o.frequency.setValueAtTime(from, at + t); o.frequency.exponentialRampToValueAtTime(to, at + t + long);
      v.gain.setValueAtTime(.001, at + t); v.gain.exponentialRampToValueAtTime(loudness, at + t + .015); v.gain.exponentialRampToValueAtTime(.001, at + t + long);
      o.connect(v).connect(through); o.start(at + t); o.stop(at + t + long + .05);
    };
    const hiss = (t, long, loudness, type, from, to) => {
      const s = a.createBufferSource(), buf = a.createBuffer(1, Math.ceil(a.sampleRate * long), a.sampleRate), d = buf.getChannelData(0), f = a.createBiquadFilter(), v = a.createGain();
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      s.buffer = buf;
      f.type = type;
      f.frequency.setValueAtTime(from, at + t); f.frequency.exponentialRampToValueAtTime(to, at + t + long);
      v.gain.setValueAtTime(loudness, at + t); v.gain.exponentialRampToValueAtTime(.001, at + t + long);
      s.connect(f).connect(v).connect(g); s.start(at + t);
    };
    return { a, g, tone, hiss };
  }
  function sting() {
    const kind = stings(), b = band(kind === 'drums' ? .45 : .3);
    if (!b) return;
    if (kind === 'drums') { b.tone('sine', 210, 115, 0, .22, .9); b.tone('sine', 140, 77, .17, .22, .9); b.hiss(.42, .9, .55, 'highpass', 6500, 6500); }
    else if (kind === 'trombone') {
      const f = b.a.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = 900;
      f.connect(b.g);
      [[233, 231], [220, 218], [208, 206], [196, 165]].forEach(([x, y], i) => b.tone('sawtooth', x, y, i * .32, i === 3 ? .8 : .34, .9, f));
    } else if (kind === 'crickets') for (let i = 0; i < 12; i++) b.tone('sine', 4300, 4200, Math.floor(i / 4) * .5 + i % 4 * .055, .05, .3);
    else { b.tone('sine', 500, 1500, 0, .4, .5); b.tone('sine', 1500, 300, .42, .75, .5); }
  }
  const whoosh = () => band(.14)?.hiss(0, .45, .8, 'bandpass', 500, 2600);

  // ── Curtain up ──────────────────────────────────────────────
  if (!jokes.length) { location.replace(document.body.dataset.dad); return; }
  // The main page asks this too: it puts the visitor's number in a cookie, which Safari keeps longer (keep.js)
  addEventListener('load', () => { const sid = store.get('haha_sid'); if (sid) fetch('/api/me', { headers: { 'X-Session-ID': sid } }).catch(() => {}); });
  build(choose().joke);
  requestAnimationFrame(frame);
  play();
  wake();
})();
