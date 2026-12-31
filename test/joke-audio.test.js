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
