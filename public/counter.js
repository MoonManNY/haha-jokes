// Notes what somebody sees, plays, presses and stops doing on the site, and sends it to our own server
// (counter.js there). It never sends what is typed in a box, except search words. /privacy tells
// visitors about it and can switch it off. Nothing here may ever break the page.
(() => {
  try {
    if (localStorage.getItem('haha_no_count') || window.LOOK?.preview) return;
    const main = typeof window.renderCard === 'function'; // the site itself, or else a page such as /share/5
    const doc = document, now = () => Date.now(), safe = f => { try { return f(); } catch (e) {} };
    const code = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 16);

    let sid = localStorage.getItem('haha_sid');
    if (!sid) localStorage.setItem('haha_sid', sid = crypto.randomUUID ? crypto.randomUUID() : code());
    // A visit ends after half an hour without anything
    const pageId = code();
    let visit = safe(() => JSON.parse(sessionStorage.getItem('haha_visit')));
    const keepVisit = () => {
      if (!visit || now() - visit.at > 30 * 60000) visit = { id: code() };
      visit.at = now();
      safe(() => sessionStorage.setItem('haha_visit', JSON.stringify(visit)));
    };
    keepVisit();

    // ── Sending ───────────────────────────────────────────────
    let queue = [], n = 0, sending = false;
    function note(kind, { joke, place, item, ms, ...extra } = {}) {
      if (n > 5000) return; // something is going round in circles
      queue.push({ n: n++, t: now(), kind, joke: Number(joke) || undefined, place, item, ms: ms === undefined ? undefined : Math.round(ms), extra });
      if (queue.length > 600) queue.shift();
    }
    const post = pack => fetch('/api/seen', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...pack, events: pack.events.map(({ t, ...e }) => ({ ...e, ago: now() - t })) }) }).then(r => { if (r.status >= 500) throw 0; });
    // Not every browser still sends something while the page closes. So it is also kept here, and the
    // next page sends it again. The server drops what it already has.
    const LATER = 'haha_unsent', later = () => safe(() => JSON.parse(localStorage.getItem(LATER))) || [];
    const keepLater = list => safe(() => list.length ? localStorage.setItem(LATER, JSON.stringify(list.slice(-5))) : localStorage.removeItem(LATER));
    const left = later();
    keepLater([]);
    left.forEach(pack => post(pack).catch(() => keepLater([...later(), pack])));
    async function send(leaving) {
      if (!queue.length || (sending && !leaving)) return;
      const part = queue.slice(0, 100); // stays under the 64 KB a browser still sends while the page closes
      const pack = { sid, page: pageId, visit: visit.id, events: part };
      queue = queue.slice(part.length);
      if (leaving) keepLater([...later(), pack]);
      sending = true;
      try {
        await post(pack);
        if (leaving) keepLater(later().filter(p => p.page !== pageId || p.events[0].n !== part[0].n));
      } catch (e) { if (!leaving) queue = part.concat(queue); }
      sending = false;
    }
    setInterval(send, 10000);
    // Parts of the site with their own file tell what happened this way
    doc.addEventListener('haha-note', e => safe(() => note(...e.detail)));

    // ── Who is where ──────────────────────────────────────────
    let card = null, shown = 0, asked = 0; // the joke on the play page, how many there were, and when the next one was asked for
    const onPlay = () => main && activeView === 'Play';
    // LaughDad.com is counted as the page /dad that it is, with its own name beside it (brands.js)
    const laughdad = doc.body?.dataset.name === 'LaughDad.com', herePath = laughdad ? '/dad' + location.pathname.replace(/\/$/, '') : location.pathname;
    const place = () => main ? activeView.toLowerCase() + (activeView === 'Top' ? ' ' + topTab : '') : herePath.split('/')[1] || 'home';
    const plainPath = path => path.split('/').map(s => /^\d+$/.test(s) ? ':id' : s.length > 24 || /\d.*[a-z]|[a-z].*\d/i.test(s) ? ':x' : s).join('/').slice(0, 80);
    const pageJoke = Number((/^\/share\/(\d+)/.exec(location.pathname) || [])[1]) || undefined;
    function jokeOf(el) {
      const box = el?.closest?.('[data-joke]');
      if (box) return Number(box.dataset.joke);
      if (main && el?.closest?.('#shareModal')) return sharing?.id;
      if (main && el?.closest?.('#reportModal')) return reportingJokeId || undefined;
      if (main && el?.closest?.('#stage,#rateBar,.say-bar,.open-bar')) return card?.id;
      return pageJoke;
    }
    const filters = () => !main ? {} : {
      category: currentCategory || undefined, humor: currentHumor?.id, only: currentAudio ? 'audio' : currentVideo ? 'video' : undefined,
      like: likeOf?.id, adult: adultMode || undefined
    };

    // ── The page itself ───────────────────────────────────────
    const q = new URLSearchParams(location.search), nav = performance.getEntriesByType('navigation')[0];
    const ref = safe(() => new URL(doc.referrer));
    const ad = ['gclid', 'fbclid', 'ttclid', 'igshid'].find(k => q.has(k));
    note('page', {
      item: plainPath(herePath), site: laughdad ? 'laughdad.com' : undefined, joke: pageJoke || q.get('joke'), place: place(),
      from: ref ? (ref.host === location.host ? (laughdad ? 'laughdad.com' : 'haha.com') + plainPath(ref.pathname) : ref.host) : undefined,
      source: q.get('utm_source') || undefined, medium: q.get('utm_medium') || undefined, campaign: q.get('utm_campaign') || undefined,
      content: q.get('utm_content') || undefined, term: q.get('utm_term') || undefined, ad,
      share: q.get('s') || undefined, friend: q.has('from') || undefined, by_page: q.has('by') || undefined,
      look: window.LOOK?.look || doc.documentElement.dataset.dadLook, look_how: doc.documentElement.dataset.how, language: navigator.language, timezone: safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
      hour: new Date().getHours(), screen: `${screen.width}x${screen.height}`, window: `${innerWidth}x${innerHeight}`, density: devicePixelRatio,
      touch: navigator.maxTouchPoints > 0, app: matchMedia('(display-mode: standalone)').matches || undefined,
      net: navigator.connection?.effectiveType, how: nav?.type, dark: matchMedia('(prefers-color-scheme: dark)').matches,
      calm: matchMedia('(prefers-reduced-motion: reduce)').matches || undefined
    });
    // How fast it felt
    const speed = {};
    const watch = (type, f) => safe(() => new PerformanceObserver(l => l.getEntries().forEach(f)).observe({ type, buffered: true, ...(type === 'event' && { durationThreshold: 100 }) }));
    watch('largest-contentful-paint', e => { speed.biggest = Math.round(e.startTime); });
    watch('layout-shift', e => { if (!e.hadRecentInput) speed.jumps = Math.round(((speed.jumps || 0) + e.value) * 1000) / 1000; });
    watch('event', e => { if (e.interactionId) speed.slowest_tap = Math.max(speed.slowest_tap || 0, Math.round(e.duration)); });
    addEventListener('load', () => setTimeout(() => safe(() => {
      const t = performance.getEntriesByType('navigation')[0];
      Object.assign(speed, { server: Math.round(t.responseStart), ready: Math.round(t.domContentLoadedEventEnd), loaded: Math.round(t.loadEventEnd) });
    }), 0));

    // ── Pauses, and coming and going ──────────────────────────
    const IDLE = 30000;
    let touched = now(), idle = null, hidden = null, listeningTo = null;
    const playing = () => !!listeningTo?.on || [...doc.querySelectorAll('video')].some(v => !v.paused);
    const active = () => { // somebody did something
      touched = now();
      if (idle) { note('pause', { joke: onPlay() ? card?.id : undefined, place: idle.place, ms: now() - idle.at }); idle = null; }
      if (now() - visit.at > 30 * 60000) { keepVisit(); note('new_visit', { place: place() }); }
      else if (now() - visit.at > 5000) keepVisit();
    };
    for (const e of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll']) addEventListener(e, active, { capture: true, passive: true });

    let told = false;
    function leave() {
      if (hidden) return;
      hidden = now();
      looked.forEach((_, el) => endLook(el));
      if (!told) { told = true; note('speed', speed); }
      const box = doc.querySelector('.modal-overlay.open');
      note('leave', { joke: onPlay() ? card?.id : pageJoke, place: place(), ms: now() - began, last, popup: box?.id, playing: playing() || undefined,
        on_joke: card ? Math.round(card.ms) : undefined, punch_seen: card ? card.punch !== null : undefined, jokes: shown || undefined, scroll: deepest[place()] });
      send(true);
    }
    const began = now();
    let last; // the last thing they pressed
    doc.addEventListener('visibilitychange', () => {
      if (doc.hidden) return leave();
      if (hidden) { note('back', { place: place(), ms: now() - hidden }); touched = now(); hidden = null; idle = null; lookAgain(); }
    });
    addEventListener('pagehide', leave);
    addEventListener('pageshow', e => { if (e.persisted && hidden) { note('back', { place: place(), ms: now() - hidden }); hidden = null; } });
    addEventListener('offline', () => note('offline'));
    addEventListener('online', () => note('online'));
    addEventListener('beforeinstallprompt', () => note('can_install'));
    addEventListener('appinstalled', () => note('installed'));
    addEventListener('beforeprint', () => note('print', { joke: card?.id, place: place() }));
    screen.orientation?.addEventListener?.('change', () => note('turn', { item: screen.orientation.type }));
    let errors = 0;
    addEventListener('error', e => { if (e.message && errors++ < 5) note('error', { item: String(e.message).slice(0, 120), place: place() }); });

    // How far down they got in each place
    const deepest = {};
    addEventListener('scroll', e => {
      const el = e.target === doc ? doc.scrollingElement : e.target;
      if (!el?.scrollHeight || el.clientHeight < 200) return;
      const far = Math.min(100, Math.round((el.scrollTop + el.clientHeight) / el.scrollHeight * 100));
      if (card && el.closest('.card,.talk')) card.scroll = Math.max(card.scroll, far);
      else deepest[place()] = Math.max(deepest[place()] || 0, far);
    }, { capture: true, passive: true });

    // ── Presses ───────────────────────────────────────────────
    // A button is named by what it does, not by its text, which can be somebody's name or address.
    // Only buttons that are the same for everybody also give their text.
    const PRESS = 'button,a,summary,label,select,input,textarea,[role=button],[onclick]';
    const SAME_TEXT = '.cat-pill,.filter-btn,.reason-btn,.srbtn,.ttgl,.who,.cta,.steps a,nav a';
    let taps = [];
    doc.addEventListener('click', e => {
      const el = e.target.closest?.(PRESS), at = { x: Math.round(e.clientX / innerWidth * 100), y: Math.round(e.clientY / innerHeight * 100) };
      const real = el && !el.matches('.modal-overlay') ? el : null;
      const what = real && [(/^\s*(?:event\.\w+\(\);)?([\w$]+)\(/.exec(real.getAttribute('onclick') || '') || [])[1], real.id.replace(/\d+$/, ''),
        real.classList[0], real.tagName.toLowerCase()].filter(Boolean);
      const name = what ? [...new Set(what)].slice(0, 2).join(' ') : e.target.matches?.('.modal-overlay') ? 'outside popup' : null;
      const info = { joke: jokeOf(e.target), place: real?.closest('.modal-overlay')?.id || place(), ...at };
      if (name) {
        last = name;
        const link = real?.closest('a[href]'), to = link && safe(() => new URL(link.href));
        const text = real?.matches(SAME_TEXT) && !real.closest('#shareFriends') ? real.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) : undefined;
        if (to && to.host !== location.host) note('out', { ...info, item: to.protocol === 'mailto:' ? 'mailto' : to.host + plainPath(to.pathname) });
        else note('press', { ...info, item: name, text, to: to ? plainPath(to.pathname) : undefined, key: e.detail === 0 || undefined });
      } else note('dead_press', { ...info, item: e.target.id || e.target.classList?.[0] || e.target.tagName?.toLowerCase() });
      taps = taps.filter(t => now() - t.t < 800 && Math.hypot(t.x - e.clientX, t.y - e.clientY) < 30).concat({ t: now(), x: e.clientX, y: e.clientY });
      if (taps.length === 3) note('angry_press', { ...info, item: name || undefined });
    }, true);
    doc.addEventListener('copy', () => note('copy', { joke: jokeOf(getSelection()?.anchorNode?.parentElement) || (onPlay() ? card?.id : undefined), place: place(), letters: String(getSelection()).length }));
    // Which box somebody started to fill in, never what they wrote
    const filled = new Set();
    doc.addEventListener('input', e => {
      const name = e.target.id;
      if (!name || name === 'searchInput' || filled.has(name)) return;
      filled.add(name);
      note('fill', { item: name, place: e.target.closest('.modal-overlay')?.id || place() });
    }, true);

    // ── Jokes in lists: what was really on the screen, and for how long ──
    const looked = new Map();
    const eye = 'IntersectionObserver' in window && new IntersectionObserver(list => list.forEach(e => {
      const enough = e.isIntersecting && (e.intersectionRatio >= .5 || e.intersectionRect.height > innerHeight * .4);
      if (enough && !looked.has(e.target) && !doc.hidden && !e.target.closest('.view:not(.active)')) looked.set(e.target, now());
      else if (!enough) endLook(e.target);
    }), { threshold: [0, .25, .5, .75, 1] });
    function endLook(el) {
      const from = looked.get(el);
      if (!from) return;
      looked.delete(el);
      const ms = now() - from;
      if (ms >= 1000) note('seen', { joke: el.dataset.joke, place: el.dataset.seenIn, ms, position: Number(el.dataset.position) || undefined });
    }
    const lookAgain = () => eye && doc.querySelectorAll('[data-seen-in]').forEach(el => { eye.unobserve(el); eye.observe(el); });
    function findJokes() {
      if (!eye) return;
      looked.forEach((_, el) => { if (!el.isConnected) endLook(el); });
      doc.querySelectorAll('[data-joke]:not([data-seen-in])').forEach(el => {
        const list = el.parentElement.id;
        el.dataset.seenIn = { sideFavs: 'favorites', laughsList: 'laughs', searchResults: 'search', topList: main && 'top ' + topTab }[list] || place();
        el.dataset.position = [...el.parentElement.querySelectorAll(':scope > [data-joke]')].indexOf(el) + 1;
        eye.observe(el);
      });
    }
    findJokes();
    if (!main) {
      note('joke', { joke: pageJoke, place: place() });
      setInterval(() => { if (!hidden && !idle && now() - touched > IDLE) idle = { at: touched, place: place() }; }, 1000);
      return;
    }
    new MutationObserver(findJokes).observe(doc.querySelector('.shell'), { childList: true, subtree: true });

    // ── Pop-ups ───────────────────────────────────────────────
    const opened = {};
    const popups = new MutationObserver(list => list.forEach(({ target: el }) => {
      const open = el.classList.contains('open');
      if (open === !!opened[el.id]) return;
      if (open) { opened[el.id] = now(); filled.clear(); note('popup', { item: el.id, joke: jokeOf(el), place: place() }); }
      else { note('popup_end', { item: el.id, ms: now() - opened[el.id], place: place(), filled: filled.size || undefined }); opened[el.id] = 0; }
    }));
    doc.querySelectorAll('.modal-overlay').forEach(el => popups.observe(el, { attributes: true, attributeFilter: ['class'] }));

    // ── The joke on the play page ─────────────────────────────
    function endCard(how, more = {}) {
      if (!card) return;
      note('joke_end', { joke: card.id, place: 'play', item: how, ms: now() - card.at, on_screen: Math.round(card.ms), quiet: Math.round(card.quiet),
        punch: card.punch ?? undefined, after_punch: card.punch === null ? undefined : now() - card.at - card.punch, scroll: card.scroll || undefined,
        heard: card.heard || undefined, watched: card.watched || undefined, ...more });
      card = null;
    }
    // The punchline is out: in sight, not covered, and not behind the curtain
    function punchOut() {
      const el = doc.querySelector('#stage .talk') ? [...doc.querySelectorAll('.talk .joke')].pop()?.querySelector('.punch')
        : doc.querySelector('.card:last-of-type .punchline:not(.covered)');
      if (!el || !el.offsetParent || el.closest('.booth:not(.open),.hush')) return false;
      const box = (el.closest('.card,.talk') || doc.documentElement).getBoundingClientRect(), r = el.getBoundingClientRect();
      return r.height > 0 && r.top + Math.min(30, r.height) <= box.bottom && r.bottom >= box.top;
    }
    let tick = now();
    setInterval(() => safe(() => {
      const gone = Math.min(2000, now() - tick);
      tick = now();
      if (hidden) return;
      if (playing()) touched = now();
      if (!idle && now() - touched > IDLE) idle = { at: touched, place: place() };
      if (listeningTo?.on) listeningTo.heard += gone;
      if (!card || !onPlay()) return;
      card.ms += gone;
      if (idle) card.quiet += gone;
      if (card.punch === null && punchOut()) { card.punch = now() - card.at; note('punchline', { joke: card.id, place: 'play', ms: card.punch }); }
    }), 500);

    // Runs f after (or before) one of the page's own functions. The looks have already put in theirs.
    const around = (name, { before, after }) => {
      const own = window[name];
      if (typeof own !== 'function') return;
      window[name] = function (...args) {
        const had = before && safe(() => before(...args));
        const out = own.apply(this, args);
        if (after) safe(() => after(had, args, out));
        return out;
      };
    };
    around('showIconOffer', { after: () => note('icon_offer', { place: place() }) });
    around('loadNextJoke', { before: () => { asked = now(); } });
    around('renderCard', { before: (joke, daily) => {
      endCard('replaced');
      card = { id: joke.id, at: now(), ms: 0, quiet: 0, punch: null, scroll: 0, heard: 0, watched: 0 };
      shown++;
      note('joke', { joke: joke.id, place: 'play', item: daily ? 'daily' : likeOf ? 'like this' : 'next', position: shown, wait: asked ? now() - asked : undefined,
        audio: !!joke.audio || undefined, video: !!joke.video || undefined, letters: joke.story.length + (joke.punchline || '').length, ...filters() });
      asked = 0;
    } });
    around('showPlayMsg', { after: (_, [html]) => { if (html && !html.includes('spinner')) { endCard('replaced'); note('no_joke', { place: 'play', ...filters() }); } } });
    const how = () => ({ keydown: 'key', touchend: 'swipe', mouseup: 'swipe', mouseleave: 'swipe', click: 'button' })[window.event?.type];
    around('rate', { before: () => currentJoke?.id, after: (id, [rating]) => {
      if (!id || currentJoke) return; // the look didn't take it yet
      note('rate', { joke: id, place: 'play', item: rating, ms: card ? now() - card.at : undefined, how: how() });
      endCard(rating);
    } });
    around('skip', { before: () => currentJoke?.id, after: id => {
      if (!id) return;
      note('rate', { joke: id, place: 'play', item: 'skip', ms: card ? now() - card.at : undefined, how: how(), punch_seen: card ? card.punch !== null : undefined });
      endCard('skip');
    } });
    around('searchRate', { before: (id, rating) => note('rate', { joke: id, place: 'search', item: rating, how: 'button', before: searchCache[id]?.user_rating || undefined }) });
    around('changeRating', { before: (id, rating) => note('rate', { joke: id, place: 'laughs', item: rating, how: 'button', before: laughsData.find(j => j.id === id)?.rating }) });
    around('moreLike', { before: id => { note('more_like', { joke: id, place: place() }); endCard('more like this'); } });
    around('goToPunchline', { before: () => note('to_punchline', { joke: card?.id, place: 'play' }) });
    around('expandStory', { after: (_, [id]) => { if (doc.getElementById('ls' + id)?.classList.contains('expanded')) note('open_joke', { joke: id, place: place() }); } });
    doc.addEventListener('toggle', e => { if (e.target.open && e.target.matches?.('.top-full')) note('open_joke', { joke: jokeOf(e.target), place: place() }); }, true);

    // Places and filters
    let since = now();
    around('showView', { before: () => ({ was: place(), scroll: deepest[place()] }), after: ({ was, scroll }) => {
      if (was === place()) return;
      note('view', { item: place(), before: was, ms: now() - since, scroll });
      since = now();
      looked.forEach((_, el) => { if (el.closest('.view:not(.active)')) endLook(el); });
      lookAgain();
    } });
    around('switchTopTab', { after: () => note('view', { item: place() }) });
    for (const name of ['setCategory', 'setHumor', 'toggleAudio', 'toggleVideo', 'showSection', 'leaveLike']) {
      around(name, { before: () => endCard('changed filter'), after: () => note('filter', { item: name, place: place(), ...filters() }) });
    }
    around('setFilter', { after: (_, [, f]) => note('filter', { item: 'laughs ' + f, place: place() }) });

    // Search: the words once somebody stops typing, and how many jokes they got
    let typed;
    around('renderSearchResults', { after: (_, [jokes, words, total]) => {
      clearTimeout(typed);
      typed = setTimeout(() => note('search', { place: 'search', q: words || undefined, results: total ?? jokes.length, only: searchKind() || undefined }), 1200);
    } });

    // ── Recordings ────────────────────────────────────────────
    const file = url => String(url || '').split('/').pop().slice(0, 100);
    const audioInfo = () => ({ joke: listeningTo.id, place: listeningTo.place, item: listeningTo.file, at: Math.round(voice.currentTime * 10) / 10,
      length: listeningTo.length, heard: Math.round(listeningTo.heard / 100) / 10 });
    function stopAudio() {
      if (!listeningTo?.on) return;
      listeningTo.on = false;
      note('audio_stop', audioInfo());
    }
    around('listen', {
      before: btn => { if (listeningTo && listeningTo.file !== file(btn.dataset.url)) stopAudio(); },
      after: (_, [btn]) => {
        if (listeningTo?.file !== file(btn.dataset.url)) {
          listeningTo = { id: btn.dataset.id, file: file(btn.dataset.url), length: Number(btn.dataset.seconds), place: place(), heard: 0, on: false };
        }
        if (voice.counted) return;
        voice.counted = true;
        voice.addEventListener('playing', () => { if (!listeningTo || listeningTo.on) return; listeningTo.on = true; note('audio_play', audioInfo()); });
        voice.addEventListener('pause', () => {
          if (!listeningTo?.on || voice.ended) return;
          if (!listening) return stopAudio(); // they went on to something else
          listeningTo.on = false;
          note('audio_pause', audioInfo());
        });
        voice.addEventListener('ended', () => {
          if (!listeningTo) return;
          listeningTo.on = false;
          note('audio_end', audioInfo());
          if (card && card.id === Number(listeningTo.id)) card.heard++;
          listeningTo.heard = 0;
        });
        voice.addEventListener('waiting', () => listeningTo?.on && note('audio_wait', audioInfo()));
        voice.addEventListener('error', () => listeningTo && note('audio_error', { joke: listeningTo.id, item: listeningTo.file }));
      }
    });

    // ── Videos ────────────────────────────────────────────────
    const videos = new WeakMap();
    const onVideo = (event, kind, more = () => ({})) => doc.addEventListener(event, e => safe(() => {
      const v = e.target;
      if (v.tagName !== 'VIDEO') return;
      if (!videos.has(v)) videos.set(v, { joke: jokeOf(v), place: place(), heard: 0, at: 0 });
      const mine = videos.get(v);
      if (event === 'timeupdate') { const step = v.currentTime - mine.at; if (step > 0 && step < 1.5) mine.heard += step; mine.at = v.currentTime; return; }
      if (event === 'pause' && v.ended) return;
      if (event === 'ended' && card && card.id === mine.joke) card.watched++;
      note(kind, { joke: mine.joke, place: mine.place, item: file(v.currentSrc || v.src), at: Math.round(v.currentTime * 10) / 10,
        length: Math.round(v.duration * 10) / 10 || undefined, watched: Math.round(mine.heard * 10) / 10, ...more(v) });
      if (event === 'ended') mine.heard = 0;
    }), true);
    onVideo('timeupdate');
    onVideo('play', 'video_play', v => ({ muted: v.muted || undefined }));
    onVideo('pause', 'video_pause');
    onVideo('ended', 'video_end');
    onVideo('seeked', 'video_jump');
    onVideo('volumechange', 'video_sound', v => ({ muted: v.muted, volume: Math.round(v.volume * 100) }));
    onVideo('waiting', 'video_wait');
    onVideo('error', 'video_error');
    doc.addEventListener('fullscreenchange', () => note('full_screen', { joke: jokeOf(doc.fullscreenElement) || card?.id, on: !!doc.fullscreenElement }));

    // ── Sharing: a short code in the link shows which visitors a share brought ──
    let share = null, shareHow;
    around('openShare', { after: () => { share = code().slice(0, 8); sharing.url += (sharing.url.includes('?') ? '&' : '?') + 's=' + share; } });
    for (const [name, way] of [['shareInApp', 'app'], ['copyShareLink', 'copy'], ['emailJoke', 'email']]) around(name, { before: () => { shareHow = way; } });

    // ── What was saved, what went wrong, and what was slow ────
    const own = window.send;
    if (typeof own === 'function') window.send = async function (url, opts, ...rest) {
      const path = plainPath(String(url).split('?')[0]), post = opts?.method === 'POST', start = now();
      const tell = (ok, why) => safe(() => {
        if (path === '/api/visit/share') return note('share', { joke: sharing?.id, place: place(), item: shareHow, share: shareHow === 'email' ? undefined : share });
        if (/\/(visit|listen|rate|wait)$/.test(path) && ok) return;
        if (post || !ok || now() - start > 3000) note(ok ? post ? 'saved' : 'slow' : 'failed', { item: path, ms: now() - start, why, place: place() });
      });
      try {
        const answer = await own.call(this, url, opts, ...rest);
        tell(!answer?.error, answer?.error && String(answer.error).slice(0, 100));
        return answer;
      } catch (e) { tell(false, 'no connection'); throw e; }
    };
  } catch (e) { console.warn('counter:', e.message); }
})();
