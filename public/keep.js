// Runs before everything else that needs to know who this is. The server also keeps the visitor's id in a
// cookie, because Safari empties localStorage after a week without a visit, and because an icon on an
// iPhone's home screen starts with Safari's cookies but without its localStorage.
(() => {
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
