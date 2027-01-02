// Dad's side of /dad (the page is made by dad.js on the server). The best jokes are in the page, in the
// tool chest, and the stage takes its jokes from there. The rest come in right after (addMore). What you heard stays in this browser only; a groan is
// saved as an ordinary rating, Funny or Really Funny, with the level it reached on the gauge.
(() => {
  const $ = id => document.getElementById(id);
  const stage = $('stage'), dad = $('dad'), said = stage.querySelector('.said');
  const sounds = JSON.parse($('sounds').textContent);
  const notes = new Map([...document.querySelectorAll('.note')].map(el => [Number(el.dataset.joke), el]));
  let complete = !document.body.dataset.more; // until then, a joke that isn't here may still come
  const exists = id => notes.has(id) || (!complete && id > 0);
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, drop: k => { try { localStorage.removeItem(k); } catch (e) {} } };
  const tell = (kind, more) => document.dispatchEvent(new CustomEvent('haha-note', { detail: [kind, { place: 'dad', ...more }] }));
  const site = document.body.dataset; // this page also is the front page of LaughDad.com (brands.js)
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; };

  // The daily email brought them: its links say whose it was, because a mail app's own browser doesn't know
  const mailed = new URLSearchParams(location.search).get('daily') || undefined;
  let sid = store.get('haha_sid');
  if (!sid) store.set('haha_sid', sid = crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Session-ID': sid }, body: JSON.stringify(body) })
    .then(r => { if (!r.ok) throw 0; });
  // The same, but with the answer: { error } says what went wrong
  const ask = (url, body) => fetch(url, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', 'X-Session-ID': sid }, body: body && JSON.stringify(body) })
    .then(r => r.json()).catch(() => ({ error: 'There\'s no signal in the garage. Please try again.' }));

  let toastOff, busyUntil = 0;
  // Waits for the one that is there: a new level and a new day can come with the same joke
  const toastNext = (text, ms) => setTimeout(() => toast(text, ms), Math.max(0, busyUntil - Date.now()));
  function toast(text, ms = 4000) { busyUntil = Date.now() + ms; $('toast').textContent = text; clearTimeout(toastOff); toastOff = setTimeout(() => { $('toast').textContent = ''; }, ms); }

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
  const levelOf = n => LEVELS.filter(l => n >= l[0]).length - 1; // not findLast: phones from before 2022 don't have it
  const heard = new Set([...dadHeard.all()].filter(exists));
  function showLevel(before) {
    const n = heard.size, at = levelOf(n), next = LEVELS[at + 1];
    $('heard').textContent = n;
    $('tape').style.setProperty('--t', next ? (n - LEVELS[at][0]) / (next[0] - LEVELS[at][0]) : 1);
    const p = $('level');
    p.replaceChildren('Dad level: ', make('b', '', LEVELS[at][1]), '. ' + LEVELS[at][2], make('br'), next ? `${next[0] - n} more until the next level.` : 'There is nothing left to teach you.');
    if (before !== undefined && before < LEVELS[at][0]) { toast(`New dad level: ${LEVELS[at][1]}`); tell('dad_level', { item: LEVELS[at][1] }); }
  }
  // What was heard on the other dad pages in the meantime. Back in a browser brings this page back as it was.
  const catchUp = () => { const n = heard.size; for (const id of dadHeard.all()) if (exists(id)) heard.add(id); if (heard.size !== n) showLevel(); };
  addEventListener('pageshow', e => { if (e.persisted) catchUp(); });
  function hear(id, place) {
    const n = heard.size;
    heard.add(id);
    dadHeard.keep([id]);
    if (member && heard.size !== n) post('/api/dad/heard', { jokes: [id] }).catch(() => {}); // the next visit sends it again
    tell('punchline', { joke: id, item: place });
    if (heard.size !== n) showLevel(n);
    newDay();
  }

  // ── Days in a row ───────────────────────────────────────────
  function showDays(d) {
    $('row').textContent = d.row ? `${d.row} ${d.row === 1 ? 'day' : 'days'} in a row` : 'A dad joke a day';
    [...$('week').children].forEach((li, i) => { li.className = d.week[i] ? 'on' : ''; li.textContent = d.week[i] ? '✓' : i === 6 ? 'today' : ''; });
    $('rowMore').textContent = (d.top ? `You're in the top ${d.top}% of everybody who puts up with Dad. ` : '') +
      (!d.row ? 'Hear one today, and Dad starts counting.' : d.today ? 'Come back tomorrow. He\'ll act surprised.' : 'Hear one today to keep it going.');
  }
  async function newDay() {
    const d = await dadHeard.today(mailed);
    if (!d) return;
    showDays(d);
    tell('dad_day', { item: String(d.row) });
    if (d.row < 2) return;
    toastNext(`Day ${d.row} in a row. ` + (d.top ? `You're in the top ${d.top}%. Dad is telling the neighbors.` : pick([
      'Dad marked it on the garage door.', 'Most people move out before that.', 'Dad says it runs in the family.', 'Your dentist wishes you were this good.'])), 6000);
  }
  // Now and then, for somebody who rates a lot. Never twice for the same number.
  const PRAISE = { 10: 'Dad put you on the jury.', 25: 'Dad has asked for a different judge.', 50: 'Dad is printing you a certificate. The printer is jammed.', 75: 'You have heard things nobody can unhear.',
    100: 'Dad wants to adopt you. Ask your parents first.', 150: 'Dad named a wrench after you.', 200: 'Dad saved you a folding chair. The good one.' };
  function praise(r) {
    if (!r || !(PRAISE[r.count] || r.count > 200 && r.count % 100 === 0) || Number(store.get('haha_dad_praise')) >= r.count) return;
    store.set('haha_dad_praise', r.count);
    toastNext(`${r.count} dad jokes rated. ` + (r.top ? `That puts you in the top ${r.top}% of all judges. ` : '') + (PRAISE[r.count] || 'Dad would like to see some identification.'), 9000);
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
    const line = story.trim().replace(/([.!?:]["”']?)\s+/g, '$1\0').split('\0').pop().replace(/^["“']+/, '');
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
    noTip();
    $('answer').textContent = answerTo(joke.story);
    const sound = sounds[id], mom = sound && MOMS.has(id);
    dad.dataset.who = 'dad';
    $('listen').hidden = !sound;
    stage.classList.toggle('by-mail', !!mailed && !!sound && id === Number(stage.dataset.first)); // they came to hear this one
    $('listen').textContent = mom ? 'Let Mom tell it' : stage.classList.contains('by-mail') ? 'Hear Dad tell it' : 'Say it out loud';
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
  let order;
  const sortNotes = () => { order = [...notes.keys()].sort((a, b) => notes.get(a).dataset.rank - notes.get(b).dataset.rank); }; // the best first, from all drawers
  sortNotes();
  function nextJoke() {
    catchUp();
    let left = order.filter(id => !heard.has(id) && id !== joke.id);
    const again = !left.length;
    if (again) left = order.filter(id => id !== joke.id);
    // All the ones he can say out loud come first. New recordings join by themselves.
    const spoken = left.filter(id => sounds[id]);
    if (spoken.length) left = spoken;
    load(dadHeard.mix(left, aboutOf), again && 'You have heard them all. Again!');
  }
  const aboutOf = id => notes.get(id).dataset.about;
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
      suggest();
    } else el.closest('.acts').replaceChildren(make('p', '', 'Dad: ' + words));
    tell('rate', { joke: id, item: rating, how: 'button', groan: level || undefined });
    ask(`/api/jokes/${id}/rate`, { rating, groan: level || undefined, place: 'dad' })
      .then(r => r.ok ? praise(r.rater) : toast('There\'s no signal in the garage. That one wasn\'t saved.'));
  }

  // ── Something they haven't tried ────────────────────────────
  // The server picks it (dad-learn.js). Once a visit, after the third rating, and never between a joke and its punchline.
  let tip = null, rated = 0;
  const DO = {
    car: () => { location.href = document.querySelector('.needs a').href; }, game: () => { location.href = document.querySelectorAll('.needs a')[1].href; },
    nonstop: () => document.querySelector('.needs .to-nonstop').click(), lunch: () => $('lunchTitle').scrollIntoView(), video: () => $('videosTitle').scrollIntoView(),
    submit: () => $('yoursTitle').scrollIntoView(), daily: () => openDaily(), send: () => send(joke.id),
    listen: () => { const left = order.filter(id => sounds[id] && !heard.has(id)); load(left.length ? dadHeard.mix(left, aboutOf) : order.find(id => sounds[id])); play(); }
  };
  function noTip() { $('tip').hidden = true; stage.classList.remove('tipping'); }
  function suggest() {
    if (++rated < 3 || !tip) return;
    const { id, text, button } = tip;
    tip = null;
    try { if (sessionStorage.getItem('haha_dad_tip')) return; sessionStorage.setItem('haha_dad_tip', '1'); } catch (e) {}
    if (id === 'none') return tell('tip_hold'); // one of the few who get no suggestions, to compare with
    if (!DO[id] || (id === 'video' && !$('videosTitle'))) return;
    $('tip').querySelector('p').textContent = text;
    $('tip').querySelector('.go').textContent = button;
    $('tip').querySelector('.go').onclick = () => { if (performance.now() - groaned < 400) return; tell('tip_go', { item: id }); noTip(); DO[id](); };
    $('tip').querySelector('.no').onclick = () => { if (performance.now() - groaned < 400) return; tell('tip_no', { item: id }); noTip(); mood('flat', 'Fine. I\'ll ask again when you\'re older.'); $('again').focus({ preventScroll: true }); };
    $('tip').hidden = false;
    stage.classList.add('tipping');
    stage.querySelector('.done-row').scrollIntoView({ block: 'nearest' });
    tell('tip_show', { item: id });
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
  async function play(byItself) { // byItself: nobody pressed the button on this page, so the browser may say no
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
      if (mine.img && s.pics[1] && t >= all[all.length - 1].at && !mine.swapped) { mine.swapped = true; mine.img.src = `/pics/${s.pics[1]}.webp`; }
      mine.frame = requestAnimationFrame(step);
    };
    voice.src = s.url;
    dadMouth(dad, s.url, voice);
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
      if (byItself === true) return load(id, $('tag').textContent);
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

  // ── The pop-up: sending a joke, logging in, and the club card ──
  const box = $('box'), part = name => box.querySelector(`[data-part="${name}"]`);
  const TITLES = { pick: 'Send it to your dad', mail: 'Email it to your dad', login: 'Join the Dad Joke Club', sent: 'Check your email', card: 'You\'re in the club', daily: 'A dad joke every morning', noprint: 'No printer in sight?' };
  let sending = null, member = null, wantsDaily = false, told = false, notesOnYou = [];
  function open(name, title) {
    box.querySelectorAll('[data-part]').forEach(el => { el.hidden = el.dataset.part !== name; });
    box.querySelectorAll('.say').forEach(el => { el.textContent = ''; });
    $('boxTitle').textContent = title || TITLES[name];
    if (!box.open) box.showModal();
    box.scrollTop = 0;
    $('boxTitle').focus();
  }
  box.querySelector('.shut').onclick = () => box.close();
  let pressedOutside = false; // a click counts as outside only if it also began there
  box.addEventListener('pointerdown', e => { pressedOutside = e.target === box; });
  box.addEventListener('click', e => { if (e.target === box && pressedOutside) box.close(); });
  // Sends a form once, and says under it what went wrong
  async function submit(form, url, body) {
    const btn = form.querySelector('button:not([type=button])'), say = form.querySelector('.say');
    btn.disabled = true;
    say.textContent = 'One moment...';
    const r = await ask(url, body);
    btn.disabled = false;
    say.textContent = r.ok ? '' : r.error || 'That didn\'t work. Please try again.';
    return r.ok ? r : null;
  }
  // Email boxes grow, so that a long address can be read in full
  const fit = el => { el.style.height = 'auto'; if (el.scrollHeight) el.style.height = el.scrollHeight + 4 + 'px'; };
  for (const el of [$('mailTo'), $('loginEmail')]) {
    el.addEventListener('input', () => { if (/\s/.test(el.value)) el.value = el.value.replace(/\s+/g, ''); fit(el); });
    el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); el.form.requestSubmit(); } });
  }
  const looksRight = email => /^[^@]+@[^@]+\.[^@]+$/.test(email);

  function askLogin(toSend, daily) {
    wantsDaily = !!daily;
    // An icon on an iPhone is a browser of its own, and the main page knows how to log that one in
    if (navigator.standalone === true && site.dad !== '/') { location.href = '/?join=1'; return; }
    if (!toSend) store.drop('haha_dad_send');
    part('login').querySelector('.big').textContent = daily ? 'Email me every morning' : 'Email me a link';
    $('loginWhy').textContent = daily
      ? 'One joke, every morning at 7 (New York time). Dad asks the question, and you press a button to hear the punchline. He counts the days you keep it up. Stop any time.'
      : toSend
      ? 'To send emails you log in once, which keeps the spammers out of the garage. Your joke will be waiting here.'
      : 'Members get a card with their name on it, and Dad remembers every joke you\'ve heard, on any device. That\'s the whole club. There is no handshake. He\'s working on one.';
    open('login', daily ? TITLES.daily : toSend && 'First, tell Dad who you are');
  }
  part('login').onsubmit = async e => {
    e.preventDefault();
    const email = $('loginEmail').value.trim();
    if (!looksRight(email)) { part('login').querySelector('.say').textContent = 'That email address doesn\'t look right.'; return; }
    if (!await submit(part('login'), '/api/login', { email, dad: true, daily: wantsDaily })) return;
    if (wantsDaily) store.set('haha_dad_daily', '1'); else store.drop('haha_dad_daily');
    store.set('haha_login_asked', Date.now()); // lets the link log this browser in without another tap
    $('sentTo').textContent = email;
    $('sentWhat').textContent = wantsDaily ? 'Click it, and the first joke comes tomorrow morning.' : 'Click it on this device and you\'re in.';
    open('sent');
    tell('dad_club', { item: 'asked' });
  };

  function showMember() {
    $('club').textContent = member ? member.name : 'Join the club';
    $('club').classList.toggle('in', !!member);
    $('club').setAttribute('aria-label', member ? `Logged in as ${member.name}. Show my club card` : 'Join the Dad Joke Club, or log in');
    $('keepBtn').textContent = member ? 'Your club card' : 'Join the Dad Joke Club';
    $('keep').querySelector('span').textContent = member ? `keeps count, ${member.name}.` : 'and Dad remembers which ones you\'ve heard, on any device.';
  }
  // Who is logged in. What this browser and the account have heard is put together, in both places.
  async function checkMember() {
    const r = await ask('/api/dad/me?day=' + dadHeard.localDay());
    if (r.error) return;
    member = r.member;
    dadHeard.likes(r.taste);
    if (!told) { told = true; tip = r.tip; }
    notesOnYou = r.about || [];
    if (!mailed) showDays(r.days);
    store.drop('haha_dad_mail');
    if (member?.daily) store.set('haha_dad_mail', '1'); // the next page knows it before the server answers
    showDaily(!!member?.daily);
    if (member) {
      const theirs = new Set(member.heard), missing = [...heard].filter(id => !theirs.has(id));
      if (missing.length) post('/api/dad/heard', { jokes: missing }).catch(() => {});
      member.heard.filter(exists).forEach(id => heard.add(id));
      dadHeard.keep(heard);
      showLevel();
    }
    showMember();
  }
  async function openCard(title) {
    await checkMember(); // the newest numbers
    if (!member) return askLogin();
    $('cardName').textContent = member.name;
    $('cardLevel').textContent = LEVELS[levelOf(heard.size)][1];
    $('cardSince').textContent = 'Member since ' + new Date(member.since).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    $('cardHeard').textContent = heard.size;
    $('cardGroans').textContent = member.groans;
    $('cardPeak').textContent = member.peak;
    $('nameForm').hidden = member.hasNickname;
    $('rename').hidden = !member.hasNickname;
    $('nickname').value = member.hasNickname ? member.name : '';
    $('aboutYou').replaceChildren(...notesOnYou.map(text => make('li', '', text)));
    open('card', title);
  }
  // ── The daily joke by email ─────────────────────────────────
  // Once it is on, nothing offers it any more: a small check at the top, and the rest is on the club card
  function showDaily(on) {
    $('mailMe').textContent = on ? 'Daily joke on' : 'Email me one a day';
    $('mailMe').classList.toggle('on', on);
    $('forMornings').hidden = on;
    $('dailyBtn').textContent = on ? '✓ Daily joke by email is on' : 'Get a daily joke by email';
    if (on && tip?.id === 'daily') tip = null;
  }
  function openDaily() {
    if (!member) return askLogin(false, true);
    $('dailyText').textContent = member.daily
      ? 'It\'s on. Dad writes to you every morning at 7 (New York time), and keeps the punchline until you come and hear it.'
      : 'One joke, every morning at 7 (New York time). Dad asks the question, and you press a button to hear the punchline. He counts the days you keep it up.';
    $('dailyOn').hidden = member.daily;
    $('dailyOff').hidden = !member.daily;
    open('daily', member.daily && 'The daily joke is on');
  }
  async function setDaily(on) {
    const say = part('daily').querySelector('.say');
    say.textContent = 'One moment...';
    const r = await ask('/api/dad/daily', { on });
    if (!r.ok) { say.textContent = r.error || 'That didn\'t work. Please try again.'; return; }
    member.daily = on;
    if (on) store.set('haha_dad_mail', '1'); else store.drop('haha_dad_mail');
    showDaily(on);
    tell('dad_daily', { item: on ? 'on' : 'off' });
    if (!on) { box.close(); return toast('Stopped. Dad says he understands. He doesn\'t.'); }
    openDaily();
  }
  $('mailMe').onclick = $('forMornings').onclick = $('dailyBtn').onclick = openDaily;
  $('dailyOn').onclick = () => setDaily(true);
  $('dailyOff').onclick = () => setDaily(false);

  $('club').onclick = $('keepBtn').onclick = () => member ? openCard() : askLogin();
  $('rename').onclick = () => { $('nameForm').hidden = false; $('rename').hidden = true; $('nickname').focus(); };
  $('nameForm').onsubmit = async e => {
    e.preventDefault();
    if (await submit($('nameForm'), '/api/nickname', { nickname: $('nickname').value })) openCard('Nice to meet you');
  };
  $('logout').onclick = () => {
    ['haha_streak', 'haha_streak_date', 'haha_dad', 'haha_dad_day', 'haha_dad_praise', 'haha_dad_daily', 'haha_dad_mail', 'haha_dad_send', 'haha_login_asked', 'haha_waiting', 'haha_sid'].forEach(store.drop);
    document.cookie = 'haha_sid=; path=/; max-age=0';
    store.set('haha_club_asked', 'member'); // no invitation for somebody who already was in
    location.replace(site.dad);
  };
  // Logged in or out in another tab, for example by the link in the email
  addEventListener('storage', e => {
    if (e.key !== 'haha_sid' || !e.newValue || e.newValue === sid) return;
    sid = e.newValue;
    const waited = box.open && !part('sent').hidden;
    if (waited) box.close();
    checkMember().then(() => { if (waited && member) toast(member.daily ? 'You\'re in, and your daily joke is on.' : 'You\'re in. Dad is pretending he wasn\'t waiting.'); });
  });

  // ── Sending and explaining ──────────────────────────────────
  function send(id) {
    sending = id;
    $('byApp').hidden = !navigator.share;
    open('pick');
  }
  const linkTo = id => ({ url: `${location.origin}${site.dad}?joke=${id}`, text: textOf(id).story.trim() });
  const sent = item => { box.close(); tell('share', { joke: sending, item }); };
  const noLuck = e => { if (e.name !== 'AbortError') { box.close(); toast('That didn\'t work. Call him instead, he\'d like that.'); } };
  $('byApp').onclick = () => navigator.share(linkTo(sending)).then(() => sent('app'), noLuck);
  $('byLink').onclick = () => {
    const { url, text } = linkTo(sending);
    Promise.resolve().then(() => navigator.clipboard.writeText(`${text}\n${url}`)).then(() => { sent('copy'); toast('Copied. Paste it in a message to your dad.'); }, noLuck);
  };
  $('byEmail').onclick = openMail;
  async function openMail() {
    await checkMember();
    if (!member) { store.set('haha_dad_send', sending); return askLogin(true); } // the login link opens in a new tab
    $('mailTo').value = '';
    $('mailName').value = member.hasNickname ? member.name : '';
    $('friends').hidden = true;
    open('mail');
    fit($('mailTo'));
    const list = await ask('/api/me/friends');
    if (!Array.isArray(list) || !list.length) return;
    $('friends').replaceChildren(make('span', '', 'Or somebody you\'ve emailed:'), ...list.slice(0, 5).map(email => {
      const b = make('button', '', email);
      b.type = 'button';
      b.onclick = () => { $('mailTo').value = email; fit($('mailTo')); };
      return b;
    }));
    $('friends').hidden = false;
  }
  part('mail').onsubmit = async e => {
    e.preventDefault();
    const id = sending;
    if (!await submit(part('mail'), `/api/jokes/${id}/email`, { email: $('mailTo').value, name: $('mailName').value.trim(), dad: true })) return;
    sent('email');
    toast('Sent. Now wait for the groan.');
    checkMember();
  };
  // Back from an email with a dad joke. The answer counts at the first touch, key or mouse movement: mail
  // scanners open every link too, and must not laugh.
  async function answerFriend(token, rating) {
    const url = '/api/joke-emails/' + encodeURIComponent(token), { sender } = await ask(url);
    if (!sender) return;
    toast(rating === 'funny' ? `${sender} will hear that you laughed. Here's another one.` : 'Fair enough. Dad has a better one.', 9000);
    const signs = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown'];
    const save = e => {
      if (!e.isTrusted) return;
      signs.forEach(s => removeEventListener(s, save, true));
      post(url + '/answer', { rating }).catch(() => {});
    };
    signs.forEach(s => addEventListener(s, save, { capture: true, passive: true }));
  }
  $('send').onclick = $('forSomebody').onclick = () => send(joke.id);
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
  function addVoice(id, el) {
    if (!sounds[id]) return;
    const b = make('button', 'hear', MOMS.has(id) ? 'Let Mom tell it' : 'Say it out loud');
    b.onclick = () => { load(id); stage.scrollIntoView(); play(); };
    el.querySelector('.story').after(b);
  }
  for (const [id, el] of notes) addVoice(id, el);
  // The jokes that were not in the page yet. Without them everything still works, with fewer jokes.
  function addMore(more) {
    for (const [id, sound] of Object.entries(more.sounds)) if (!sounds[id]) { sounds[id] = sound; if (sound.woman) MOMS.add(Number(id)); }
    for (const [drawer, html] of Object.entries(more.drawers)) {
      const list = $(drawer)?.querySelector('.notes'), t = document.createElement('template');
      if (!list) continue;
      t.innerHTML = html;
      for (const el of [...t.content.querySelectorAll('.note')]) {
        const id = Number(el.dataset.joke);
        if (notes.has(id)) { el.remove(); continue; }
        notes.set(id, el);
        addVoice(id, el);
      }
      list.append(t.content);
    }
    complete = true;
    sortNotes();
    for (const id of heard) if (!notes.has(id)) heard.delete(id);
    showLevel();
  }
  const rest = complete ? Promise.resolve() : fetch(site.more, { priority: 'low' }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(addMore).catch(() => {});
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

  // ── A joke from a visitor ───────────────────────────────────
  const KNOWN = ['That\'s mine. I told it at your cousin\'s wedding.', 'I know that one. I was telling it before you were born.', 'Heard it. Told it. Got asked to leave.', 'That\'s one of my best. You did it almost as well.'];
  const FRESH = ['Hmm. I don\'t know that one. I\'ll say I made it up.', 'New to me. Don\'t tell your mother I said that.', 'Well, I\'ll be. I\'m writing that on my hand.'];
  $('yours').onsubmit = async e => {
    e.preventDefault();
    const btn = $('yours').querySelector('button'), out = $('verdict');
    btn.disabled = true;
    out.replaceChildren(make('p', '', 'Dad is thinking...'));
    const r = await ask('/api/dad/joke', { story: $('yourStory').value, punchline: $('yourPunch').value });
    btn.disabled = false;
    if (r.ok || r.known) { $('yours').reset(); tell('dad_joke', { item: r.ok ? 'new' : 'known' }); }
    if (r.ok) return out.replaceChildren(make('p', 'quote', pick(FRESH)), make('p', '', 'Thank you! We read every joke before it goes on the site.')), out.scrollIntoView({ block: 'nearest' });
    if (!r.known) return out.replaceChildren(make('p', '', r.error || 'That didn\'t work. Please try again.'));
    out.replaceChildren(make('p', 'quote', pick(KNOWN)), make('p', '', 'We already have this one. Got another?'));
    await rest;
    if (!notes.has(r.joke)) return;
    const b = make('button', 'plain', 'Let Dad tell his version');
    b.onclick = () => { load(r.joke, 'The way Dad tells it'); stage.scrollIntoView(); };
    out.append(b);
  };

  // ── Videos and notes for the lunch box ──────────────────────
  const videos = [...document.querySelectorAll('.reel video')];
  for (const v of videos) {
    const id = Number(v.closest('[data-joke]').dataset.joke), info = () => ({ joke: id, item: v.currentSrc.split('/').pop().split('?')[0], at: Math.round(v.currentTime * 10) / 10 });
    v.onplay = () => { stopSound(); videos.forEach(o => { if (o !== v) o.pause(); }); tell('video_play', info()); };
    v.onended = () => tell('video_end', info());
  }
  // Their pictures are big, and most visitors don't scroll this far, so they load when the videos come near
  const reel = document.querySelector('.reel');
  const showPosters = () => videos.forEach(v => { v.poster = v.dataset.poster; });
  if (reel && window.IntersectionObserver) new IntersectionObserver((seen, me) => { if (seen.some(s => s.isIntersecting)) { me.disconnect(); showPosters(); } }, { rootMargin: '900px' }).observe(reel);
  else showPosters();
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
    // Browsers inside apps, such as Instagram's, have no printer and say nothing about it
    if (/FBAN|FBAV|Instagram|Snapchat|TikTok|musical_ly|BytedanceWebview|Line\/|Twitter|GSA\/|; wv\)/i.test(navigator.userAgent) || !window.print) return open('noprint');
    let printing = false;
    addEventListener('beforeprint', () => { printing = true; }, { once: true });
    print();
    setTimeout(() => { if (!printing && !document.hidden && !box.open) open('noprint'); }, 2500);
  };
  // Not on afterprint: an iPhone can send that while it still draws the sheet, and would then print the whole website
  for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => document.body.classList.remove('notes-only'));
  $('printLink').onclick = () => {
    Promise.resolve().then(() => navigator.clipboard.writeText(`${location.origin}${site.dad}#lunchTitle`)).then(() => { box.close(); toast('Copied. Paste it in your browser.'); },
      () => { $('printLink').textContent = `${location.host}${site.dad}`; });
  };

  // What brought somebody here: an answer to a joke by email, or the link in the login email
  const from = new URLSearchParams(location.search), playNow = from.has('play'), sentHere = ['joke', 'daily', 'from'].some(k => from.has(k));
  if (mailed) history.replaceState(null, '', site.dad); // a link somebody copies from here is not theirs
  if (from.has('from') && ['funny', 'not'].includes(from.get('felt'))) {
    answerFriend(from.get('from'), from.get('felt'));
    history.replaceState(null, '', site.dad); // reloading must not answer again
  }
  let justIn = false;
  try { justIn = !!sessionStorage.getItem('haha_just_logged_in'); sessionStorage.removeItem('haha_just_logged_in'); } catch (e) {}
  const toSend = justIn && Number(store.get('haha_dad_send'));
  if (justIn) store.drop('haha_dad_send');

  if (store.get('haha_dad_mail') || (justIn && store.get('haha_dad_daily'))) showDaily(true);

  const begin = () => {
    const first = notes.has(toSend) ? toSend : Number(stage.dataset.first);
    // Who knows today's joke already, and is back from another page, gets one they haven't heard
    if (!sentHere && !notes.has(toSend) && heard.has(first)) { joke = { id: first }; nextJoke(); } else load(notes.has(first) ? first : order[0], $('tag').textContent);
    showLevel();
    openDrawer();
    if (notes.has(toSend)) { sending = toSend; openMail(); } else if (justIn && store.get('haha_dad_daily')) { store.drop('haha_dad_daily'); tell('dad_daily', { item: 'on' }); checkMember().then(openDaily); } else if (justIn) openCard('Welcome to the club'); else checkMember();
    if (playNow && mailed && sounds[first]) play(true);
  };
  if (toSend && !notes.has(toSend)) rest.then(begin); else begin();
})();
