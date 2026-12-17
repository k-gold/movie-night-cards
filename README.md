# Movie night cards

Six face-down mystery cards, lettered A to F, dealt from the family's G/PG movie library. Flip as many as you like, tap one to select it, and lock it in. Each card shows the poster, the title, and the service it's on.

- **Library:** the Google Sheet "Movie night library" (tab `Library`). Add a movie by typing its title and year on the next empty row.
- **Watched and favorites:** "Lock it in" ticks Watched and stamps the date in the Sheet. Watched movies leave the deck unless they're starred as favorites.
- **Nightly check (3–4 am Central):** matches new rows to TMDB, fills rating and poster, records where each movie streams now, hides movies that left your services, and adds well-liked G/PG arrivals (at least 500 TMDB votes, average 7+). The first night adds the top 10 per service. App-added rows say "App" in the Added by column; delete any you don't want and they won't come back.

Services: Disney+, Netflix, Prime Video, Apple TV, HBO Max. Provider IDs and JustWatch links live in `lib/services.ts`.

## Setup

Everything below can be done from a phone browser, though a computer is easier for step 2.

### 1. Deploy on Vercel

1. Go to [vercel.com/new](https://vercel.com/new), sign in with GitHub, and import `k-gold/movie-night-cards`.
2. Keep the defaults and click **Deploy**. Until step 3 is done the app deals a small demo deck, so you can try it right away.
3. Your address is shown on the project page, something like `movie-night-cards.vercel.app`.

### 2. Let the app edit the Sheet (Google service account)

1. Open [console.cloud.google.com](https://console.cloud.google.com), create a project (any name, e.g. "Movie night").
2. In the search bar, open **Google Sheets API** and click **Enable**.
3. Go to **IAM & Admin → Service Accounts → Create service account**. Name it `movie-night`. Skip the optional steps.
4. Open the new account, go to **Keys → Add key → Create new key → JSON**. A file downloads.
5. Open the Sheet, click **Share**, paste the service account's email (it ends in `iam.gserviceaccount.com`), and give it **Editor**.

### 3. Add the settings in Vercel

Project → **Settings → Environment Variables**, add:

| Name | Value |
| --- | --- |
| `SHEET_ID` | `1y-9HC266IyEZPZasJAJRXx826gU-BGDcPXfDcj8drgM` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `client_email` from the JSON file |
| `GOOGLE_PRIVATE_KEY` | `private_key` from the JSON file, the whole thing including `-----BEGIN` and `\n` |
| `CRON_SECRET` | any long random string |
| `TMDB_API_KEY` | add in step 4 |

Then **Deployments → ⋯ → Redeploy** so the settings take effect.

### 4. TMDB key

1. Create a free account at [themoviedb.org](https://www.themoviedb.org/signup).
2. **Settings → API → Create → Developer**. Use your Vercel address (or the GitHub repo URL) as the application URL; "Personal family movie picker" is a fine description.
3. Copy either the **API Key** or the **API Read Access Token** into `TMDB_API_KEY` in Vercel, then redeploy.

### 5. Run the first check

Open `https://YOUR-APP.vercel.app/api/cron/refresh?secret=YOUR_CRON_SECRET` once. It takes a few seconds and returns a short report (movies checked, any that left your services, movies added). After that it runs by itself every night.

## Notes

- Ratings: only G, PG, or blank (not yet looked up) are dealt. The nightly check fills blanks from TMDB; anything rated higher stays in the Sheet but out of the deck.
- Rows you delete from the Library tab are remembered in the `Seen` tab, so the app never re-adds them.
- Anyone with the app's link can deal cards and mark movies watched. Keep the link in the family.
- Streaming data comes from JustWatch via TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.
