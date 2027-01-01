const test = require('node:test');
const assert = require('node:assert');
const back = require('../put-back');
const edits = require('../hand-edits');
const scans = require('../joke-scans.json');

test('a joke that is put back has been read, and is not hidden by hand at the same time', () => {
  for (const { id, source, at } of back) {
    assert.ok(source && !Number.isNaN(Date.parse(at)), id);
    assert.ok(scans.some(s => s.id === id), `${id} has no record in joke-scans.json`);
    assert.ok(!edits.some(e => e.id === id && e.hide), `${id} is also hidden in hand-edits.js`);
  }
});
