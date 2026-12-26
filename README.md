# exyvt site v3

Static site in `public/` + one Cloudflare Worker in `src/worker.js`.

## Pages
- `/` home (bio, latest 3 YouTube videos live, latest release, feed preview, anonymous message box)
- `/music` discography (live from the iTunes lookup API)
- `/videos` latest 12 YouTube uploads live + blåhajcast
- `/projects` apps, hardware writeup, exy records, tech collection, old-site archive (bot, BLÅHAJ NEWS, podcast, crew)
- `/feed` aggregated feed + tabs per source + RSS at `/feed.xml`

- `/contact` email, telegram, anonymous message box
- `/links` all links with brand icons + search
- `/404.html`, `/manifest.json`, `/icons.js` (brand icon paths, simple-icons CC0)

Dark theme only (Persona 3 Reload menu style).

## Single-file build for 12Studios (exyvt.lynks.cyou)

`"$FREEBUFF_BUN" scripts/build-single.js` packs all pages, styles, scripts, the avatar, icon set and release data into one document at `public/lynks.html` (also copied to `dist/exyvt-lynks.html`). The single document uses hash routes (`#/music`, `#/videos`, ...) and keeps the same design, page wipes, menu motion and live API calls (API requests go to the preview worker).

`/lynks.html` is served with CORS headers. The 12Studios site `exyvt` (host `exyvt.lynks.cyou`) uses a small document (`dist/exyvt-lynks-shell.html`) that loads `/lynks.html` and writes it into the page. Rebuild after site changes and redeploy `/lynks.html` with the site.

## Feed sources (server-side, no CORS)
- Fediverse: `https://furries.club/@exyvt.rss`
- a-amusement: `https://app.a-amu.uk/api/v1/posts?username=exyvt&limit=40` (public API v1, docs at `/api-docs`, no key needed, CORS `*`). The Worker tries the host, then r.jina.ai, codetabs and allorigins proxies. The browser also fetches the same API directly and merges. If the host is over its allowance (HTTP 429), the last good posts stay cached in memory for up to 6 hours.
- YouTube: channel Atom feed `UC-uGaC1sD6A5WYqBIr3gB3Q`
- GitHub: `https://github.com/exyvt.atom`
- Music: iTunes lookup `id=1755414397&entity=album`
- Scrobbles: ListenBrainz public API (`api.listenbrainz.org/1/user/exyvt/listens`, `playing-now`). it also imports the last.fm history. Album art comes from Spotify oEmbed or Cover Art Archive.

`/api/scrobbles?count=12` returns the live scrobbles + `playingNow` (cached 30 seconds). The music page loads it every minute.
`/api/stats` returns the live number boxes: Spotify monthly listeners (artist page), ListenBrainz listen count, GitHub public repo count and the release count. Cached 60 seconds, and the browser reloads it every minute.
`/api/videos?limit=3` returns the latest YouTube videos from the channel Atom feed (cached 5 minutes). The home page shows 3, the videos page shows 12.

Feed data is cached in memory for 5 minutes. The browser refreshes it every 3 minutes (feed page) and on tab focus.

## Anonymous message box
`POST /api/message` with `{ "text": "..." }` (1-280 chars). The Worker calls
`http://api.callmebot.com/start.php?source=web&user=@exyvt&text=<text>&lang=en-US-Standard-B`
and returns `{ ok: true }`. A 65-second cooldown matches callmebot's per-user limit (in-memory, so it resets when the Worker restarts).

