// What the twice-daily run uses to talk to the site (see run-access.js). The key is in the project's files.
//   node tools/run.js get /api/jokes/ai-notes    prints what that address answers
//   node tools/run.js answers                    sends the answers in joke-fixes.json to the site
//   node tools/run.js new-key                    makes a new key and prints the line for run-access.js
// SITE and RUN_KEY_FILE can point to a practice copy.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { sign } = require('../run-access');

const SITE = process.env.SITE || 'https://haha-jokes-production.up.railway.app';
const KEY_FILE = process.env.RUN_KEY_FILE || '/mnt/project-files/daily-run/run-key.pem';
const AT_ONCE = 5; // the site takes 100 KB at a time

async function ask(method, url, body) {
  const res = await fetch(SITE + url, {
    method,
    headers: { 'X-HaHa-Run': sign(fs.readFileSync(KEY_FILE), method, url, body), 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(20000)
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${text.slice(0, 200)}`);
  return JSON.parse(text);
}

async function main([what, url]) {
  if (what === 'get' && url) return console.log(JSON.stringify(await ask('GET', url)));
  if (what === 'answers') {
    const all = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'joke-fixes.json')));
    let stored = 0;
    for (let i = 0; i < all.length; i += AT_ONCE) stored += (await ask('POST', '/api/run/answers', { answers: all.slice(i, i + AT_ONCE) })).stored;
    return console.log(`Sent ${all.length} answers, ${stored} were new`);
  }
  if (what === 'new-key') {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    fs.writeFileSync(KEY_FILE, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
    return console.log(`const PUBLIC_KEY = '${publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}';`);
  }
  throw new Error('Say get <address>, answers or new-key');
}

main(process.argv.slice(2)).catch(e => { console.error(e.message); process.exit(1); });
