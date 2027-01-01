// How Claude's twice-daily run proves to the site that it is the run. It signs each request with a private key
// that only the project's own files hold. The public key below can check a signature but never make one, so it
// may be read by anyone. There is no password, and nothing to set in Railway.
//
// A signature is good for one address, one body and five minutes. tools/run.js makes them.
// To replace the key: node tools/run.js new-key, then put the line it prints below.
const crypto = require('crypto');

const PUBLIC_KEY = 'MCowBQYDK2VwAyEACCzRVzsCnme+/76KEMbN5lFVyOOGGiS/yrJKLg7739Q=';
const GOOD_FOR = 5 * 60 * 1000;

const signedText = (method, url, body, time) =>
  `${method} ${url}\n${time}\n${crypto.createHash('sha256').update(JSON.stringify(body || {})).digest('hex')}`;

const sign = (privateKey, method, url, body, time = Date.now()) =>
  `${time}.${crypto.sign(null, Buffer.from(signedText(method, url, body, time)), privateKey).toString('base64url')}`;

const readKey = key => crypto.createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
const publicKey = readKey(PUBLIC_KEY);

// key: only for the tests
function isRun(req, key = publicKey) {
  const [, time, signature] = /^(\d{13})\.([\w-]{86})$/.exec(req.headers['x-haha-run'] || '') || [];
  if (!signature || Math.abs(Date.now() - time) > GOOD_FOR) return false;
  return crypto.verify(null, Buffer.from(signedText(req.method, req.originalUrl, req.body, time)), key, Buffer.from(signature, 'base64url'));
}

function runOnly(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (isRun(req)) return next();
  res.status(403).json({ error: 'Only for the daily run' });
}

module.exports = { sign, isRun, runOnly, readKey };
