// Dad's side of /dad (the page is made by dad.js on the server). Every joke is already in the page, in the
// tool chest, so the stage takes its jokes from there. What you heard stays in this browser only; a groan is
// saved as an ordinary rating, Funny or Really Funny, with the level it reached on the gauge.
(() => {
  const $ = id => document.getElementById(id);
  const stage = $('stage'), dad = $('dad'), said = stage.querySelector('.said');
  const sounds = JSON.parse($('sounds').textContent);
  const notes = new Map([...document.querySelectorAll('.note')].map(el => [Number(el.dataset.joke), el]));
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const tell = (kind, more) => document.dispatchEvent(new CustomEvent('haha-note', { detail: [kind, { place: 'dad', ...more }] }));
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; };

  let sid = store.get('haha_sid');
  if (!sid) store.set('haha_sid', sid = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Session-ID': sid }, body: JSON.stringify(body) })
    .then(r => { if (!r.ok) throw 0; });

  let toastOff;
  function toast(text) { $('toast').textContent = text; clearTimeout(toastOff); toastOff = setTimeout(() => { $('toast').textContent = ''; }, 4000); }

  // ── How much of a dad you are ───────────────────────────────
  const LEVELS = [
    [0, 'Somebody\'s kid', 'Hear a punchline to get started.'],
    [1, 'Brand-new dad', 'Laughs at his own jokes. Alone, for now.'],
    [5, 'Shorts in winter', 'It isn\'t even that cold.'],
    [12, 'Guards the thermostat', 'He will know if you touch it.'],
    [20, 'Owns the grill', 'Nobody else flips anything.'],
    [35, 'Slaps the luggage', '"That\'s not going anywhere."'],
    [50, 'Resting his eyes', 'Do not change the channel. He was watching that.'],
    [75, 'Backs into parking spots', 'One try. He looks around to see who noticed.'],
    [100, 'Four hours early', 'The airport isn\'t open yet. Good.'],
    [150, 'Makes friends in line', 'The whole family is waiting in the car.'],
    [200, 'Tells it at the wedding', 'Somebody gave him the microphone.'],
    [400, 'Grand dad', 'Same jokes, new audience.']
  ];
  const heard = new Set((store.get('haha_dad') || '').split(',').map(Number).filter(n => notes.has(n)));
  function showLevel(before) {
    const n = heard.size, at = LEVELS.findLastIndex(l => n >= l[0]), next = LEVELS[at + 1];
    $('heard').textContent = n;
    $('tape').style.setProperty('--t', next ? (n - LEVELS[at][0]) / (next[0] - LEVELS[at][0]) : 1);
    const p = $('level');
    p.replaceChildren('Dad level: ', make('b', '', LEVELS[at][1]), '. ' + LEVELS[at][2], make('br'), next ? `${next[0] - n} more until the next level.` : 'There is nothing left to teach you.');
    if (before !== undefined && before < LEVELS[at][0]) { toast(`New dad level: ${LEVELS[at][1]}`); tell('dad_level', { item: LEVELS[at][1] }); }
  }
  function hear(id, place) {
    const n = heard.size;
    heard.add(id);
    store.set('haha_dad', [...heard].join());
    tell('punchline', { joke: id, item: place });
    if (heard.size !== n) showLevel(n);
  }

  // ── The stage ───────────────────────────────────────────────
  const MUTTER = {
    wait: ['Take your time. I have all day.', 'Oh, you\'re going to like this.', 'Nobody? Nobody?', 'I told this one at work.', 'Your mother hates this one.', 'Think about it.'],
    groan: ['Thank you. I\'m here until bedtime.', 'You\'ll be telling that one tomorrow.', 'See? You smiled a little.', 'I have more where that came from.', 'That\'s the sound I got up for.', 'Your grandfather told me that one.'],
    big: ['Now that was a groan. I\'m writing down the date.', 'They heard you next door.', 'That goes straight in the wedding speech.', 'I felt that one in my knees.', 'I may never stop smiling.'],
    stone: ['That\'s fine. I\'ll tell it again at dinner.', 'It\'s funnier the second time.', 'Tough crowd. Same as at home.', 'You had to be there.', 'The dog laughed.']
  };
  const mood = (m, text = '') => { dad.dataset.mood = m; $('mutter').textContent = text; };
  const phase = p => { stage.dataset.phase = p; };
  let joke, asked = 0;

  const textOf = id => { const n = notes.get(id); return { story: n.querySelector('.story').textContent, punch: n.querySelector('.punch')?.textContent || '' }; };

  // What you say back to Dad, so he can go on
  function answerTo(story) {
    const line = story.trim().split(/(?<=[.!?:]["”']?)\s+/).pop().replace(/^["“']+/, '');
    if (!/\?["”']?$/.test(line)) return pick(['Go on...', 'And?', 'Uh-huh...', 'Oh no.', 'Then what?']);
    if (/^(did|have) you/i.test(line)) return 'No, what happened?';
    const many = /^how (many|much|often|long)\b/i.exec(line);
    if (many) return `I don't know, ${many[0].toLowerCase()}?`;
    const word = /^(why|what|how|who|where|when)\b/i.exec(line);
    return word ? `I don't know, ${word[1].toLowerCase()}?` : 'I don\'t know, Dad.';
  }

  function load(id, tag) {
    stopSound();
    joke = { id, ...textOf(id) };
    stage.dataset.joke = id;
    const story = make('p', 'story', joke.story), punch = make('p', 'punch wait', joke.punch);
    punch.setAttribute('aria-hidden', 'true');
    punch.hidden = !joke.punch;
    said.replaceChildren(story, punch);
    stage.classList.toggle('long', joke.story.length + joke.punch.length > 150);
    $('tag').textContent = tag || '';
    $('tag').hidden = !tag;
    $('whyBox').hidden = true;
    $('answer').textContent = answerTo(joke.story);
    const sound = sounds[id], mom = sound && MOMS.has(id);
    dad.dataset.who = 'dad';
    $('listen').hidden = !sound;
    $('listen').textContent = mom ? 'Let Mom tell it' : 'Say it out loud';
    $('why').hidden = !notes.get(id).hasAttribute('data-why');
    fill(gaugeOf(stage), 0);
    phase('setup');
    mood('tell');
    clearTimeout(asked);
    asked = setTimeout(() => mood('wait', pick(MUTTER.wait)), 2500);
    tell('joke', { joke: id, item: tag || 'next' });
    if (!joke.punch) showPunch();
  }

  function showPunch() {
    clearTimeout(asked);
    said.querySelectorAll('b').forEach(b => b.classList.add('on')); // they didn't wait for the voice to finish
    const punch = said.querySelector('.punch');
    punch?.classList.remove('wait');
    punch?.removeAttribute('aria-hidden');
    hear(joke.id, 'stage');
    drumRoll();
    phase('punch');
    mood('grin');
  }
  $('reply').onclick = () => { stopSound(); showPunch(); stage.querySelector('.groan').focus({ preventScroll: true }); stage.querySelector('.punch-row').scrollIntoView({ block: 'nearest' }); };
  const order = [...notes.keys()].sort((a, b) => notes.get(a).dataset.rank - notes.get(b).dataset.rank); // the best first, from all drawers
  function nextJoke() {
    let left = order.filter(id => !heard.has(id) && id !== joke.id);
    const again = !left.length;
    if (again) left = order.filter(id => id !== joke.id);
    load(pick(left.slice(0, 25)), again && 'You have heard them all. Again!');
  }
  // On a phone the tap that ends a groan also lands on this button, which has just come in under the finger
  $('again').onclick = () => { if (performance.now() - groaned < 400) return; nextJoke(); $('reply').focus({ preventScroll: true }); };

  // ── Groans ──────────────────────────────────────────────────
  // Hold the button and the gauge climbs, from Funny to Peak dad. Where you let go is your rating: from
  // Really funny up it counts as Really Funny on the rest of the site, and the level is saved with it.
  const STEP = 500; // milliseconds for each level
  const LABEL = stage.querySelector('.groan .word').textContent, REALLY = 3;
  let groan = null, groaned = -1000;
  const gaugeOf = el => [...el.closest('[data-joke]').querySelectorAll('.gauge button')];
  // How far the gauge is: 2.5 is the second level full and the third half full
  const fill = (marks, to, level) => marks.forEach((m, i) => {
    m.style.setProperty('--f', Math.max(0, Math.min(1, to - i)));
    m.classList.toggle('at', i + 1 === level);
  });
  function startGroan(btn, pointer) {
    if (groan) return;
    const marks = gaugeOf(btn), top = marks.length;
    groan = { btn, pointer, marks, level: 1, at: performance.now() };
    const draw = () => {
      if (!groan) return;
      const steps = (performance.now() - groan.at) / STEP, level = Math.min(top, 1 + Math.floor(steps));
      if (level !== groan.level) navigator.vibrate?.(level === top ? 40 : 12);
      groan.level = level;
      fill(marks, 1 + steps, level);
      btn.querySelector('.word').textContent = 'U' + 'u'.repeat(Math.min(12, Math.floor(steps * 3))) + 'gh' + '!'.repeat(Math.max(0, level - REALLY));
      groan.frame = requestAnimationFrame(draw);
    };
    draw();
  }
  function endGroan(count) {
    if (!groan) return;
    const { btn, marks, level, frame } = groan;
    cancelAnimationFrame(frame);
    groan = null;
    groaned = performance.now();
    btn.querySelector('.word').textContent = LABEL;
    fill(marks, 0);
    if (count) rate(btn, level);
  }
  document.addEventListener('pointerdown', e => {
    const btn = e.button === 0 && e.target.closest('.groan');
    if (!btn) return;
    btn.setPointerCapture(e.pointerId);
    startGroan(btn, e.pointerId);
  });
  document.addEventListener('pointerup', e => { if (groan?.pointer === e.pointerId) endGroan(true); });
  document.addEventListener('pointercancel', e => { if (groan?.pointer === e.pointerId) endGroan(false); });
  document.addEventListener('contextmenu', e => { if (e.target.closest?.('.groan')) e.preventDefault(); });
  document.addEventListener('keydown', e => {
    if (![' ', 'Enter'].includes(e.key) || !e.target.matches?.('.groan')) return;
    e.preventDefault();
    if (!e.repeat) startGroan(e.target, 'key');
  });
  document.addEventListener('keyup', e => { if (groan?.pointer === 'key' && [' ', 'Enter'].includes(e.key)) { e.preventDefault(); endGroan(true); } });
  addEventListener('blur', () => endGroan(false));

  function rate(el, level) { // 0 is Not funny
    const box = el.closest('[data-joke]'), id = Number(box.dataset.joke);
    const rating = !level ? 'not' : level < REALLY ? 'funny' : 'really';
    const words = pick(MUTTER[{ not: 'stone', funny: 'groan', really: 'big' }[rating]]);
    if (box === stage) {
      stopSound();
      fill(gaugeOf(el), level, level);
      mood(rating === 'not' ? 'flat' : 'proud', words);
      phase('done');
      $('again').focus({ preventScroll: true });
    } else el.closest('.acts').replaceChildren(make('p', '', 'Dad: ' + words));
    tell('rate', { joke: id, item: rating, how: 'button', groan: level || undefined });
    post(`/api/jokes/${id}/rate`, { rating, groan: level || undefined }).catch(() => toast('There\'s no signal in the garage. That one wasn\'t saved.'));
  }

  // ── Out loud ────────────────────────────────────────────────
  const MOMS = new Set(Object.keys(sounds).map(Number).filter(id => sounds[id].woman));
  const voice = new Audio();
  voice.preload = 'none';
  let playing = null;
  function stopSound() {
    if (!playing) return;
    cancelAnimationFrame(playing.frame);
    playing = null;
    voice.pause();
  }
  const words = (text, from, times) => text.split(/\s+/).flatMap((w, i) => { const b = make('b', '', w); b.at = (times[from + i] ?? 0) / 100; return [b, ' ']; });
  async function play() {
    const s = sounds[joke.id];
    if (!s) return;
    stopSound();
    clearTimeout(asked);
    const setup = make('p', 'story'), last = make('p', 'punch'), n = s.setup.split(/\s+/).length, mine = playing = {};
    setup.append(...words(s.setup, 0, s.times || []));
    last.append(...words(s.last, n, s.times || []));
    const show = [setup, last];
    if (s.pics?.length) {
      const img = make('img', 'picture');
      img.alt = '';
      img.onerror = () => img.remove();
      img.src = `/pics/${s.pics[0]}.webp`;
      show.unshift(mine.img = img);
    }
    said.replaceChildren(...show);
    dad.dataset.who = MOMS.has(joke.id) ? 'mom' : 'dad';
    phase('setup');
    $('listen').textContent = 'Start over';
    mood('talk');
    const all = [...said.querySelectorAll('b')];
    const step = () => {
      if (playing !== mine) return;
      const t = voice.currentTime;
      for (const b of all) b.classList.toggle('on', t >= b.at);
      if (mine.img && s.pics[1] && t >= all.at(-1).at && !mine.swapped) { mine.swapped = true; mine.img.src = `/pics/${s.pics[1]}.webp`; }
      mine.frame = requestAnimationFrame(step);
    };
    voice.src = s.url;
    const id = joke.id;
    voice.onended = () => {
      if (playing !== mine) return;
      stopSound();
      all.forEach(b => b.classList.add('on'));
      post(`/api/jokes/${id}/listen`, { finished: true }).catch(() => {});
      tell('audio_end', { joke: id });
      hear(id, 'listened');
      drumRoll();
      phase('punch');
      mood('grin');
    };
    try {
      await voice.play();
      if (playing !== mine) return;
      step();
      post(`/api/jokes/${id}/listen`, {}).catch(() => {});
      tell('audio_play', { joke: id, at: 0 });
    } catch (e) {
      if (playing !== mine) return;
      toast('Dad lost his voice. You\'ll have to read it.');
      load(id);
    }
  }
  $('listen').onclick = play;

  // A drum after the punchline, for whoever switched it on. Made here, so there is no file to load.
  let drums = store.get('haha_drum') === '1', sound;
  function drumRoll() {
    if (!drums) return;
    sound ||= new (window.AudioContext || window.webkitAudioContext)();
    sound.resume();
    const t0 = sound.currentTime + .12, out = sound.createGain();
    out.gain.value = .5;
    out.connect(sound.destination);
    const hit = (at, pitch) => { // a tom: a falling tone
      const o = sound.createOscillator(), g = sound.createGain();
      o.frequency.setValueAtTime(pitch, t0 + at); o.frequency.exponentialRampToValueAtTime(pitch * .55, t0 + at + .18);
      g.gain.setValueAtTime(.9, t0 + at); g.gain.exponentialRampToValueAtTime(.001, t0 + at + .22);
      o.connect(g).connect(out); o.start(t0 + at); o.stop(t0 + at + .25);
    };
    hit(0, 210); hit(.17, 140);
    const noise = sound.createBufferSource(), buf = sound.createBuffer(1, sound.sampleRate, sound.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const high = sound.createBiquadFilter(), g = sound.createGain();
    high.type = 'highpass'; high.frequency.value = 6500;
    g.gain.setValueAtTime(.55, t0 + .42); g.gain.exponentialRampToValueAtTime(.001, t0 + 1.3);
    noise.buffer = buf; noise.connect(high).connect(g).connect(out); noise.start(t0 + .42);
  }
  const showDrums = () => { $('drum').setAttribute('aria-pressed', drums); $('drum').querySelector('b').textContent = drums ? 'on' : 'off'; };
  $('drum').onclick = () => { drums = !drums; store.set('haha_drum', drums ? '1' : '0'); showDrums(); drumRoll(); };
  showDrums();

  // ── Sending and explaining ──────────────────────────────────
  async function send(id) {
    const url = `${location.origin}/dad?joke=${id}`, text = textOf(id).story.trim();
    try {
      if (navigator.share) { await navigator.share({ text, url }); tell('share', { joke: id, item: 'app' }); }
      else { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Copied. Paste it in a message to your dad.'); tell('share', { joke: id, item: 'copy' }); }
    } catch (e) { if (e.name !== 'AbortError') toast('That didn\'t work. Call him instead, he\'d like that.'); }
  }
  $('send').onclick = () => send(joke.id);
  $('why').onclick = async () => {
    const box = $('whyBox'), id = joke.id;
    if (!box.hidden) { box.hidden = true; return; }
    try {
      const r = await fetch(`/api/jokes/${id}/why`);
      if (!r.ok) throw 0;
      const { why } = await r.json();
      if (joke.id !== id) return;
      box.replaceChildren(make('b', '', 'Glad you asked. '), why);
      box.hidden = false;
    } catch (e) { toast('Dad forgot why it\'s funny. Try again.'); }
  };

  // ── The tool chest ──────────────────────────────────────────
  for (const [id, el] of notes) {
    if (sounds[id]) {
      const b = make('button', 'hear', MOMS.has(id) ? 'Let Mom tell it' : 'Say it out loud');
      b.onclick = () => { load(id); stage.scrollIntoView(); play(); };
      el.querySelector('.story').after(b);
    }
  }
  document.addEventListener('toggle', e => {
    const box = e.target;
    if (!box.matches?.('.reveal')) return;
    if (!box.open) return;
    const el = box.closest('.note');
    hear(Number(el.dataset.joke), 'chest');
    drumRoll();
    if (el.querySelector('.acts')) return;
    const acts = make('div', 'acts'), [gauge, groanBtn] = ['.gauge', '.groan'].map(c => stage.querySelector(c).cloneNode(true));
    fill([...gauge.children], 0);
    groanBtn.classList.remove('big');
    const sendBtn = make('button', 'send', 'Send it');
    sendBtn.onclick = () => send(Number(el.dataset.joke));
    acts.append(gauge, make('button', 'stone', 'Not funny'), groanBtn, sendBtn);
    el.append(acts);
    groanBtn.focus({ preventScroll: true }); // the button they pressed is gone
  }, true);
  document.addEventListener('click', e => {
    const stone = e.target.closest?.('.stone'), btn = e.target.closest?.('.groan'), mark = e.target.closest?.('.gauge button');
    if (stone) rate(stone, 0);
    else if (mark) rate(mark, Number(mark.dataset.level)); // the gauge can be tapped too
    // A screen reader presses without a finger or a key. Everybody else was heard already.
    else if (btn && performance.now() - groaned > 400 && e.detail === 0) rate(btn, 1);
  });
  // A link to /dad#animals opens that drawer
  const openDrawer = () => { const d = $(location.hash.slice(1)); if (d?.matches('.drawer')) { d.open = true; d.scrollIntoView(); } };
  addEventListener('hashchange', openDrawer);

  // ── Videos and notes for the lunch box ──────────────────────
  const videos = [...document.querySelectorAll('.reel video')];
  for (const v of videos) {
    const id = Number(v.closest('[data-joke]').dataset.joke), info = () => ({ joke: id, item: v.currentSrc.split('/').pop().split('?')[0], at: Math.round(v.currentTime * 10) / 10 });
    v.onplay = () => { stopSound(); videos.forEach(o => { if (o !== v) o.pause(); }); tell('video_play', info()); };
    v.onended = () => tell('video_end', info());
  }
  $('print').onclick = () => {
    const jokes = order.filter(id => notes.get(id).hasAttribute('data-kid')).map(textOf).filter(t => t.punch && t.story.length <= 120 && t.punch.length <= 70);
    const picked = jokes.map(t => [Math.random(), t]).sort((a, b) => a[0] - b[0]).slice(0, 6);
    $('sheet').replaceChildren(...picked.map(([, t], i) => {
      const slip = document.querySelector('.sample .slip').cloneNode(true), ask = slip.querySelector('.ask'), answer = slip.querySelector('.answer');
      // His shirt needs its own pattern on each note: the one on the page is hidden while printing
      slip.querySelector('svg').innerHTML = slip.querySelector('svg').innerHTML.replaceAll('flannel-note', 'flannel-' + i);
      ask.textContent = t.story;
      answer.textContent = t.punch;
      ask.classList.toggle('small', t.story.length > 75);
      answer.classList.toggle('small', t.punch.length > 38);
      return slip;
    }));
    document.body.classList.add('notes-only');
    tell('lunch_notes');
    print();
  };
  addEventListener('afterprint', () => document.body.classList.remove('notes-only'));

  const first = Number(stage.dataset.first);
  load(notes.has(first) ? first : order[0], $('tag').textContent);
  showLevel();
  openDrawer();
})();
