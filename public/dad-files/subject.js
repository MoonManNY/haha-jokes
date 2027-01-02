// The browser's side of a page with dad jokes about one subject (the page is made by dad-subjects.js). Everything can
// be read without it. It adds Dad's voice, the groans, and the button to send a joke.
(() => {
  const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el; };
  const site = document.body.dataset, toastBox = document.getElementById('toast');
  const tell = (kind, more) => document.dispatchEvent(new CustomEvent('haha-note', { detail: [kind, { place: 'subject', ...more }] }));
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const post = (url, body) => {
    let sid = '';
    try { sid = localStorage.getItem('haha_sid') || ''; } catch (e) {}
    return fetch(url, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Session-ID': sid }, body: JSON.stringify(body) });
  };
  let hideToast;
  function toast(text) { toastBox.textContent = text; clearTimeout(hideToast); hideToast = setTimeout(() => { toastBox.textContent = ''; }, 3500); }
  const idOf = el => Number(el.closest('.note').dataset.joke);

  // ── Out loud ────────────────────────────────────────────────
  const voice = new Audio();
  let playing = null; // the button of the joke he is telling
  const wordsOf = new Map([...document.querySelectorAll('.hear')].map(b => [b, b.textContent]));
  function quiet() {
    voice.pause();
    if (playing) { playing.classList.remove('on'); playing.textContent = wordsOf.get(playing); }
    playing = null;
  }
  for (const b of wordsOf.keys()) b.onclick = () => {
    const again = playing === b, id = idOf(b);
    quiet();
    if (again) return;
    playing = b;
    b.classList.add('on');
    b.textContent = 'Stop';
    voice.src = b.closest('.note').dataset.sound;
    voice.play().then(() => {
      post(`/api/jokes/${id}/listen`, {}).catch(() => {});
      tell('audio_play', { joke: id });
    }).catch(e => { if (playing === b && e.name !== 'AbortError') { quiet(); toast('Dad lost his voice. Please try again.'); } });
  };
  voice.onended = () => {
    const b = playing;
    quiet();
    if (!b) return;
    post(`/api/jokes/${idOf(b)}/listen`, { finished: true }).catch(() => {});
    tell('audio_end', { joke: idOf(b) });
    b.closest('.note').querySelector('.reveal').open = true;
  };

  // ── The punchline, and what they think of it ────────────────
  const SAID = { not: ['Fine. I\'ll tell it again later.', 'You\'ll laugh in the car.', 'It\'s the way I tell it.'],
    funny: ['There it is.', 'I heard that groan.', 'Your mother liked that one too.'], really: ['I\'m writing that one down.', 'That\'s my kid.', 'I should be on the radio.'] };
  async function send(id, story) {
    const link = { url: `${location.origin}${site.dad}?joke=${id}`, text: story.trim() };
    try {
      if (navigator.share) { await navigator.share(link); return tell('share', { joke: id, item: 'app' }); }
    } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(link.url); toast('The link is copied. Paste it where they\'ll see it.'); tell('share', { joke: id, item: 'link' }); } catch (e) { toast('Your browser won\'t let Dad copy the link.'); }
  }
  // "toggle" doesn't bubble, but it can be caught on the way down
  document.addEventListener('toggle', e => {
    if (!e.target.matches?.('.reveal') || !e.target.open) return;
    const el = e.target.closest('.note'), id = Number(el.dataset.joke);
    if (el.querySelector('.acts')) return;
    tell('punchline', { joke: id, item: site.slug });
    window.dadHeard?.add(id);
    const acts = make('div', 'acts');
    for (const [rating, groan, words] of [['not', undefined, 'Not funny'], ['funny', 1, 'Groan'], ['really', 4, 'Big groan']]) {
      const b = make('button', groan ? 'groan' : '', words);
      b.onclick = () => {
        const said = make('p', '', 'Dad: ' + pick(SAID[rating]));
        said.tabIndex = -1;
        acts.replaceChildren(said);
        said.focus({ preventScroll: true }); // the button they pressed is gone
        tell('rate', { joke: id, item: rating, how: 'button', groan, place: 'dad' });
        post(`/api/jokes/${id}/rate`, { rating, groan, place: 'dad' }).then(r => { if (!r.ok) throw 0; }).catch(() => toast('There\'s no signal in the garage. That one wasn\'t saved.'));
      };
      acts.append(b);
    }
    const s = make('button', 'send', 'Send it');
    s.onclick = () => send(id, el.querySelector('.story').textContent);
    acts.append(s);
    el.append(acts);
    if (document.activeElement === document.body || e.target.contains(document.activeElement)) acts.children[1].focus({ preventScroll: true });
  }, true);
})();
