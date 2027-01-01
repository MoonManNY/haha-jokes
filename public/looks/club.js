// The "Comedy club" look. The punchline hides behind a curtain, and the ratings appear once it is
// open. Loading jokes, saving ratings, sharing and logging in stay the ones every look uses.
(() => {
  const $ = id => document.getElementById(id);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The gold stitching. Not random.
  const stitches = '.... .- .... .-'.split('').map(c => `<i class="${{ '.': '', '-': 'd', ' ': 'g' }[c]}"></i>`).join('');

  for (const side of 'lr') {
    const wing = document.createElement('div');
    wing.className = 'wing ' + side;
    document.body.prepend(wing);
  }
  const plaque = document.createElement('div');
  plaque.className = 'plaque';
  plaque.innerHTML = '<b>House rules</b>No heckling the chickens. Ripe tomatoes only. The management has heard the one about the management.';
  $('sideFavs').append(plaque);
  const looks = $('lookLink');
  looks.className = 'lookbtn';
  looks.textContent = '🎨';
  looks.setAttribute('aria-label', 'Pick another look');
  $('loginBtn').before(looks);

  const bar = document.createElement('div');
  bar.className = 'open-bar';
  bar.hidden = true;
  bar.innerHTML = '<button class="open-it">Open the curtain</button><button class="open-skip">Skip</button>';
  $('rateBar').before(bar);
  bar.firstChild.onclick = () => reveal();
  bar.lastChild.onclick = () => skip();

  const booth = () => document.querySelector('.card:last-of-type .booth');
  let openedAt = 0;

  window.buildCard = (joke, isDaily = false) => {
    const el = document.createElement('div');
    el.className = 'card' + (isDaily ? ' jotd' : '');
    el.innerHTML = `<div class="act">
      ${isDaily ? '<div class="daily">Joke of the day</div>' : ''}
      <h1 class="card-title">${esc(joke.title || joke.category)}</h1>
      ${listenButton(joke)}
      <div class="card-story">${storyHtml(joke.story)}</div>
      ${!joke.punchline ? '' : `<div class="booth"><div class="punchline" aria-live="polite">${esc(joke.punchline)}</div>
        <div class="half l"></div><div class="half r"></div><div class="pelmet" aria-hidden="true">${stitches}</div></div>`}
      <div class="card-foot">
        ${likeButton(joke)}
        <button class="share-btn" onclick="shareJoke(${joke.id},${joke.is_nsfw ? 1 : 0},event)">Share</button>
        ${dgiButton(joke)}
        <button class="report-btn" onclick="openReport(${joke.id},event)">Report</button>
      </div></div>`;
    if (joke.punchline) el.querySelector('.booth').onclick = reveal;
    return el;
  };

  const drawJoke = window.renderCard;
  window.renderCard = (joke, isDaily) => {
    drawJoke(joke, isDaily);
    // A list has no punchline, so there is no curtain to open
    openedAt = Date.now();
    bar.hidden = !joke.punchline;
    if (joke.punchline) $('rateBar').style.display = 'none';
  };
  const message = window.showPlayMsg;
  window.showPlayMsg = html => { bar.hidden = true; message(html); };
  window.cuePunchline = () => {};

  function reveal() {
    const b = booth();
    if (!b || !currentJoke || b.classList.contains('open')) return;
    b.classList.add('open');
    openedAt = Date.now();
    bar.hidden = true;
    $('rateBar').style.display = 'flex';
    b.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  }

  // For somebody listening, the curtain opens by itself when the voice gets to the punchline
  const showVoice = window.showListening;
  window.showListening = () => {
    showVoice();
    const here = booth()?.closest('.card').querySelector('.listen-btn')?.dataset.url;
    if (here && listening?.url === here && voice.currentTime >= listening.punch) reveal();
  };

  // The rating buttons appear where the curtain button was: a double tap must not rate the joke
  const save = window.rate;
  window.rate = r => { if ((!booth() || booth().classList.contains('open')) && Date.now() - openedAt > 500) save(r); };

  // Space skips in today's look. Here it opens the curtain, and does nothing once it is open.
  document.addEventListener('keydown', e => {
    if (![' ', 'Enter'].includes(e.key) || e.target.closest('input,textarea,select,button,a,summary') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (activeView !== 'Play' || !currentJoke || document.querySelector('.modal-overlay.open,.club')) return;
    e.preventDefault();
    e.stopPropagation();
    reveal();
  }, true);
})();
