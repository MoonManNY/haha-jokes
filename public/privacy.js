// The two buttons on both privacy pages: public/privacy.html (HaHa.com) and public/dad-files/privacy.html (LaughDad.com)
const KEY = 'haha_no_count', stop = document.getElementById('stop'), erase = document.getElementById('erase'), say = document.getElementById('say');
const off = () => !!localStorage.getItem(KEY);
const show = () => { stop.textContent = off() ? 'Count me in again' : 'Stop counting me'; };
show();
stop.onclick = () => {
  if (off()) { localStorage.removeItem(KEY); document.cookie = KEY + '=; path=/; max-age=0'; } else { localStorage.setItem(KEY, '1'); localStorage.removeItem('haha_unsent'); }
  if (off()) document.cookie = KEY + '=1; path=/; max-age=31536000; samesite=lax' + (location.protocol === 'https:' ? '; secure' : '');
  show();
  say.textContent = off() ? "Done. From now on you're a mysterious stranger. We'll assume you're laughing." : 'Welcome back to the audience!';
};
erase.onclick = async () => {
  erase.disabled = true;
  localStorage.removeItem('haha_unsent');
  try {
    const sid = localStorage.getItem('haha_sid');
    const d = sid ? await (await fetch('/api/seen/erase', { method: 'POST', headers: { 'X-Session-ID': sid } })).json() : { ok: true, erased: 0 };
    if (!d.ok) throw 0;
    say.textContent = "Forgotten. Who are you again?" + (off() ? '' : " New visits still count, unless you press the other button too.");
  } catch (e) { say.textContent = "Our memory is too good today. Please try again in a minute."; }
  erase.disabled = false;
};
