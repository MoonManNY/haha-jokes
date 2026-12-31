// Jokes that visitors can listen to. joke-audio.json lists the clips in public/audio, by the joke's number at
// its source. "punch" is the second where the last line starts: until then the page blurs it.
// "setup" and "last" are the words the voice says, which the page shows while the clip plays.
const clips = require('./joke-audio.json');

const byId = new Map(clips.map(c => [c.id, { url: `/audio/${c.file}`, seconds: c.seconds, punch: c.punch, setup: c.setup, last: c.last }]));
const audioFor = joke => byId.get(joke.external_id) || null;

const audioIds = [...byId.keys()];

module.exports = { audioFor, audioIds, clips };
