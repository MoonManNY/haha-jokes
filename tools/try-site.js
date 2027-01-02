// Tries the site as a visitor would and says what is wrong: node tools/try-site.js [address]
// It only reads. Runs on every change (on a copy with its own database) and every day on the live site.
const site = (process.argv[2] || 'https://haha-jokes-production.up.railway.app').replace(/\/+$/, '');
const live = site.startsWith('https');
const problems = [];
let done = 0, slowest = [0, ''];

async function ask(path, options) {
  const start = Date.now();
  const res = await fetch(site + path, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...options });
  const body = Buffer.from(await res.arrayBuffer());
  const ms = Date.now() - start;
  if (ms > slowest[0]) slowest = [ms, path];
  return { status: res.status, headers: res.headers, text: body.toString(), size: body.length, json: () => JSON.parse(body) };
}
async function check(name, work) {
  done++;
  try { const wrong = await work(); if (wrong) problems.push(`${name}: ${wrong}`); }
  catch (e) { problems.push(`${name}: ${e.message}`); }
}
const page = (path, words) => check(path, async () => {
  const r = await ask(path);
  if (r.status !== 200) return `answered ${r.status}`;
  if (/\bundefined\b<|\[object Object\]|\$\{\w/.test(r.text.replace(/<script[\s\S]*?<\/script>/g, ''))) return 'shows code instead of words';
  if (!words.test(r.text)) return 'the expected words are missing';
});
const plain = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

(async () => {
  const jokes = [];
  await check('number of jokes', async () => {
    const { total } = (await ask('/api/count')).json();
    if (!(total >= (live ? 5000 : 100))) return `only ${total}`;
  });
  for (let i = 0; i < 5; i++) await check('next joke', async () => {
    const r = await ask(`/api/jokes/next?not=${jokes.map(j => j.id).join(',')}`), joke = r.json();
    if (r.status !== 200 || !joke.id || !joke.story) return `no joke (${r.status})`;
    if ('quality' in joke || 'external_id' in joke) return 'shows our own rating or ids';
    if (joke.is_nsfw) return `joke ${joke.id} is 18+ and came without asking for it`;
    if (jokes.some(j => j.id === joke.id)) return `joke ${joke.id} came twice`;
    jokes.push(joke);
  });
  await page('/', /HaHa/i);
  await page('/daily', /joke/i);
  await page('/jokes', /joke/i);
  await page('/dad', /dad/i);
  await page('/dad/nonstop', /dad/i);
  await check('the lunch box notes as a PDF', async () => {
    const r = await ask('/api/dad/lunch-notes.pdf');
    if (r.status !== 200 || !r.text.startsWith('%PDF-')) return `answered ${r.status}, and no PDF`;
  });
  await page('/privacy', /privacy/i);
  for (const joke of jokes.slice(0, 2)) await check(`/share/${joke.id}`, async () => {
    const r = await ask(`/share/${joke.id}`);
    if (r.status !== 200) return `answered ${r.status}`;
    const told = [...r.text.matchAll(/<meta[^>]+content="([^"]*)"/g)].map(m => plain(m[1])).join(' | ');
    if (joke.punchline?.length > 20 && told.includes(plain(joke.punchline))) return 'the description gives away the punchline';
  });
  await check('search', async () => { if (!(await ask('/api/jokes/search?q=dog')).json().length) return 'finds nothing for "dog"'; });
  await check('recording', async () => {
    const found = (await ask('/api/jokes/search?q=doctor')).json().find(j => j.audio);
    if (!found) return live ? 'no joke with one' : null;
    const url = typeof found.audio === 'string' ? found.audio : found.audio.url || found.audio.src;
    if (!url) return 'has no address';
    const r = await ask(url.startsWith('/') ? url : `/${url}`, { headers: { Range: 'bytes=0-999' } });
    if (r.status !== 206 || r.size !== 1000) return `answered ${r.status}`;
  });
  await check('sitemap', async () => { if (!(await ask('/sitemap.xml')).text.includes('<url>')) return 'is empty'; });
  await check('admin page', async () => { const r = await ask('/admin.html'); if (r.status !== 401) return `opens without a password (${r.status})`; });
  await check('admin lists', async () => { const r = await ask('/api/admin/subscribers'); if (r.status !== 401) return `opens without a password (${r.status})`; });
  await check('LaughDad dashboard', async () => {
    for (const path of ['/admin/laughdad', '/api/admin/laughdad']) { const r = await ask(path); if (r.status !== 401) return `${path} opens without a password (${r.status})`; }
    if (live || !process.env.ADMIN_PASSWORD) return;
    const r = await ask('/api/admin/laughdad?days=30', { headers: { Authorization: 'Basic ' + Buffer.from('test:' + process.env.ADMIN_PASSWORD).toString('base64') } });
    if (r.status !== 200 || r.json().days !== 30) return `has no numbers (${r.status})`;
  });
  await check('admin changes from another site', async () => {
    const r = await ask('/api/admin/stats', { method: 'POST', headers: { Origin: 'https://example.com' } });
    if (r.status !== 403 && r.status !== 401) return `are not refused (${r.status})`;
  });
  await check('browser protections', async () => { const h = (await ask('/')).headers; if (!h.get('content-security-policy')) return 'are missing'; });
  await check('speed', async () => { if (slowest[0] > 3000) return `${slowest[1]} took ${(slowest[0] / 1000).toFixed(1)} seconds`; });

  console.log(`${done - problems.length} of ${done} checks fine. Slowest answer: ${slowest[1]}, ${slowest[0]} ms.`);
  for (const p of problems) console.log(`WRONG  ${p}`);
  process.exitCode = problems.length ? 1 : 0;
})();
