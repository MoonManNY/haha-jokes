// The picture that messaging apps show with a shared link (1200×630). It has the setup only, so
// people open the link for the punchline.
const path = require('path');
const { Resvg } = require('@resvg/resvg-js');

const { HAHA } = require('./brands');

// Bundled because the server has no fonts we can rely on
const FONTS = ['Lato_400Regular.ttf', 'Lato_700Bold.ttf', 'Lato_700Bold_Italic.ttf']
  .map(f => path.join(__dirname, 'fonts', f));

// Imported jokes can contain entities, which would show as they are
const plain = s => String(s || '').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function wrap(text, maxChars) {
  const lines = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + ' ' + word).length <= maxChars) lines[lines.length - 1] += ' ' + word;
    else lines.push(word);
  }
  return lines;
}

// The biggest text that fits. Long setups are cut at the smallest size.
const SIZES = [[72, 27, 3], [58, 34, 4], [46, 43, 5], [38, 52, 7]]; // font size, characters per line, lines
function layOut(text) {
  for (const [size, chars, max] of SIZES) {
    const lines = wrap(text, chars);
    if (lines.length <= max) return { size, lines };
  }
  const [size, chars, max] = SIZES[SIZES.length - 1];
  const lines = wrap(text, chars).slice(0, max);
  lines[max - 1] = lines[max - 1].replace(/[\s.,;:!?-]+$/, '') + '…';
  return { size, lines };
}

const FACE = `<circle cx="50" cy="50" r="48" fill="#ffcf4a"/>
  <path d="M20 42q10-14 20 0M60 42q10-14 20 0" fill="none" stroke="#3a2410" stroke-width="6" stroke-linecap="round"/>
  <path d="M20 54h60a30 32 0 0 1-60 0z" fill="#3a2410"/><path d="M33 78a17 12 0 0 1 34 0a30 30 0 0 1-34 0z" fill="#ff3c6e"/>
  <path d="M26 54h48v7h-48z" fill="#fff"/>`;

function shareSvg(joke, brand = HAHA) {
  const { size, lines } = layOut(joke.is_nsfw ? 'This joke is for adults.' : plain(joke.story));
  const step = size * 1.28;
  const top = 312 - (lines.length - 1) * step / 2 + size * 0.35;
  const text = lines.map((l, i) =>
    `<text x="80" y="${(top + i * step).toFixed(1)}" font-size="${size}" font-weight="bold" fill="#fff">${esc(l)}</text>`).join('');
  const button = joke.is_nsfw ? 'Open it if you are 18 or older' : joke.punchline === '' ? 'Tap to read it all' : 'Tap for the punchline';
  const width = joke.is_nsfw ? 500 : 384;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" font-family="Lato">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">${brand === HAHA ? '<stop offset="0" stop-color="#2a1650"/><stop offset=".55" stop-color="#15152a"/><stop offset="1" stop-color="#3b1030"/>' : '<stop offset="0" stop-color="#245a61"/><stop offset="1" stop-color="#1f4c52"/>'}</linearGradient>
    <linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7b61ff"/><stop offset=".5" stop-color="#ff3c6e"/><stop offset="1" stop-color="#ffb347"/></linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="12" fill="${brand === HAHA ? 'url(#bar)' : '#f6c915'}"/>
  ${brand === HAHA ? `<g transform="translate(80 48) scale(.72)">${FACE}</g>` : ''}
  <text x="${brand === HAHA ? 170 : 80}" y="100" font-size="44" font-weight="bold" fill="#fff">${brand.name}</text>
  ${text}
  <rect x="80" y="516" width="${width}" height="68" rx="34" fill="${brand === HAHA ? '#ff3c6e' : '#b8262b'}"/>
  <text x="${80 + width / 2}" y="560" font-size="30" font-weight="bold" fill="#fff" text-anchor="middle">${button}</text>
</svg>`;
}

function shareImage(joke, brand) {
  return new Resvg(shareSvg(joke, brand), {
    font: { loadSystemFonts: false, fontFiles: FONTS, defaultFontFamily: 'Lato' }
  }).render().asPng();
}

module.exports = { shareImage, layOut, plain };
