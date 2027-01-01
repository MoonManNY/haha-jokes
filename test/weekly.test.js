const test = require('node:test');
const assert = require('node:assert');
const { isMild, emailScore } = require('../mild');
const { choose, defaultSubject, campaign, VIDEOS_NEEDED } = require('../weekly');
const { weeklyEmail } = require('../weekly-email');
const { noteOpened, onlyOneOpened, forPage, ratingPage } = require('../email-rating');
const clips = require('../joke-audio.json');
const videos = require('../joke-video.json');

const scan = (more = {}) => ({ advice: 'keep', adult: 0, tone: 'clean', age: 'all', humor: ['wordplay'], sensitive: [], ratings: { edge: 1 }, ...more });
const joke = (id, more = {}) => ({ id, title: `Title ${id}`, category: 'Misc', story: `Setup ${id}`, punchline: `Ending ${id}`, source: 'x', external_id: `none-${id}`, ...more });

test('only mild jokes that Claude has read get into an email', () => {
  assert.ok(isMild(joke(1), scan()));
  assert.ok(isMild(joke(1), scan({ sensitive: ['money', 'illness'] })));
  assert.ok(!isMild(joke(1), null), 'not read');
  for (const bad of [{ tone: 'edgy' }, { tone: 'offensive' }, { age: 'teen' }, { adult: 1 }, { advice: 'hide' }, { ratings: { edge: 3 } }, { ratings: {} }, { ratings: undefined },
    { humor: ['stereotype'] }, ...['sex', 'religion', 'politics', 'real person', 'race'].map(s => ({ sensitive: [s] }))])
    assert.ok(!isMild(joke(1), scan(bad)), JSON.stringify(bad));
  assert.ok(!isMild(joke(1, { punchline: 'Run like hell!' }), scan()));
});

test('the mark for emails goes first, and never lets sex or politics in', () => {
  assert.ok(!isMild(joke(1), scan(), false));
  assert.ok(isMild(joke(1), null, true), 'our own classics have no scan');
  assert.ok(isMild(joke(1), scan({ sensitive: ['gender'], humor: ['insult'], ratings: { edge: 3 } }), true));
  for (const bad of [{ sensitive: ['sex'] }, { sensitive: ['politics'] }, { age: 'teen' }, { ratings: { edge: 5 } }]) assert.ok(!isMild(joke(1), scan(bad), true), JSON.stringify(bad));
});

test('the visitors decide once three of them rated a joke', () => {
  assert.strictEqual(emailScore({ quality: 9, liked: 0, not_count: 2 }), 9);
  assert.strictEqual(emailScore({ quality: 9, liked: 1, not_count: 3 }), null);
  assert.strictEqual(emailScore({ quality: 9, liked: 3, not_count: 0 }), 10);
});

const clipId = clips[0].id, videoId = videos[0].id;
const spoken = joke(2, { external_id: clipId });

test('the spoken place only takes a joke with a recording, and jokes in one email differ', () => {
  const list = [joke(1, { category: 'Bar' }), joke(3, { category: 'Bar' }), spoken, joke(4, { category: 'Work' })];
  assert.strictEqual(choose('spoken', list, []).id, 2);
  assert.strictEqual(choose('spoken', [joke(1)], []), null);
  assert.strictEqual(choose('joke', list, [list[0]]).id, 2);
  assert.strictEqual(choose('joke', list, [list[0], spoken]).id, 4);
  assert.strictEqual(choose('joke', [list[1]], [list[0]]).id, 3, 'better the same subject than no joke');
  assert.strictEqual(VIDEOS_NEEDED, 31);
});

const email = { subject: 'Hello', spoken, jokes: [3, 4, 5, 6].map(n => joke(n)), video: undefined };
const build = more => weeklyEmail({ base: 'https://x.test', campaign: '2027-01-04', email, sub: { unsub_token: 'UNSUB', confirm_token: 'CONF' }, ...more });

test('the email keeps the spoken joke\'s punchline for the site, and has working buttons', () => {
  const { html, text, subject } = build();
  assert.strictEqual(subject, 'Hello');
  for (const part of [html, text]) {
    assert.ok(part.includes('Setup 2') && !part.includes('Ending 2'));
    assert.ok(part.includes('Ending 3'));
    assert.ok(part.includes('https://x.test/unsubscribe/UNSUB'));
    assert.ok(!/undefined|null|NaN/.test(part));
  }
  assert.ok(html.includes('https://x.test/?joke=2&amp;utm_source=weekly-email&amp;utm_campaign=2027-01-04'));
  for (const part of [html, text]) for (const r of ['not', 'funny', 'really']) assert.ok(part.includes(`https://x.test/rate/CONF/3/${r}`));
});

test('a test or preview carries nobody\'s own links, and text from a joke cannot become code', () => {
  const { html } = build({ sub: null, email: { ...email, jokes: [joke(3, { story: '<script>x</script>' })] } });
  assert.ok(!/\/rate\/(?!preview\/)|\/unsubscribe\//.test(html));
  assert.ok(!html.includes('<script>') && html.includes('&lt;script&gt;'));
  assert.ok(html.includes('Two jokes walk into your inbox'));
});

test('a video joke gets its picture and link, and moving up gets its congratulations', () => {
  const { html, subject } = build({ email: { ...email, video: joke(9, { external_id: videoId }) }, climb: { rank: 4, places: 1, added: 2, count: 12, joke: joke(8) } });
  assert.ok(html.includes('Now on the big screen') && html.includes('joke=9&amp;'));
  assert.ok(html.includes('moved up 1 place on') && html.includes('Ending 8'));
  assert.strictEqual(subject, 'You moved up to #4 on HaHa.com!');
});

test('the subject follows the spoken joke, and the campaign is the day in New York', () => {
  assert.strictEqual(defaultSubject([{ ...spoken, part: 'spoken', title: 'The Bat' }, joke(3), joke(4)]), 'The Bat, and 2 more jokes');
  assert.strictEqual(campaign('2027-01-05T02:00:00Z'), '2027-01-04');
});

test('a mail scanner that opens several links at once saves nothing by itself', () => {
  noteOpened('one', '3/funny', 0);
  noteOpened('one', '3/funny', 1000);
  assert.ok(onlyOneOpened('one', 4000), 'one link, also when it is opened twice');
  noteOpened('one', '3/not', 5000);
  assert.ok(!onlyOneOpened('one', 6000));
  assert.ok(!onlyOneOpened('nobody', 6000));
  noteOpened('one', '4/really', 60000);
  assert.ok(onlyOneOpened('one', 61000), 'a person who rates the next joke a minute later');
});

test('the rating page keeps text from a joke out of its code', () => {
  const html = ratingPage({ token: 'T', rating: 'funny', campaign: null, jokes: [forPage(joke(3, { story: '</script><img onerror=x>' }))] });
  assert.ok(!html.includes('</script><img') && html.includes('\\u003c/script>'));
});
