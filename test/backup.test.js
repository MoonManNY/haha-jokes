const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const { FORMAT, driveScript } = require('../backup');
const { readBackup } = require('../restore-backup');

const save = (t, bytes) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'backup-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  const file = path.join(dir, 'copy.gz');
  fs.writeFileSync(file, bytes);
  return file;
};
const copy = ({ rows = ['{"id":1,"story":"a\\tb\\nc 😂"}', '{"id":2,"story":"d"}'], count = 2, end = true } = {}) => zlib.gzipSync([
  JSON.stringify({ format: FORMAT, made: '2026-12-31T00:00:00.000Z', tables: [{ name: 'jokes', columns: ['id', 'story'] }] }),
  ...rows.map(r => `jokes\t${r}`),
  ...(end ? [JSON.stringify({ end: true, counts: { jokes: count } })] : [])
].join('\n') + '\n');

test('reads every row of a complete backup', async t => {
  const got = [];
  const { counts } = await readBackup(save(t, copy()), async (table, rows) => got.push(...rows.map(r => [table, JSON.parse(r).story])));
  assert.deepStrictEqual(got, [['jokes', 'a\tb\nc 😂'], ['jokes', 'd']]);
  assert.deepStrictEqual(counts, { jokes: 2 });
});

test('refuses a backup that is cut off, short or something else', async t => {
  const whole = copy({ rows: Array.from({ length: 2000 }, (_, i) => `{"id":${i},"story":"${Math.sin(i)}"}`), count: 2000 });
  await assert.rejects(readBackup(save(t, whole.subarray(0, whole.length / 2))));
  await assert.rejects(readBackup(save(t, copy({ end: false }))), /not complete/);
  await assert.rejects(readBackup(save(t, copy({ count: 3 }))), /should have 3 rows/);
  await assert.rejects(readBackup(save(t, zlib.gzipSync('{"format":"x"}\n'))), /not a HaHa/);
});

test('the Google Drive script keeps 14 days and the first copy of each month, and leaves other files alone', () => {
  const day = ago => new Date(Date.now() - ago * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  const days = Array.from({ length: 500 }, (_, i) => day(i));
  const files = [...new Set(days)].map(d => `haha-backup-${d}.jsonl.gz`).concat('my own file.txt').map(name => ({
    getName: () => name, getId: () => name, setTrashed() { this.gone = true; }
  }));
  let i = 0;
  const folder = { getFiles: () => ({ hasNext: () => i < files.length, next: () => files[i++] }) };
  vm.runInNewContext(`${driveScript('https://example.com', 'abc')}\ntidy(folder, 'newest')`, {
    folder, Utilities: { formatDate: d => d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) }
  });
  const kept = files.filter(f => !f.gone).map(f => f.getName());
  for (let d = 0; d <= 14; d++) assert.ok(kept.includes(`haha-backup-${day(d)}.jsonl.gz`));
  assert.ok(kept.includes('my own file.txt'));
  assert.ok(kept.length >= 15 + 11 && kept.length <= 15 + 14, `${kept.length} files kept`);
});
