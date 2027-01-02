const test = require('node:test');
const assert = require('node:assert');
const { TOPICS, MIN_JOKES, openTopics, openTopicsInBackground, topicPage, topicList } = require('../topics');

// Every joke gets other words, because a joke told twice counts once
const text = id => Array.from({ length: 12 }, (_, i) => ((id * 7919 + i * 104729) ** 2 % 1e9).toString(36)).join(' ');
const joke = (id, scan = {}, more = {}) => ({ id, category: 'Misc', story: text(id), punchline: `Punchline ${id}`, ...more,
  scan: { categories: ['Work'], format: 'story', tone: 'clean', age: 'all', words: 150, sensitive: [], needs: '', edge: 1, ...scan } });
const many = (n, ...args) => Array.from({ length: n }, (_, i) => joke(i + 1, ...args));
const slugs = jokes => openTopics(jokes).map(t => t.slug);

test('a topic opens at the smallest number of jokes, best first', () => {
  assert.deepStrictEqual(slugs(many(MIN_JOKES - 1)), []);
  assert.deepStrictEqual(slugs(many(MIN_JOKES)), ['work-jokes']);
  assert.strictEqual(openTopics(many(80))[0].jokes[0].id, 1);
});

test('hurtful, sexual and repeated jokes stay out, and the page for kids is strict', () => {
  assert.deepStrictEqual(slugs(many(30, { edge: 5 })), []);
  assert.deepStrictEqual(slugs(many(30, { sensitive: ['sex'] })), []);
  const short = { words: 40, categories: [] };
  assert.deepStrictEqual(slugs(many(30, short)), ['jokes-for-kids']);
  assert.deepStrictEqual(slugs(many(30, {}, { story: 'The same long setup of one joke' })), []);
  for (const no of [{ edge: 2 }, { sensitive: ['alcohol'] }, { age: 'teen' }, { tone: 'edgy' }]) {
    assert.deepStrictEqual(slugs(many(30, { ...short, ...no })), []);
  }
});

test('the page has every joke, safely, and its own address', () => {
  const topics = openTopics([joke(99, {}, { story: 'He said &quot;hi&quot; <b>' }), ...many(25)]);
  const html = topicPage(topics[0], topics, 'https://x.test');
  assert.match(html, /<title>26 Best Work Jokes \| HaHa\.com<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/x\.test\/jokes\/work-jokes"\/>/);
  assert.match(html, /He said &quot;hi&quot; &lt;b&gt;/);
  assert.strictEqual(html.match(/class="punch"/g).length, 26);
  assert.match(topicList(topics, 'https://x.test'), /href="\/jokes\/work-jokes"/);
});

test('addresses are plain and used once', () => {
  assert.strictEqual(new Set(TOPICS.map(t => t.slug)).size, TOPICS.length);
  for (const t of TOPICS) assert.match(t.slug, /^[a-z]+(-[a-z]+)*$/);
});

test('dad jokes with the same question and another answer are both told, the same joke once', () => {
  const dad = (id, story, punchline) => joke(id, {}, { category: 'Dad Jokes', story, punchline });
  const own = [dad(101, 'What do you call a fish with no eyes?', 'A fsh.'), dad(102, 'What do you call a fish with two knees?', 'A two-knee fish.'),
    dad(103, 'What do you call fish with two knees?', 'A two-knee fish!')];
  const page = openTopics([...own, ...many(25, {}, { category: 'Dad Jokes' })]).find(t => t.slug === 'dad-jokes');
  assert.deepStrictEqual(page.jokes.map(j => j.id).filter(id => id > 100), [101, 102]);
});

test('a dad joke stays when a joke that is no dad joke is much like it', () => {
  const hat = joke(101, {}, { category: 'Puns', story: 'What did the bra say to the hat?', punchline: "You go on ahead. I'll give these two a lift." });
  const tie = joke(102, {}, { category: 'Dad Jokes', story: 'What did the tie say to the hat?', punchline: "You go on ahead. I'll just hang around." });
  const page = openTopics([hat, tie, ...many(25, {}, { category: 'Dad Jokes' })]).find(t => t.slug === 'dad-jokes');
  assert.ok(page.jokes.some(j => j.id === 102));
});

test('in the background the same jokes are picked, and the site can answer meanwhile', async () => {
  const jokes = [...many(400), ...many(30, {}, { category: 'Dad Jokes' })].map((j, i) => ({ ...j, id: i + 1 }));
  let answered = 0;
  const visitor = setInterval(() => answered++, 1), list = topics => topics.map(t => [t.slug, t.jokes.map(j => j.id)]);
  const found = await openTopicsInBackground(Array(8).fill(jokes).flat());
  clearInterval(visitor);
  assert.deepStrictEqual(list(found), list(openTopics(Array(8).fill(jokes).flat())));
  assert.ok(answered > 0);
});
