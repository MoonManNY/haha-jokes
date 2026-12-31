// The invitation to the members' club. It takes one turn in the pile of jokes, right after a laugh, and
// never covers a joke. Only half of the visitors get it, so that we can see whether it helps (members.js on
// the server). It comes after the look's own script and works with every look.
(() => {
  const ASKED = 'haha_club_asked', AFTER = 5; // rated jokes
  const $ = id => document.getElementById(id);
  const tell = item => document.dispatchEvent(new CustomEvent('haha-note', { detail: ['invite', { item, place: 'play' }] }));
  const preview = new URLSearchParams(location.search).has('invite'); // /?invite shows it straight away, uncounted
  let plan = null, rated = 0, due = preview, open = null;

  // The server says with every update of the numbers how many jokes were rated, and which half this is
  window.inviteStats = (count, invite) => {
    rated = Math.max(rated, count);
    plan = invite || null;
    if (localStorage.getItem(ASKED) === 'shown' && !due && !open) offer();
  };

  // Once somebody saw the invitation, a button at the top is all that's left of it
  function offer() {
    if (loggedIn || preview || waitingLogin()) return;
    $('loginBtn').textContent = 'Join the club';
    $('loginBtn').classList.add('join');
    $('loginBtn').setAttribute('onclick', "openLogin(loggedIn ? '' : 'club')");
  }

  function consider(joke, rating) {
    if (rating !== 'skip') rated++;
    if (rated < AFTER || !['funny', 'really'].includes(rating) || !plan || loggedIn || localStorage.getItem(ASKED)) return;
    // Not in the 18+ section, and not while somebody only listens or watches
    if (adultMode || joke.is_nsfw || currentAudio || currentVideo || activeView !== 'Play' || document.querySelector('.modal-overlay.open')) return;
    if (sessionStorage.getItem('haha_invited')) return; // the icon was offered in this visit: next time
    sessionStorage.setItem('haha_invited', '1');
    localStorage.setItem(ASKED, plan === 'show' ? 'shown' : 'counted');
    due = plan === 'show';
    if (!NO_COUNT) POST('/api/club/moment', { joke: joke.id }, 3).catch(() => {});
  }

  const rateJoke = window.rate;
  window.rate = function (rating) {
    const joke = currentJoke;
    const out = rateJoke.apply(this, arguments);
    if (joke && !currentJoke) consider(joke, rating); // a look may not have taken it yet
    return out;
  };

  const loadJoke = window.loadNextJoke;
  window.loadNextJoke = function () {
    if (due) { due = false; return show(); }
    close();
    return loadJoke.apply(this, arguments);
  };
  const drawJoke = window.renderCard;
  window.renderCard = function () { close(); return drawJoke.apply(this, arguments); };

  function close() {
    open?.forEach(el => el.remove());
    open = null;
  }

  function show() {
    showPlayMsg('');
    $('playMsg').style.display = 'none';
    const card = document.createElement('div');
    card.className = 'invite';
    card.setAttribute('role', 'region');
    card.setAttribute('aria-labelledby', 'inviteHead');
    const jokes = Math.max(rated, AFTER);
    const words = ['Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'][jokes - 5] || jokes;
    card.innerHTML = `<div class="invite-curtain" aria-hidden="true"></div>
      <form class="invite-in" novalidate>
        <div class="invite-top">${clubSeal('invite')}<h2 id="inviteHead" tabindex="-1">${words} jokes in, and you haven't left.</h2></div>
        <p>That's all it takes to join the club. We'll remember your laughs and your streak on any device, and let you into the members' room. No password. No meetings.</p>
        <label class="invite-email">Your email
          <textarea class="modal-input" id="inviteEmail" rows="1" data-email inputmode="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="send" placeholder="your@email.com" autocomplete="email"></textarea></label>
        <label class="invite-weekly"><input type="checkbox" id="inviteWeekly"/>Also email me the 5 funniest jokes every week</label>
        <button class="invite-go" id="inviteSend">Let me in</button>
        <div class="invite-msg" id="inviteMsg" role="status"></div>
        <small>Free. The jokes stay free if you don't join, too. <a href="/privacy">Privacy, but fun</a></small>
      </form>
      <div class="invite-in invite-sent" hidden>
        <svg viewBox="0 0 220 150" aria-hidden="true"><path d="M40 78 110 34l70 44v54a8 8 0 0 1-8 8H48a8 8 0 0 1-8-8z" fill="#5d0a24"/><text x="60" y="66" font-size="34" text-anchor="middle">😄</text><text x="160" y="66" font-size="34" text-anchor="middle">😆</text><text x="110" y="80" font-size="60" text-anchor="middle">😂</text><path d="M40 78l70 42 70-42v54a8 8 0 0 1-8 8H48a8 8 0 0 1-8-8z" fill="#a3123a"/><path d="M43 137 98 102q12-8 24 0l55 35" fill="none" stroke="#ffcf6b" stroke-width="3"/></svg>
        <h2 tabindex="-1">Your life is about to change. Check your email.</h2>
        <p>We sent a link to <strong id="inviteTo"></strong>. <span id="inviteHow"></span> Not there? Try your spam folder. It has no sense of humor.</p>
        <button type="button" class="invite-link" id="inviteAgain">Send it again or use another email</button>
      </div>`;
    const bar = document.createElement('div');
    bar.className = 'invite-bar';
    bar.innerHTML = '<button type="button">Not now, next joke →</button>';
    $('stage').append(card);
    $('rateBar').before(bar);
    open = [card, bar];
    watchEmail($('inviteEmail'), 'inviteSend');

    let sent = false;
    const next = () => {
      if (!open) return;
      if (!sent) { answer('later'); showToast("No hard feelings. Here's a joke."); }
      close();
      offer();
      loadNextJoke();
    };
    bar.firstChild.onclick = next;

    const [form, done] = card.querySelectorAll('.invite-in');
    const swap = on => {
      sent = on;
      form.hidden = on;
      done.hidden = !on;
      bar.firstChild.textContent = on ? 'Next joke while I wait →' : 'Not now, next joke →';
      (on ? done.querySelector('h2') : $('inviteEmail')).focus();
      card.scrollTop = 0;
    };
    form.onsubmit = async e => {
      e.preventDefault();
      const email = $('inviteEmail').value.trim(), msg = $('inviteMsg');
      if (!/^\S+@\S+\.\S+$/.test(email)) { msg.textContent = 'That email looks funny, and not in a good way.'; $('inviteEmail').focus(); return; }
      msg.textContent = 'Waking up the doorman…';
      $('inviteSend').disabled = true;
      const r = await POST('/api/login', { email, weekly: $('inviteWeekly').checked, icon: iphoneIcon }).catch(() => ({ error: 'Connection error. Please try again.' }));
      if (!open) return;
      $('inviteSend').disabled = false;
      msg.textContent = r.ok ? '' : r.error || 'Something went wrong. Please try again.';
      if (!r.ok) return;
      localStorage.setItem('haha_login_asked', Date.now()); // lets the link log this browser in without another tap
      $('inviteTo').textContent = email;
      keepWaiting(r, email);
      $('inviteHow').textContent = r.wait ? `Press it, tap this animal: ${r.animal}, then come back here.` : "Press it on this device and you're in.";
      answer('email');
      swap(true);
    };
    $('inviteAgain').onclick = () => swap(false);
    swipe(card, next);
    tell('shown');
  }

  function answer(how) {
    tell(how);
    if (!NO_COUNT && !preview) POST('/api/club/answer', { answer: how }, 3).catch(() => {});
  }

  // Away with a swipe, like a joke
  function swipe(card, next) {
    let x = null, y = 0;
    card.addEventListener('touchstart', e => {
      x = e.target.closest('textarea,input,button,a') ? null : e.touches[0].clientX;
      y = e.touches[0].clientY;
    }, { passive: true });
    card.addEventListener('touchend', e => {
      const t = e.changedTouches[0];
      if (x !== null && Math.abs(t.clientX - x) > 75 && Math.abs(t.clientX - x) > 2 * Math.abs(t.clientY - y)) next();
      x = null;
    });
  }
  document.addEventListener('keydown', e => {
    if (!open || activeView !== 'Play' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('textarea,input,button,a')) return;
    if (document.querySelector('.modal-overlay.open') || !['Escape', 'ArrowRight', 's', 'S'].includes(e.key)) return;
    e.preventDefault();
    open[1].firstChild.click();
  });
})();
