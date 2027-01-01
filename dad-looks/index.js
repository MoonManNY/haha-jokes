// The looks of the dad pages (/dad and everything under it, which is all of LaughDad.com). A look is only clothes:
// the jokes, ratings, logins, emails and everything the page does stay in dad.js, dad-rooms.js, dad-subjects.js,
// nonstop.js and public/dad-files, and are the same in every look. Which one a visitor gets: switch.js.
//
// To add one: a file here with the drawings and a few words, public/dad-files/looks/<id>.css, and a line in LOOKS.
//   name     on the admin page and under the pages, after "Dad can also tell them"
//   color    the bar of a phone's browser. fonts: what loads first, in public/dad-files, the one for headlines last
//   place    after "There's no signal". back: the link to the front page. chest: the line above all the jokes
//   script   true if the look has a small script of its own, public/dad-files/looks/<id>.js, for things only it does
//   DAD, MOM photos in a div (straight.js), or a drawing of 320 by 420, the face in the same place and with the same class names as in dad-drawings.js: moods, the
//            mouth that follows the voice, and the close-ups depend on them. Dad's patterns have ids that start with "flannel".
//   FACE     his head alone, as an svg, for a look with photos. A drawing is zoomed in on instead
//   WALL     scenery on the stage
// The stylesheet comes after all others. Most of it is other values for the names at the top of dad.css. It leaves
// alone what hides a punchline or a part of the page (data-phase, hidden, .tipping), and printing.
// test/dad-looks.test.js checks all this.
const { DAD, MOM, TOOLS, SOCKET } = require('../dad-drawings');

const GARAGE = { id: 'garage', name: 'In the garage', color: '#1f4c52', fonts: ['zilla', 'alfa'], DAD, MOM, WALL: TOOLS + SOCKET,
  place: 'in the garage', back: 'Back to the garage', chest: 'Sorted by subject, in the one tool chest nobody else may open. Go ahead.' };
const LOOKS = Object.fromEntries([GARAGE, require('./straight')].map(l => [l.id, l]));
const isLook = id => Object.hasOwn(LOOKS, id);

// What a page gets: the look, and how the visitor came to it. how: given (by chance), picked (by themselves) or
// try (not open to visitors). others: the looks to offer under the page.
const wear = (id, how, others = []) => ({ ...LOOKS[id], how, others: others.filter(o => o !== id), attrs: ` data-dad-look="${id}" data-how="${how}"` });

const lookHead = look => look.id === 'garage' ? '' : `\n<link rel="stylesheet" href="/dad-files/looks/${look.id}.css"/>${look.script ? `\n<script src="/dad-files/looks/${look.id}.js" defer></script>` : ''}`;
// Dad's head. id: several on one page can't share the pattern of his shirt. zoom: the part of the drawing to show
const faceOf = (look, zoom, id) => look.FACE || (id ? look.DAD.replaceAll('flannel', `flannel-${id}`) : look.DAD).replace('viewBox="0 0 320 420"', `viewBox="${zoom}"`);
const lookFooter = (look, home) => !look.others?.length ? '' : `<p class="looks">${look.how === 'try' ? 'Only you see this look. The others: ' : 'Dad can also tell them: '}${look.others
  .map(id => `<a href="${home}?look=${id}" rel="nofollow">${LOOKS[id].name}</a>`).join(' ')}</p>\n`;

// A page that is a file, in a look
const dress = (html, look) => html.replace('<html lang="en">', `<html lang="en"${look.attrs || ''}>`).replace(/(<meta name="theme-color" content=")[^"]*/, `$1${look.color}`).replace('</head>', () => `${lookHead(look).trim()}\n</head>`);

module.exports = { LOOKS, GARAGE, isLook, wear, lookHead, lookFooter, faceOf, dress };
