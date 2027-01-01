// Which dad jokes somebody heard already, for all dad pages together: /dad, the car ride, nonstop and the game.
// The list is kept in this browser (haha_dad) and, for who is logged in, with the account too, so it also holds on
// another device and on the other address. Every change reads the list again first: another tab may have added to it.
window.dadHeard = (() => {
  const KEY = 'haha_dad';
  let member = false;
  const all = () => { try { return new Set((localStorage.getItem(KEY) || '').split(',').map(Number).filter(Boolean)); } catch (e) { return new Set(); } };
  function keep(ids) {
    const list = all();
    for (const id of ids) list.add(id);
    try { localStorage.setItem(KEY, [...list].join()); } catch (e) {}
    return list;
  }
  function toAccount(ids) {
    if (!member || !ids.length) return;
    let sid = '';
    try { sid = localStorage.getItem('haha_sid') || ''; } catch (e) {}
    fetch('/api/dad/heard', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Session-ID': sid }, body: JSON.stringify({ jokes: ids }) }).catch(() => {});
  }
  // Once a day: today counts for the days in a row (dad-daily.js). from: the daily email that brought them here.
  // Answers { row, today, week, top }, or null if today was counted already.
  const localDay = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-'); };
  async function today(from) {
    let sid = '', mark;
    try {
      sid = localStorage.getItem('haha_sid') || '';
      mark = `${localDay()} ${from || sid}`;
      if ((!sid && !from) || localStorage.getItem('haha_dad_day') === mark) return null;
      const r = await fetch('/api/dad/day', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Session-ID': sid }, body: JSON.stringify({ day: localDay(), from }) });
      if (!r.ok) return null;
      localStorage.setItem('haha_dad_day', mark);
      return (await r.json()).days;
    } catch (e) { return null; } // the next joke tries again
  }
  return {
    all, keep, today, localDay,
    // known: what the server remembers. Puts both lists together, in both places.
    start(known, isMember) {
      member = isMember;
      const theirs = new Set(known);
      toAccount([...all()].filter(id => !theirs.has(id)).slice(0, 1000));
      return keep(known);
    },
    add(id) { keep([id]); toAccount([id]); today(); },
    // One out of the whole list, best first. The better a joke, the sooner it comes, but any of them can be next,
    // so two visits don't sound the same.
    mix: list => list[Math.floor(list.length * Math.random() ** 2)]
  };
})();
