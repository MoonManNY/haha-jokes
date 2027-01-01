// The browser's side of /dad/car (the page is made by dad-rooms.js on the server). One press, and Dad tells one joke
// after another until the drive is over. A few jokes are always loaded ahead, so a tunnel doesn't stop him.
(() => {
  const $ = id => document.getElementById(id);
  const room = $('room'), dad = $('dad');
  const { jokes, heard: known } = JSON.parse($('jokes').textContent);
  const byId = new Map(jokes.map(j => [j.id, j]));
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const tell = (kind, more) => document.dispatchEvent(new CustomEvent('haha-note', { detail: [kind, { place: 'car', ...more }] }));
  const pick = list => list[Math.floor(Math.random() * list.length)];

  const GROAN = 3200;  // how long he waits for the groans
  const AHEAD = 4;     // jokes that are ready before they are needed

  // ── Which joke ──────────────────────────────────────────────
  // haha_dad: the jokes somebody heard, shared with the other dad pages
  const numbers = s => (s || '').split(',').map(Number).filter(Boolean);
  let heard = new Set([...known, ...numbers(store.get('haha_dad'))].filter(id => byId.has(id)));
  const ready = []; // { joke, blob }, blob once it is loaded
  function choose() {
    const free = () => jokes.filter(j => !heard.has(j.id) && j !== now && !ready.some(r => r.joke === j));
    let left = free();
    if (!left.length) { heard = new Set(); left = free(); } // he knows no others, so he starts over
    return pick(left.slice(0, 30));
  }
  function load(r) {
    if (r.blob || r.loading) return;
    r.loading = true;
    fetch(r.joke.url).then(a => a.ok ? a.blob() : Promise.reject()).then(b => { r.blob = b; }).catch(() => {}).then(() => { r.loading = false; });
  }
  function fill() {
    while (ready.length < AHEAD) { const joke = choose(); if (!joke) break; ready.push({ joke }); }
    ready.forEach(load);
  }

  // ── Telling ─────────────────────────────────────────────────
  const voice = new Audio();
  voice.preload = 'auto';
  let now = null, clip, recording, minutes = 20, spent = 0, since = 0, told = 0, timer = 0;
  let state = 'ask'; // tell, groan (the pause after a joke), lost (no internet), held, end
  const driven = () => spent + (since ? performance.now() - since : 0);

  const phase = name => { room.dataset.phase = name; };
  function say(title, text) { $('say').textContent = title; $('sub').textContent = text; }
  function timeLeft() {
    if (!minutes) return 'Are we there yet? No.';
    const left = Math.ceil(minutes - driven() / 60000);
    return left > 1 ? `Are we there yet? About ${left} minutes.` : 'Are we there yet? Almost. Shoes on.';
  }
  function start(r) {
    clearTimeout(timer);
    state = 'tell';
    now = r.joke;
    if (clip) URL.revokeObjectURL(clip);
    clip = r.blob ? URL.createObjectURL(r.blob) : null;
    voice.src = clip || now.url;
    recording = r.blob || now.url;
    dad.dataset.who = now.mom ? 'mom' : 'dad';
    dad.dataset.mood = 'talk';
    dadMouth(dad, recording, voice);
    say(now.mom ? 'Mom has one, too' : 'Dad is talking', timeLeft());
    const joke = now;
    voice.play().then(() => { if (joke === now) { tell('audio_play', { joke: joke.id, at: 0 }); fill(); } })
      .catch(e => { if (joke === now && state === 'tell' && e.name !== 'AbortError') lost(); });
    if (navigator.mediaSession) navigator.mediaSession.metadata = new MediaMetadata({ title: 'Dad jokes for the car', artist: now.mom ? 'Mom' : 'Dad', album: document.body.dataset.name });
  }
  function next() {
    clearTimeout(timer);
    fill();
    const at = ready.findIndex(r => r.blob); // one that is loaded goes first
    const [r] = ready.splice(Math.max(at, 0), 1);
    if (r) start(r);
  }
  function lost() {
    state = 'lost';
    dad.dataset.mood = 'flat';
    say('No signal', 'Dad says it was better with paper maps. He goes on as soon as there is internet.');
    timer = setTimeout(next, 4000);
  }
  voice.onerror = () => { if (state === 'tell') lost(); };
  voice.onended = () => {
    if (state !== 'tell') return;
    state = 'groan';
    told++;
    heard.add(now.id);
    store.set('haha_dad', [...new Set([...numbers(store.get('haha_dad')), now.id])].join());
    tell('punchline', { joke: now.id, item: 'sound' });
    tell('audio_end', { joke: now.id });
    dad.dataset.mood = 'grin';
    drum();
    if (minutes && driven() >= minutes * 60000) { timer = setTimeout(arrive, 1500); return; }
    // With the screen off, a phone may put a quiet page to sleep, so he waits less
    timer = setTimeout(next, document.hidden ? 900 : GROAN);
  };

  function hold() {
    if (!['tell', 'groan', 'lost'].includes(state)) return;
    clearTimeout(timer);
    room.dataset.was = state;
    state = 'held';
    voice.pause();
    spent = driven(); since = 0;
    dad.dataset.mood = 'flat';
    $('pause').textContent = 'Go on, Dad';
    say('Dad is waiting', pick(['He is not used to this.', 'He is tapping the steering wheel.', 'He already has the next one.']));
    tell('car_pause', { joke: now?.id, item: String(told) });
  }
  function goOn() {
    since = performance.now();
    $('pause').textContent = 'Hold on, Dad';
    if (room.dataset.was !== 'tell') return next();
    state = 'tell';
    dad.dataset.mood = 'talk';
    say(now.mom ? 'Mom has one, too' : 'Dad is talking', timeLeft());
    voice.currentTime = 0; // nobody remembers how it started
    dadMouth(dad, recording, voice);
    voice.play().catch(e => { if (e.name !== 'AbortError') lost(); });
  }
  function skip() {
    if (state === 'end') return;
    if (state === 'held') { since = performance.now(); $('pause').textContent = 'Hold on, Dad'; }
    if (now) { tell('skip', { joke: now.id }); heard.add(now.id); }
    state = 'groan';
    voice.pause();
    next();
  }
  function arrive() {
    clearTimeout(timer);
    state = 'end';
    spent = driven(); since = 0;
    voice.pause();
    sleepy();
    phase('end');
    dad.dataset.who = 'dad';
    dad.dataset.mood = 'proud';
    say('We\'re here', told > 1 ? `${told} jokes, and nobody jumped out. Dad calls that a good trip.` : 'Short trip. Dad was only getting started.');
    $('say').focus({ preventScroll: true });
    tell('car_end', { item: String(told), ms: spent });
  }
  function drive() {
    if (!jokes.length) return;
    spent = told = 0; since = performance.now();
    $('pause').textContent = 'Hold on, Dad';
    phase('drive');
    scrollTo(0, 0);
    noise()?.resume();
    wake();
    tell('car_start', { item: minutes ? String(minutes) : 'endless' });
    next();
    $('pause').focus({ preventScroll: true });
  }

  document.querySelectorAll('.picks button').forEach(b => { b.onclick = () => {
    minutes = Number(b.dataset.minutes);
    document.querySelectorAll('.picks button').forEach(x => x.setAttribute('aria-pressed', x === b));
  }; });
  $('start').onclick = $('more').onclick = drive;
  $('pause').onclick = () => state === 'held' ? goOn() : hold();
  $('skip').onclick = skip;
  $('stop').onclick = arrive;
  try {
    navigator.mediaSession.setActionHandler('play', () => state === 'held' && goOn());
    navigator.mediaSession.setActionHandler('pause', hold);
    navigator.mediaSession.setActionHandler('nexttrack', skip);
  } catch (e) {}

  // The screen stays on while he talks
  let lock;
  const wake = () => navigator.wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {});
  const sleepy = () => { lock?.release().catch(() => {}); lock = null; };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ['tell', 'groan', 'lost'].includes(state)) wake(); });

  // ── The drum after each joke ────────────────────────────────
  let sounds, drums = store.get('haha_car_drum') !== '0';
  const noise = () => { try { return sounds ||= new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } };
  const showDrum = () => { $('drum').textContent = `Drum: ${drums ? 'on' : 'off'}`; $('drum').setAttribute('aria-pressed', drums); };
  $('drum').onclick = () => { drums = !drums; store.set('haha_car_drum', drums ? '1' : '0'); showDrum(); };
  showDrum();
  function drum() {
    const a = drums && noise();
    if (!a) return;
    a.resume();
    const t = a.currentTime + .1, out = a.createGain();
    out.gain.value = .3;
    out.connect(a.destination);
    for (const [at, pitch] of [[0, 210], [.17, 140]]) {
      const o = a.createOscillator(), g = a.createGain();
      o.frequency.setValueAtTime(pitch, t + at); o.frequency.exponentialRampToValueAtTime(pitch * .55, t + at + .18);
      g.gain.setValueAtTime(.9, t + at); g.gain.exponentialRampToValueAtTime(.001, t + at + .22);
      o.connect(g).connect(out); o.start(t + at); o.stop(t + at + .25);
    }
    const s = a.createBufferSource(), buf = a.createBuffer(1, a.sampleRate, a.sampleRate), d = buf.getChannelData(0), f = a.createBiquadFilter(), g = a.createGain();
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    f.type = 'highpass'; f.frequency.value = 6500;
    g.gain.setValueAtTime(.5, t + .42); g.gain.exponentialRampToValueAtTime(.001, t + 1.2);
    s.buffer = buf; s.connect(f).connect(g).connect(out); s.start(t + .42);
  }

  if (!jokes.length) { $('start').disabled = true; say('Dad lost his keys', 'Please try again in a minute.'); }
})();
