// The quiet "Leave a comment" button at the bottom of the pages (class "leave-comment"), its pop-up, and a thank-you
// that doesn't know when to stop. The words come in two voices: "club", and "dad" for the dad pages
// (<script src="/comment.js" data-voice="dad">). Both sites load this file, so neither voice names a site.
(() => {
  const dad = document.currentScript.dataset.voice === 'dad';
  const WORDS = dad ? {
    title: 'Tell Dad what you think', lead: "He can take it. He raised teenagers. Every comment gets read.",
    ask: 'Your comment', hint: 'The third drawer squeaks, and you should really...', send: 'Tell him', sending: 'Telling him...',
    thanks: [
      ['🥲', 'Thank you. Really.', "Dad read it twice. He's fine. There's just something in his eye.", "You're welcome"],
      ['👋', 'No, no. Thank YOU.', "He has walked you to the door now. He'd like you to know how much he appreciates it.", 'Bye, Dad'],
      ['👋🚗', 'One more thing. Thank you.', 'He said goodbye ten minutes ago. He has his hand on your car door.', 'I really have to go'],
      ['👋🏠👋', 'Okay. Drive safe.', "He'll stand in the driveway and wave until you're out of sight. Thank you for writing.", 'Back to the jokes']
    ],
    sorry: "Dad is already looking for his toolbox. He'll tell everybody it was working yesterday."
  } : {
    title: 'Psst. Talk to us.', lead: 'Good ideas, bad bugs, strong feelings about chickens. We read every comment.',
    ask: 'Your comment', hint: 'You know what this site needs?', send: 'Send it', sending: 'Sending...',
    thanks: [
      ['👏', 'Thank you. Really.', "You wrote to a joke site, and not even to complain about your order. You're our favorite person today.", "You're welcome"],
      ['👏👏👏', 'No, no. Thank YOU.', 'We read it out loud and everybody stood up. One of the chairs fell over.', 'It was nothing'],
      ['🌹👏🌹👏🌹', 'It was not nothing!', "People are throwing roses. We don't know where they got the roses.", 'Okay, okay'],
      ['🎉🌹🏆🌹🎉', 'Fine. One last thank you.', "Thank you. Sorry, that's two. We'll stop now. Thank you.", 'Back to the jokes']
    ],
    sorry: "You found it, so you're our favorite person today. We're going in with a flashlight."
  };
  const STYLE = `
dialog.cmt{box-sizing:border-box;position:fixed;inset:0;margin:auto;width:min(460px,calc(100vw - 24px));height:fit-content;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow-y:auto;padding:24px 22px;border:1px solid #44446a;border-radius:20px;background:#15152a;color:#f0f0f8;font-size:1rem;line-height:1.45;text-align:left;box-shadow:0 10px 40px rgba(0,0,0,.5);
  --line:#77779a;--field:#0d0d1b;--go:#d81f52;--on-go:#fff;--quiet:#b8b8cc;--ring:#ffb347}
dialog.cmt.dad{border:0;background:#fffdf6;color:#1f2a2c;--line:#8a8674;--field:#fff;--go:#f6c915;--on-go:#1f2a2c;--quiet:#566466;--ring:#1f6a73}
dialog.cmt::backdrop{background:rgba(0,0,0,.7)}
dialog.cmt *{box-sizing:border-box}
dialog.cmt [hidden]{display:none!important}
dialog.cmt h2{font-size:1.5rem;font-weight:900;line-height:1.2;margin:0 48px 8px 0;color:inherit;outline:0}
dialog.cmt.dad h2{font:400 1.55rem/1.15 'Alfa Slab One',serif}
dialog.cmt p{margin:0;max-width:none}
dialog.cmt label,dialog.cmt legend{display:block;margin:16px 0 0;padding:0;font-size:1rem;font-weight:700;color:inherit}
dialog.cmt small{font-size:.95rem;font-weight:400;color:var(--quiet)}
dialog.cmt :is(textarea,input[type=email]){display:block;width:100%;margin:6px 0 0;padding:12px 14px;border:2px solid var(--line);border-radius:12px;background:var(--field);color:inherit;font:inherit;font-weight:400;font-size:1.0625rem;line-height:1.4}
dialog.cmt textarea{min-height:112px;resize:vertical}
dialog.cmt ::placeholder{color:var(--quiet);opacity:1}
dialog.cmt fieldset{border:0;margin:18px 0 0;padding:0;min-width:0}
dialog.cmt legend{margin:0}
dialog.cmt .cmt-kinds{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
dialog.cmt .cmt-kinds label{position:relative;margin:0;font-weight:400}
dialog.cmt .cmt-kinds input{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0;cursor:pointer}
dialog.cmt .cmt-kinds span{display:flex;align-items:center;min-height:44px;padding:0 16px;border:2px solid var(--line);border-radius:22px}
dialog.cmt .cmt-kinds input:checked+span{background:var(--go);border-color:var(--go);color:var(--on-go);font-weight:700}
dialog.cmt .cmt-kinds input:focus-visible+span,dialog.cmt :is(button,textarea,input):focus-visible{outline:3px solid var(--ring);outline-offset:2px}
dialog.cmt button{margin:0;border:0;background:none;color:inherit;font:inherit;cursor:pointer;box-shadow:none}
dialog.cmt .cmt-go{display:block;width:100%;min-height:54px;margin-top:18px;padding:10px 18px;border-radius:14px;background:var(--go);color:var(--on-go);font-size:1.15rem;font-weight:800}
dialog.cmt .cmt-go:disabled{opacity:.6}
dialog.cmt .cmt-x{position:absolute;right:10px;top:12px;width:48px;height:48px;padding:0;font-size:1.3rem;border-radius:12px}
dialog.cmt .cmt-wrong{margin-top:12px;font-weight:700}
dialog.cmt .cmt-trap{position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden}
dialog.cmt .cmt-ta{text-align:center;padding-top:30px}
dialog.cmt .cmt-ta h2{margin:0 0 10px;font-size:1.7rem}
dialog.cmt .cmt-ta p{font-size:1.125rem;text-wrap:balance}
dialog.cmt .cmt-faces{min-height:3.6rem;font-size:2.5rem;line-height:1.4}
@media(prefers-reduced-motion:no-preference){dialog.cmt .cmt-faces.cmt-pop{animation:cmt-pop .45s cubic-bezier(.2,1.6,.4,1)}@keyframes cmt-pop{from{transform:scale(.4)}}}`;

  let win, part, step = 0, kind;
  function build() {
    document.head.append(Object.assign(document.createElement('style'), { textContent: STYLE }));
    win = document.createElement('dialog');
    win.className = 'cmt' + (dad ? ' dad' : '');
    win.setAttribute('aria-labelledby', 'cmtTitle');
    win.innerHTML = `<button type="button" class="cmt-x" aria-label="Close">✕</button>
<form novalidate>
<h2 id="cmtTitle" tabindex="-1"></h2>
<p class="cmt-lead"></p>
<label><span class="cmt-ask"></span><textarea name="said" maxlength="2000" rows="4"></textarea></label>
<fieldset><legend>What is it? <small>Only if you like</small></legend><div class="cmt-kinds">
<label><input type="radio" name="kind" value="idea"/><span>An idea</span></label><label><input type="radio" name="kind" value="broken"/><span>Something's broken</span></label><label><input type="radio" name="kind" value="hello"/><span>Just saying</span></label></div></fieldset>
<label>Your email <small>Only if we may write back</small><input type="email" name="email" maxlength="254" autocomplete="email" autocapitalize="none" spellcheck="false"/></label>
<div class="cmt-trap" aria-hidden="true"><label>Leave this empty<input name="website" tabindex="-1" autocomplete="off"/></label></div>
<p class="cmt-wrong" role="alert"></p>
<button class="cmt-go"></button>
</form>
<div class="cmt-ta" hidden><div class="cmt-faces" aria-hidden="true"></div><h2 tabindex="-1"></h2><p></p><button type="button" class="cmt-go"></button></div>`;
    part = q => win.querySelector(q);
    part('#cmtTitle').textContent = WORDS.title;
    part('.cmt-lead').textContent = WORDS.lead;
    part('.cmt-ask').textContent = WORDS.ask;
    part('textarea').placeholder = WORDS.hint;
    part('form .cmt-go').textContent = WORDS.send;
    part('.cmt-x').onclick = shut;
    part('.cmt-ta .cmt-go').onclick = () => { if (++step < WORDS.thanks.length) thank(); else shut(); };
    part('form').onsubmit = send;
    part('form').oninput = () => { part('.cmt-wrong').textContent = ''; };
    // The pages have keys of their own, such as the space bar for the next joke
    win.addEventListener('keydown', e => e.stopPropagation());
    let outside = false;
    win.addEventListener('pointerdown', e => { outside = e.target === win; });
    win.addEventListener('click', e => { if (e.target === win && outside) shut(); });
    document.body.append(win);
  }
  const shut = () => win.close ? win.close() : win.removeAttribute('open');
  function open() {
    if (!win) build();
    // After a thank-you it starts again. Something half written is still there.
    if (!part('.cmt-ta').hidden) { part('.cmt-ta').hidden = true; part('form').hidden = false; part('form').reset(); win.setAttribute('aria-labelledby', 'cmtTitle'); }
    part('.cmt-wrong').textContent = '';
    if (win.showModal) win.showModal(); else win.setAttribute('open', '');
    win.scrollTop = 0;
    part('#cmtTitle').focus();
  }
  function thank() {
    const [faces, title, text, button] = WORDS.thanks[step], box = part('.cmt-faces'), head = part('.cmt-ta h2');
    part('form').hidden = true;
    part('.cmt-ta').hidden = false;
    box.textContent = faces;
    box.classList.remove('cmt-pop');
    void box.offsetWidth; // starts the little jump again
    box.classList.add('cmt-pop');
    head.textContent = title;
    head.id = 'cmtThanks';
    win.setAttribute('aria-labelledby', 'cmtThanks');
    part('.cmt-ta p').textContent = !step && kind === 'broken' ? WORDS.sorry : text;
    part('.cmt-ta .cmt-go').textContent = button;
    win.scrollTop = 0;
    head.focus();
  }
  async function send(e) {
    e.preventDefault();
    const f = part('form').elements, go = part('form .cmt-go'), wrong = part('.cmt-wrong');
    wrong.textContent = '';
    if (!f.said.value.trim()) { wrong.textContent = dad ? "You didn't write anything. Dad does that on birthday cards too." : 'That was a very quiet comment. Try some words.'; return f.said.focus(); }
    kind = f.kind.value;
    go.disabled = true;
    go.textContent = WORDS.sending;
    try {
      const res = await fetch('/api/comment', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ said: f.said.value, kind, email: f.email.value, website: f.website.value, page: location.pathname }) });
      const d = await res.json();
      if (!d.ok) { wrong.textContent = d.error || "That didn't send. Please try again."; if (d.field) f[d.field].focus(); }
      else { step = 0; thank(); }
    } catch (err) { wrong.textContent = "That didn't send. Your words are still here, so please try again in a minute."; }
    go.disabled = false;
    go.textContent = WORDS.send;
  }
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('.leave-comment')) open(); });
})();
