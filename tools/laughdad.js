// Makes the pictures and videos of LaughDad.com out of those of HaHa.com, which have "HaHa.com" in them.
// A new dad joke video goes in VIDEOS when it ends with "More jokes at HaHa.com": where those words are (the
// middle, in pixels from the top) and when they come (seconds). Then run: node tools/laughdad.js
// Needs ffmpeg and Playwright, which the site itself doesn't.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const { DAD } = require('../dad-drawings');

const VIDEOS = {
  'a-date-at-the-gym':       { y: 690, from: 11.13 },
  'a-dog-at-the-card-table': { y: 747, from: 22.80 },
  'the-employment-agency':   { y: 126, from: 14.80 },
  'the-slow-train':          { y: 126, from: 24.63 },
  'two-soldiers':            { y: 126, from: 20.84 }
};
const pub = f => path.join(__dirname, '../public', f);
const data = f => `data:${{ png: 'image/png', woff2: 'font/woff2' }[f.split('.').pop()]};base64,${fs.readFileSync(pub(f)).toString('base64')}`;
const label = css => `<b style="position:absolute;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:#b8262b;color:#fff;font:700 37px Label;letter-spacing:.11em;${css}">LaughDad.com</b>`;
const FONT = `<style>@font-face{font-family:Label;src:url(${data('dad-files/label.woff2')})}body{margin:0}</style>`;
// His face on a garage wall. The drawing gets its moods from the page's CSS, so the other mouths are taken out here.
const face = DAD.replace('viewBox="0 0 320 420"', 'viewBox="72 32 176 176"');
const icon = `<style>svg{display:block;width:180px;height:180px;background:#2f6f78}.m-tell,.m-flat{display:none}</style>${face}`;

(async () => {
  const browser = await chromium.launch(), page = await browser.newPage();
  const shot = async (html, width, height, file, clear) => {
    await page.setViewportSize({ width, height });
    await page.setContent(FONT + html);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: file, omitBackground: clear });
  };
  const on = (picture, css) => `<div style="position:relative"><img src="${data(picture)}" style="display:block">${label(css)}</div>`;
  await shot(on('dad-files/share.png', 'left:528px;top:369px;width:348px;height:70px;transform:rotate(-2deg)'), 1200, 630, pub('dad-files/share-laughdad.png'));
  await shot(on('dad-files/nonstop.png', 'left:500px;top:478px;width:348px;height:66px;transform:rotate(-2deg)'), 1200, 630, pub('dad-files/nonstop-laughdad.png'));
  await shot(icon, 180, 180, pub('dad-files/icon-180.png'));
  const tape = path.join(require('os').tmpdir(), 'laughdad-label.png');
  await shot(label('inset:0;font-size:38px'), 430, 62, tape, true);
  await browser.close();
  for (const [name, { y, from }] of Object.entries(VIDEOS)) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', pub(`video/${name}.mp4`), '-i', tape, '-filter_complex', `[0:v][1:v]overlay=(W-w)/2:${y}-h/2:enable='gte(t,${from})'`,
      '-c:v', 'libx264', '-crf', '23', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-c:a', 'copy', '-movflags', '+faststart', pub(`video/laughdad/${name}.mp4`)]);
  }
})();
