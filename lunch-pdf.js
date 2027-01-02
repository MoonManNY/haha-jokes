// The lunch box notes as a PDF, to save and print somewhere else. The same sheet as the Print button makes
// (lunchNote in dad.js, .slip in public/dad-files/dad.css), so a change to the looks there belongs here too.
// The page is US Letter, with room enough around the notes to print on A4 as well.
const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const { plain } = require('./share-image');

const file = f => fs.readFileSync(path.join(__dirname, 'fonts', f)); // the fonts of the page, as files that fit in a PDF
const FONTS = { alfa: file('AlfaSlabOne.ttf'), zilla: file('ZillaSlab-Medium.ttf'), bold: file('ZillaSlab-Bold.ttf') };
// Dad as he looks on the notes, drawn from the page (without his arms). Make it again if he gets a new shirt.
const DAD = file('lunch-dad.png');
const COLORS = [['#b8262b', '#8f1a20'], ['#1f6a73', '#154b52'], ['#22508a', '#173862'], ['#a3500c', '#743806'], ['#2f6b34', '#1f4a24'], ['#7a3274', '#54204f']];

const em = 3.8 * 72 / 25.4, WIDE = 24.5 * em, HIGH = 21.5 * em;

// The biggest size, from the largest down, at which the text fits the box. Centered in it from top to bottom.
function fit(doc, text, font, sizes, { x, y, w, h, line, align = 'left' }) {
  let size, high;
  for (size of sizes) {
    doc.font(font).fontSize(size);
    const lineGap = size * line - doc.currentLineHeight();
    high = doc.heightOfString(text, { width: w, lineGap });
    if (high <= h && text.split(/\s+/).every(word => doc.widthOfString(word) <= w)) break;
  }
  const lineGap = size * line - doc.currentLineHeight();
  // As narrow as it can be without needing another line, so that no word is left alone on the last one
  let narrow = w;
  if (align === 'center') while (narrow > w * .5 && doc.heightOfString(text, { width: narrow - em / 2, lineGap }) <= high + .1) narrow -= em / 2;
  doc.text(text, x + (w - narrow) / 2, y + (h - high) / 2, { width: narrow, lineGap, align });
}

function plaid(doc, x, y, [a, b]) {
  const high = 1.1 * em;
  doc.save().rect(x, y, WIDE, high).clip();
  doc.rect(x, y, WIDE, high).fill(a).rect(x, y + high / 2, WIDE, high / 2).fill(b);
  for (let i = 0; i < 24.5 / 1.1; i++) doc.rect(x + i * high, y, .5 * em, high);
  doc.fill(b);
  for (let i = 0; i < 24.5 / 1.1; i++) doc.rect(x + (i * 1.1 + .62) * em, y, .08 * em, high);
  doc.fillOpacity(.4).fill('#fff').fillOpacity(1).restore();
}

function half(doc, x, y, color, name, { story, punch, dad }) {
  plaid(doc, x, y, color);
  const logo = (at, align) => doc.font('alfa').fontSize(1.15 * em).fillColor(color[0]).text(name, x + .9 * em, y + at * em, { width: WIDE - 1.8 * em, align, lineBreak: false });
  if (punch !== undefined) {
    fit(doc, punch, 'alfa', [1.5, 1.3, 1.12, .95].map(s => s * em), { x: x + em, y: y + 1.6 * em, w: WIDE - 2 * em, h: 4.6 * em, line: 1.15, align: 'center' });
    doc.font('zilla').fontSize(.8 * em).fillColor('#1f2a2c').text('Packed with love. You may groan now.', x, y + 6.5 * em, { width: WIDE, align: 'center', lineBreak: false });
    return logo(8.7, 'center');
  }
  const left = x + 8.9 * em, top = y + 1.9 * em, w = WIDE - 9.9 * em, h = 5.9 * em, tip = top + h / 2;
  doc.image(dad, x + .7 * em, y + 2.45 * em, { width: 6.9 * em, height: 8.3 * em });
  doc.lineWidth(.18 * em).roundedRect(left, top, w, h, 1.15 * em).fillAndStroke('#fff', color[0]);
  doc.moveTo(left + .15 * em, tip - .8 * em).lineTo(left - .8 * em, tip).lineTo(left + .15 * em, tip + .8 * em).fillAndStroke('#fff', color[0]);
  doc.fillColor('#1f2a2c');
  fit(doc, story, 'bold', [1.15, 1, .86, .76].map(s => s * em), { x: left + .9 * em, y: top + .3 * em, w: w - 1.8 * em, h: h - .6 * em, line: 1.2 });
  logo(9.05, 'right');
}

// What fits on a note. The browser picks with the same limits (dad-files/dad.js).
// The fonts have no emoji and no letters of other alphabets.
const fits = j => !!j.punchline && plain(j.story).length <= 120 && plain(j.punchline).length <= 70 && /^[\n -~\u00a1-\u00ff–—‘’“”…]*$/.test(plain(j.story + j.punchline));

// The jokes the browser asked for, if they may go in a lunch box, and otherwise random ones from the list
function sheetOf(pool, ids, random = Math.random) {
  const may = new Map(pool.filter(fits).map(j => [j.id, j])), asked = [...new Set(ids)].map(id => may.get(id)).filter(Boolean).slice(0, 6);
  const rest = [...may.values()].filter(j => !asked.includes(j)).map(j => [random(), j]).sort((a, b) => a[0] - b[0]).map(([, j]) => j);
  return [...asked, ...rest].slice(0, 6);
}

// jokes: six at most, with story and punchline. Gives the whole file.
function lunchPdf(jokes, brand) {
  return new Promise((done, failed) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 0, info: { Title: 'Lunch box notes', Author: brand.name } }), parts = [];
    doc.on('data', part => parts.push(part)).on('end', () => done(Buffer.concat(parts))).on('error', failed);
    for (const name in FONTS) doc.registerFont(name, FONTS[name]);
    const dad = doc.openImage(DAD); // once in the file, not six times
    const left = (doc.page.width - 2 * WIDE) / 2, top = (doc.page.height - 3 * HIGH) / 2;
    jokes.slice(0, 6).forEach((joke, i) => {
      const x = left + i % 2 * WIDE, y = top + Math.floor(i / 2) * HIGH;
      half(doc, x, y, COLORS[i], brand.name, { story: plain(joke.story), dad });
      doc.save().rotate(180, { origin: [x + WIDE / 2, y + HIGH * .75] }).fillColor(COLORS[i][0]);
      half(doc, x, y + HIGH / 2, COLORS[i], brand.name, { punch: plain(joke.punchline) });
      doc.restore();
      doc.lineWidth(.5).strokeColor('#9aa5a5');
      doc.moveTo(x, y + HIGH / 2).lineTo(x + WIDE, y + HIGH / 2).dash(1, { space: 1.5 }).stroke();
      doc.rect(x, y, WIDE, HIGH).dash(3, { space: 2 }).stroke().undash();
    });
    doc.end();
  });
}

module.exports = { lunchPdf, sheetOf };
