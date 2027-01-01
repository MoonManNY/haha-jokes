// The "Jokes text you" look. It replaces the functions in index.html that draw a joke and the
// categories. Loading jokes, saving ratings, sharing and logging in stay the ones every look uses.
(() => {
  const $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = ms => new Promise(done => setTimeout(done, calm ? 0 : ms));

  // Category: name, face, color, and what they text back to not funny, funny and really funny
  const WHO = {
    'Dad Jokes': ['Dad', '👨', '#ffb58a', 'Your mother laughed.', 'I got a million of these.', 'That one is going on my mug.'],
    'Knock-Knock': ['Front door', '🚪', '#c9b6ff', 'Fine. I will use the bell.', 'I have been out here all day for this.', 'Let me in and I will do more.'],
    'At Work': ['Your boss', '👔', '#a7d3ff', 'Let us discuss this Monday.', 'Good. Now get back to work.', 'That is your bonus this year.'],
    Bar: ['Bartender', '🍺', '#ffe08a', 'You are cut off.', 'That is what the duck said.', 'Next one is on the house.'],
    Animals: ['The dog', '🐶', '#b8e6b0', 'Bad human.', 'Good human.', 'I rolled over. For real.'],
    Medical: ['Your doctor', '🩺', '#ffc2d4', 'That will be $200.', 'Two of these a day, with food.', 'Careful. That is how stitches happen.'],
    Classic: ['Grandpa', '👴', '#d9d2c4', 'It was funnier in 1962.', 'They do not make them like that now.', 'I almost lost my teeth.'],
    'Light Bulbs': ['Electrician', '💡', '#fff19a', 'Dim crowd.', 'You lit up.', 'Shocking, I know.'],
    Christmas: ['Santa', '🎅', '#ffb3a6', 'That is going on the list.', 'Ho.', 'Ho ho ho.'],
    Children: ['The kids', '🧒', '#ffd0ec', 'You are old.', 'Again! Again!', 'We are telling the whole bus.'],
    Religion: ['The pastor', '⛪', '#d8e3ff', 'I will pray for you.', 'Amen to that.', 'Save it for the sermon.'],
    Puns: ['The punster', '🎭', '#ffe0b0', 'I will see myself out.', 'You asked for it.', 'My work here is pun.'],
    'One Liners': ['Fast Eddie', '🎤', '#d2f0f5', 'Next.', 'Told you I was quick.', 'And I have a bus to catch.'],
    'News / Politics': ['Your senator', '🏛️', '#cfd8e6', 'I do not recall that joke.', 'Can I count on your vote?', 'I approve this message.'],
    Lawyers: ['Your lawyer', '⚖️', '#e3d5c3', 'Objection.', 'Let the record show a laugh.', 'I have to bill you for that.'],
    Computers: ['IT support', '🖥️', '#c8ecd9', 'Have you tried laughing off and on again?', 'Ticket closed.', 'It works on my machine.'],
    Programming: ['The developer', '💻', '#c8ecd9', 'Works as designed.', 'Zero errors, one laugh.', 'Shipping it.'],
    Sports: ['Coach', '🏈', '#cfe9b5', 'Walk it off.', 'Now that is teamwork.', 'We practiced that one.'],
    Gross: ['The plumber', '🪠', '#d6e6a8', 'You should see my other jokes.', 'I have smelled worse.', 'Wash your hands after that one.'],
    College: ['Roommate', '🎓', '#d9c8f0', 'I was asleep.', 'Can I copy that?', 'You can have the last slice.'],
    Marriage: ['Your spouse', '💍', '#ffd9d9', 'We need to talk.', 'I told you that one first.', 'This is why I married you.'],
    'Yo Mama': ['Yo Mama', '👩‍🦱', '#ffc9b0', 'Say that to my face.', 'Call me more often.', 'I raised you right.'],
    'Chuck Norris': ['Chuck Norris', '🤠', '#e0c49a', 'Try again.', 'Correct.', 'You may live.']
  };
  // After a contact's own line, these take turns so nobody repeats themselves
  const BACK = {
    not: ['Tough crowd.', 'Give the next one a chance.', 'Noted.', 'That one is older than me.', 'Okay, okay.'],
    funny: ['Got you.', 'I will be here all week.', 'More where that came from.', 'I saw that smile.', 'Thought so.'],
    really: ['I am framing this text.', 'Tell everyone.', 'Best day of my life.', 'You are too kind.', 'I knew it!']
  };
  const SAID = { not: 'Not funny 😑', funny: 'Funny 😄', really: 'Really funny 🤣' };
  const who = cat => {
    const w = WHO[cat] || [cat, CAT_EMOJI[cat] || CAT_EMOJI.default, '#dfe4ee'];
    return { name: w[0], face: w[1], color: w[2], back: { not: w[3], funny: w[4], really: w[5] } };
  };
  const used = {};
  function replyFrom(cat, r) {
    const own = who(cat).back[r], key = cat + r;
    if (own && !used[key]) { used[key] = true; return own; }
    used[r] = used[r] === undefined ? Math.floor(Math.random() * BACK[r].length) : used[r] + 1;
    return BACK[r][used[r] % BACK[r].length];
  }

  // ── The screen ──────────────────────────────────────────────
  const talk = document.createElement('div');
  talk.className = 'talk';
  talk.innerHTML = '<div class="thread" aria-live="polite"></div>';
  $('stage').append(talk);
  const thread = talk.firstChild;
  const sayBar = document.createElement('div');
  sayBar.className = 'say-bar';
  sayBar.hidden = true;
  sayBar.innerHTML = '<button class="say"></button><button class="say-skip">Skip</button>';
  $('rateBar').before(sayBar);
  const say = sayBar.firstChild;
  sayBar.lastChild.onclick = () => skip();
  const looks = $('lookLink');
  looks.className = 'lookbtn';
  looks.textContent = '🎨';
  looks.setAttribute('aria-label', 'Pick another look');
  $('loginBtn').before(looks);

  let box = null, steps = [], at = 0, run = 0, typing = null, fresh = true;

  const down = () => talk.scrollTo({ top: talk.scrollHeight, behavior: calm ? 'auto' : 'smooth' });
  function add(text, kind = '') {
    const m = document.createElement('div');
    m.className = 'msg ' + kind;
    m.innerHTML = esc(text);
    (box || thread).append(m);
    return m;
  }
  function dots() {
    typing?.remove();
    typing = add('•••', 'dots');
    typing.setAttribute('aria-hidden', 'true');
  }
  function noDots() { typing?.remove(); typing = null; }
  const buttons = which => {
    sayBar.hidden = which !== 'say';
    $('rateBar').style.display = which === 'rate' ? 'flex' : 'none';
  };

  // ── One joke ────────────────────────────────────────────────
  // A list of messages, then what you say, then messages, and so on. The last one is the punchline.
  function script(joke) {
    const story = joke.story.trim();
    if (!joke.punchline) return [story.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean)]; // a list: all of it at once
    const lines = story.split(/\n+/).map(s => s.trim()).filter(Boolean);
    if (lines.length === 4 && /^knock/i.test(lines[0]) && /who/i.test(lines[1]) && /\bwho\W*$/i.test(lines[3])) {
      return [[lines[0]], lines[1], [lines[2]], lines[3].replace(/[.?!]*$/, '?'), [joke.punchline]];
    }
    const riddle = /\?["”]?$/.test(story) && story.length < 140;
    return [story.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean), riddle ? 'I give up' : 'And then?', [joke.punchline]];
  }

  window.renderCard = async (joke, isDaily = false) => {
    const me = ++run;
    stopListening();
    noDots();
    if (fresh) thread.replaceChildren();
    fresh = false;
    thread.querySelectorAll('.sys').forEach(s => s.remove());
    while (thread.children.length > 25) thread.firstChild.remove();
    currentJoke = joke;
    steps = script(joke);
    at = 0;
    const w = who(joke.category);
    box = document.createElement('div');
    box.className = 'joke';
    const small = isDaily ? 'Joke of the day' : w.name === joke.category ? '' : esc(joke.category);
    box.innerHTML = `<div class="from"><span class="face" style="--c:${w.color}" aria-hidden="true">${w.face}</span>${esc(w.name)} <small>${small}</small></div>${listenButton(joke)}`;
    thread.append(box);
    refreshStats();
    await texts(me);
    // A long joke starts at its first line, a short one sits above the buttons
    if (me === run) talk.scrollTo({ top: box.offsetTop - talk.offsetTop, behavior: calm || thread.children.length < 2 ? 'auto' : 'smooth' });
  };

  async function texts(me) {
    const joke = currentJoke, last = at === steps.length - 1;
    if (at) {
      buttons('');
      dots(); down();
      await wait(650);
      if (me !== run) return;
      noDots();
    }
    steps[at].forEach(t => add(t, last && at ? 'punch' : ''));
    if (last) {
      const under = document.createElement('div');
      under.className = 'under';
      under.innerHTML = `${likeButton(joke)}<button>Share</button>${dgiButton(joke)}<button>Report</button>`;
      under.children[1].onclick = e => shareJoke(joke.id, joke.is_nsfw ? 1 : 0, e);
      under.lastChild.onclick = e => openReport(joke.id, e);
      box.append(under);
    }
    buttons(last ? 'rate' : 'say');
    if (at) down();
    label();
  }

  // While part of the joke is below the edge the button scrolls to it, so nobody skips over the story
  const more = () => talk.scrollHeight - talk.scrollTop - talk.clientHeight > 40;
  function label() { if (!sayBar.hidden) say.textContent = more() ? 'Keep reading ↓' : steps[at + 1]; }
  talk.addEventListener('scroll', label, { passive: true });
  window.addEventListener('resize', label);
  function next() {
    if (!currentJoke || sayBar.hidden) return;
    if (more()) return talk.scrollBy({ top: talk.clientHeight - 90, behavior: calm ? 'auto' : 'smooth' });
    add(steps[at + 1], 'me');
    at += 2;
    texts(run);
  }
  say.onclick = next;

  // Somebody listening doesn't have to tap along: the rest of the messages arrive with the spoken punchline.
  // Until then the punchline isn't on the screen, so there is nothing to blur.
  const showVoice = window.showListening;
  window.showListening = () => {
    showVoice();
    const here = box?.querySelector('.listen-btn')?.dataset.url;
    if (!here || listening?.url !== here || voice.currentTime < listening.punch || !currentJoke || sayBar.hidden) return;
    while (at < steps.length - 1) {
      add(steps[at + 1], 'me');
      at += 2;
      if (at < steps.length - 1) steps[at].forEach(t => add(t));
    }
    texts(run);
  };

  window.rate = async r => {
    // The number keys work only once the punchline is out
    if (!currentJoke || at !== steps.length - 1 || $('rateBar').style.display === 'none') return;
    const joke = currentJoke, me = run;
    currentJoke = null;
    stopListening();
    buttons('');
    SAVE(`/api/jokes/${joke.id}/rate`, { rating: r }).then(() => afterRating(r)).catch(() => {});
    checkStreak();
    add(SAID[r], 'me'); down();
    await wait(500);
    if (me !== run) return;
    add(replyFrom(joke.category, r)); down();
    await wait(1000);
    refreshStats();
    refreshLaughs();
    if (me === run) loadNextJoke();
  };

  window.skip = () => {
    if (!currentJoke) return;
    const id = currentJoke.id;
    currentJoke = null;
    stopListening();
    SAVE(`/api/jokes/${id}/rate`, { rating: 'skip' }).catch(() => {});
    loadNextJoke();
  };

  window.dismissCard = (_dir, cb) => { if (cb) cb(); };

  // The spinner becomes somebody typing. Other messages, such as "you've seen everything", get a line.
  window.showPlayMsg = html => {
    run++;
    currentJoke = null;
    buttons('');
    noDots();
    if (fresh) { thread.replaceChildren(); box = null; }
    thread.querySelectorAll('.sys').forEach(s => s.remove());
    if (!html) return;
    if (html.includes('spinner')) { dots(); if (!fresh) down(); return; }
    const s = document.createElement('div');
    s.className = 'sys';
    s.innerHTML = html;
    thread.append(s);
    down();
  };

  // Space and the right arrow skip in today's look. Here they carry the conversation on.
  document.addEventListener('keydown', e => {
    if (![' ', 'Enter', 'ArrowRight'].includes(e.key) || e.target.closest('input,textarea,select,button,a,summary') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (activeView !== 'Play' || !currentJoke || document.querySelector('.modal-overlay.open,.club')) return;
    e.preventDefault();
    e.stopPropagation();
    next();
  }, true);

  // ── Contacts ────────────────────────────────────────────────
  function contact(cat, w, small, on, click) {
    const btn = document.createElement('button');
    btn.className = 'who' + (on ? ' on' : '');
    btn.innerHTML = `<span class="face" style="--c:${w.color}" aria-hidden="true">${w.face}</span><span class="nm">${esc(w.name)}</span><small>${esc(small)}</small>`;
    if (w.name !== small) btn.setAttribute('aria-label', `${w.name}: ${small}`);
    if (on) btn.setAttribute('aria-current', 'true');
    btn.onclick = click;
    return btn;
  }
  const order = Object.keys(WHO);
  const place = c => c === 'Misc' ? 1000 : order.includes(c) ? order.indexOf(c) : 999;
  window.showCategories = () => {
    const list = () => {
      const all = [contact('', { name: 'Everyone', face: '😂', color: '#ffd447' }, 'All jokes', !likeOf && !currentCategory && !currentHumor && !currentAudio, () => setCategory(null, true)),
        // The people in the order above, then categories without a person. "Misc" says the least, so it is last.
        ...[...categories].sort((a, b) => place(a) - place(b))
          .map(c => contact(c, who(c), c, !likeOf && c === currentCategory, () => setCategory(c)))];
      const mood = !likeOf && currentHumor;
      if (humorTypes.length || currentHumor) {
        all.splice(1, 0, contact('', { name: mood ? mood.name : 'Your mood', face: mood ? mood.emoji : '🎲', color: '#ffc8e4' }, 'Pick a type of humor', !!mood, openHumor));
      }
      if (!adultMode) all.splice(2, 0, contact('', { name: 'The radio', face: '🎧', color: '#c9f0c0' }, 'With audio', !likeOf && currentAudio, toggleAudio));
      if (!adultMode) all.splice(6, 0, contact('', { name: 'After dark', face: '🌙', color: '#c3c8d8' }, 'NSFW, 18+', false, openAdult));
      return all;
    };
    $('catTop').replaceChildren(...list());
    $('sideCats').replaceChildren(...list());
    showHumor();
    $('catTop').querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  };
  window.fitCategories = () => {};

  // Another contact is another conversation
  for (const name of ['setCategory', 'setHumor', 'toggleAudio', 'showSection']) {
    const shared = window[name];
    window[name] = (...args) => { fresh = true; shared(...args); };
  }
  buttons('');
})();
