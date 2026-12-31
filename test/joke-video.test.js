const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const videos = require('../joke-video.json');
const { videoFor, videoIds } = require('../joke-video');

test('each video has its file and its still, and nothing else is in the folder', () => {
  assert.strictEqual(new Set(videoIds).size, videos.length);
  const files = fs.readdirSync(path.join(__dirname, '../public/video')).sort();
  assert.deepStrictEqual(files, videos.flatMap(v => [v.file, v.file.replace('.mp4', '.jpg')]).sort());
});

test('a joke gets its own video, and other jokes get none', () => {
  assert.strictEqual(videoFor({ external_id: videos[0].id }).url, `/video/${videos[0].file}`);
  assert.strictEqual(videoFor({ external_id: null }), null);
});
