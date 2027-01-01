// Runs before everything else that needs to know who this is. The server also keeps the visitor's id in a
// cookie, because Safari empties localStorage after a week without a visit, and because an icon on an
// iPhone's home screen starts with Safari's cookies but without its localStorage.
(() => {
  // With cookies blocked, just asking for these throws an error, and a page that only wanted to tell a joke stops.
  // This visitor gets a memory that lasts as long as the page.
  for (const name of ['localStorage', 'sessionStorage']) {
    try { window[name].getItem('x'); } catch (e) {
      const kept = new Map();
      try {
        Object.defineProperty(window, name, { configurable: true, value: {
          getItem: k => kept.has(String(k)) ? kept.get(String(k)) : null, setItem: (k, v) => { kept.set(String(k), String(v)); },
          removeItem: k => { kept.delete(String(k)); }, clear: () => kept.clear(), key: i => [...kept.keys()][i] ?? null, get length() { return kept.size; }
        } });
      } catch (e2) {}
    }
  }
  try {
    const cookie = name => (new RegExp(`(?:^|;\\s*)${name}=([\\w-]{1,64})(?:;|$)`).exec(document.cookie) || [])[1];
    if (!localStorage.getItem('haha_sid') && cookie('haha_sid')) localStorage.setItem('haha_sid', cookie('haha_sid'));
    // Whoever switched the counter off on /privacy stays uncounted in the icon too
    if (cookie('haha_no_count')) localStorage.setItem('haha_no_count', '1');
    else if (localStorage.getItem('haha_no_count')) {
      document.cookie = `haha_no_count=1; path=/; max-age=31536000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
    }
  } catch (e) {}
})();
