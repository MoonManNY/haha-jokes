// The same app answers at two front doors. HaHa.com has everything. LaughDad.com shows only the dad pages and
// never mentions HaHa.com (John, January 1, 2027), so whatever a visitor can see there takes its name, its
// addresses and its looks from here. Jokes, ratings and logins are shared.
const fs = require('fs');
const path = require('path');

const HAHA = { id: 'haha', name: 'HaHa.com', dad: '/dad', nonstop: '/dad/nonstop', car: '/dad/car', game: '/dad/game', icon: '/icon.svg', touchIcon: '/icons/apple-touch-icon.png',
  sharePicture: '/dad-files/share.png', nonstopPicture: '/dad-files/nonstop.png' };
const LAUGHDAD = { id: 'laughdad', name: 'LaughDad.com', site: 'https://www.laughdad.com', dad: '/', nonstop: '/nonstop', car: '/car', game: '/game',
  icon: '/dad-files/icon.svg', touchIcon: '/dad-files/icon-180.png',
  sharePicture: '/dad-files/share-laughdad.png', nonstopPicture: '/dad-files/nonstop-laughdad.png',
  from: 'LaughDad.com <dad@mail.laughdad.com>' }; // this address is verified in Resend

const brandOf = req => /^(www\.)?laughdad\.com$/i.test(req.hostname || '') ? LAUGHDAD : HAHA;

// The pages about one subject (dad-subjects.js), such as /animal-dad-jokes. Whether one exists is decided there.
const SUBJECT = /^\/([a-z]+-dad-jokes|dad-jokes-for-[a-z]+)$/;

// An address that doesn't exist. Google wants to hear that, instead of being sent to the front page.
const LOST = fs.readFileSync(path.join(__dirname, 'public/dad-files/lost.html'), 'utf8');
const lost = res => res.status(404).type('html').send(LOST);

// What LaughDad.com answers to. Anything else would show HaHa.com.
// google....html is how Google Search Console checks that the site is ours. It has to stay (public/).
const PAGES = /^\/(google[0-9a-f]{16}\.html|privacy|robots\.txt|sitemap\.xml|(keep|oops|counter|privacy|comment)\.js|(dad-files|audio|video|pics)\/.+|email\/dad\.png|login\/[^/]+|unsubscribe\/(friend|daily)\/[^/]+)$/;
const API = /^\/api\/(dad\/(me|heard|joke|more|day|daily|lunch-notes\.pdf)|jokes\/\d+\/(rate|listen|why|email|og-image)|joke-emails\/[^/]+(\/answer)?|login(\/redeem)?|me(\/friends)?|nickname|seen(\/erase)?|oops|count|comment)$/;

function laughDadOnly(req, res, next) {
  if (brandOf(req) !== LAUGHDAD) return next();
  const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '', reads = ['GET', 'HEAD'].includes(req.method);
  if (reads && !/^www\./i.test(req.hostname)) return res.redirect(301, LAUGHDAD.site + req.url);
  if (reads && req.path === '/dad') return res.redirect(301, '/' + query);
  if (reads && (/^\/dad\/(nonstop|car|game)$/.test(req.path) || (req.path.startsWith('/dad/') && SUBJECT.test(req.path.slice(4))))) return res.redirect(301, req.path.slice(4) + query);
  if (reads && /^\/(dad-?jokes|jokes)$/.test(req.path)) return res.redirect(301, '/' + query);
  // The dad pages live at /dad inside the app
  if (reads && req.path === '/') req.url = '/dad' + query;
  else if (reads && (/^\/(nonstop|car|game)$/.test(req.path) || SUBJECT.test(req.path))) req.url = '/dad' + req.path + query;
  else if (reads && req.path === '/privacy') req.url = '/dad-files/privacy.html';
  else if (!PAGES.test(req.path) && !API.test(req.path)) {
    return reads && !/^\/api\/|\./.test(req.path) ? lost(res) : res.status(404).type('text/plain').send('Not found');
  }
  next();
}

module.exports = { HAHA, LAUGHDAD, brandOf, laughDadOnly, lost };
