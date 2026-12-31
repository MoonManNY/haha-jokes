const test = require('node:test');
const assert = require('node:assert');
const { audioIds, audioFor, clips } = require('../joke-audio');

test('the audio filter has every joke with a recording, once', () => {
  assert.strictEqual(audioIds.length, clips.length);
  assert.ok(audioIds.every(id => audioFor({ external_id: id })));
});
