// Dad's mouth follows his voice: it opens with the sound and closes when he pauses. The browser measures how loud
// each recording is, so a new recording works by itself. The sound that plays is never touched, because an iPhone
// stops a voice that goes through Web Audio when the screen locks.
//   dadMouth(dad, recording, time)   dad: the .dad element. recording: its address, or the loaded Blob.
//   time: the <audio> element, or a function that returns the seconds into the recording.
// It goes on while data-mood is "talk". Without a measurement Dad keeps his mouth shut and smiles.
(() => {
  const RATE = 50; // measurements in a second
  let turn = 0, known = {};

  function decode(data, rate) {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    return new Promise((ok, no) => { new Offline(1, 1, rate).decodeAudioData(data, ok, no)?.catch(no); });
  }
  async function measure(recording) {
    const data = await (recording instanceof Blob ? new Response(recording) : await fetch(recording)).arrayBuffer();
    // 8,000 samples a second are plenty, and some older browsers only know the usual number
    const sound = await decode(data.slice(0), 8000).catch(() => decode(data, 44100));
    const samples = sound.getChannelData(0), step = Math.floor(sound.sampleRate / RATE), loud = [];
    for (let i = 0; i + step <= samples.length; i += step) {
      let sum = 0;
      for (let k = i; k < i + step; k++) sum += samples[k] * samples[k];
      loud.push(Math.sqrt(sum / step));
    }
    const top = [...loud].sort((a, b) => a - b)[Math.floor(loud.length * .95)] || 1;
    return loud.map(x => Math.min(1, Math.max(0, x / top - .06) ** .7));
  }

  window.dadMouth = (dad, recording, time) => {
    const mine = ++turn, mouths = dad.querySelectorAll('.m-open');
    const seconds = typeof time === 'function' ? time : () => time.currentTime;
    if (known.recording !== recording) known = { recording, curve: measure(recording).catch(() => []) };
    let curve = [], level = 0, last = performance.now(), at = -1, since = last;
    known.curve.then(c => { curve = c; });
    const shut = () => { dad.classList.remove('open'); mouths.forEach(m => { m.style.transform = ''; }); };
    shut();
    (function frame() {
      if (mine !== turn) return;
      if (dad.dataset.mood !== 'talk') return shut();
      requestAnimationFrame(frame);
      const now = performance.now(), passed = Math.min(.05, (now - last) / 1000), t = seconds();
      last = now;
      // Browsers report the place in a recording in steps, so the clock fills in. No step for a while: no sound.
      if (t !== at) { at = t; since = now; }
      const ahead = (now - since) / 1000;
      const want = ahead > .3 ? 0 : curve[Math.floor((at + ahead + .02) * RATE)] || 0;
      level += (want - level) * Math.min(1, passed * (want > level ? 38 : 20));
      dad.classList.toggle('open', level > .12);
      mouths.forEach(m => { m.style.transform = `scale(${.72 + .2 * level},${.22 + .85 * level})`; });
    })();
  };
})();
