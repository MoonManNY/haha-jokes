// Jokes that visitors can listen to. joke-audio.json lists the clips in public/audio, by the joke's number at
// its source. "punch" is the second where the last line starts: the looks wait for it.
// "setup" and "last" are the words the voice says, which the page shows while the clip plays,
// and "times" says when each of those words starts, in hundredths of a second.
// joke-pics.json has two pictures from public/pics for a joke: one for the story, and one that comes with the very last
// word. A recording without them works too.
const clips = require('./joke-audio.json');
const pics = require('./joke-pics.json');

const byId = new Map(clips.map(c => [c.id, { url: `/audio/${c.file}`, seconds: c.seconds, punch: c.punch, setup: c.setup, last: c.last, times: c.times, ...(pics[c.id] && { pics: pics[c.id] }) }]));
const audioFor = joke => byId.get(joke.external_id) || null;

const audioIds = [...byId.keys()];

// How each voice is doing. rows: { external_id, presses, finished } for the jokes that somebody played.
// The voice whose jokes are heard to the end most often comes first; voices with too few presses to judge come last.
const ENOUGH = 20;
function voiceTotals(rows) {
  const by = new Map();
  const voiceOf = new Map();
  for (const c of clips) {
    voiceOf.set(c.id, c.voice);
    const v = by.get(c.voice) || { voice: c.voice, jokes: 0, presses: 0, finished: 0 };
    v.jokes++;
    by.set(c.voice, v);
  }
  for (const r of rows) {
    const v = by.get(voiceOf.get(r.external_id));
    if (v) { v.presses += r.presses; v.finished += r.finished; }
  }
  const all = [...by.values()].map(v => ({
    ...v, share: v.presses ? Math.min(100, Math.round(100 * v.finished / v.presses)) : null, enough: v.presses >= ENOUGH,
  }));
  return all.sort((a, b) => b.enough - a.enough || (a.enough ? b.share - a.share : 0) || b.presses - a.presses || a.voice.localeCompare(b.voice));
}

module.exports = { audioFor, audioIds, clips, voiceTotals, ENOUGH };
