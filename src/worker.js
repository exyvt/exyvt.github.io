// exyvt site worker: serves static assets and aggregates public feeds.
const YT_CHANNEL = "UC-uGaC1sD6A5WYqBIr3gB3Q";
const ITUNES_ARTIST = "1755414397";
const AAMU_USER = "exyvt";
const AAMU_BASE = "https://app.a-amu.uk";
const EXCLUDE_ARTISTS = /themaxcrafter/i;
const CACHE_TTL = 300; // 5 minutes
const MESSAGE_COOLDOWN = 65000; // callmebot allows one call per user every 65 seconds

const SOURCES = [
  { id: "fediverse", label: "Fediverse" },
  { id: "aamusement", label: "a-amusement" },
  { id: "youtube", label: "YouTube" },
  { id: "github", label: "GitHub" },
  { id: "scrobbles", label: "Scrobbles" },
];

const LB_USER = "exyvt";
const LB_BASE = "https://api.listenbrainz.org/1/user";
const SCROBBLE_TTL = 30000; // 30 seconds
const FEED_SCROBBLES = 8;

const NAMED = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘",
  ldquo: "“", rdquo: "”", copy: "©", reg: "®", trade: "™", middot: "·",
};

function decode(str = "") {
  return str.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === "#") {
      const n = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

function strip(html = "") {
  const text = decode(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n\n")
      .replace(/<[^>]+>/g, " ")
  );
  return text.replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function tag(block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`));
  return m ? m[1].trim() : "";
}

function collapse(str, max = 260) {
  const s = String(str || "").replace(/\s*[\u2013\u2014]\s*/g, " - ").replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}

async function getText(url, timeout = 9000) {
  const res = await fetch(url, {
    headers: {
      "user-agent": "Mozilla/5.0 (compatible; exyvt-site/1.0; +https://exyvt.example)",
      accept: "application/atom+xml, application/rss+xml, application/xml, application/json, text/xml, */*",
    },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

function parseFediverse(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const b = m[1];
    const raw = decode(tag(b, "description"));
    const text = strip(raw);
    const url = tag(b, "link") || tag(b, "guid");
    const date = new Date(tag(b, "pubDate"));
    if (!text || !url || isNaN(date)) continue;
    const img = (raw.match(/<img[^>]+src="([^"]+)"/) || [])[1] || null;
    items.push({
      source: "fediverse",
      author: "Lilith Tuczai",
      handle: "@exyvt@furries.club",
      text: collapse(text, 700),
      url,
      date: date.toISOString(),
      image: img,
      avatar: "/assets/avatar.jpg",
    });
  }
  return items;
}

function absAamu(url) {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return AAMU_BASE + (String(url).startsWith("/") ? "" : "/") + url;
}

// One post from the a-amusement API v1: GET /api/v1/posts?username=...
// Shape: { ok, posts: [{ id, content, image_url, created_at, url, author: { username,
// display_name, avatar_url, profile_url }, likes, comments, reposts, reposted_by }], next_cursor }
function mapAamuPost(p) {
  if (!p || typeof p !== "object") return null;
  const content = collapse(p.content || "", 600);
  const image = absAamu(p.image_url);
  if (!content && !image) return null;
  const author = p.author || {};
  const reposter = p.reposted_by && typeof p.reposted_by === "object" ? p.reposted_by : null;
  const repostName = reposter ? reposter.username : typeof p.reposted_by === "string" ? p.reposted_by : "";
  const date = new Date(p.created_at || p.reposted_at || p.inserted_at || "");
  if (isNaN(date)) return null;
  const username = author.username || "user";
  return {
    source: "aamusement",
    author: author.display_name || username,
    handle: repostName ? `@${username} · reposted by @${repostName}` : `@${username}@a-amu.uk`,
    text: content,
    url: p.url || (p.id ? `${AAMU_BASE}/post.php?id=${p.id}` : AAMU_BASE),
    date: date.toISOString(),
    image,
    avatar: absAamu(author.avatar_url) || "/assets/avatar.jpg",
    meta: { likes: p.likes || 0, comments: p.comments || 0, reposts: p.reposts || 0 },
  };
}

function parseAamusement(json) {
  let data = json;
  if (typeof json === "string") {
    try {
      data = JSON.parse(json);
    } catch (e) {
      const start = json.indexOf("{");
      const end = json.lastIndexOf("}");
      if (start < 0 || end <= start) return [];
      try { data = JSON.parse(json.slice(start, end + 1)); } catch (err) { return []; }
    }
  }
  if (!data || data.ok === false || !Array.isArray(data.posts)) return [];
  return data.posts.map(mapAamuPost).filter(Boolean);
}

const ytId = (url = "") => (url.match(/[?&]v=([\w-]{6,})/) || [])[1] || (url.match(/youtu\.be\/([\w-]{6,})/) || [])[1] || "";

function parseYoutube(xml) {
  const items = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const b = m[1];
    const yt = tag(b, "yt:videoId");
    const title = decode(tag(b, "title"));
    const url = (b.match(/<link rel="alternate" href="([^"]+)"/) || [])[1] || (yt ? `https://www.youtube.com/watch?v=${yt}` : "");
    const published = new Date(tag(b, "published"));
    if (!title || !url || isNaN(published)) continue;
    const desc = strip(decode(tag(b, "media:description")));
    const image = (b.match(/<media:thumbnail url="([^"]+)"/) || [])[1] || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : null);
    items.push({
      source: "youtube",
      author: "exyvt.",
      handle: "@exyvt",
      id: yt || ytId(url),
      title,
      text: collapse(desc, 200),
      url,
      date: published.toISOString(),
      image,
      avatar: "/assets/avatar.jpg",
    });
  }
  return items;
}

let videoCache = { at: 0, items: [] };

async function getVideos(limit = 12, force = false) {
  const now = Date.now();
  if (!force && videoCache.items.length && now - videoCache.at < CACHE_TTL * 1000) return videoCache.items.slice(0, limit);
  try {
    const xml = await getText(`https://www.youtube.com/feeds/videos.xml?channel_id=${YT_CHANNEL}`);
    const items = parseYoutube(xml).map((v) => ({
      id: v.id,
      title: v.title,
      url: v.url,
      date: v.date,
      image: v.image,
      text: v.text,
    }));
    if (items.length) videoCache = { at: now, items };
  } catch (e) {
    if (!videoCache.items.length) throw e;
  }
  return videoCache.items.slice(0, limit);
}

function parseGithub(xml) {
  const items = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const b = m[1];
    let title = strip(decode(tag(b, "title")));
    const url = (b.match(/<link[^>]+href="([^"]+)"/) || [])[1];
    let raw = tag(b, "published");
    if (/ UTC$/.test(raw)) raw = raw.replace(/ UTC$/, "Z").replace(" ", "T");
    else raw = raw.replace(" ", "T").replace(/ ([+-]\d{4})$/, "$1").replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
    const date = new Date(raw);
    if (!title || !url || isNaN(date)) continue;
    // "exyvt pushed exyvt" -> "pushed to exyvt/exyvt"
    let text = title.replace(/^exyvt /, "");
    const push = text.match(/^pushed (.+)$/);
    if (push) text = `pushed to ${push[1]}/${push[1]}`;
    items.push({
      source: "github",
      author: "exyvt",
      handle: "github.com/exyvt",
      text: collapse(decode(text).replace(/^./, (c) => c.toUpperCase()), 240),
      url,
      date: date.toISOString(),
      image: null,
      avatar: "/assets/avatar.jpg",
    });
  }
  return items;
}

// Public API v1 (docs: https://app.a-amu.uk/api-docs), read-only, no key needed.
// Query: username (filter), limit (1-100), cursor (from next_cursor).
const AAMU_API = `${AAMU_BASE}/api/v1/posts?username=${encodeURIComponent(AAMU_USER)}&limit=40`;
const AAMU_ROUTES = [
  (u) => u,
  (u) => `https://md.dhr.wtf/?url=${encodeURIComponent(u)}`,
  (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}`,
  (u) => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`,
  // Google Translate proxy: works when the site host blocks other servers.
  (u) => `${u.replace("https://app.a-amu.uk", "https://app-a--amu-uk.translate.goog")}&_x_tr_sl=auto&_x_tr_tl=en&_x_tr_hl=en`,
  (u) => `https://r.jina.ai/${u}`,
];
let aamuCache = { at: 0, items: [] };
const AAMU_STALE_TTL = 24 * 3600 * 1000;

async function getAamusement() {
  const now = Date.now();
  if (aamuCache.items.length && now - aamuCache.at < CACHE_TTL * 1000) return aamuCache.items;
  const attempt = async (wrap) => {
    const text = await getText(wrap(AAMU_API), 8000);
    let items = parseAamusement(text);
    // allorigins /get wraps the answer in { contents: "..." }.
    if (!items.length) {
      try {
        const wrapped = JSON.parse(text);
        if (wrapped && typeof wrapped.contents === "string") items = parseAamusement(wrapped.contents);
      } catch (e) {}
    }
    if (items.length) return items;
    throw new Error("a-amusement returned no posts");
  };
  let lastErr = "a-amusement is on a break right now.";
  try {
    // Try every route at once and keep the first good answer. Stay under 6 s
    // so the feed still loads fast when the a-amu host is down.
    const items = await Promise.race([
      Promise.any(AAMU_ROUTES.map(attempt)),
      new Promise((_, reject) => setTimeout(() => reject(new Error("a-amusement timed out")), 8500)),
    ]);
    aamuCache = { at: now, items };
    return items;
  } catch (e) {
    if (e && e.errors && e.errors[0] && e.errors[0].message) lastErr = e.errors[0].message;
    else if (e && e.message) lastErr = e.message;
    // Turn hosting-allowance / gateway errors into a friendly message.
    if (/429|allowance|522|502|503|504|timed out|unreachable/i.test(lastErr)) {
      lastErr = "a-amusement is on a break right now.";
    }
  }
  // Keep the last good posts when the host is over its allowance or down.
  if (aamuCache.items.length && now - aamuCache.at < AAMU_STALE_TTL) return aamuCache.items;
  throw new Error(lastErr);
}

async function getReleases() {
  const res = await fetch(`https://itunes.apple.com/lookup?id=${ITUNES_ARTIST}&entity=album&limit=60&country=us`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw new Error(`iTunes HTTP ${res.status}`);
  const data = await res.json();
  const out = [];
  for (const r of data.results || []) {
    if (r.wrapperType !== "collection" || !r.collectionName) continue;
    if (EXCLUDE_ARTISTS.test(r.artistName || "")) continue;
    let title = r.collectionName;
    let kind = "album";
    if (title.endsWith(" - Single")) { kind = "single"; title = title.slice(0, -9); }
    else if (title.endsWith(" - EP")) { kind = "ep"; title = title.slice(0, -5); }
    out.push({
      title: title.trim(),
      type: kind,
      artists: r.artistName,
      date: (r.releaseDate || "").slice(0, 10),
      art: (r.artworkUrl100 || "").replace("100x100", "400x400"),
      url: r.collectionViewUrl,
      tracks: r.trackCount,
    });
  }
  out.sort((a, b) => (a.date < b.date ? 1 : -1));
  return out;
}

function musicFeed(releases) {
  return releases.slice(0, 18).map((r) => ({
    source: "music",
    author: "exyvt",
    handle: "exy records",
    title: r.title,
    text: `new ${r.type} out now${r.artists && r.artists.toLowerCase() !== "exyvt" ? ` · with ${r.artists}` : ""}`,
    url: r.url,
    date: new Date(r.date + "T12:00:00Z").toISOString(),
    image: r.art,
    avatar: "/assets/avatar.jpg",
  }));
}

/* ---------- listenbrainz scrobbles ---------- */

const artCache = new Map();

function albumArt(info) {
  const albumUrl = info.spotify_album_id || "";
  const albumId = albumUrl.split("/album/")[1] || "";
  const mbid = info.lastfm_release_mbid || info.release_mbid || "";
  if (mbid) return `https://coverartarchive.org/release/${mbid}/front-250`;
  return albumId ? `spotify:${albumId}` : null;
}

async function resolveSpotifyArt(key) {
  if (artCache.has(key)) return artCache.get(key);
  const id = key.slice(8);
  let art = null;
  try {
    const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent("https://open.spotify.com/album/" + id)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const data = await res.json();
      art = data.thumbnail_url || null;
    }
  } catch (e) {}
  artCache.set(key, art);
  return art;
}

function mapListen(l) {
  const tm = l.track_metadata || {};
  const ai = tm.additional_info || {};
  const ts = l.listened_at || l.inserted_at;
  if (!tm.track_name || !ts) return null;
  return {
    track: tm.track_name,
    artist: tm.artist_name || (ai.artist_names || []).join(", "),
    album: tm.release_name || "",
    date: new Date(ts * 1000).toISOString(),
    url: ai.origin_url || `https://listenbrainz.org/user/${LB_USER}/`,
    duration: ai.duration_ms || null,
    sourceUrl: `https://listenbrainz.org/user/${LB_USER}/`,
    _art: albumArt(ai),
  };
}

async function addArt(listens) {
  await Promise.all(listens.map(async (l) => {
    const key = l._art;
    delete l._art;
    if (!key) return;
    if (key.startsWith("spotify:")) l.art = await resolveSpotifyArt(key);
    else l.art = key;
  }));
  return listens;
}

let scrobbleCache = { at: 0, data: null };

async function lbJson(url, headers, attempts = 2) {
  let lastErr = "no answer";
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(7000) });
      const text = await res.text();
      if (res.ok) {
        try { return JSON.parse(text); } catch (e) { lastErr = "bad JSON"; }
      } else {
        lastErr = `HTTP ${res.status}`;
      }
    } catch (e) {
      lastErr = e && e.message ? e.message : String(e);
    }
    if (i < attempts - 1) await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`ListenBrainz ${lastErr}`);
}

async function getScrobbles(count = 12, force = false) {
  const now = Date.now();
  if (!force && scrobbleCache.data && now - scrobbleCache.at < SCROBBLE_TTL && scrobbleCache.data.listens.length >= count) {
    return scrobbleCache.data;
  }
  const headers = { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; exyvt-site/1.0)" };
  const [recent, nowData] = await Promise.all([
    lbJson(`${LB_BASE}/${LB_USER}/listens?count=${count}`, headers),
    lbJson(`${LB_BASE}/${LB_USER}/playing-now`, headers, 1).catch(() => null),
  ]);
  const raw = ((recent.payload && recent.payload.listens) || []).map(mapListen).filter(Boolean);
  // only fetch artwork for the newest listens
  const listens = await addArt(raw.slice(0, count).map((l) => ({ ...l })));

  let playingNow = null;
  try {
    if (nowData) {
      const first = ((nowData.payload && nowData.payload.listens) || [])[0];
      if (first) {
        const mapped = mapListen({ ...first, listened_at: first.listened_at || Math.floor(Date.now() / 1000) });
        if (mapped) {
          const artKey = mapped._art;
          delete mapped._art;
          if (artKey) mapped.art = artKey.startsWith("spotify:") ? await resolveSpotifyArt(artKey) : artKey;
          playingNow = mapped;
        }
      }
    }
  } catch (e) {}

  const data = { updatedAt: new Date().toISOString(), playingNow, listens };
  scrobbleCache = { at: now, data };
  return data;
}

function scrobbleFeed(scrobbles) {
  return scrobbles.slice(0, FEED_SCROBBLES).map((l) => ({
    source: "scrobbles",
    author: "exyvt",
    handle: "listenbrainz · last.fm",
    title: l.track,
    text: `${l.artist}${l.album ? " · " + l.album : ""}`,
    url: l.url,
    date: l.date,
    image: l.art || null,
    avatar: "/assets/avatar.jpg",
  }));
}

/* ---------- live stats for the number boxes ---------- */

const STATS_TTL = 60000; // 60 seconds
let statsCache = { at: 0, data: null };

function parseCount(str) {
  const s = String(str || "").trim().replace(/,/g, "");
  const m = s.match(/^([\d.]+)\s*([kKmM])?$/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!isFinite(n)) return null;
  const mult = m[2] ? (/k/i.test(m[2]) ? 1000 : 1000000) : 1;
  return Math.round(n * mult);
}

async function getSpotifyListeners() {
  const res = await fetch("https://open.spotify.com/artist/7C3OKLLYycjBF4eitqQCdS", {
    headers: { "user-agent": "Mozilla/5.0 (compatible; exyvt-site/1.0)", accept: "text/html" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Spotify HTTP ${res.status}`);
  const html = await res.text();
  const matches = [...html.matchAll(/([0-9][0-9.,]*\s*[kKmM]?)\s+monthly listeners/g)];
  if (!matches.length) throw new Error("Spotify listeners not found");
  let best = null;
  for (const m of matches) {
    const raw = m[1].trim();
    const value = parseCount(raw);
    if (value == null) continue;
    // Exact counts look like "3,130". Prefer one over a rounded "3.1K".
    if (!/[kKmM]$/.test(raw) && /[.,]/.test(raw)) return value;
    if (best == null || value > best) best = value;
  }
  if (best == null) throw new Error("Spotify listeners not found");
  return best;
}

async function getListenCount() {
  const headers = { accept: "application/json", "user-agent": "Mozilla/5.0 (compatible; exyvt-site/1.0)" };
  const data = await lbJson(`https://api.listenbrainz.org/1/user/${LB_USER}/listen-count`, headers, 1);
  const n = data && data.payload && data.payload.count;
  if (!Number.isFinite(n)) throw new Error("ListenBrainz count missing");
  return n;
}

async function getGithubRepoCount() {
  const res = await fetch("https://api.github.com/users/exyvt/repos?per_page=100", {
    headers: { "user-agent": "Mozilla/5.0 (compatible; exyvt-site/1.0)", accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`GitHub HTTP ${res.status}`);
  const repos = await res.json();
  if (!Array.isArray(repos)) throw new Error("GitHub repos bad shape");
  return repos.filter((r) => r && r.name).length;
}

async function getStats(force = false) {
  const now = Date.now();
  if (!force && statsCache.data && now - statsCache.at < STATS_TTL) return statsCache.data;
  const [listeners, scrobbles, repos, releases] = await Promise.allSettled([
    getSpotifyListeners(),
    getListenCount(),
    getGithubRepoCount(),
    getReleases().then((r) => r.length),
  ]);
  const data = { updatedAt: new Date().toISOString() };
  if (listeners.status === "fulfilled") data.listeners = listeners.value;
  if (scrobbles.status === "fulfilled") data.scrobbles = scrobbles.value;
  if (repos.status === "fulfilled") data.repos = repos.value;
  if (releases.status === "fulfilled") data.releases = releases.value;
  const any = ["listeners", "scrobbles", "repos", "releases"].some((k) => data[k] != null);
  if (any) statsCache = { at: now, data };
  if (!any && statsCache.data) return statsCache.data;
  return data;
}

let memCache = { at: 0, data: null };
let lastMessageAt = 0;

async function buildFeed() {
  const jobs = [
    getText("https://furries.club/@exyvt.rss").then(parseFediverse),
    getAamusement(),
    getText(`https://www.youtube.com/feeds/videos.xml?channel_id=${YT_CHANNEL}`).then(parseYoutube),
    getText("https://github.com/exyvt.atom").then(parseGithub),
    getScrobbles(FEED_SCROBBLES).then((d) => scrobbleFeed(d.listens)),
    getReleases().then(musicFeed),
  ];

  const settled = await Promise.allSettled(jobs);
  const ids = [...SOURCES.map((s) => s.id), "music"];
  const labels = [...SOURCES.map((s) => s.label), "Music"];
  const items = [];
  const status = [];
  settled.forEach((res, i) => {
    if (res.status === "fulfilled") {
      items.push(...res.value.slice(0, 24));
      status.push({ id: ids[i], label: labels[i], ok: true, count: res.value.length });
    } else {
      const reason = res.reason && (res.reason.message || String(res.reason));
      status.push({ id: ids[i], label: labels[i], ok: false, count: 0, error: reason ? String(reason).slice(0, 120) : "failed" });
    }
  });
  items.sort((a, b) => (a.date < b.date ? 1 : -1));
  return { updatedAt: new Date().toISOString(), items, sources: status };
}

function xmlEsc(s = "") {
  return String(s).replace(/[\u2013\u2014]/g, "-").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
}

function feedXml(feed, origin = "https://exyvt-machjg.freebuff.site") {
  const items = (feed.items || []).slice(0, 60).map((i) => {
    const desc = [i.title, i.text].filter(Boolean).join(" · ");
    return `    <item>
      <title>${xmlEsc((i.title || i.text || "post").slice(0, 140))}</title>
      <link>${xmlEsc(i.url)}</link>
      <guid isPermaLink="true">${xmlEsc(i.url)}</guid>
      <pubDate>${new Date(i.date).toUTCString()}</pubDate>
      <category>${xmlEsc(i.source || "")}</category>
      <description>${xmlEsc(desc.slice(0, 600))}</description>
${i.image ? `      <enclosure url="${xmlEsc(i.image.startsWith("http") ? i.image : "https://exyvt-machjg.freebuff.site" + i.image)}" type="image/jpeg"/>\n` : ""}    </item>`;
  }).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>exyvt's site (v3): everything i post</title>
    <link>${origin}/feed</link>
    <atom:link href="${origin}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Latest posts from exyvt: fediverse, a-amusement, YouTube, GitHub, scrobbles and music releases.</description>
    <language>en</language>
    <lastBuildDate>${new Date(feed.updatedAt || Date.now()).toUTCString()}</lastBuildDate>
${items}
  </channel>
</rss>
`;
}

function json(data, status = 200, cc = `public, max-age=${CACHE_TTL}`) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cc,
      "access-control-allow-origin": "*",
    },
  });
}

async function handleMessage(request) {
  let text = "";
  try {
    const body = await request.json();
    text = String(body.text || "").replace(/\s+/g, " ").trim();
  } catch (e) {
    return json({ ok: false, error: "Send a JSON body with a text field." }, 400, "no-store");
  }
  if (!text) return json({ ok: false, error: "Write a message first." }, 400, "no-store");
  if (text.length > 280) return json({ ok: false, error: "Keep it under 280 characters." }, 400, "no-store");

  const now = Date.now();
  const wait = Math.ceil((MESSAGE_COOLDOWN - (now - lastMessageAt)) / 1000);
  if (wait > 0) {
    return json({ ok: false, error: `A message just went out. Try again in ${wait}s.` }, 429, "no-store");
  }
  lastMessageAt = now;

  try {
    const url = `http://api.callmebot.com/start.php?source=web&user=${encodeURIComponent("@exyvt")}&text=${encodeURIComponent(text)}&lang=en-US-Standard-B`;
    const res = await fetch(url, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; exyvt-site/1.0)" },
      signal: AbortSignal.timeout(20000),
    });
    const raw = (await res.text()).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    if (!res.ok) {
      lastMessageAt = 0;
      return json({ ok: false, error: "The message service did not answer. Try again soon." }, 502, "no-store");
    }
    const err = raw.match(/ERROR:\s*([^<]{0,160})/i);
    if (err) {
      lastMessageAt = 0;
      const m = err[1].match(/within (\d+) seconds/i);
      const secs = m ? m[1] : "65";
      return json({ ok: false, error: `A message just went out. Try again in ${secs}s.` }, 429, "no-store");
    }
    return json({ ok: true }, 200, "no-store");
  } catch (e) {
    lastMessageAt = 0;
    return json({ ok: false, error: "The message service did not answer. Try again soon." }, 502, "no-store");
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "86400",
        },
      });
    }

    if (url.pathname === "/api/feed") {
      const now = Date.now();
      const fresh = url.searchParams.has("t");
      if (!fresh && memCache.data && now - memCache.at < CACHE_TTL * 1000) return json(memCache.data);
      try {
        const data = await buildFeed();
        memCache = { at: now, data };
        return json(data, 200, fresh ? "no-store" : undefined);
      } catch (err) {
        return json({ error: "feed unavailable", updatedAt: new Date().toISOString(), items: [], sources: [] }, 502, "no-store");
      }
    }

    if (url.pathname === "/api/videos") {
      try {
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 12, 1), 20);
        const videos = await getVideos(limit, url.searchParams.has("t"));
        return json({ updatedAt: new Date().toISOString(), videos });
      } catch (err) {
        return json({ error: "videos unavailable", updatedAt: new Date().toISOString(), videos: [] }, 502, "no-store");
      }
    }

    if (url.pathname === "/api/music") {
      try {
        const releases = await getReleases();
        return json({ updatedAt: new Date().toISOString(), releases });
      } catch (err) {
        return json({ error: "music unavailable", releases: [] }, 502, "no-store");
      }
    }

    if (url.pathname === "/api/stats") {
      try {
        const data = await getStats(url.searchParams.has("t"));
        return json(data, 200, "public, max-age=30");
      } catch (err) {
        return json({ error: "stats unavailable", updatedAt: new Date().toISOString() }, 502, "no-store");
      }
    }

    if (url.pathname === "/api/scrobbles") {
      try {
        const count = Math.min(Math.max(Number(url.searchParams.get("count")) || 12, 1), 30);
        const data = await getScrobbles(count, url.searchParams.has("t"));
        return json(data, 200, `public, max-age=${SCROBBLE_TTL / 1000}`);
      } catch (err) {
        return json({ error: "scrobbles unavailable", updatedAt: new Date().toISOString(), playingNow: null, listens: [] }, 502, "no-store");
      }
    }

    if (url.pathname === "/api/message") {
      if (request.method !== "POST") return json({ ok: false, error: "Use POST." }, 405, "no-store");
      return handleMessage(request);
    }

    if (url.pathname === "/feed.xml") {
      try {
        if (memCache.data && Date.now() - memCache.at < CACHE_TTL * 1000) {
          return new Response(feedXml(memCache.data, url.origin), { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": `public, max-age=${CACHE_TTL}` } });
        }
        const data = await buildFeed();
        memCache = { at: Date.now(), data };
        return new Response(feedXml(data, url.origin), { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": `public, max-age=${CACHE_TTL}` } });
      } catch (err) {
        return new Response("feed unavailable", { status: 502 });
      }
    }

    if (url.pathname === "/.well-known/discord") {
      return new Response("dh=2f9f28d02d069b9d125897a95ebf920a0d4f513f", { headers: { "content-type": "text/plain; charset=utf-8" } });
    }

    if (url.pathname.startsWith("/api/")) return json({ error: "not found" }, 404, "no-store");

    if (!env || !env.ASSETS) return new Response("Not found", { status: 404 });
    const res = await env.ASSETS.fetch(request);
    if (res.status === 404 && request.method === "GET") {
      const page = await env.ASSETS.fetch(new Request(new URL("/404.html", url.origin), { method: "GET" }));
      if (page.ok) {
        const body = await page.text();
        return new Response(body, { status: 404, headers: { "content-type": "text/html; charset=utf-8" } });
      }
    }
    return res;
  },
};
