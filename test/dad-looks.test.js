// The looks of the dad pages: every look does the same things, and only the clothes differ
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { LOOKS, GARAGE, isLook, wear, dress } = require('../dad-looks');
const { dadLook } = require('../dad-looks/switch');
const { dadPage } = require('../dad');
const { carPage, gamePage } = require('../dad-rooms');
const { nonstopPage } = require('../nonstop');
const { SUBJECTS, subjectPage } = require('../dad-subjects');
const { LAUGHDAD } = require('../brands');

const files = path.join(__dirname, '../public/dad-files');
const css = id => fs.readFileSync(path.join(files, `looks/${id}.css`), 'utf8');
const joke = id => ({ id, external_id: 'x' + id, category: 'Dad Jokes', title: 'T', story: `Setup ${id}?`, punchline: `Answer ${id}.`,
  scan: { categories: ['Animals'], format: 'question', tone: 'clean', age: 'all', words: 12, sensitive: [], needs: '', edge: 1 } });
const dad = Array.from({ length: 30 }, (_, i) => joke(i + 1)), site = LAUGHDAD.site, brand = LAUGHDAD;
const pages = {
  front: look => dadPage({ dad, all: dad, site, brand, look, now: new Date('2027-01-05T12:00:00Z') }),
  car: look => carPage({ dad, site, brand, look }), game: look => gamePage({ dad, site, brand, look }), nonstop: look => nonstopPage({ dad, site, brand, look }),
  subject: look => subjectPage({ subject: { ...SUBJECTS[2], jokes: dad }, subjects: [], site, brand, look })
};
const others = Object.keys(LOOKS).filter(id => id !== 'garage');

test('a look changes drawings, the stylesheet and a few words, and nothing else', () => {
  // What is left without the clothes has to be the same page
  const bare = (html, look) => {
    for (const [from, to] of [[/<svg class="(who-dad|who-mom|tools|sun|ears)[\s\S]*?<\/svg>/g, ''], [/<svg viewBox="82[\s\S]*?<\/svg>/g, ''], [/<div class="who-dad photos">.*?<\/div>/g, ''], [/<svg class="face-photo".*?<\/svg>/g, ''], [/<script src="\/dad-files\/looks\/[^>]*><\/script>\n?/g, ''], [/<div class="wall"[\s\S]*?<\/div>\n<div class="sign">/, '<div class="sign">'],
      [/<link rel="(preload|stylesheet)"[^>]*>\n?/g, ''], [/<meta name="theme-color"[^>]*>/, ''], [/ data-(dad-look|how|place)="[^"]*"/g, ''], [/<p class="looks">.*<\/p>\n/, '']]) html = html.replace(from, to);
    return html.replaceAll(look.back, 'BACK').replaceAll(look.chest, 'CHEST').replace(/\n+/g, '\n');
  };
  for (const [name, page] of Object.entries(pages)) for (const id of others) assert.strictEqual(bare(page(wear(id, 'try', others)), LOOKS[id]), bare(page(GARAGE), GARAGE), `${name} in ${id}`);
});

test('every Dad and Mom can move, talk and be zoomed in on', () => {
  for (const [id, look] of Object.entries(LOOKS).filter(([, l]) => !l.FACE)) {
    for (const who of ['DAD', 'MOM']) {
      for (const part of ['m-tell', 'm-flat', 'm-open', 'brow-l', 'brow-r', 'eyes', 'head', 'arm-right']) assert.match(look[who], new RegExp(`class="[^"]*\\b${part}\\b`), `${id} ${who} ${part}`);
      assert.ok(look[who].includes('viewBox="0 0 320 420"'), id);
    }
    // Each copy of the drawing on a page renames these
    for (const [, name] of look.DAD.matchAll(/ id="([^"]*)"/g)) assert.match(name, /^flannel/, id);
    for (const [, name] of look.MOM.matchAll(/ id="([^"]*)"/g)) assert.doesNotMatch(name, /^flannel/, id);
  }
});

test('a look with photos has them all, and every mood shows exactly one dad', () => {
  const look = LOOKS.straight, sheet = css('straight');
  const shown = [...(look.DAD + look.FACE).matchAll(/(?:src|href)="\/dad-files\/([^"]+)"/g)].map(m => m[1]);
  assert.strictEqual(new Set(shown).size, 7);
  for (const f of shown) assert.ok(fs.statSync(path.join(files, f)).size < 130e3, f);
  for (const d of ['a', 'b', 'c']) for (const [face, when] of [['serious', ':not([data-mood=grin],[data-mood=proud])'], ['laughs', ':is([data-mood=grin],[data-mood=proud])']])
    assert.ok(sheet.includes(`[data-photo=${d}] .dad${when} .${face}.${d}`), d + face);
  // The printed lunch notes copy an svg
  assert.match(look.FACE, /^<svg/);
});

test('the files of every look are there, and no look prints, hides or loads anything by itself', () => {
  for (const id of others) {
    const sheet = css(id);
    if (LOOKS[id].script) assert.ok(fs.existsSync(path.join(files, `looks/${id}.js`)), id);
    for (const f of LOOKS[id].fonts) assert.ok(fs.existsSync(path.join(files, f + '.woff2')), f);
    for (const [, f] of sheet.matchAll(/url\(([\w/-]+\.woff2)\)/g)) assert.ok(fs.existsSync(path.join(files, 'looks', f)), f);
    assert.doesNotMatch(sheet, /@media print|@import|https?:\/\/(?!www\.w3\.org)|!important/, id);
    // The punchline stays covered until somebody asks for it
    assert.doesNotMatch(sheet, /\.wait[^,{]*\{[^}]*visibility|\[hidden\]\)?[^{]*\{[^}]*(display|visibility)/, id);
    assert.ok(!/ha-?ha/i.test(sheet + LOOKS[id].DAD + LOOKS[id].MOM + LOOKS[id].WALL + LOOKS[id].name + LOOKS[id].chest), id);
  }
});

test('who gets which look', () => {
  const visit = (url, cookie, agent = 'Mozilla/5.0') => {
    const set = {}, out = {}, u = new URL(url, 'http://x');
    const res = { set: () => res, cookie: (k, v, o) => { set[k] = [v, !!o.maxAge]; }, clearCookie: k => { set[k] = null; }, redirect: (c, to) => { out.to = to; } };
    const look = dadLook({ query: Object.fromEntries(u.searchParams), originalUrl: url, headers: { cookie }, get: () => agent }, res);
    return { look: look && [look.id, look.how], set, ...out };
  };
  // Only the garage is open until John switches on another
  assert.deepStrictEqual(visit('/'), { look: ['garage', 'given'], set: {} });
  assert.deepStrictEqual(visit('/', 'dad_look=straight'), { look: ['garage', 'given'], set: {} });
  assert.deepStrictEqual(visit('/?joke=5&look=straight'), { look: null, set: { dad_try: ['straight', false] }, to: '/?joke=5' });
  assert.deepStrictEqual(visit('/', 'a=b; dad_try=straight').look, ['straight', 'try']);
  assert.deepStrictEqual(visit('/?look=garage', 'dad_try=straight'), { look: null, set: { dad_look: ['garage.picked', true], dad_try: null }, to: '/' });
  assert.deepStrictEqual(visit('/?look=constructor').look, ['garage', 'given']);
  assert.strictEqual(visit('//evil.example/?look=straight').to, '/');
  assert.ok(!isLook('constructor') && isLook('straight'));
});

test('a page that is a file gets the look too', () => {
  const html = dress('<html lang="en">\n<meta name="theme-color" content="#245a61"/></head>', wear('straight', 'given'));
  assert.match(html, /data-dad-look="straight"[\s\S]*#e9bf58[\s\S]*looks\/straight\.css/);
});
