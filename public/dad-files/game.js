// The browser's side of /dad/game, First to laugh loses (the page is made by dad-rooms.js on the server). Two people
// pass one phone back and forth. Whoever holds it reads a joke out loud; if the other one laughs, the reader scores.
(() => {
  const $ = id => document.getElementById(id);
  const room = $('room'), TO_WIN = 5;
  const { jokes, heard: known } = JSON.parse($('jokes').textContent);
  const byId = new Map(jokes.map(j => [j.id, j]));
  const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const tell = (kind, more) => document.dispatchEvent(new CustomEvent('haha-note', { detail: [kind, { place: 'game', ...more }] }));
  const pick = list => list[Math.floor(Math.random() * list.length)];

  // ── Which joke ──────────────────────────────────────────────
  const numbers = s => (s || '').split(',').map(Number).filter(Boolean);
  let heard = new Set([...known, ...numbers(store.get('haha_dad'))].filter(id => byId.has(id)));
  function choose() {
    let left = jokes.filter(j => !heard.has(j.id) && j !== joke);
    if (!left.length) { heard = new Set(); left = jokes.filter(j => j !== joke); }
    return pick(left.slice(0, 30));
  }
  function hear(id) {
    heard.add(id);
    store.set('haha_dad', [...new Set([...numbers(store.get('haha_dad')), id])].join());
    tell('punchline', { joke: id });
  }

  // ── The game ────────────────────────────────────────────────
  const LAUGHED = ['That was a laugh. We all heard it.', 'One point for the joke. None for the face.', 'Dad would be proud.', 'It starts with a smile. Then it\'s too late.'];
  const STONE = ['Nothing. Not even a twitch.', 'Cold. Very cold.', 'Somebody check for a pulse.', 'That face has sat through meetings.'];
  const SELF = ['Laughing at your own joke. A real dad move.', 'The joke was for them, not for you.', 'You had one job.'];
  const PRIZE = ['{w} picks the radio station. {l} does the dishes.', '{w} gets the good chair. {l} gets up to find the remote.', '{w} may touch the thermostat. {l} may not even look at it.'];
  let names = ['Dad', 'The kid'], points = [0, 0], turn = 0, first = 0, joke = null;

  function phase(name, focus) {
    room.dataset.phase = name;
    scrollTo(0, 0);
    $(focus)?.focus({ preventScroll: true });
  }
  function showScore() {
    document.querySelectorAll('.score').forEach(box => box.replaceChildren(...names.map((name, i) => {
      const d = document.createElement('div'), s = document.createElement('span'), b = document.createElement('b');
      s.textContent = name; b.textContent = points[i];
      if (i === turn && room.dataset.phase !== 'end') d.className = 'now';
      d.append(s, b);
      return d;
    })));
  }
  function pass(remark) {
    $('remark').textContent = remark;
    $('passTo').textContent = `${names[turn]} reads next`;
    phase('pass', 'passTo');
    showScore();
  }
  function deal() {
    joke = choose();
    $('story').textContent = joke.story;
    $('punch').hidden = true;
    $('punch').textContent = '';
    $('tag').textContent = 'Read this out loud';
    $('show').hidden = $('other').hidden = false;
    $('verdict').hidden = true;
    room.dataset.joke = joke.id;
    phase('joke', 'story');
    showScore();
    tell('joke', { joke: joke.id });
  }
  function begin() {
    points = [0, 0];
    turn = first;
    wake();
    tell('game_start');
    pass('Look each other in the eye. No smiling from now on.');
  }
  $('start').onclick = () => {
    names = [0, 1].map(i => $('name' + i).value.trim() || ['Dad', 'The kid'][i]);
    if (names[0].toLowerCase() === names[1].toLowerCase()) names = names.map((n, i) => `${n} ${i + 1}`);
    begin();
  };
  $('again').onclick = () => { first = 1 - first; begin(); };
  $('ready').onclick = deal;
  $('other').onclick = () => { tell('skip', { joke: joke.id }); heard.add(joke.id); deal(); };
  $('show').onclick = () => {
    $('punch').textContent = joke.punch;
    $('punch').hidden = false;
    $('tag').textContent = 'Wait. Then say it.';
    $('show').hidden = $('other').hidden = true;
    $('verdict').hidden = false;
    $('q').textContent = `Say it, look at ${names[1 - turn]}, and wait. Well?`;
    $('q').focus({ preventScroll: true });
    shown = performance.now();
    hear(joke.id);
  };
  let shown = 0;
  function judge(result) {
    if (performance.now() - shown < 400) return; // the second half of a double tap
    tell('game_turn', { joke: joke.id, item: result });
    if (result === 'laughed') points[turn]++;
    if (result === 'self') points[1 - turn]++;
    const winner = points.findIndex(p => p >= TO_WIN);
    if (winner >= 0) return win(winner);
    turn = 1 - turn;
    pass(pick({ laughed: LAUGHED, stone: STONE, self: SELF }[result]));
  }
  $('laughed').onclick = () => judge('laughed');
  $('stone').onclick = () => judge('stone');
  $('self').onclick = () => judge('self');
  function win(i) {
    $('won').textContent = `${names[i]} wins`;
    $('prize').textContent = pick(PRIZE).replace('{w}', names[i]).replace('{l}', names[1 - i]);
    phase('end', 'won');
    showScore();
    lock?.release().catch(() => {});
    lock = null;
    tell('game_end', { item: points.join('-') });
  }

  let toastOff;
  function toast(text) { $('toast').textContent = text; clearTimeout(toastOff); toastOff = setTimeout(() => { $('toast').textContent = ''; }, 4000); }
  $('send').onclick = async () => {
    const url = location.origin + document.body.dataset.here, text = 'I bet you can\'t hear five dad jokes without laughing. Bring your straight face.';
    try {
      if (navigator.share) { await navigator.share({ text, url }); tell('share', { item: 'app' }); }
      else { await navigator.clipboard.writeText(`${text}\n${url}`); tell('share', { item: 'copy' }); toast('Copied. Paste it to somebody who never laughs.'); }
    } catch (e) { if (e.name !== 'AbortError') toast('That didn\'t work. Dare them in person.'); }
  };

  // The screen stays on while they stare at each other
  let lock;
  const wake = () => navigator.wakeLock?.request('screen').then(l => { lock = l; }).catch(() => {});
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ['pass', 'joke'].includes(room.dataset.phase)) wake(); });

  if (!jokes.length) $('start').disabled = true;
})();
