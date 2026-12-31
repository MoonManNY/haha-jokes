// Jokes that visitors can watch. joke-video.json lists the files in public/video, by the joke's number at
// its source. The poster is the still that shows before the video starts, so it must not give the joke away.
const videos = require('./joke-video.json');

const byId = new Map(videos.map(v => [v.id, { url: `/video/${v.file}`, poster: `/video/${v.file.replace(/\.mp4$/, '.jpg')}`, seconds: v.seconds }]));
const videoFor = joke => byId.get(joke.external_id) || null;

const videoIds = [...byId.keys()];

module.exports = { videoFor, videoIds };
