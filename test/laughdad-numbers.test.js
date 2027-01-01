const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../admin/laughdad.html'), 'utf8');

// Runs the page's own script on these numbers and gives what it shows
function shown(d) {
  const els = {}, el = () => ({ classList: { add() {}, remove() {} } });
  const page = { document: { getElementById: id => els[id] ||= el(), querySelectorAll: () => [] }, localStorage: { getItem: () => null }, fetch: () => new Promise(() => {}), console };
  vm.runInNewContext(`${html.match(/<script>([\s\S]*?)<\/script>/)[1]}; show(${JSON.stringify(d)})`, page);
  return els.body.innerHTML;
}
// What an evening without any visitor looks like
const nothing = () => ({ days: 7, people: { visitors: 0 }, did: { told: 0 }, visits: { visits: 0, seconds: null }, votes: { rated: 0, level: null }, speed: { speed: null }, club: { members: 0, joined: 0 },
  parts: {}, nonstop: { middle: null, most: null }, elsewhere: { visitors: 0 }, jokes: { waiting: 0, from_visitors: 0 }, since: { at: null },
  ...Object.fromEntries(['daily', 'sources', 'posts', 'hours', 'levels', 'best', 'worst', 'shared', 'ways', 'videos', 'devices', 'zones', 'troubles'].map(k => [k, []])) });
const words = s => s.replace(/<[^>]*>/g, ' ');

test('the LaughDad dashboard works before anybody came', () => {
  assert.doesNotMatch(words(shown(nothing())), /undefined|NaN|null|Infinity/);
});

test('the LaughDad dashboard shows the numbers, and nothing a visitor sends can become part of the page', () => {
  const d = nothing();
  Object.assign(d, { people: { visitors: 40, visitors_before: 30 }, did: { told: 120, heard: 30 }, visits: { visits: 50, with_joke: 30, seconds: 61 }, daily: [{ day: '2027-01-01', visitors: 40, told: 120 }],
    jokes: { waiting: 1 }, sources: [{ name: '<img src=x onerror=alert(1)>', n: 3, visits: 4, part: 2 }] });
  const page = shown(d);
  assert.doesNotMatch(page, /<img/);
  assert.match(words(page), /10 more than the 7 days before/);
  assert.match(words(page), /1 dad joke from visitors waits for your yes/);
  assert.match(words(page), /2\.4 a visit/);
});
