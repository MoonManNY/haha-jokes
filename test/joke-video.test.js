const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const videos = require('../joke-video.json');
const { videoFor, videoIds, early, mayWatch } = require('../joke-video');

test('each video has its file and its still, and nothing else is in the folder', () => {
  assert.strictEqual(new Set(videos.map(v => v.id)).size, videos.length);
  const files = fs.readdirSync(path.join(__dirname, '../public/video')).filter(f => f !== 'laughdad').sort();
  // laughdad: copies with LaughDad.com at the end (tools/laughdad.js)
  assert.deepStrictEqual(files, videos.flatMap(v => [v.file, v.file.replace('.mp4', '.jpg')]).sort());
});

test('a joke gets its own video, and other jokes get none', () => {
  const shown = videos.find(v => videoIds().includes(v.id));
  assert.strictEqual(videoFor({ external_id: shown.id }).url, `/video/${shown.file}`);
  assert.strictEqual(videoFor({ external_id: null }), null);
});

test('a video for members needs its key until its day, and then none', () => {
  const list = [{ id: 'a', file: 'a.mp4', seconds: 9 }, { id: 'b', file: 'b.mp4', seconds: 9, members_until: '2027-01-08T17:00:00Z' }];
  const before = Date.parse('2027-01-07'), after = Date.parse('2027-01-09');
  const v = early(before, list), key = new URL(v.url, 'https://x').searchParams.get('m');
  assert.strictEqual(v.id, 'b');
  assert.strictEqual(early(after, list), null);
  assert.ok(mayWatch('a.mp4', undefined, before, list));
  for (const file of ['b.mp4', 'b.jpg']) {
    assert.ok(!mayWatch(file, undefined, before, list) && !mayWatch(file, 'x', before, list));
    assert.ok(mayWatch(file, key, before, list) && mayWatch(file, undefined, after, list));
  }
});
