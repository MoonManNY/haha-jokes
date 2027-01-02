# HaHa.com — Project Notes
Last updated: December 2026

---

## What This Is

A joke web app live at **haha.com** (deployed on Railway via GitHub auto-deploy).
Stack: Node.js / Express / PostgreSQL. No frontend framework — vanilla JS.

**GitHub repo:** push to main → Railway auto-deploys.
**Railway settings:** start command, health check (`/api/count`) and website type (Server) are set in Railway → haha-jokes → Settings, not in a file. The Node version comes from `engines` in `package.json`.
**Admin panel:** `/admin.html` — requires HTTP Basic Auth (password set in Railway env vars).

---

## What's Been Built

### Core App
- [x] Joke feed with swipe/tap to cycle jokes
- Visitors come first (John's rule): work that goes through many jokes pauses for them, `visitors-first.js`. Nobody may wait for a list to be made again: keep the old one until the new one is ready (`checkedJokes` in `server.js`). The log says `[Waiting]` when visitors had to wait half a second or more.
- [x] 3-tier rating system: Meh / Funny / Really Funny
- [x] Wilson score ranking (statistically sound, not just raw upvotes)
- [x] Category filtering (one row of the biggest, the rest under More; hidden below 50 jokes,
      see `MIN_CATEGORY_JOKES` in `db.js`)
- [x] Collection filtering (separate pill row)
- [x] Submit a joke form with rate limiting (5/hr per IP)
- [x] Punchlines stay covered everywhere until somebody asks: `coveredPunch` in `public/index.html`, and in `server.js` for the other pages (`public/cover.js`, `public/cover.css`)
- [x] The Back button closes a pop-up or goes back to the jokes before it leaves the site (`stepIn` in `public/index.html`)
- [x] Toast notifications (at the bottom; on the play page of a phone at the top, so they don't cover the rating buttons)
- [x] Share joke — `/share/:id` server-rendered with full OG tags
- [x] Share pop-up: email it to a friend (login needed, limits in `JOKE_EMAILS` in `db.js`, the friend can
      answer Funny or Not funny, which the sender hears about, and can stop these emails;
      `saved_friends` keeps the addresses for the sender's own list only), text it or use another app, copy the link. Link previews show the setup only (`share-image.js`)
- [x] Page with the jokes a person likes, `/likes/:id`: off until they open it under Me, nickname only, no NSFW. Really Funny ones first; from 12 jokes a row of groups (`?show=`); Show more (`?n=`); one at a time with rating buttons (`?one=`).
      Others can follow it, and see what those people like in Top, under Following
- [x] Daily joke page — `/daily` with countdown to next joke, OG tags
- [x] PWA (service worker registered, installable)
- [x] Joke topics for Google, `/jokes` and `/jokes/dad-jokes` and so on (`topics.js`): only checked jokes with
      finished text, no NSFW. A topic opens by itself at 20 jokes
- [x] One memory of heard dad jokes for all dad pages (`public/dad-files/heard.js`), also with the login, and a random pick from the whole list where better jokes come more often.
- [x] Dad's mouth follows each recording (`public/dad-files/mouth.js`): the browser measures the loudness, so new recordings need nothing extra.
- [x] A car ride, `/dad/car`, and First to laugh loses, `/dad/game` (`dad-rooms.js`, `public/dad-files/{car,game}.js`, `rooms.css`): only recorded jokes fit for children. The front page leads there under "What do you need a joke for?"
- [x] The dad jokes site, `/dad` (`dad.js`, `dad-drawings.js`, `public/dad-files/`): Dad tells a joke, people hold a button to groan
      (short = Funny, long = Really Funny), recordings, videos, every dad joke in a tool chest, lunch box notes to print.
      New checked jokes in the category Dad Jokes show up by themselves. A video of another category joins with `"dad": true` in `joke-video.json`. `/jokes/dad-jokes` leads here
      (`dad-list.js`). Dad jokes from other categories are listed in `dad-picks.json`: they show in both places, also under the quality bar.
      The best 300 are in the page. `/api/dad/more` gives the others a few at a time: 15 for the stage, 60 for a drawer. They count toward the 500 jokes an address may read in a day.
- [x] Sitemap — `/sitemap.xml`: topics and checked jokes. Unchecked jokes, and everything on a railway.app
      address, tell Google not to list them. Once `APP_URL` is https://haha.com the links name that address
- [x] PNG og:image generated server-side via `@resvg/resvg-js` (no native deps)

### Admin Panel (`/admin.html`)
- [x] HTTP Basic Auth (set `ADMIN_PASSWORD` in Railway)
- [x] Dashboard (`dashboard.js`, `public/admin-dashboard.js`): key numbers, a page for every joke, recording and video, history. Every section with `data-menu` gets its own page
- [x] Voices and characters (`performers.js`, `characters.json`) can be switched off. Read `/api/performers/off` before making a new recording or video. A new video in `joke-video.json` needs `character`, `voice` and `words`
- [x] LaughDad.com has its own dashboard at /admin/laughdad (`laughdad-numbers.js`, `admin/laughdad.html`): only what happens at laughdad.com, read from `events`. Kept apart from the HaHa admin page, so that it can move to an admin of its own
- [x] Stats dashboard (total jokes, ratings, subscribers, open reports)
- [x] Joke management — edit, delete, approve
- [x] Reports section — view, resolve, edit/delete reported jokes
- [x] Subscribers section: view list
- [x] Weekly email: the next two are planned ahead and shown on the dashboard, to review (replace jokes, change the subject, skip, send a test) and see those that went out. `weekly.js` keeps the emails, `weekly-email.js` is the look, `digest.js` sends. The rating buttons open `email-rating.js`: the rating is saved there, and the other jokes follow. The site only picks mild jokes for its emails: `mild.js`. A video joke joins at more than 30 videos.
- [x] Duplicates section — scan DB for similar jokes, AI review via Claude
- [x] Joke Clean-up section — before/after of jokes with damaged text, Fix all, Undo
      (new jokes are cleaned on the way in; `cleanup.js` runs the rules, tests: `npm test`)

- [x] Categories section — combine categories that mean the same (Animal + Animals), Undo
      (new jokes get the combined name on the way in; names in `categories.js`)

### Members' club (`members.js`, `public/invite.js`, `/members`)
- After 5 rated jokes, right after a Funny or Really Funny, one invitation takes a turn in the pile of jokes. The switch (a fair test where half of the visitors get it, or everybody) and the comparison of both halves are on the admin page under Members' club. `/?invite` shows it uncounted.
- New members pick a nickname on the welcome screen. The members' room has a daily joke, a vote on the next joke to film, a video and a membership card.
- **A video for members first**: give it `"members_until": "2027-01-15T17:00:00Z"` in `joke-video.json`. Until then only the members' room shows it, and its file can't be opened without the key.
- A vote ends on Friday at noon in New York. A winner counts as filmed once a video with its joke's id is in `joke-video.json`. While two winners wait for their video, no new vote opens.

### Scraper (`scraper.js`)
- [x] Reddit sources: r/jokes, r/dadjokes, r/darkhumor, r/ProgrammerHumor,
      r/cleanjokes, r/puns, r/AntiJokes, r/offensivejokes, r/3amjokes,
      r/Riddles, r/wordplay, r/darkjokes
- [x] Sorts: hot, top, new (all three for each subreddit)
- [x] API sources: JokeAPI (ChuckNorris removed: about 100 kept in `chuck-norris.js`, the rest hidden, Undo on the admin page)
- [x] Dataset import: taivop/joke-dataset (stupidstuff.json ~3,773 jokes,
      wocka.json ~10,019 jokes) — imported on first burst if DB < 2000 jokes
- [x] Hate speech filter — JS-side `isHateful()` blocks bad jokes before insert
- [x] Startup purge — `purgeHatefulJokes()` cleans existing DB on boot
      (uses PostgreSQL word boundaries `\y` to avoid false matches)

### Deduplication (`similar.js`)
- [x] pg_trgm similarity scoring to find near-duplicate jokes
- [x] `potential_duplicates` table with status tracking
- [x] Admin UI to keep/dismiss pairs

### Database (`db.js`)
- [x] Tables: jokes, user_ratings, reports, subscribers, potential_duplicates
- [x] pg_trgm extension enabled
- [x] Wilson score computed in SQL with LATERAL subquery
- [x] getAllJokeIds(), scanForDuplicates(), getPendingDuplicates(), etc.

---

## Environment Variables (set in Railway)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string (auto-set by Railway Postgres plugin) |
| `ADMIN_PASSWORD` | Password for `/admin.html` Basic Auth |
| `RESEND_API_KEY` | Sends email through Resend (welcome email, weekly digest, login links) — all are off without it |
| `BETTERSTACK_ERRORS_DSN` | Where error reports go (Better Stack, application HaHa) — no reports without it |
| `EMAILS_A_DAY` | Emails the Resend plan allows in a day, 100 if it isn't set. `mailbag.js` keeps 40 of them for logins and sign-ups, and reports `EmailsRunningLow` at 70% — optional |
| `EMAIL_FROM` | Sender, default `HaHa.com <jokes@mail.haha.com>`; its domain must be verified in Resend — optional |
| `APP_URL` | Site address used in email links, e.g. `https://haha.com` — optional |

Admin username is: `admin`

---

## Design Concepts (not yet implemented — for reference)

Design mockup pages are in `public/` — view them live:
- `/design-concepts.html` — Vol. 1 (Reveal, Arcade, Editorial, Immersive)
- `/design-concepts2.html` — Vol. 2 (Aurora, Terracotta, Chrome Y2K, Holo)
- `/design-concepts-scroll.html` — Vol. 2 with long jokes to test scroll behavior

**Favorites to consider:** Decide which concept (or mix of elements) to use
before implementing. Each mockup is interactive — click rating buttons to cycle jokes.

---

## Known Issues / Bugs

- **Reports table mismatch:** Admin queries `resolved_at` but schema column is `resolved` (integer).
  Fix: alter table or update the query in `server.js` and `admin.html`.
- **Daily joke email not scheduled:** `/daily` page exists but no cron job sends it at 8am.
- **Share prompt not triggered:** No "share this joke" prompt appears after a "Really Funny" rating.

---

## What's Next (priority order)

### High priority
1. **Pick a design and rebuild the UI** — choose from design concepts or mix elements.
   Current UI is functional but busy on mobile. This is the biggest Uwin.
2. **Fix reports table bug** — `resolved` vs `resolved_at` column mismatch.
3. **Link /daily from main app** — add a "Daily Joke" button or nav item in index.html.

### Medium priority
4. **Share prompt after "Really Funny" rating** — show a native share sheet or copy-link toast.
5. **Daily joke email cron** — use Railway's cron job feature or a simple setInterval
   to call a `/api/admin/send-digest` endpoint at 8am daily.
6. **Submit sitemap to Google Search Console** — manual step, takes 5 min.
   Go to search.google.com/search-console → Sitemaps → submit `https://haha.com/sitemap.xml`

### Low priority / Nice to have
7. **Analytics** — Plausible, Fathom, or self-hosted Umami. No Google Analytics.
8. **PWA to Google Play Store** — use Bubblewrap CLI to wrap the PWA as an APK.
9. **Category icons** — add emoji or SVG icons to category pills.
10. **Joke of the Week** email (longer digest, not just one joke).
11. **User accounts** — stretch goal; would enable saved jokes, streaks, leaderboard.

---

## File Structure

```
jokes-app/
  server.js          — Express app, all routes, auth middleware
  db.js              — PostgreSQL pool, all DB functions, schema init
  scraper.js         — Reddit + API scraping, dataset import, hate filter
  deduplicator.js    — Claude Haiku AI duplicate detection
  categories.js      — One name for categories that mean the same
  similar.js         — Finds jokes with nearly the same text (duplicate scan)
  cleanup.js         — Cleans up joke text using the three files below
  linebreaks.js      — Repairs line breaks in the middle of sentences
  quotes.js          — Repairs quotation marks and lost paragraphs
  spelling.js        — Puts back missing spaces between words (word lists: common-words.json)
  package.json
  public/
    index.html       — Main app (the joke feed)
    admin.html       — Admin panel
    sw.js            — Service worker (PWA)
    design-concepts.html        — UI mockups Vol. 1
    design-concepts2.html       — UI mockups Vol. 2
    design-concepts-scroll.html — Scroll behavior test
```

---

## How to Resume on a New PC

1. Clone the repo from GitHub
2. `npm install`
3. Set up a local `.env` file (or use Railway's env vars if testing on Railway):
   ```
   DATABASE_URL=postgresql://...
   ADMIN_PASSWORD=yourpassword
   ```
4. `node server.js`
5. Visit `http://localhost:3000`

The DB schema auto-creates on first run (see `initDb()` in db.js).
You won't have jokes locally unless you run the scraper or import from the Railway DB.

To pull a copy of the production DB:
```
railway db export > backup.sql   # from inside the project dir with Railway CLI
psql your_local_db < backup.sql
```

### The daily dad joke (dad-daily.js)
- One joke a day for everybody (table dad_daily_jokes), also the first one on /dad. Emailed from 7 AM New York time to who asked (dad_daily). The email (dailyEmail in dad-email.js) never holds the punchline. `DAD_DAILY_LIMIT` is the most people a day (40, because Resend's free plan sends 100 emails a day in total); 0 switches it off.
- Days in a row: table dad_days, by the visitor's own calendar. Links in the email carry a token, so a mail app's own browser counts for the right person. It doesn't log anybody in.
- "Top X%" is only shown with at least 20 people to compare with, and only for the better half.

### What works on the dad pages (dad-learn.js)
- Votes of 5 or more people move a joke up or down Dad's list (followVotes in server.js). It never hides one. On /dad the jokes with a recording still come first.
- Each visitor hears more of the subjects they rate well (and less of the others, never none). Worked out at each visit from their ratings and events; nothing extra is stored.
- After the third rating of a visit Dad suggests something they haven't tried. What people take up is suggested more often. One visitor in five gets no suggestion, to compare with.
- Report and one switch for all of it: /admin/laughdad/learn. The daily run can read it at /api/run/dad-learn.
- **A new feature on the dad pages** goes in FEATURES in dad-learn.js (and in DO in public/dad-files/dad.js if Dad may suggest it), and its launch in LAUNCHES.

### Dad jokes by subject, and Google (dad-subjects.js)
- One page per subject, such as /animal-dad-jokes on LaughDad.com and /dad/animal-dad-jokes here. A page opens by itself with 15 jokes that fit; open pages are in the sitemap and under the tool chest. Both addresses name LaughDad.com as the original.
- Keep the list short, and give every page its own words: Google holds masses of thin or nearly equal pages against a site.
- public/google....html proves to Google Search Console that the sites are ours. It has to stay.
- An address LaughDad.com doesn't know answers 404 (dad-files/lost.html).
