// Jokes that visitors can watch. joke-video.json lists the files in public/video, by the joke's number at
// its source. The poster is the still that shows before the video starts, so it must not give the joke away.
//
// "members_until": "2027-01-08T17:00:00Z" keeps a new video in the members' room until then. Until that
// moment the site says nothing about it elsewhere, and its files need a key that only members get.
const crypto = require('crypto');
const videos = require('./joke-video.json');

const until = v => v.members_until ? Date.parse(v.members_until) : 0;
const isEarly = (v, now = Date.now()) => until(v) > now;
const keyFor = v => crypto.createHmac('sha256', process.env.ADMIN_PASSWORD || '').update('early:' + v.file).digest('hex').slice(0, 24);

function describe(v, now) {
  const key = isEarly(v, now) ? '?m=' + keyFor(v) : '';
  return { url: `/video/${v.file}${key}`, poster: `/video/${v.file.replace(/\.mp4$/, '.jpg')}${key}`, seconds: v.seconds };
}

const byId = new Map(videos.map(v => [v.id, v]));
const isFilmed = joke => byId.has(joke.external_id);
function videoFor(joke, now = Date.now()) {
  const v = byId.get(joke.external_id);
  return v && !isEarly(v, now) ? describe(v, now) : null;
}
// A video that fits on /dad although its joke is in another category
const isDadVideo = joke => !!byId.get(joke.external_id)?.dad;
const videoIds = (now = Date.now()) => videos.filter(v => !isEarly(v, now)).map(v => v.id);

// The newest stand last in the list
const early = (now = Date.now(), list = videos) => {
  const v = list.findLast(x => isEarly(x, now));
  return v ? { id: v.id, ...describe(v, now), until: v.members_until } : null;
};
const newest = (now = Date.now()) => {
  const v = videos.findLast(x => !isEarly(x, now));
  return v ? { id: v.id, ...describe(v, now), until: null } : null;
};

// Whether this file may be sent to somebody with this key
function mayWatch(file, key, now = Date.now(), list = videos) {
  const v = list.find(x => x.file === file.replace(/\.jpg$/, '.mp4'));
  return !v || !isEarly(v, now) || key === keyFor(v);
}

module.exports = { videoFor, isDadVideo, videoIds, isFilmed, early, newest, mayWatch };
