const test = require('node:test');
const assert = require('node:assert');
const { countDays, topShare, isDay } = require('../dad-daily');
const { dailyEmail, streakLine } = require('../dad-email');
const { HAHA, LAUGHDAD } = require('../brands');

test('days in a row still count while today is open, and stop after a missed day', () => {
  const days = ['2027-03-01', '2027-02-28', '2027-02-27', '2027-02-25'];
  assert.deepStrictEqual(countDays(days, '2027-03-01'), { row: 3, today: true, week: [false, false, true, false, true, true, true] });
  assert.strictEqual(countDays(days, '2027-03-02').row, 3);
  assert.strictEqual(countDays(days, '2027-03-02').today, false);
  assert.strictEqual(countDays(days, '2027-03-03').row, 0);
  assert.strictEqual(countDays([], '2027-03-03').row, 0);
});

test('a share of everybody is only said when there are enough people, and only when it is flattering', () => {
  assert.strictEqual(topShare(9, [9, 1, 1]), null);
  const people = [...Array(38).fill(1), 5, 9];
  assert.strictEqual(topShare(9, people), 3); // 1 of 40 is 2.5%, and rounding goes the modest way
  assert.strictEqual(topShare(5, people), 5);
  assert.strictEqual(topShare(1, people), null);
});

test('only a real day close to now counts', () => {
  const day = ms => new Date(Date.now() + ms).toISOString().slice(0, 10);
  assert.ok(isDay(day(0)) && isDay(day(864e5)));
  for (const bad of [day(9 * 864e5), day(-9 * 864e5), 'yesterday', undefined, '2027-13-45']) assert.ok(!isDay(bad), String(bad));
});

test('the daily email has the joke of the day in full, keeps the second punchline, can be stopped, and names only its own site', () => {
  const joke = { id: 7, title: 'The ladder', story: 'Why did Dad bring a ladder?', punchline: 'The zebra wanted it.' };
  const second = { id: 8, title: 'The boat', story: 'Why did Dad buy a boat?', punchline: 'The walrus was selling.' };
  const days = { ...countDays(['2027-02-28', '2027-02-27'], '2027-03-01'), top: null };
  for (const brand of [HAHA, LAUGHDAD]) {
    const m = dailyEmail({ joke, second, base: 'https://x.test', token: 'tok', brand, day: '2027-03-01', days });
    // The line next to the subject in an inbox is the hidden one at the top, and the blanks after it
    assert.ok(!/zebra/.test(m.subject + m.html.split('</div>')[0]));
    for (const body of [m.text, m.html]) assert.ok(body.indexOf('ladder?') < body.indexOf('zebra') && body.indexOf('zebra') < body.indexOf('a boat?'));
    assert.ok(!/walrus/.test(m.subject + m.text + m.html));
    assert.ok(m.text.includes(`${brand.dad}?joke=8&daily=tok&second=1`) && m.html.includes('Get the punchline'));
    assert.ok(!dailyEmail({ joke, base: 'https://x.test', token: 'tok', brand, day: '2027-03-01', days }).html.includes('Get the punchline'));
    assert.match(m.subject, /^Monday's dad joke\./);
    assert.strictEqual(m.headers['List-Unsubscribe'], '<https://x.test/unsubscribe/daily/tok>');
    assert.ok(m.html.includes('Stop the daily joke') && m.text.includes('2 days in a row.'));
    if (brand === LAUGHDAD) assert.ok(!/haha/i.test(m.subject + m.text + m.html));
  }
  assert.match(streakLine({ row: 0 })[0], /Day 1/);
});
