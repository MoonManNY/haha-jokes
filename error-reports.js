// Tells Better Stack when something breaks, on the server or in a visitor's browser.
// Off unless BETTERSTACK_ERRORS_DSN is set. The browser reports to our own server (public/oops.js), which
// passes on only what is built here: never an address, a session id, an IP address or a login link.
const crypto = require('crypto');

const MAX_PER_HOUR = 200, MAX_SAME_PER_HOUR = 10; // one broken page must not use up the free plan
let hour = 0, sent = 0, same = new Map();

function target() {
  try {
    const dsn = new URL(process.env.BETTERSTACK_ERRORS_DSN);
    return { key: dsn.username, url: `${dsn.origin}/api/${dsn.pathname.replace(/^\/+|\/+$/g, '')}/envelope/` };
  } catch (e) { return null; }
}

// Emails, tokens in links and session ids are replaced, and anything after ? or # in an address is cut
function scrub(text, max = 500) {
  return String(text ?? '').slice(0, max * 4)
    .replace(/[^\s@<>()"'=,;:/]+(@|%40)[^\s@<>()"'=,;:/]+\.[a-z]{2,}/gi, '[email]')
    .replace(/((?:https?:\/\/|\/)[^\s?#"']*)[?#][^\s"':)]*/g, '$1')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27}\b/gi, '[id]')
    .replace(/(?<![\w-])(?=[\w-]*\d)[\w-]{20,}(?![\w-])/g, '[id]')
    .slice(0, max);
}

// Chrome and Node write "at name (file:1:2)", Safari and Firefox "name@file:1:2"
function frames(stack) {
  const list = [];
  for (const line of String(stack ?? '').slice(0, 10000).split('\n')) {
    const m = /^\s*at (?:async )?(?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/.exec(line) || /^([^@]*)@(.+?):(\d+):(\d+)$/.exec(line);
    if (!m) continue;
    const file = scrub(m[2].replace(__dirname + '/', ''), 200);
    list.push({ function: scrub(m[1] || '?', 100), filename: file, lineno: +m[3], colno: +m[4], in_app: !/node_modules|^node:/.test(file) });
  }
  return list.slice(0, 30).reverse(); // newest last
}

// where: which part of the site, such as "POST /api/subscribe". Never throws.
async function report(error, { where, platform = 'node', tags = {}, extra } = {}) {
  try {
    const to = target();
    if (!to) return false;
    const type = scrub(error?.name || 'Error', 60);
    const message = scrub(error?.message ?? error);
    const now = Math.floor(Date.now() / 3600e3);
    if (now !== hour) { hour = now; sent = 0; same = new Map(); }
    const key = `${type}:${message}:${where}`;
    const times = (same.get(key) || 0) + 1;
    if (sent >= MAX_PER_HOUR || times > MAX_SAME_PER_HOUR) return false;
    sent++; same.set(key, times);

    const stack = frames(error?.stack);
    const id = crypto.randomUUID().replace(/-/g, '');
    const event = {
      event_id: id, timestamp: Date.now() / 1000, platform, level: 'error',
      environment: process.env.RAILWAY_ENVIRONMENT_NAME || 'development',
      release: process.env.RAILWAY_GIT_COMMIT_SHA,
      ...(where && { transaction: scrub(where, 200) }), tags, extra,
      exception: { values: [{ type, value: message, ...(stack.length && { stacktrace: { frames: stack } }) }] }
    };
    const res = await fetch(to.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=haha-jokes/1.0, sentry_key=${to.key}`
      },
      body: [{ event_id: id, sent_at: new Date().toISOString() }, { type: 'event' }, event].map(o => JSON.stringify(o)).join('\n') + '\n',
      signal: AbortSignal.timeout(5000)
    });
    if (!res.ok) console.warn(`[Errors] Better Stack answered ${res.status}`);
    return res.ok;
  } catch (e) {
    console.warn('[Errors] Could not reach Better Stack:', e.message);
    return false;
  }
}

// Reports every answer that says the server failed. A route can put the real error in res.locals.error
// when the visitor gets a friendlier text.
function watchAnswers(req, res, next) {
  const json = res.json;
  res.json = function (body) {
    if (res.statusCode >= 500 && body?.error) res.locals.shown = body.error;
    return json.call(this, body);
  };
  res.on('finish', () => {
    if (res.statusCode < 500) return;
    const where = `${req.method} ${req.route && typeof req.route.path === 'string' ? req.route.path : req.path}`;
    const known = res.locals.error;
    report(known || { name: 'ServerError', message: `${where}: ${res.locals.shown || res.statusCode}` },
      { where, tags: { side: 'server', status: String(res.statusCode) } });
  });
  next();
}

// Things that go wrong in browsers without anything being broken here: a lost connection, a tab closed
// halfway, sound that needs a tap first, and add-ons the visitor installed.
const NOT_OURS = /failed to fetch|load failed|networkerror|network connection|fetch is aborted|restarting\. please|^script error|ResizeObserver loop|the play\(\) request|not allowed by the user agent/i;

function browserError(body, agent = '') {
  const { name, message, stack, page, look } = body || {};
  if (typeof message !== 'string' || !message) return null;
  if (name === 'AbortError' || name === 'NotAllowedError' || NOT_OURS.test(message) || /-extension:\/\//.test(stack)) return null;
  const device = /iPhone|iPad/.test(agent) ? 'iPhone or iPad' : /Android/.test(agent) ? 'Android' : 'computer';
  const browser = (/Edg|OPR|SamsungBrowser|Firefox|FxiOS|CriOS|Chrome|Safari/.exec(agent) || ['other'])[0];
  return [
    { name: typeof name === 'string' ? name : 'Error', message, stack: typeof stack === 'string' ? stack : '' },
    { where: `page ${typeof page === 'string' ? page : '/'}`, platform: 'javascript',
      tags: { side: 'browser', device, browser, look: /^\w{1,20}$/.test(look) ? look : 'none' }, extra: { userAgent: scrub(agent, 300) } }
  ];
}

module.exports = { report, watchAnswers, browserError, scrub, frames };
