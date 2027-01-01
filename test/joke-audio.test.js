const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const clips = require('../joke-audio.json');
const { audioFor } = require('../joke-audio');

const dir = path.join(__dirname, '../public/audio');

test('each clip has its file, and the last line comes in the second half or just before it, with its words', () => {
  assert.strictEqual(new Set(clips.map(c => c.id)).size, clips.length);
  for (const c of clips) {
    assert.ok(fs.existsSync(path.join(dir, c.file)), c.file);
    assert.ok(c.punch > c.seconds * 0.4 && c.punch < c.seconds, c.id);
    assert.ok(c.setup && c.last, `${c.id} has no words`);
    assert.strictEqual(c.times.length, `${c.setup} ${c.last}`.split(' ').length, `${c.id}: one time for each word`);
    assert.ok(c.times.every((t, i) => t >= (c.times[i - 1] || 0) && t < c.seconds * 100), `${c.id}: words in order`);
  }
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), clips.map(c => c.file).sort());
});

test('a joke gets its own clip, and other jokes get none', () => {
  assert.strictEqual(audioFor({ external_id: clips[0].id }).url, `/audio/${clips[0].file}`);
  assert.strictEqual(audioFor({ external_id: null }), null);
  assert.strictEqual(audioFor({ external_id: 'wocka_0' }), null);
});

test('voices are compared by how often their jokes are heard to the end, once there are enough presses', () => {
  const { voiceTotals } = require('../joke-audio');
  const names = [...new Set(clips.map(c => c.voice))];
  const one = v => clips.find(c => c.voice === v).id;
  const [a, b, c] = names;
  const t = voiceTotals([
    { external_id: one(a), presses: 40, finished: 10 },
    { external_id: one(b), presses: 20, finished: 15 },
    { external_id: one(c), presses: 2, finished: 2 },
    { external_id: 'not-recorded', presses: 9, finished: 9 },
  ]);
  assert.deepStrictEqual(t.slice(0, 3).map(v => [v.voice, v.share, v.enough]), [[b, 75, true], [a, 25, true], [c, 100, false]]);
  assert.strictEqual(t.length, names.length);
  assert.strictEqual(t.reduce((n, v) => n + v.jokes, 0), clips.length);
  assert.strictEqual(t.at(-1).share, null);
});

test('the pictures for a recording exist, none is left over, and a recording without them still works', () => {
  const pics = require('../joke-pics.json');
  const ids = new Set(clips.map(c => c.id));
  const used = new Set();
  for (const [id, two] of Object.entries(pics)) {
    assert.ok(ids.has(id), `${id} has no recording`);
    assert.strictEqual(two.length, 2, id);
    two.forEach(p => used.add(`${p}.webp`));
    assert.deepStrictEqual(audioFor({ external_id: id }).pics, two);
  }
  assert.deepStrictEqual(fs.readdirSync(path.join(__dirname, '../public/pics')).sort(), [...used].sort());
  const without = clips.find(c => !pics[c.id]);
  if (without) assert.ok(!('pics' in audioFor({ external_id: without.id })));
});
