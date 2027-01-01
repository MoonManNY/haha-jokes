// A page of the site as somebody new gets it, for the admin (/admin/visit in server.js). Nothing done here is counted,
// saved or sent: it runs before everything else on the page and keeps what the page wants to remember or send.
(() => {
  window.LOOK = { preview: true }; // switches counter.js off
  const memory = first => {
    const kept = new Map(first);
    return { getItem: k => kept.has(String(k)) ? kept.get(String(k)) : null, setItem: (k, v) => { kept.set(String(k), String(v)); },
      removeItem: k => { kept.delete(String(k)); }, clear: () => kept.clear(), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
  };
  const nobody = 'preview-' + Math.random().toString(36).slice(2, 14);
  Object.defineProperty(window, 'localStorage', { configurable: true, value: memory([['haha_sid', nobody]]) });
  Object.defineProperty(window, 'sessionStorage', { configurable: true, value: memory([]) });
  navigator.sendBeacon = () => true;

  const say = (data, status) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } }));
  const ask = window.fetch.bind(window);
  window.fetch = (url, options = {}) => {
    const way = String(options.method || url.method || 'GET').toUpperCase(), path = new URL(url.url || url, location.href).pathname;
    // Without cookies, so the answer can't replace this browser's own login with "nobody"
    if (way === 'GET' || way === 'HEAD') return ask(url, { ...options, credentials: 'omit' });
    return /\/(rate|listen|seen|heard|oops|visit|share)$/.test(path) ? say({ ok: true }, 200) : say({ error: 'This is only a preview. Nothing is saved or sent.' }, 403);
  };
  // Another page would be the real one, where a visit counts
  document.addEventListener('click', e => {
    const a = e.target.closest?.('a[href]');
    if (!a || a.getAttribute('href').startsWith('#')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    alertOnce();
  }, true);
  let note;
  function alertOnce() {
    note?.remove();
    note = document.createElement('div');
    note.setAttribute('role', 'status');
    note.textContent = 'This preview shows one page only. Open the site itself to follow links.';
    note.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;max-width:90vw;padding:12px 18px;border-radius:12px;background:#111;color:#fff;font:600 15px/1.4 system-ui,sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.4)';
    document.body.append(note);
    const mine = note;
    setTimeout(() => mine.remove(), 3500);
  }
})();
