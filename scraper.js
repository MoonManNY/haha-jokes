const { insertJoke, getTotalCount } = require('./db');

let runCount   = 0;
let totalAdded = 0;

// ── Sources ───────────────────────────────────────────────────
const SOURCES = [
  {
    name: 'JokeAPI',
    async fetch() {
      const cats = ['Programming','Misc','Pun','Spooky','Christmas'];
      const cat  = cats[Math.floor(Math.random() * cats.length)];
      const res  = await fetch(
        `https://v2.jokeapi.dev/joke/${cat}?type=twopart&safe-mode&amount=10&lang=en`,
        { signal: AbortSignal.timeout(8000) }
      );
      const data  = await res.json();
      const jokes = data.jokes || (data.type ? [data] : []);
      return jokes
        .filter(j => j.setup && j.delivery && j.setup.length > 40)
        .map(j => ({
          external_id: `jokeapi_${j.id}`,
          source:   'jokeapi.dev',
          category: j.category || 'Misc',
          title:    words(j.setup, 9),
          story:    j.setup,
          punchline:j.delivery,
          is_hot:   false
        }));
    }
  },
  {
    name: 'OfficialJokeAPI',
    async fetch() {
      const res  = await fetch('https://official-joke-api.appspot.com/jokes/ten',
        { signal: AbortSignal.timeout(8000) });
      const data = await res.json();
      return data
        .filter(j => j.setup && j.punchline && j.setup.length > 35)
        .map(j => ({
          external_id: `oja_${j.id}`,
          source:   'official-joke-api.appspot.com',
          category: capitalise(j.type || 'general'),
          title:    words(j.setup, 9),
          story:    j.setup,
          punchline:j.punchline,
          is_hot:   false
        }));
    }
  },
  {
    name: 'iCanHazDadJoke',
    async fetch() {
      const terms = ['doctor','lawyer','bar','wife','man walking','dog','family','police','teacher'];
      const term  = terms[Math.floor(Math.random() * terms.length)];
      const res   = await fetch(
        `https://icanhazdadjoke.com/search?term=${encodeURIComponent(term)}&limit=10`,
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) }
      );
      const data  = await res.json();
      return (data.results || [])
        .filter(j => j.joke && j.joke.length > 80)
        .map(j => {
          const sentences = j.joke.match(/[^.!?]+[.!?]+/g) || [j.joke];
          const punchline = sentences.pop().trim();
          const story     = sentences.join(' ').trim() || j.joke;
          if (!punchline || punchline === story || punchline.length < 10) return null;
          return {
            external_id: `dadjoke_${j.id}`,
            source:   'icanhazdadjoke.com',
            category: 'Dad Jokes',
            title:    words(story, 9),
            story,
            punchline,
            is_hot: false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'ChuckNorris',
    async fetch() {
      const cats = ['animal','career','celebrity','dev','food','money','sport','travel','science'];
      const cat  = cats[Math.floor(Math.random() * cats.length)];
      const res  = await fetch(
        `https://api.chucknorris.io/jokes/random?category=${cat}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const data = await res.json();
      if (!data.value || data.value.length < 60) return [];
      const sentences = data.value.match(/[^.!?]+[.!?]+/g) || [];
      if (sentences.length < 2) return [];
      const punchline = sentences.pop().trim();
      const story     = sentences.join(' ').trim();
      return [{
        external_id: `chuck_${data.id}`,
        source:   'chucknorris.io',
        category: 'Chuck Norris',
        title:    words(story, 9),
        story,
        punchline,
        is_hot: false
      }];
    }
  }
];

// ── Helpers ───────────────────────────────────────────────────
function words(str, n) {
  const w = str.split(' ');
  return w.slice(0, n).join(' ') + (w.length > n ? '…' : '');
}
function capitalise(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ── Single scrape pass ────────────────────────────────────────
async function scrapeOnce() {
  runCount++;
  const before = await getTotalCount();
  console.log(`\n[Scraper] Run #${runCount} at ${new Date().toLocaleTimeString()} — DB has ${before} jokes`);

  for (const source of SOURCES) {
    try {
      const jokes = await source.fetch();
      let added = 0;
      for (const joke of jokes) {
        if (await insertJoke(joke)) added++;
      }
      totalAdded += added;
      console.log(`[Scraper]   ${source.name}: fetched ${jokes.length}, added ${added} new`);
    } catch (err) {
      console.warn(`[Scraper]   ${source.name} failed: ${err.message}`);
    }
  }

  const after = await getTotalCount();
  console.log(`[Scraper] Done. DB now has ${after} jokes (+${after - before} this run, +${totalAdded} total)`);
}

// ── Start continuous scraping ─────────────────────────────────
function startScraper(intervalMs = 10 * 60 * 1000) {
  scrapeOnce();                              // run immediately
  setInterval(scrapeOnce, intervalMs);       // then every N minutes
  console.log(`[Scraper] Started — will re-scan every ${intervalMs / 60000} minutes`);
}

module.exports = { startScraper, scrapeOnce };
