// Links with class "to-nonstop" open the page where Dad never stops (nonstop.js). A new page has to wait for a tap
// before it may make noise, and an iPhone is strict about it. So that page opens inside this one, and borrows a voice
// that was switched on by the tap on the link. Dad then talks at once. Without this file the link is an ordinary link.
(() => {
  const NOTHING = 'data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YRAAAAAAAAAAAAAAAAAAAAAAAAAA';
  let open = null;
  document.addEventListener('click', e => {
    const link = e.target.closest?.('a.to-nonstop');
    if (!link || open || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    for (const m of document.querySelectorAll('audio,video')) m.pause();
    const voice = new Audio(NOTHING);
    voice.play().catch(() => {});
    let band = null;
    try { band = new (window.AudioContext || window.webkitAudioContext)(); band.resume(); } catch (err) {}
    window.dadNonstop = { voice, band, started: false };
    open = document.createElement('iframe');
    open.src = link.href;
    open.title = 'Dad tells jokes without end';
    open.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483000;background:#245a61';
    open.onload = () => open.contentWindow.focus();
    document.documentElement.style.overflow = 'hidden';
    document.body.append(open);
    history.pushState({ nonstop: true }, '', link.href); // so Back closes it, and the address is the one to send
    setTimeout(() => { if (!window.dadNonstop.started) location.replace(link.href); }, 8000);
  });
  // Back: this page again, with what was heard in the meantime
  addEventListener('popstate', () => { if (open) { window.dadNonstop.voice.pause(); location.reload(); } });
})();
