// Jokes that visitors can listen to. joke-audio.json lists the clips in public/audio, by the joke's number at
// its source. "punch" is the second where the last line starts: until then the page blurs the written one.
const clips = require('./joke-audio.json');

const byId = new Map(clips.map(c => [c.id, { url: `/audio/${c.file}`, seconds: c.seconds, punch: c.punch }]));
const audioFor = joke => byId.get(joke.external_id) || null;

const audioIds = [...byId.keys()];

module.exports = { audioFor, audioIds, clips };
