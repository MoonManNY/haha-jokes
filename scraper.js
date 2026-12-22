const { insertJoke, getTotalCount } = require('./db');

let runCount   = 0;
let totalAdded = 0;

// ── Sources ───────────────────────────────────────────────────
const SOURCES = [
  // ── API Sources ──────────────────────────────────────────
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
    name: 'JokeAPI-Single',
    async fetch() {
      const cats = ['Programming','Misc','Pun','Spooky','Christmas','Dark'];
      const cat  = cats[Math.floor(Math.random() * cats.length)];
      const res  = await fetch(
        `https://v2.jokeapi.dev/joke/${cat}?type=single&amount=10&lang=en`,
        { signal: AbortSignal.timeout(8000) }
      );
      const data  = await res.json();
      const jokes = data.jokes || (data.type ? [data] : []);
      return jokes
        .filter(j => j.joke && j.joke.length > 60)
        .map(j => {
          const sentences = j.joke.match(/[^.!?]+[.!?]+/g) || [];
          if (sentences.length < 2) return null;
          const punchline = sentences.pop().trim();
          const story     = sentences.join(' ').trim();
          if (punchline.length < 8 || story.length < 15) return null;
          return {
            external_id: `jokeapi_s_${j.id}`,
            source:   'jokeapi.dev',
            category: j.category || 'Misc',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   false,
            is_nsfw:  !!(j.flags && (j.flags.nsfw || j.flags.explicit))
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'OfficialJokeAPI',
    async fetch() {
      const types = ['general','knock-knock','programming','dad'];
      const type  = types[Math.floor(Math.random() * types.length)];
      const res   = await fetch(
        `https://official-joke-api.appspot.com/jokes/${type}/ten`,
        { signal: AbortSignal.timeout(8000) }
      ).catch(() => fetch('https://official-joke-api.appspot.com/jokes/ten',
        { signal: AbortSignal.timeout(8000) }));
      const data = await res.json();
      return (Array.isArray(data) ? data : [])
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
      const terms = ['doctor','lawyer','bar','wife','man walking','dog','family','police',
                     'teacher','priest','horse','chicken','elephant','fish','bank','school'];
      const term  = terms[Math.floor(Math.random() * terms.length)];
      const res   = await fetch(
        `https://icanhazdadjoke.com/search?term=${encodeURIComponent(term)}&limit=30`,
        { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) }
      );
      const data  = await res.json();
      return (data.results || [])
        .filter(j => j.joke && j.joke.length > 60)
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
    name: 'ChuckNorris',
    async fetch() {
      const results = await Promise.allSettled(
        Array.from({ length: 15 }, () =>
          fetch('https://api.chucknorris.io/jokes/random',
            { signal: AbortSignal.timeout(8000) }).then(r => r.json())
        )
      );
      return results
        .filter(r => r.status === 'fulfilled' && r.value?.value)
        .map(r => {
          const joke = r.value;
          const text = joke.value;
          if (text.length < 40) return null;
          const sentences = text.match(/[^.!?]+[.!?]+/g) || [];
          let story, punchline;
          if (sentences.length >= 2) {
            punchline = sentences.pop().trim();
            story     = sentences.join(' ').trim();
          } else {
            const cut = text.lastIndexOf(' ', Math.floor(text.length * 0.6));
            story     = text.slice(0, cut).trim();
            punchline = text.slice(cut).trim();
          }
          if (!story || !punchline || punchline.length < 8) return null;
          return {
            external_id: `chuck_${joke.id}`,
            source:   'api.chucknorris.io',
            category: 'Chuck Norris',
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

  // ── Reddit Sources ────────────────────────────────────────
  {
    name: 'Reddit r/Jokes',
    async fetch() {
      const sorts = ['top', 'hot', 'new'];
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
          p.score >= 100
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
      const sorts = ['top', 'hot', 'new'];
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
          p.score >= 25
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
      const sorts = ['top', 'hot', 'new'];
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
          p.score >= 50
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
      const sorts = ['top', 'hot', 'new'];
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
          p.score >= 100 &&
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
      const sorts = ['top', 'hot', 'new'];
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
          p.score >= 10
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
  },
  {
    name: 'Reddit r/puns',
    async fetch() {
      const sorts = ['top', 'hot', 'new'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/puns/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext && p.selftext !== '[deleted]' && p.selftext !== '[removed]' &&
          p.selftext.length > 5 && p.title.length > 10 && p.score >= 10 && !p.over_18
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 3) return null;
          return {
            external_id: `rpuns_${p.id}`,
            source:   'reddit.com/r/puns',
            category: 'Pun',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 3000,
            is_nsfw:  false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/AntiJokes',
    async fetch() {
      const sorts = ['top', 'hot', 'new'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/AntiJokes/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext && p.selftext !== '[deleted]' && p.selftext !== '[removed]' &&
          p.selftext.length > 10 && p.title.length > 15 && p.score >= 50 && !p.over_18
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `antijokes_${p.id}`,
            source:   'reddit.com/r/AntiJokes',
            category: 'Anti-Jokes',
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
    name: 'Reddit r/offensivejokes',
    async fetch() {
      const sorts = ['top', 'hot', 'new'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/offensivejokes/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext && p.selftext !== '[deleted]' && p.selftext !== '[removed]' &&
          p.selftext.length > 10 && p.title.length > 10 && p.score >= 50
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `offensivejokes_${p.id}`,
            source:   'reddit.com/r/offensivejokes',
            category: 'Dark',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 3000,
            is_nsfw:  true
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/3amjokes',
    async fetch() {
      const sorts = ['top', 'hot', 'new'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/3amjokes/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext && p.selftext !== '[deleted]' && p.selftext !== '[removed]' &&
          p.selftext.length > 10 && p.title.length > 10 && p.score >= 25 && !p.over_18
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `amjokes_${p.id}`,
            source:   'reddit.com/r/3amjokes',
            category: 'Misc',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 2000,
            is_nsfw:  false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/Riddles',
    async fetch() {
      const sorts = ['top', 'hot', 'new'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/riddles/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext && p.selftext !== '[deleted]' && p.selftext !== '[removed]' &&
          p.selftext.length > 10 && p.title.length > 15 && p.score >= 25 && !p.over_18
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `riddles_${p.id}`,
            source:   'reddit.com/r/riddles',
            category: 'Riddles',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 3000,
            is_nsfw:  false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/wordplay',
    async fetch() {
      const sorts = ['top', 'hot', 'new'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/wordplay/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext && p.selftext !== '[deleted]' && p.selftext !== '[removed]' &&
          p.selftext.length > 5 && p.title.length > 10 && p.score >= 25 && !p.over_18
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 3) return null;
          return {
            external_id: `wordplay_${p.id}`,
            source:   'reddit.com/r/wordplay',
            category: 'Pun',
            title:    words(story, 9),
            story,
            punchline,
            is_hot:   p.score > 3000,
            is_nsfw:  false
          };
        })
        .filter(Boolean);
    }
  },
  {
    name: 'Reddit r/darkjokes',
    async fetch() {
      const sorts = ['top', 'hot', 'new'];
      const times = ['month', 'year', 'all'];
      const sort  = sorts[Math.floor(Math.random() * sorts.length)];
      const t     = times[Math.floor(Math.random() * times.length)];
      const res   = await fetch(
        `https://www.reddit.com/r/darkjokes/${sort}.json?limit=100&t=${t}`,
        { headers: { 'User-Agent': 'HaHa-Jokes-App/1.0' }, signal: AbortSignal.timeout(10000) }
      );
      const data = await res.json();
      return (data.data?.children || [])
        .map(p => p.data)
        .filter(p =>
          p.selftext && p.selftext !== '[deleted]' && p.selftext !== '[removed]' &&
          p.selftext.length > 10 && p.title.length > 10 && p.score >= 50
        )
        .map(p => {
          const story     = p.title.trim();
          const punchline = p.selftext.trim().split('\n\n')[0].trim();
          if (!punchline || punchline.length < 5) return null;
          return {
            external_id: `darkjokes_${p.id}`,
            source:   'reddit.com/r/darkjokes',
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
      const jokes = (await source.fetch()).filter(j => !isHateful(j));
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

// ── Hate speech filter ────────────────────────────────────────
const HATE_PATTERNS = [
  /\bn[i1!]gg[ae3]r/i, /\bn[i1!]gg[ae3]rs/i, /\bk[i1!]ke/i, /\bk[i1!]kes/i,
  /\bsp[i1!]c/i, /\bch[i1!]nk/i, /\bw[e3t]tb[a4]ck/i, /\bg[o0][o0]k/i,
  /\bc[o0][o0]n\b/i, /\bj[i1]gz?[a4]b[o0][o0]/i, /\bs[a4]nd ?n[i1]gg/i,
  /\btowel ?head/i, /\bh[a4]jj[i1]/i, /\btr[a4]nn[yi]/i,
  /why (do|are|is) (black|jewish|asian|mexican|chinese|arab) (people|guys|men|women)/i,
  /what do you call a (black|jewish|asian|mexican|chinese|arab)/i,
];

function isHateful(joke) {
  const text = `${joke.story || ''} ${joke.punchline || ''}`;
  return HATE_PATTERNS.some(p => p.test(text));
}

// ── One-time dataset import ───────────────────────────────────
async function importDatasets() {
  const datasets = [
    {
      name: 'stupidstuff.json',
      url:  'https://raw.githubusercontent.com/taivop/joke-dataset/master/stupidstuff.json',
      parse(raw) {
        return raw
          .filter(j => j.body && j.body.length > 60 && j.rating >= 3)
          .map(j => {
            const parts = j.body.split(/\n\n+/);
            let story, punchline;
            if (parts.length >= 2) {
              punchline = parts.pop().trim();
              story     = parts.join('\n\n').trim();
            } else {
              const sents = j.body.match(/[^.!?]+[.!?]+/g) || [];
              if (sents.length < 2) return null;
              punchline = sents.pop().trim();
              story     = sents.join(' ').trim();
            }
            if (!story || !punchline || punchline.length < 8 || story.length < 15) return null;
            return {
              external_id: `stupid_${j.id}`,
              source:   'stupidstuff.org',
              category: capitalise(j.category || 'Misc'),
              title:    words(story, 9),
              story,
              punchline,
              is_hot:   j.rating >= 4.5,
              is_nsfw:  false
            };
          })
          .filter(Boolean);
      }
    },
    {
      name: 'wocka.json',
      url:  'https://raw.githubusercontent.com/taivop/joke-dataset/master/wocka.json',
      parse(raw) {
        return raw
          .filter(j => j.body && j.body.length > 60)
          .map(j => {
            const parts = j.body.split(/\n\n+/);
            let story, punchline;
            if (parts.length >= 2) {
              punchline = parts.pop().trim();
              story     = parts.join('\n\n').trim();
            } else {
              const sents = j.body.match(/[^.!?]+[.!?]+/g) || [];
              if (sents.length < 2) return null;
              punchline = sents.pop().trim();
              story     = sents.join(' ').trim();
            }
            if (!story || !punchline || punchline.length < 8 || story.length < 15) return null;
            return {
              external_id: `wocka_${j.id}`,
              source:   'wocka.com',
              category: capitalise(j.category || 'Misc'),
              title:    j.title ? words(j.title, 9) : words(story, 9),
              story,
              punchline,
              is_hot:   false,
              is_nsfw:  false
            };
          })
          .filter(Boolean);
      }
    }
  ];

  for (const ds of datasets) {
    try {
      console.log(`[Scraper] Importing ${ds.name}…`);
      const res   = await fetch(ds.url, { signal: AbortSignal.timeout(60000) });
      const raw   = await res.json();
      const jokes = ds.parse(raw).filter(j => !isHateful(j));
      let added = 0;
      for (const joke of jokes) {
        if (await insertJoke(joke)) added++;
      }
      console.log(`[Scraper] ${ds.name}: ${jokes.length} parsed, ${added} added`);
    } catch(err) {
      console.warn(`[Scraper] Dataset ${ds.name} failed: ${err.message}`);
    }
  }
}

// ── Aggressive first-boot burst ───────────────────────────────
async function burstScrapeIfNeeded() {
  await importDatasets();
  const count = await getTotalCount();
  if (count < 2000) {
    console.log(`[Scraper] ${count} jokes — running burst scrape to build up DB…`);
    for (let i = 0; i < 10; i++) {
      await scrapeOnce();
      const now = await getTotalCount();
      console.log(`[Scraper] Burst ${i + 1}/10 complete — DB at ${now} jokes`);
      if (now >= 2000) break;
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
