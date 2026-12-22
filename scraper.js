const { insertJoke, getTotalCount } = require('./db');

let runCount   = 0;
let totalAdded = 0;

// ── Sources ───────────────────────────────────────────────────
const SOURCES = [
  {
    name: 'JokeAPI-Clean',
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
          punchline: j.delivery,
          is_hot:   false,
          is_nsfw:  false
        }));
    }
  },
  {
    name: 'JokeAPI-NSFW',
    async fetch() {
      const cats = ['Programming','Misc','Pun','Dark'];
      const cat  = cats[Math.floor(Math.random() * cats.length)];
      const res  = await fetch(
        `https://v2.jokeapi.dev/joke/${cat}?type=twopart&amount=10&lang=en`,
        { signal: AbortSignal.timeout(8000) }
      );
      const data  = await res.json();
      const jokes = data.jokes || (data.type ? [data] : []);
      return jokes
        .filter(j => j.setup && j.delivery && j.setup.length > 40)
        .map(j => ({
          external_id: `jokeapi_x_${j.id}`,
          source:   'jokeapi.dev',
          category: j.category || 'Misc',
          title:    words(j.setup, 9),
          story:    j.setup,
          punchline: j.delivery,
          is_hot:   false,
          is_nsfw:  !!(j.flags && (j.flags.nsfw || j.flags.explicit || j.flags.racist || j.flags.sexist))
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
          punchline: j.punchline,
          is_hot:   false,
          is_nsfw:  false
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
            is_hot:   false,
            is_nsfw:  false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/Jokes',
    async fetch() {
      const sorts = ['top', 'hot', 'top'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/jokes/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext &&
          p.selftext !== '[deleted]' &&
          p.selftext !== '[removed]' &&
          p.selftext.length > 20 &&
          p.title.length > 15 &&
          p.score >= 500
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 8) return null;
          return {
            external_id: `reddit_${p.id}`,
            source:   'reddit.com/r/jokes',
            category: 'Reddit',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 10000,
            is_nsfw:  p.over_18 ? true : false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/dadjokes',
    async fetch() {
      const sorts = ['top', 'hot'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/dadjokes/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext &&
          p.selftext !== '[deleted]' &&
          p.selftext !== '[removed]' &&
          p.selftext.length > 10 &&
          p.title.length > 10 &&
          p.score >= 100
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `dadjokes_${p.id}`,
            source:   'reddit.com/r/dadjokes',
            category: 'Dad Jokes',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 5000,
            is_nsfw:  false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/darkhumor',
    async fetch() {
      const sorts = ['top', 'hot'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/darkhumor/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext &&
          p.selftext !== '[deleted]' &&
          p.selftext !== '[removed]' &&
          p.selftext.length > 15 &&
          p.title.length > 10 &&
          p.score >= 200
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `darkhumor_${p.id}`,
            source:   'reddit.com/r/darkhumor',
            category: 'Dark',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 3000,
            is_nsfw:  p.over_18 ? true : false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/ProgrammerHumor',
    async fetch() {
      const sorts = ['top', 'hot'];
      const times = ['month', 'year'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/ProgrammerHumor/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext &&
          p.selftext !== '[deleted]' &&
          p.selftext !== '[removed]' &&
          p.selftext.length > 15 &&
          p.title.length > 10 &&
          p.score >= 500 &&
          !p.over_18
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `proghumor_${p.id}`,
            source:   'reddit.com/r/ProgrammerHumor',
            category: 'Programming',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 10000,
            is_nsfw:  false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/cleanjokes',
    async fetch() {
      const sorts = ['top', 'hot'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/cleanjokes/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext &&
          p.selftext !== '[deleted]' &&
          p.selftext !== '[removed]' &&
          p.selftext.length > 10 &&
          p.title.length > 10 &&
          p.score >= 50
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `cleanjokes_${p.id}`,
            source:   'reddit.com/r/cleanjokes',
            category: 'Clean',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 2000,
            is_nsfw:  false
          };
        })
        .filter(Boolean);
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

// ── Aggressive first-boot burst ───────────────────────────────
async function burstScrapeIfNeeded() {
  const count = await getTotalCount();
  if (count < 200) {
    console.log(`[Scraper] Only ${count} jokes — running burst scrape to build up DB…`);
    for (let i = 0; i < 8; i++) {
      await scrapeOnce();
      const now = await getTotalCount();
      console.log(`[Scraper] Burst ${i + 1}/8 complete — DB at ${now} jokes`);
      if (now >= 300) break; // good enough, stop early
    }
  }
}

// ── Start continuous scraping ─────────────────────────────────
function startScraper(intervalMs = 10 * 60 * 1000) {
  burstScrapeIfNeeded().then(() => {
    setInterval(scrapeOnce, intervalMs);
    console.log(`[Scraper] Burst complete — continuing every ${intervalMs / 60000} minutes`);
  });
  console.log(`[Scraper] Started`);
}

module.exports = { startScraper, scrapeOnce };
