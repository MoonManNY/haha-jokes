// What only the look "With a straight face" does (dad-looks/straight.js). It reads the page and presses its buttons;
// dad.js knows nothing about it. Each joke gets the next of the three dads, the letters are as big as they can be,
// a tap on the photo shows the punchline, and after a rating the next joke comes by itself.
(() => {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const $ = id => document.getElementById(id), DADS = ['a', 'b', 'c'], WALLS = { a: '#e9bf58', b: '#cc4a34', c: '#83b8d3' };
  const dad = $('dad'), said = stage.querySelector('.said'), bubble = stage.querySelector('.bubble'), top = document.querySelector('.top');
  const upright = matchMedia('(max-aspect-ratio:12/10)'), NEXT_AFTER = 1500;
  let turn = -1, joke, phase, leaving = 0;

  // The next dad's photos are there before he is, so that nobody sees a wall without a dad
  const ready = d => { for (const img of stage.querySelectorAll('.photos .' + d)) { img.loading = 'eager'; img.decode?.().catch(() => {}); } };
  function nextDad() {
    const d = DADS[++turn % 3];
    stage.dataset.photo = d;
    top.style.setProperty('--on-top', getComputedStyle(stage).color);
    document.querySelector('meta[name=theme-color]').content = WALLS[d];
    const after = () => ready(DADS[(turn + 1) % 3]);
    if (document.readyState === 'complete') after(); else addEventListener('load', after, { once: true });
  }

  // As big as the screen allows. A very long joke stays readable, and the page grows instead.
  function fit() {
    stage.style.removeProperty('--big');
    let size = parseFloat(getComputedStyle(said.querySelector('.punch:not(.wait):not([hidden])') || said.querySelector('.story')).fontSize);
    const tooBig = () => [...said.children].some(p => p.scrollWidth > p.clientWidth + 1) || (upright.matches
      ? bubble.offsetTop + bubble.offsetHeight > innerHeight - dad.offsetHeight * .92
      : stage.scrollHeight > Math.max(innerHeight, 320) + 1);
    const least = upright.matches ? 24 : 22;
    while (size > least && tooBig()) stage.style.setProperty('--big', (size = Math.max(least, size * .94)) + 'px');
  }

  function look() {
    const now = stage.dataset.phase, told = now !== 'setup' || dad.dataset.mood === 'talk';
    if (stage.dataset.joke !== joke) { joke = stage.dataset.joke; nextDad(); }
    stage.classList.toggle('told', told);
    fit();
    if (now === phase) return;
    phase = now;
    clearTimeout(leaving);
    if (now === 'done' && !stage.classList.contains('tipping')) leaving = setTimeout(() => { if (!$('box').open && phase === 'done') $('again').click(); }, NEXT_AFTER);
  }
  // Whoever presses something else first is not hurried on
  stage.addEventListener('pointerdown', () => clearTimeout(leaving));
  stage.addEventListener('keydown', () => clearTimeout(leaving));
  dad.addEventListener('click', () => { if (stage.dataset.phase === 'setup' && dad.dataset.mood !== 'talk') $('reply').click(); });

  const seen = new MutationObserver(look);
  seen.observe(stage, { attributes: true, attributeFilter: ['data-phase', 'data-joke'] });
  seen.observe(dad, { attributes: true, attributeFilter: ['data-mood'] });
  seen.observe(said, { childList: true });
  seen.observe($('whyBox'), { attributes: true, attributeFilter: ['hidden'] });
  addEventListener('resize', fit);
  document.fonts?.ready.then(fit);
  look();
})();
