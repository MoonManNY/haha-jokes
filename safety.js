// Protections every answer of the site gets. Browsers only use them when a site asks for it.
const OOPS = 'Something went wrong. Please try again.';

function safeHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    // Other sites can't show ours inside a frame. Scripts aren't limited here: many buttons have theirs inside the page
    'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'"
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
}

// A change on the admin page has to come from our own pages. The browser itself says where a request comes
// from, and a page can't change that. Tools without a browser send neither line and still need the password.
function fromOurPages(req) {
  const site = req.get('sec-fetch-site');
  if (site) return site === 'same-origin' || site === 'none';
  const origin = req.get('origin');
  if (!origin) return true;
  try { return new URL(origin).host === req.get('host'); } catch (e) { return false; }
}
function ownPagesOnly(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || fromOurPages(req)) return next();
  res.status(403).json({ error: 'This only works from the site itself' });
}

// Visitors get a general text when something fails. A route that already wrote a text for visitors keeps the
// real error in res.locals.error. Has to come before watchAnswers, which then still sees the real one.
function hideErrors(req, res, next) {
  const json = res.json;
  res.json = function (body) {
    const raw = res.statusCode === 500 && body?.error && !res.locals.error && !req.path.startsWith('/api/admin');
    return json.call(this, raw ? { ...body, error: OOPS } : body);
  };
  next();
}

// The last stop for an error no route caught, such as a request that isn't real JSON
function lastStop(err, _req, res, next) {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 600 ? err.status : 500;
  res.status(status);
  if (status >= 500) res.locals.error = err;
  res.json({ error: OOPS });
}

// Recordings, videos and pictures never change: a new version gets a new name. So the browser can keep them
// and doesn't ask again on every play.
// "private" keeps videos out of shared copies, because some are for members only.
const KEEP = /\/public\/(audio|pics|dad-files\/pics)\/|\.woff2$/, MEMBERS = /\/public\/video\//;
function keepFiles(res, file) {
  const name = file.replace(/\\/g, '/'), video = MEMBERS.test(name);
  if (video || KEEP.test(name)) res.set('Cache-Control', `${video ? 'private' : 'public'}, max-age=2592000`);
}

module.exports = { safeHeaders, ownPagesOnly, fromOurPages, hideErrors, lastStop, keepFiles, OOPS };
