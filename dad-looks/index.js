// The looks of the dad pages (/dad and everything under it, which is all of LaughDad.com). A look is only clothes:
// the jokes, ratings, logins, emails and everything the page does stay in dad.js, dad-rooms.js, dad-subjects.js,
// nonstop.js and public/dad-files, and are the same in every look. Which one a visitor gets: switch.js.
//
// To add one: a file here with the drawings and a few words, public/dad-files/looks/<id>.css, and a line in LOOKS.
//   name     on the admin page and under the pages, after "Dad can also tell them"
//   color    the bar of a phone's browser. fonts: what loads first, in public/dad-files, the one for headlines last
//   place    after "There's no signal". back: the link to the front page. chest: the line above all the jokes
//   DAD, MOM 320 by 420, the face in the same place and with the same class names as in dad-drawings.js: moods, the
//            mouth that follows the voice, and the close-ups depend on them. Dad's patterns have ids that start with "flannel".
//   WALL     scenery on the stage
// The stylesheet comes after all others. Most of it is other values for the names at the top of dad.css. It leaves
// alone what hides a punchline or a part of the page (data-phase, hidden, .tipping), and printing.
// test/dad-looks.test.js checks all this.
const { DAD, MOM, TOOLS, SOCKET } = require('../dad-drawings');

const GARAGE = { id: 'garage', name: 'In the garage', color: '#1f4c52', fonts: ['zilla', 'alfa'], DAD, MOM, WALL: TOOLS + SOCKET,
  place: 'in the garage', back: 'Back to the garage', chest: 'Sorted by subject, in the one tool chest nobody else may open. Go ahead.' };
const LOOKS = Object.fromEntries([GARAGE, require('./backyard'), require('./comics'), require('./show')].map(l => [l.id, l]));
const isLook = id => Object.hasOwn(LOOKS, id);

// What a page gets: the look, and how the visitor came to it. how: given (by chance), picked (by themselves) or
// try (not open to visitors). others: the looks to offer under the page.
const wear = (id, how, others = []) => ({ ...LOOKS[id], how, others: others.filter(o => o !== id), attrs: ` data-dad-look="${id}" data-how="${how}"` });

const lookHead = look => look.id === 'garage' ? '' : `\n<link rel="stylesheet" href="/dad-files/looks/${look.id}.css"/>`;
const lookFooter = (look, home) => !look.others?.length ? '' : `<p class="looks">${look.how === 'try' ? 'Only you see this look. The others: ' : 'Dad can also tell them: '}${look.others
  .map(id => `<a href="${home}?look=${id}" rel="nofollow">${LOOKS[id].name}</a>`).join(' ')}</p>\n`;

// A page that is a file, in a look
const dress = (html, look) => html.replace('<html lang="en">', `<html lang="en"${look.attrs || ''}>`).replace(/(<meta name="theme-color" content=")[^"]*/, `$1${look.color}`).replace('</head>', () => `${lookHead(look).trim()}\n</head>`);

module.exports = { LOOKS, GARAGE, isLook, wear, lookHead, lookFooter, dress };
