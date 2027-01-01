// DGI: Don't Get It. A small button on the joke on the play page that says why the joke is funny.
// The server marks the jokes it can explain with `why`, and sends the explanation itself only when somebody
// asks. The presses are counted like any other (dgi, dgiGot and dgiLost in counter.js): many a "Still lost"
// means that the joke or its explanation is weak.
const DGI_SHRUG = `<svg viewBox="0 0 64 60" aria-hidden="true"><path d="M20 58c0-9 5-13 12-13s12 4 12 13z" fill="#7b61ff"/><path d="M22 52L9 50 7 37M42 52l13-2 2-13" stroke="#7b61ff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M2 34l9 1M62 34l-9 1" stroke="#ffd54a" stroke-width="5.5" stroke-linecap="round"/><circle cx="32" cy="32" r="15" fill="#ffd54a"/><circle cx="27" cy="31" r="2.2" fill="#3a2400"/><circle cx="37" cy="31" r="2.2" fill="#3a2400"/><path d="M23 26l6-2M35 23l6 2.5" stroke="#3a2400" stroke-width="2" stroke-linecap="round"/><path d="M27 40c3-2.5 7-2 10 0" stroke="#3a2400" stroke-width="2.2" stroke-linecap="round" fill="none"/><path d="M45 9c0-7 11-7 11 0 0 5-5.5 4-5.5 9" stroke="#fff" stroke-width="3.4" stroke-linecap="round" fill="none"/><circle cx="50.5" cy="24" r="2.2" fill="#fff"/></svg>`;
const DGI_SNICKER = `<svg viewBox="0 0 64 60" aria-hidden="true"><circle cx="32" cy="30" r="24" fill="#ffd54a"/><path d="M18 26c2-5 8-5 10 0M36 26c2-5 8-5 10 0" stroke="#3a2400" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M20 36c4 9 20 9 24 0" stroke="#3a2400" stroke-width="3" stroke-linecap="round" fill="#3a2400"/><path d="M29 57c-5-2-5-9-1-13l12-6c4-2 6 2 3 5l8-3c4-1 6 3 2 6l-8 8c-5 5-11 5-16 3z" fill="#ffb347" stroke="#7a4b00" stroke-width="2" stroke-linejoin="round"/></svg>`;
const dgiButton = j => j.why ? `<button class="dgi-btn" data-id="${j.id}" onclick="dgi(this)" aria-label="DGI: don't get it? See why it's funny" aria-expanded="false">${DGI_SHRUG}DGI</button>` : '';
const dgiCard = el => el.closest('.card,.joke');

// Whoever hasn't got to the punchline yet can't get the joke, and must not have it spoiled
function dgiTooEarly(card) {
  if (card.querySelector('.booth:not(.open)')) return 'Open the curtain first. The funny part is behind it.';
  if (!card.querySelector('.covered')) return '';
  return card.matches('.listen-only') ? "Press Listen first. Nobody gets a joke they haven't heard."
    : card.matches('.has-video') ? "Watch it to the end first. Nobody gets half a joke."
    : "You haven't seen the punchline yet. That could be why.";
}

function dgiClose(card) {
  card.querySelector('.dgi-note')?.remove();
  card.querySelector('.dgi-btn')?.setAttribute('aria-expanded', 'false');
}

function dgiShow(card, html, say) {
  dgiClose(card);
  const note = document.createElement('div');
  note.className = 'dgi-note' + (say ? ' say' : '');
  note.setAttribute('role', 'status');
  note.innerHTML = html;
  const foot = card.querySelector('.card-foot,.under');
  card.matches('.has-video') ? foot.append(note) : foot.before(note);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  (card.matches('.has-video') ? note : foot).scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
  if (say) setTimeout(() => note.remove(), 6000);
}

async function dgi(btn) {
  const card = dgiCard(btn);
  if (btn.getAttribute('aria-expanded') === 'true') return dgiClose(card);
  const early = dgiTooEarly(card);
  if (early) return dgiShow(card, early, true);
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    const { why } = await GET(`/api/jokes/${btn.dataset.id}/why`);
    if (!why) throw 0;
    let first = true;
    try { first = !localStorage.getItem('haha_dgi'); localStorage.setItem('haha_dgi', '1'); } catch (e) {}
    dgiShow(card, `${first ? `<div class="dgi-hi">${DGI_SNICKER}<div><b>DGI = Don't Get It</b><small>Pffft, hehe. We won't tell anybody.</small></div></div>` : "<b>Why it's funny</b>"}
      <div>${esc(why)}</div>
      <div class="dgi-do"><button onclick="dgiGot(this)">Ohhh, now I get it</button><button onclick="dgiLost(this)">Still lost</button></div>`);
    btn.setAttribute('aria-expanded', 'true');
  } catch (e) {
    showToast("Now we don't get it either. Try again.");
  } finally { btn.disabled = false; }
}
const dgiGot = el => dgiShow(dgiCard(el), 'Welcome to the club. You may laugh now.', true);
const dgiLost = el => dgiShow(dgiCard(el), "Then it's the joke's fault, not yours.", true);
