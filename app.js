/* exyvt site: theme, icons, feed, music, messages, small helpers */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ---------- motion budget: lite on phones, touch screens and older browsers ---------- */
  const MOTION = (function () {
    const mq = (q) => (window.matchMedia ? window.matchMedia(q).matches : false);
    const reduce = mq("(prefers-reduced-motion: reduce)");
    const coarse = mq("(pointer: coarse)");
    const small = Math.min(window.screen ? window.screen.width : 9999, window.innerWidth || 9999) <= 680;
    const ua = navigator.userAgent || "";
    let m;
    let old = false;
    if ((m = ua.match(/Edg(?:e|A|iOS)?\/(\d+)/)) && +m[1] < 90) old = true;
    else if ((m = ua.match(/OPR\/(\d+)/)) && +m[1] < 76) old = true;
    else if ((m = ua.match(/CriOS\/(\d+)/)) && +m[1] < 90) old = true;
    else if ((m = ua.match(/FxiOS\/(\d+)/)) && +m[1] < 88) old = true;
    else if ((m = ua.match(/Chrome\/(\d+)/)) && +m[1] < 90) old = true;
    else if ((m = ua.match(/Firefox\/(\d+)/)) && +m[1] < 88) old = true;
    else if ((m = ua.match(/Version\/(\d+)[\d.]*.*Safari/)) && +m[1] < 15) old = true;
    else if (/MSIE|Trident/.test(ua)) old = true;
    const weak = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2) ||
                 (navigator.deviceMemory && navigator.deviceMemory <= 1);
    const lite = reduce || coarse || small || old || weak;
    const root = document.documentElement;
    root.classList.add(lite ? "motion-lite" : "motion-full");
    if (old) root.classList.add("ua-old");
    return { reduce, coarse, small, old, weak, lite };
  })();

  /* ---------- icons ---------- */
  const ICONS = window.EX_ICONS || {};
  function iconSvg(name) {
    const p = ICONS[name];
    if (!p) return "";
    return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${p}"/></svg>`;
  }
  function paintIcons(root = document) {
    $$("[data-icon]", root).forEach((el) => {
      const svg = iconSvg(el.dataset.icon);
      if (svg) el.innerHTML = svg;
    });
  }
  paintIcons();

  /* ---------- helpers ---------- */
  const esc = (s = "") =>
    String(s).replace(/[\u2013\u2014]/g, "-").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function timeAgo(iso) {
    const t = new Date(iso).getTime();
    if (!isFinite(t)) return "";
    const diff = Math.max(0, Date.now() - t);
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return mins + "m ago";
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + "h ago";
    const days = Math.floor(hrs / 24);
    if (days < 7) return days + "d ago";
    if (days < 35) return Math.floor(days / 7) + "w ago";
    return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function fmtDate(iso) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  /* ---------- ui bits: scroll progress + back to top ---------- */
  const progress = document.createElement("div");
  progress.className = "scroll-progress";
  progress.setAttribute("aria-hidden", "true");
  document.body.appendChild(progress);

  const toTop = document.createElement("button");
  toTop.className = "to-top";
  toTop.type = "button";
  toTop.setAttribute("aria-label", "Back to top");
  toTop.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
  toTop.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  document.body.appendChild(toTop);

  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      const pct = max > 0 ? (h.scrollTop / max) * 100 : 0;
      progress.style.width = pct + "%";
      toTop.classList.toggle("show", h.scrollTop > 600);
      ticking = false;
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- feed ---------- */
  const SRC_ICON = { fediverse: "mastodon", aamusement: "aamusement", youtube: "youtube", github: "github", music: "applemusic", scrobbles: "lastdotfm" };
  const SOURCE_LABEL = { fediverse: "Fediverse", aamusement: "a-amusement", youtube: "YouTube", github: "GitHub", music: "Music", scrobbles: "Scrobbles" };

  function srcBadge(src) {
    return `<span class="feed-src-badge">${iconSvg(SRC_ICON[src] || "mastodon")}</span>`;
  }
  function srcPill(src) {
    return `<span class="src-pill">${iconSvg(SRC_ICON[src] || "mastodon")}<span>${SOURCE_LABEL[src] || src}</span></span>`;
  }
  function feedStats(item) {
    if (!item.meta) return "";
    return `<div class="feed-stats">
      <span title="likes">${iconSvg("paw")} ${item.meta.likes}</span>
      <span title="comments">${iconSvg("chat")} ${item.meta.comments}</span>
      <span title="reposts">↻ ${item.meta.reposts}</span>
    </div>`;
  }

  /* feed loader: server feed + direct a-amusement API fetch (docs: app.a-amu.uk/api-docs) */
  const AAMU_BASE = "https://app.a-amu.uk";
  const AAMU_API = `${AAMU_BASE}/api/v1/posts?username=exyvt&limit=40`;
  const absAamu = (u) => (!u ? null : /^https?:\/\//i.test(u) ? u : AAMU_BASE + (String(u).startsWith("/") ? "" : "/") + u);
  function mapAamu(data) {
    if (!data || data.ok === false || !Array.isArray(data.posts)) return [];
    const out = [];
    for (const p of data.posts) {
      const content = String(p.content || "").replace(/\s+/g, " ").trim().slice(0, 600);
      const image = absAamu(p.image_url);
      if (!content && !image) continue;
      const author = p.author || {};
      const reposter = p.reposted_by && typeof p.reposted_by === "object" ? p.reposted_by : null;
      const repostName = reposter ? reposter.username : typeof p.reposted_by === "string" ? p.reposted_by : "";
      const username = author.username || "user";
      const date = new Date(p.created_at || p.reposted_at || "");
      if (isNaN(date)) continue;
      out.push({
        source: "aamusement",
        author: author.display_name || username,
        handle: repostName ? `@${username} · reposted by @${repostName}` : `@${username}@a-amu.uk`,
        text: content,
        url: p.url || (p.id ? `${AAMU_BASE}/post.php?id=${p.id}` : AAMU_BASE),
        date: date.toISOString(),
        image,
        avatar: absAamu(author.avatar_url) || "/assets/avatar.jpg",
        meta: { likes: p.likes || 0, comments: p.comments || 0, reposts: p.reposts || 0 },
      });
    }
    return out;
  }
  async function fetchFeed(force) {
    let data = null;
    try {
      const res = await fetch("https://exyvt-machjg-preview.freebuff.site/api/feed" + (force ? "?t=" + Date.now() : ""), { cache: "no-store" });
      if (res.ok) data = await res.json();
    } catch (e) {}
    if (!data || !Array.isArray(data.items)) data = { updatedAt: new Date().toISOString(), items: [], sources: [] };
    const hasAamu = data.items.some((i) => i.source === "aamusement");
    const aamuState = (data.sources || []).find((s) => s.id === "aamusement");
    const aamuOverLimit = aamuState && !aamuState.ok && /429|allowance|522|502|503|504|timeout|unreachable|break/i.test(aamuState.error || "");
    if (!hasAamu && !aamuOverLimit) {
      try {
        const res = await fetch(AAMU_API, { cache: "no-store" });
        if (res.ok) {
          const extra = mapAamu(await res.json()).slice(0, 24);
          if (extra.length) {
            data.items = data.items.concat(extra).sort((a, b) => (a.date < b.date ? 1 : -1));
            const st = data.sources.find((x) => x.id === "aamusement");
            if (st) { st.ok = true; st.count = extra.length; delete st.error; }
            else data.sources.push({ id: "aamusement", label: "a-amusement", ok: true, count: extra.length });
            data.updatedAt = new Date().toISOString();
          }
        }
      } catch (e) {}
    }
    return data;
  }

  const feedRoot = $("#feed-list");
  if (feedRoot) {
    const state = { items: [], filter: "all", shown: 24, sources: [], updatedAt: null, loading: false };
    const tabs = $$("[data-filter]");
    const updated = $("#feed-updated");
    const refreshBtn = $("#feed-refresh");
    const moreWrap = $("#feed-more");
    const moreBtn = $("#feed-more-btn");
    const newBadge = $("#feed-new");

    function render() {
      const list = state.items.filter((i) => state.filter === "all" || i.source === state.filter);
      const slice = list.slice(0, state.shown);
      if (!slice.length) {
        feedRoot.innerHTML = `<div class="feed-empty">${state.loading ? "loading the feed…" : "no posts here yet."}</div>`;
        if (moreWrap) moreWrap.hidden = true;
        return;
      }
      feedRoot.innerHTML = slice.map(cardHtml).join("");
      paintIcons(feedRoot);
      if (moreWrap) moreWrap.hidden = list.length <= state.shown;
      if (moreBtn) moreBtn.textContent = `Show more (${list.length - state.shown} left)`;
    }

    function cardHtml(item, idx) {
      const src = item.source || "fediverse";
      const media = item.image
        ? `<a class="feed-media ${src === "music" || src === "scrobbles" ? "square" : ""}" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(item.title || "Open post")}">
             <img src="${esc(item.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.remove()">
           </a>`
        : "";
      const title = item.title ? `<div class="feed-title">${esc(item.title)}</div>` : "";
      const text = item.text ? `<p class="feed-text">${esc(item.text)}</p>` : "";
      return `<article class="feed-card src-${src}" style="animation-delay:${Math.min(idx * 30, 300)}ms">
        <div class="feed-avatar">
          <img src="${esc(item.avatar || "/assets/avatar.jpg")}" alt="" loading="lazy" referrerpolicy="no-referrer">
          ${srcBadge(src)}
        </div>
        <div class="feed-main">
          <div class="feed-head">
            ${srcPill(src)}
            <span class="name">${esc(item.author || "exyvt")}</span>
            <span class="handle">${esc(item.handle || "")}</span>
            <span class="handle">·</span>
            <time datetime="${esc(item.date)}" title="${esc(fmtDate(item.date))}">${esc(timeAgo(item.date))}</time>
          </div>
          ${title}
          ${text}
          ${media}
          <div class="feed-foot">
            <a class="feed-link" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">open post ↗</a>
            ${feedStats(item)}
          </div>
        </div>
      </article>`;
    }

    function setTabs() {
      tabs.forEach((t) => {
        const f = t.dataset.filter;
        const count = f === "all" ? state.items.length : state.items.filter((i) => i.source === f).length;
        const face = $(".tab-label", t) || t;
        const base = face.dataset.label || (face.dataset.label = face.textContent.trim());
        face.textContent = `${base} · ${count}`;
        t.classList.toggle("active", f === state.filter);
        t.setAttribute("aria-pressed", f === state.filter ? "true" : "false");
      });
    }

    function tickUpdated() {
      if (!updated || !state.updatedAt) return;
      const okCount = state.sources.filter((s) => s.ok).length;
      const aamu = state.sources.find((s) => s.id === "aamusement");
      const aamuDown = aamu && !aamu.ok;
      updated.textContent = `updated ${timeAgo(state.updatedAt)} · ${state.items.length} posts from ${okCount} sources`;
      let note = $("#feed-aamu-note");
      if (aamuDown) {
        if (!note) {
          note = document.createElement("p");
          note.id = "feed-aamu-note";
          note.className = "feed-note feed-aamu-note";
          const list = $("#feed-list");
          if (list && list.parentNode) list.parentNode.insertBefore(note, list);
        }
        note.innerHTML = `a-amusement is on a break right now. its posts will come back when the site is up again. in the meantime, <a href="https://app.a-amu.uk/profile.php?u=exyvt" target="_blank" rel="noopener noreferrer">open my profile there ↗</a>`;
      } else if (note) {
        note.remove();
      }
    }

    async function load(force) {
      if (state.loading) return;
      state.loading = true;
      if (refreshBtn) { refreshBtn.disabled = true; refreshBtn.classList.add("spinning"); }
      if (!state.items.length) render();
      const firstLoad = !state.updatedAt;
      try {
        const data = await fetchFeed(force);
        if (!data.items.length && state.sources.every((s) => !s.ok) && !force && data.sources.length) throw new Error("empty");
        state.items = Array.isArray(data.items) ? data.items : [];
        state.sources = data.sources || [];
        state.updatedAt = data.updatedAt;
        tickUpdated();
        if (!firstLoad && newBadge && state.items[0]) {
          let seen = null;
          try { seen = localStorage.getItem("exyvt-seen-post"); } catch (e) {}
          if (seen && seen !== state.items[0].url) {
            newBadge.hidden = false;
            newBadge.textContent = "new posts are in ↑";
            setTimeout(() => { newBadge.hidden = true; }, 8000);
          }
          try { localStorage.setItem("exyvt-seen-post", state.items[0].url); } catch (e) {}
        } else if (firstLoad && state.items[0]) {
          try { if (!localStorage.getItem("exyvt-seen-post")) localStorage.setItem("exyvt-seen-post", state.items[0].url); } catch (e) {}
        }
      } catch (err) {
        if (!state.items.length) {
          feedRoot.innerHTML = `<div class="feed-error"><p><strong>The feed could not load right now.</strong></p><p class="small">The live sources (fediverse, a-amusement, youtube, github, music) answer from the server. Try refresh in a moment, or open my profiles on the <a href="/links">links page</a>.</p></div>`;
          if (updated) updated.textContent = "offline";
        }
      } finally {
        state.loading = false;
        if (refreshBtn) { refreshBtn.disabled = false; refreshBtn.classList.remove("spinning"); }
        setTabs();
        render();
      }
    }

    tabs.forEach((t) => t.addEventListener("click", () => {
      state.filter = t.dataset.filter;
      state.shown = 24;
      setTabs();
      render();
    }));
    if (refreshBtn) refreshBtn.addEventListener("click", () => load(true));
    if (moreBtn) moreBtn.addEventListener("click", () => { state.shown += 24; render(); });

    load(false);
    setInterval(() => { if (!document.hidden) load(true); }, 3 * 60 * 1000);
    setInterval(tickUpdated, 30 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && state.updatedAt && Date.now() - new Date(state.updatedAt).getTime() > 3 * 60 * 1000) load(true);
    });
  }

  /* ---------- home latest preview ---------- */
  const homeFeed = $("#home-feed");
  if (homeFeed) {
    async function loadHomeFeed() {
      try {
        const data = await fetchFeed(false);
        const items = (data.items || []).slice(0, 3);
        if (!items.length) throw new Error("empty");
        homeFeed.innerHTML = items.map((item) => {
          const src = item.source || "fediverse";
          return `<a class="home-post" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">
            <div class="feed-head">
              ${srcPill(src)}
              <time>${esc(timeAgo(item.date))}</time>
            </div>
            <b>${esc(item.title || item.text || "New post")}</b>
            <span class="home-post-arrow">↗</span>
          </a>`;
        }).join("");
        paintIcons(homeFeed);
      } catch (e) {
        homeFeed.innerHTML = `<div class="feed-empty small">the live feed is taking a nap. <a href="/feed">open the feed page →</a></div>`;
      }
    }
    loadHomeFeed();
    setInterval(() => { if (!document.hidden) loadHomeFeed(); }, 3 * 60 * 1000);
  }

  /* ---------- videos (home: latest 3, videos page: latest 12) ---------- */
  const videoRoots = $$("[data-videos]");
  if (videoRoots.length) {
    const playIcon = '<span class="video-play"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg></span>';
    const videoCard = (v, idx) => `<a class="video-card" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer" style="animation-delay:${Math.min(idx * 45, 270)}ms">
      <div class="video-thumb">
        <img src="${esc(v.image || (v.id ? `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` : ""))}" alt="" loading="lazy" referrerpolicy="no-referrer">
        ${playIcon}
      </div>
      <div class="video-body"><b>${esc(v.title || "video")}</b><small>${esc(fmtDate(v.date))}${v.text ? " · " + esc(v.text.slice(0, 80)) : ""}</small></div>
    </a>`;
    async function loadVideos(root, force) {
      const limit = Number(root.dataset.videos) || 3;
      const status = $(root.dataset.videoStatus ? `#${root.dataset.videoStatus}` : "__none__");
      try {
        const res = await fetch(`https://exyvt-machjg-preview.freebuff.site/api/videos?limit=${limit}` + (force ? "&t=" + Date.now() : ""), { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        const videos = (data.videos || []).slice(0, limit);
        if (!videos.length) throw new Error("empty");
        root.innerHTML = videos.map(videoCard).join("");
        if (status) status.textContent = `live from youtube · updated ${timeAgo(data.updatedAt || new Date().toISOString())}`;
      } catch (e) {
        if (status) status.textContent = "the live list is not answering right now. the videos on this page may be older.";
        if (!root.querySelector(".video-card")) {
          root.innerHTML = `<div class="feed-empty small video-empty">the videos could not load. open <a class="inline-link" href="https://youtube.com/@exyvt" target="_blank" rel="noopener noreferrer">youtube.com/@exyvt</a> instead.</div>`;
        }
      }
    }
    videoRoots.forEach((root) => {
      loadVideos(root, false);
      setInterval(() => { if (!document.hidden) loadVideos(root, true); }, 5 * 60 * 1000);
    });
  }

  /* ---------- music discography + live release data ---------- */
  const discog = $("#discography");
  const relSearch = $("#rel-search");
  const randomBtn = $("#rel-random");
  const randomOut = $("#rel-feature");
  const filterBtns = $$("[data-rel]");
  let releases = [];
  let relFilter = "all";

  const niceName = (t) => t.replace(/^[\u200b\u200c\u200d\ufeff]+/, "").trim();
  const fmtDateShort = (d) => {
    const dt = new Date(d + "T12:00:00Z");
    if (isNaN(dt)) return d;
    return dt.toLocaleDateString("en-US", { year: "numeric", month: "short" });
  };
  const kindLabel = (t) => (t === "single" ? "single" : t === "ep" ? "EP" : "album");

  function applyLiveRelease() {
    const latest = releases[0];
    if (!latest) return;
    const title = niceName(latest.title);
    $$("[data-latest]").forEach((el) => {
      const part = el.dataset.latest;
      if (part === "title") el.textContent = title;
      else if (part === "kind") el.textContent = kindLabel(latest.type);
      else if (part === "date") el.textContent = fmtDate(latest.date);
      else if (part === "meta") {
        el.textContent = `${kindLabel(latest.type)} · ${fmtDate(latest.date)}${latest.artists && latest.artists.toLowerCase() !== "exyvt" ? " · " + latest.artists : ""}`;
      }
      else if (part === "art" && el.tagName === "IMG" && latest.art) { el.src = latest.art; el.alt = title + " cover art"; }
      else if (part === "link" && latest.url) el.href = latest.url;
      else if (part === "desc" && !title.toLowerCase().startsWith("shift9")) {
        el.textContent = "the newest release on exy records. stream it on your favourite platform.";
      }
    });
    $$("[data-count='releases']").forEach((el) => (el.textContent = releases.length));
  }

  function visibleReleases() {
    const q = (relSearch && relSearch.value.trim().toLowerCase()) || "";
    return releases.filter((r) => {
      if (relFilter !== "all" && r.type !== relFilter) return false;
      if (!q) return true;
      return (niceName(r.title) + " " + (r.artists || "")).toLowerCase().includes(q);
    });
  }

  function renderDiscog() {
    const list = visibleReleases();
    if (!list.length) {
      discog.innerHTML = `<div class="feed-empty">${releases.length ? "no release matches that search." : "loading releases…"}</div>`;
      return;
    }
    discog.innerHTML = list.map((r) => `
      <a class="rel-card" href="${esc(r.url || "#")}" target="_blank" rel="noopener noreferrer">
        <div class="rel-art">
          ${r.art ? `<img src="${esc(r.art)}" alt="${esc(niceName(r.title))} cover art" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span class="rel-kind">${esc(r.type)}</span>
        </div>
        <div class="rel-body">
          <b>${esc(niceName(r.title))}</b>
          <small>${esc(fmtDateShort(r.date))}${r.artists && r.artists.toLowerCase() !== "exyvt" ? " · " + esc(r.artists) : ""}</small>
        </div>
      </a>`).join("");
  }

  function setRelTabs() {
    filterBtns.forEach((b) => {
      const f = b.dataset.rel;
      const count = f === "all" ? releases.length : releases.filter((r) => r.type === f).length;
      const base = b.dataset.label || (b.dataset.label = b.textContent.trim());
      b.textContent = `${base} · ${count}`;
      b.classList.toggle("active", f === relFilter);
      b.setAttribute("aria-pressed", f === relFilter ? "true" : "false");
    });
  }

  async function loadMusic() {
    let list = [];
    try {
      const res = await fetch("https://exyvt-machjg-preview.freebuff.site/api/music" + (loadMusic.again ? "?t=" + Date.now() : ""), { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        list = data.releases || [];
      }
    } catch (e) {}
    if (!list.length) {
      try {
        const res = await fetch("/data/releases.json");
        if (res.ok) list = await res.json();
      } catch (e) {}
    }
    releases = list;
    if (!releases.length) {
      if (discog) discog.innerHTML = `<div class="feed-empty">the discography could not load. open <a href="https://open.spotify.com/artist/7C3OKLLYycjBF4eitqQCdS" target="_blank" rel="noopener noreferrer">spotify</a> instead.</div>`;
      return;
    }
    applyLiveRelease();
    if (discog) { setRelTabs(); renderDiscog(); }
  }

  if (discog || $$("[data-latest]").length) {
    filterBtns.forEach((b) => b.addEventListener("click", () => {
      relFilter = b.dataset.rel;
      setRelTabs();
      renderDiscog();
    }));
    if (relSearch) relSearch.addEventListener("input", renderDiscog);
    if (randomBtn && randomOut) {
      randomBtn.addEventListener("click", () => {
        if (!releases.length) return;
        const r = releases[Math.floor(Math.random() * releases.length)];
        randomOut.hidden = false;
        randomOut.innerHTML = `<a class="rel-feature" href="${esc(r.url || "#")}" target="_blank" rel="noopener noreferrer">
          ${r.art ? `<img src="${esc(r.art)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}
          <span><small>random pick · ${esc(r.type)} · ${esc(fmtDateShort(r.date))}</small><b>${esc(niceName(r.title))}</b></span>
          <span class="link-arrow">↗</span>
        </a>`;
      });
    }
    loadMusic();
    setInterval(() => { if (!document.hidden) { loadMusic.again = true; loadMusic(); } }, 5 * 60 * 1000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && releases.length) { loadMusic.again = true; loadMusic(); }
    });
  }

  /* ---------- live scrobbles (music page) ---------- */
  const scrobbleRoot = $("#scrobbles");
  if (scrobbleRoot) {
    const nowBox = $("#now-playing");
    const scrobbleUpdated = $("#scrobble-updated");
    let loadingScrobbles = false;

    function scrobbleCard(l) {
      const art = l.art
        ? `<img src="${esc(l.art)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentElement.classList.add('no-art');this.remove()">`
        : "";
      return `<a class="scrobble-card" href="${esc(l.url || "https://listenbrainz.org/user/exyvt/")}" target="_blank" rel="noopener noreferrer">
        <span class="scrobble-art">${art}</span>
        <span class="scrobble-body">
          <b>${esc(l.track)}</b>
          <small>${esc(l.artist)}${l.album ? " · " + esc(l.album) : ""}</small>
          <small class="scrobble-time">${esc(timeAgo(l.date))}</small>
        </span>
      </a>`;
    }

    function renderNow(l) {
      if (!nowBox) return;
      if (!l) { nowBox.hidden = true; nowBox.innerHTML = ""; return; }
      nowBox.hidden = false;
      nowBox.innerHTML = `<span class="pulse" aria-hidden="true"></span>
        <span class="now-text"><small>playing now</small><b>${esc(l.track)} · ${esc(l.artist)}</b></span>`;
    }

    async function loadScrobbles(force) {
      if (loadingScrobbles) return;
      loadingScrobbles = true;
      try {
        const res = await fetch("https://exyvt-machjg-preview.freebuff.site/api/scrobbles?count=12" + (force ? "&t=" + Date.now() : ""), { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        const listens = data.listens || [];
        renderNow(data.playingNow);
        if (!listens.length) {
          scrobbleRoot.innerHTML = `<div class="feed-empty small">no scrobbles came back. open <a href="https://listenbrainz.org/user/exyvt/" target="_blank" rel="noopener noreferrer">listenbrainz</a> instead.</div>`;
        } else {
          scrobbleRoot.innerHTML = listens.map(scrobbleCard).join("");
        }
        if (scrobbleUpdated) scrobbleUpdated.textContent = `updated ${timeAgo(data.updatedAt)} · it refreshes on its own`;
      } catch (e) {
        if (!scrobbleRoot.querySelector(".scrobble-card")) {
          scrobbleRoot.innerHTML = `<div class="feed-empty small">the scrobbles could not load right now. open <a href="https://listenbrainz.org/user/exyvt/" target="_blank" rel="noopener noreferrer">listenbrainz</a> instead.</div>`;
        }
      } finally {
        loadingScrobbles = false;
      }
    }

    loadScrobbles(false);
    setInterval(() => { if (!document.hidden) loadScrobbles(true); }, 60 * 1000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) loadScrobbles(true); });
  }

  /* ---------- anonymous message box ---------- */
  $$(".msg-form").forEach((form) => {
    const input = $(".msg-input", form);
    const count = $(".msg-count", form);
    const send = $(".msg-send", form);
    const status = $(".msg-status", form);
    const log = $(".msg-log", form);
    const KEY = "exyvt-msgs";

    function readLog() {
      try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch (e) { return []; }
    }
    function renderLog() {
      if (!log) return;
      const items = readLog().slice(-4).reverse();
      log.hidden = !items.length;
      log.innerHTML = items.map((m) => `<li><span>${esc(m.text)}</span><small>${esc(timeAgo(m.at))}</small></li>`).join("");
    }
    function updateCount() {
      if (count && input) count.textContent = `${input.value.length} / 280`;
    }
    if (input) {
      input.addEventListener("input", () => {
        updateCount();
        if (status && status.classList.contains("err")) { status.textContent = ""; status.className = "msg-status"; }
      });
      updateCount();
    }
    renderLog();

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!input || !send) return;
      const text = input.value.replace(/\s+/g, " ").trim();
      if (!text) {
        if (status) { status.textContent = "Write a message first."; status.className = "msg-status err"; }
        return;
      }
      send.disabled = true;
      if (status) { status.textContent = "sending…"; status.className = "msg-status"; }
      try {
        const res = await fetch("https://exyvt-machjg-preview.freebuff.site/api/message", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || "The message did not go through.");
        input.value = "";
        updateCount();
        if (status) { status.textContent = "sent! it reaches exyvt as a voice message on telegram. nobody sees your name."; status.className = "msg-status ok"; }
        const items = readLog();
        items.push({ text, at: new Date().toISOString() });
        try { localStorage.setItem(KEY, JSON.stringify(items.slice(-8))); } catch (err) {}
        renderLog();
      } catch (err) {
        if (status) { status.textContent = err.message || "The message did not go through. Try again soon."; status.className = "msg-status err"; }
      } finally {
        send.disabled = false;
      }
    });
  });

  /* ---------- links page quick filter ---------- */
  const linkSearch = $("#link-search");
  if (linkSearch) {
    linkSearch.addEventListener("input", () => {
      const q = linkSearch.value.trim().toLowerCase();
      $$(".link-group").forEach((group) => {
        let shown = 0;
        $$(".link-card", group).forEach((card) => {
          const hit = !q || card.textContent.toLowerCase().includes(q);
          card.hidden = !hit;
          if (hit) shown++;
        });
        group.hidden = shown === 0;
      });
    });
  }

  /* ---------- bars animate on view ---------- */
  const bars = $$(".bar i[data-w]");
  if (bars.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.style.width = e.target.dataset.w + "%";
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.2 });
    bars.forEach((b) => io.observe(b));
  }

  /* ---------- copy buttons (email) ---------- */
  $$("[data-copy]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const value = btn.dataset.copy;
      let ok = false;
      try {
        await navigator.clipboard.writeText(value);
        ok = true;
      } catch (e) {
        try {
          const ta = document.createElement("textarea");
          ta.value = value;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand("copy");
          ta.remove();
        } catch (err) {}
      }
      const old = btn.dataset.label || (btn.dataset.label = btn.textContent.trim());
      btn.textContent = ok ? "copied!" : "copy failed";
      btn.classList.toggle("done", ok);
      setTimeout(() => { btn.textContent = old; btn.classList.remove("done"); }, 1800);
    });
  });

  /* ---------- next page slab from the nav ---------- */
  (function () {
    const main = $("#main");
    const links = $$(".nav a");
    if (!main || links.length < 2) return;
    const path = location.pathname.replace(/\/$/, "") || "/";
    const idx = links.findIndex((a) => (a.getAttribute("href").replace(/\/$/, "") || "/") === path);
    const next = links[(idx + 1) % links.length];
    if (!next && idx < 0) return;
    if (idx < 0) return;
    const wrapEl = document.createElement("div");
    wrapEl.className = "page-next";
    wrapEl.innerHTML = `<div class="wrap-narrow"><a class="next-card" href="${next.getAttribute("href")}">
      <span><small>next page</small><b>${esc(next.textContent.trim())}</b></span>
      <span class="arrow" aria-hidden="true">→</span>
    </a></div>`;
    const footer = $(".site-footer");
    if (footer && footer.parentNode) footer.parentNode.insertBefore(wrapEl, footer);
    else main.appendChild(wrapEl);
  })();

  /* ---------- reveal sections on scroll ---------- */
  (function () {
    const sections = $$("main > section");
    if (!sections.length) return;
    if (MOTION.lite) return;
    if (!("IntersectionObserver" in window)) return;
    document.documentElement.classList.add("js");
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("seen");
          io.unobserve(e.target);
        }
      });
    }, { rootMargin: "0px 0px -40px 0px", threshold: 0.01 });
    const vh = window.innerHeight || 800;
    sections.forEach((s) => {
      const r = s.getBoundingClientRect();
      if (r.top < vh * 0.9) s.classList.add("seen");
      else io.observe(s);
    });
  })();

  /* ---------- home now playing strip ---------- */
  const homeNow = $("#home-now-track");
  if (homeNow) {
    async function loadHomeNow() {
      try {
        const res = await fetch("https://exyvt-machjg-preview.freebuff.site/api/scrobbles?count=1", { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        const l = data.playingNow || (data.listens && data.listens[0]);
        if (!l) throw new Error("empty");
        homeNow.textContent = `${l.track} · ${l.artist}`;
        const link = $("#home-now-link");
        if (link && l.url) link.href = l.url;
        const wrap = $("#home-now");
        if (wrap) wrap.classList.add("live");
      } catch (e) {
        homeNow.textContent = "the scrobbles are napping. open listenbrainz →";
      }
    }
    loadHomeNow();
    setInterval(() => { if (!document.hidden) loadHomeNow(); }, 60 * 1000);
  }

  /* ---------- konami easter egg: blåhaj ---------- */
  (function () {
    const code = ["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"];
    let pos = 0;
    function toast(msg) {
      let t = $(".egg-toast");
      if (!t) {
        t = document.createElement("div");
        t.className = "egg-toast";
        document.body.appendChild(t);
      }
      t.textContent = msg;
      t.classList.add("show");
      clearTimeout(t._h);
      t._h = setTimeout(() => t.classList.remove("show"), 4000);
    }
    window.addEventListener("keydown", (e) => {
      if (e.key === code[pos]) {
        pos++;
        if (pos === code.length) {
          pos = 0;
          toast("you found the blåhaj. 🦈 keep being curious.");
        }
      } else {
        pos = 0;
      }
    });
  })();

  /* ---------- water background + bubbles ---------- */
  (function () {
    const bg = document.createElement("div");
    bg.className = "water-bg";
    bg.setAttribute("aria-hidden", "true");
    const caustic = document.createElement("div");
    caustic.className = "caustic";
    bg.appendChild(caustic);
    if (!MOTION.lite) {
      for (let i = 0; i < 14; i++) {
        const b = document.createElement("span");
        b.className = "bubble";
        const size = 12 + Math.random() * 46;
        b.style.width = size + "px";
        b.style.height = size + "px";
        b.style.left = Math.random() * 100 + "vw";
        b.style.animationDuration = (12 + Math.random() * 18) + "s";
        b.style.animationDelay = (-Math.random() * 20) + "s";
        b.style.setProperty("--drift", (Math.random() * 80 - 40) + "px");
        bg.appendChild(b);
      }
    }
    document.body.prepend(bg);
  })();

  /* ---------- blåhaj floating accent ---------- */
  (function () {
    const el = document.createElement("div");
    el.className = "blahaj-float";
    el.setAttribute("aria-hidden", "true");
    el.textContent = "🦈";
    el.style.fontSize = "34px";
    el.style.lineHeight = "1";
    document.body.appendChild(el);
  })();

  /* ---------- portrait parallax tilt ---------- */
  (function () {
    const portrait = document.querySelector(".portrait");
    if (!portrait || MOTION.lite) return;
    portrait.addEventListener("mousemove", (e) => {
      const r = portrait.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      portrait.classList.add("tilt");
      portrait.style.setProperty("--rx", (-y * 12).toFixed(2) + "deg");
      portrait.style.setProperty("--ry", (x * 12).toFixed(2) + "deg");
    });
    portrait.addEventListener("mouseleave", () => {
      portrait.classList.remove("tilt");
      portrait.style.removeProperty("--rx");
      portrait.style.removeProperty("--ry");
    });
  })();

  /* ---------- animated counters ---------- */
  function animateCount(el, to, duration, format, from) {
    if (!el) return;
    const out = format || ((n) => Math.round(n).toLocaleString("en-US"));
    const start = typeof from === "number" ? from : 0;
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / (duration || 900));
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = out(start + (to - start) * eased);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* ---------- live number boxes (home + music) ---------- */
  (function () {
    const targets = $$("[data-stat]");
    if (!targets.length) return;
    const fmt = (n) => Math.round(n).toLocaleString("en-US");
    const compact = (n) => {
      if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, "") + "m";
      if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, "") + "k";
      return String(Math.round(n));
    };
    let loadedAt = 0;
    let loading = false;
    function paint(data) {
      if (!data) return;
      targets.forEach((el) => {
        const key = el.dataset.stat;
        const val = data[key];
        if (typeof val !== "number" || !isFinite(val)) return;
        const isCompact = el.dataset.format === "compact";
        const prev = el.dataset.value != null && el.dataset.value !== "" ? Number(el.dataset.value) : null;
        if (prev === val) return;
        el.dataset.value = String(val);
        if (isCompact || MOTION.lite || prev == null) el.textContent = isCompact ? compact(val) : fmt(val);
        else animateCount(el, val, 700, fmt, prev);
      });
    }
    async function loadStats(force) {
      if (loading) return;
      if (!force && loadedAt && Date.now() - loadedAt < 60000) return;
      loading = true;
      try {
        const res = await fetch("https://exyvt-machjg-preview.freebuff.site/api/stats" + (force ? "?t=" + Date.now() : ""), { cache: "no-store" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        loadedAt = Date.now();
        paint(data);
      } catch (e) {
        // keep the numbers that are already on the page
      } finally {
        loading = false;
      }
    }
    loadStats(false);
    setInterval(() => { if (!document.hidden) loadStats(true); }, 60000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) loadStats(true); });
  })();

  /* ---------- nav: moving selection slab ---------- */
  (function () {
    const nav = document.querySelector(".nav");
    if (!nav || MOTION.lite) return;
    const ind = document.createElement("span");
    ind.className = "nav-indicator";
    nav.appendChild(ind);
    const links = Array.from(nav.querySelectorAll("a"));
    const active = nav.querySelector("a.active") || links[0];
    function move(el) {
      if (!el) { ind.classList.remove("show"); return; }
      const nr = nav.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      ind.style.transform = `translateX(${(r.left - nr.left).toFixed(1)}px)`;
      ind.style.width = r.width + "px";
      ind.classList.add("show");
    }
    function rest() {
      nav.classList.remove("hovering");
      move(active);
    }
    if (active) move(active);
    links.forEach((a) => {
      a.addEventListener("mouseenter", () => {
        nav.classList.add("hovering");
        move(a);
      });
      a.addEventListener("focus", () => {
        nav.classList.add("hovering");
        move(a);
      });
      a.addEventListener("blur", rest);
    });
    nav.addEventListener("mouseleave", rest);
    nav.addEventListener("scroll", () => move(active), { passive: true });
    window.addEventListener("resize", () => move(active));
  })();

  /* ---------- watermark parallax ---------- */
  (function () {
    if (MOTION.lite) return;
    let ticking = false;
    window.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY || 0;
        document.body.style.setProperty("--wm-x", (y * 0.06).toFixed(1) + "px");
        ticking = false;
      });
    }, { passive: true });
  })();

  /* ---------- image load fade ---------- */
  (function () {
    function mark(img) { if (img.complete) img.classList.add("loaded"); }
    $$('img[loading="lazy"]').forEach((img) => {
      mark(img);
      img.addEventListener("load", () => img.classList.add("loaded"), { once: true });
      img.addEventListener("error", () => img.classList.add("loaded"), { once: true });
    });
  })();

  /* ---------- 3d tilt for cards ---------- */
  (function () {
    if (MOTION.lite) return;
    const targets = $$(".quote-card, .release-hero, .cta-band");
    targets.forEach((el) => {
      el.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = `translateY(-3px) rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg)`;
      });
      el.addEventListener("mouseleave", () => { el.style.transform = ""; });
    });
  })();

  /* ---------- delight: hero tagline rotation ---------- */
  (function () {
    const el = $("#hero-tagline");
    if (!el) return;
    const words = [
      "electronic music, made by me.",
      "small, careful apps in swift.",
      "old tech, taken apart and fixed.",
      "exy records, self-released.",
      "any pronouns. from kőszeg.",
    ];
    let i = 0;
    function show() {
      el.innerHTML = `<span class="word">${esc(words[i])}</span>`;
      i = (i + 1) % words.length;
    }
    show();
    setInterval(() => { if (!document.hidden) show(); }, 3200);
  })();

  /* ---------- delight: spotlight cursor + trail ---------- */
  (function () {
    if (MOTION.lite) return;
    const spot = document.createElement("div");
    spot.className = "spotlight";
    document.body.appendChild(spot);
    let shown = false;
    window.addEventListener("mousemove", (e) => {
      spot.style.left = e.clientX + "px";
      spot.style.top = e.clientY + "px";
      if (!shown) { spot.classList.add("show"); shown = true; }
      // trail
      const d = document.createElement("span");
      d.className = "trail-dot";
      d.style.left = e.clientX + "px";
      d.style.top = e.clientY + "px";
      document.body.appendChild(d);
      requestAnimationFrame(() => {
        d.style.opacity = "0";
        d.style.transform = "translate(-50%, -50%) scale(0.2)";
      });
      setTimeout(() => d.remove(), 620);
    }, { passive: true });
    window.addEventListener("mouseleave", () => spot.classList.remove("show"));
  })();

  /* ---------- delight: header shrink ---------- */
  (function () {
    const h = document.querySelector(".site-header");
    if (!h) return;
    function upd() { h.classList.toggle("compact", window.scrollY > 40); }
    window.addEventListener("scroll", upd, { passive: true });
    upd();
  })();

  /* ---------- delight: magnetic buttons ---------- */
  (function () {
    if (MOTION.lite) return;
    $$(".btn").forEach((btn) => {
      btn.addEventListener("mousemove", (e) => {
        const r = btn.getBoundingClientRect();
        const x = e.clientX - (r.left + r.width / 2);
        const y = e.clientY - (r.top + r.height / 2);
        btn.style.transform = `translate(${(x * 0.18).toFixed(1)}px, ${(y * 0.18).toFixed(1)}px)`;
      });
      btn.addEventListener("mouseleave", () => { btn.style.transform = ""; });
    });
  })();

  /* ---------- delight: extend tilt to all cards ---------- */
  (function () {
    if (MOTION.lite) return;
    const targets = $$(".card.hoverable, .video-card, .home-post, .link-card, .rel-card, .scrobble-card");
    targets.forEach((el) => {
      el.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = `translateY(-4px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 5).toFixed(2)}deg)`;
      });
      el.addEventListener("mouseleave", () => { el.style.transform = ""; });
    });
  })();

  /* ---------- delight: confetti ---------- */
  function confetti(x, y, count) {
    count = count || 60;
    const canvas = document.createElement("canvas");
    canvas.className = "confetti-canvas";
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    document.body.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    const colors = ["#7fe0ff", "#40b9ff", "#ff3b6b", "#ff8ba3", "#ffffff", "#ffb3c5"];
    const parts = [];
    const originX = x != null ? x : canvas.width / 2;
    const originY = y != null ? y : canvas.height / 3;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 5;
      parts.push({
        x: originX, y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3,
        g: 0.12 + Math.random() * 0.08,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 90 + Math.random() * 40,
        age: 0,
      });
    }
    let raf;
    function step() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      parts.forEach((p) => {
        p.age++;
        if (p.age > p.life) return;
        alive = true;
        p.vy += p.g;
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.99;
        p.rot += p.vr;
        const alpha = 1 - p.age / p.life;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      if (alive) raf = requestAnimationFrame(step);
      else { cancelAnimationFrame(raf); canvas.remove(); }
    }
    raf = requestAnimationFrame(step);
  }
  window.exyvtConfetti = confetti;

  /* ---------- delight: floating blåhaj click counter ---------- */
  (function () {
    const el = document.querySelector(".blahaj-float");
    if (!el) return;
    let clicks = 0;
    el.addEventListener("click", (e) => {
      clicks++;
      if (clicks >= 7) {
        clicks = 0;
        confetti(e.clientX, e.clientY, 120);
        toast("sharknado! 🦈");
      } else if (clicks === 3) {
        toast("keep clicking the shark…");
      }
    });
    function toast(msg) {
      let t = $(".egg-toast");
      if (!t) { t = document.createElement("div"); t.className = "egg-toast"; document.body.appendChild(t); }
      t.textContent = msg;
      t.classList.add("show");
      clearTimeout(t._h);
      t._h = setTimeout(() => t.classList.remove("show"), 3000);
    }
  })();

  /* ---------- delight: konami completion -> confetti ---------- */
  (function () {
    const code = ["ArrowUp","ArrowUp","ArrowDown","ArrowDown","ArrowLeft","ArrowRight","ArrowLeft","ArrowRight","b","a"];
    let pos = 0;
    window.addEventListener("keydown", (e) => {
      if (e.key === code[pos]) {
        pos++;
        if (pos === code.length) {
          pos = 0;
          confetti(window.innerWidth / 2, window.innerHeight / 3, 150);
        }
      } else { pos = 0; }
    });
  })();

  /* ---------- delight: type exyvt / blahaj easter eggs ---------- */
  (function () {
    let buf = "";
    window.addEventListener("keydown", (e) => {
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
      if (e.key.length !== 1) return;
      buf = (buf + e.key.toLowerCase()).slice(-12);
      if (buf.endsWith("exyvt")) {
        toast("you typed it. hi! 👋");
      }
      if (buf.endsWith("blahaj")) {
        // rain of sharks
        for (let i = 0; i < 18; i++) {
          setTimeout(() => {
            const s = document.createElement("div");
            s.textContent = "🦈";
            s.style.cssText = "position:fixed;top:-40px;left:" + (Math.random() * 100) + "vw;font-size:" + (20 + Math.random() * 30) + "px;pointer-events:none;z-index:9999;transition:transform 2.6s linear,opacity 2.6s linear;";
            document.body.appendChild(s);
            requestAnimationFrame(() => { s.style.transform = "translateY(" + (window.innerHeight + 60) + "px) rotate(" + (Math.random() * 360) + "deg)"; s.style.opacity = "0.1"; });
            setTimeout(() => s.remove(), 2700);
          }, i * 90);
        }
      }
      function toast(msg) {
        let t = $(".egg-toast");
        if (!t) { t = document.createElement("div"); t.className = "egg-toast"; document.body.appendChild(t); }
        t.textContent = msg;
        t.classList.add("show");
        clearTimeout(t._h);
        t._h = setTimeout(() => t.classList.remove("show"), 3000);
      }
    });
  })();

  /* ---------- delight: message send -> confetti ---------- */
  (function () {
    $$(".msg-form").forEach((form) => {
      form.addEventListener("submit", () => {
        // confetti fires after a short delay if send succeeds; hook via status
        const status = $(".msg-status", form);
        if (!status) return;
        const obs = new MutationObserver(() => {
          if (status.classList.contains("ok")) {
            const r = form.getBoundingClientRect();
            confetti(r.left + r.width / 2, r.top + r.height / 2, 80);
            obs.disconnect();
          }
        });
        obs.observe(status, { attributes: true, attributeFilter: ["class"] });
      });
    });
  })();

  /* ---------- delight: command palette ---------- */
  (function () {
    const pages = [
      { name: "Home", href: "/", key: "home" },
      { name: "Music", href: "/music", key: "music" },
      { name: "Videos", href: "/videos", key: "videos" },
      { name: "Projects", href: "/projects", key: "projects" },
      { name: "Feed", href: "/feed", key: "feed" },
      { name: "Contact", href: "/contact", key: "contact" },
      { name: "Links", href: "/links", key: "links" },
    ];
    const backdrop = document.createElement("div");
    backdrop.className = "cmdk-backdrop";
    backdrop.innerHTML = `<div class="cmdk" role="dialog" aria-modal="true" aria-label="Command palette">
      <input type="search" placeholder="where to? type a page name…" aria-label="Search pages">
      <ul class="cmdk-list"></ul>
      <div class="cmdk-hint">↑↓ navigate · enter open · esc close · ctrl+k</div>
    </div>`;
    document.body.appendChild(backdrop);
    const input = backdrop.querySelector("input");
    const list = backdrop.querySelector(".cmdk-list");
    let active = 0;
    function render(q) {
      q = (q || "").toLowerCase().trim();
      const filtered = pages.filter((p) => !q || p.name.toLowerCase().includes(q) || p.key.includes(q));
      list.innerHTML = filtered.map((p, i) => `<li><button type="button" data-href="${esc(p.href)}" class="${i === active ? "active" : ""}"><span class="k">${esc(p.name)}</span><span class="d">${esc(p.href)}</span></button></li>`).join("");
      active = Math.min(active, Math.max(0, filtered.length - 1));
      const btns = list.querySelectorAll("button");
      btns.forEach((b, i) => {
        b.classList.toggle("active", i === active);
        b.addEventListener("click", () => { location.href = b.dataset.href; });
      });
    }
    function open() { backdrop.classList.add("open"); input.value = ""; active = 0; render(""); setTimeout(() => input.focus(), 10); }
    function close() { backdrop.classList.remove("open"); }
    input.addEventListener("input", () => { active = 0; render(input.value); });
    input.addEventListener("keydown", (e) => {
      const btns = list.querySelectorAll("button");
      if (e.key === "ArrowDown") { e.preventDefault(); active = (active + 1) % btns.length; render(input.value); }
      else if (e.key === "ArrowUp") { e.preventDefault(); active = (active - 1 + btns.length) % btns.length; render(input.value); }
      else if (e.key === "Enter") { e.preventDefault(); if (btns[active]) location.href = btns[active].dataset.href; }
      else if (e.key === "Escape") { close(); }
    });
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
    window.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); backdrop.classList.contains("open") ? close() : open(); }
      else if (e.key === "Escape" && backdrop.classList.contains("open")) close();
    });
  })();

  /* ---------- delight: vinyl spinner in now-playing ---------- */
  (function () {
    const nowBox = $("#now-playing");
    if (!nowBox) return;
    const obs = new MutationObserver(() => {
      if (nowBox.hidden || !nowBox.innerHTML.trim()) return;
      if (nowBox.querySelector(".vinyl")) return;
      const v = document.createElement("span");
      v.className = "vinyl";
      v.setAttribute("aria-hidden", "true");
      nowBox.prepend(v);
    });
    obs.observe(nowBox, { childList: true, attributes: true });
  })();

  /* ---------- delight: scramble text on seen sections ---------- */
  (function () {
    if (MOTION.lite) return;
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    function scramble(el, finalText, duration) {
      const start = performance.now();
      function step(now) {
        const p = Math.min(1, (now - start) / duration);
        const revealed = Math.floor(finalText.length * p);
        let out = finalText.slice(0, revealed);
        for (let i = revealed; i < finalText.length; i++) {
          const c = finalText[i];
          out += c === " " ? " " : chars[Math.floor(Math.random() * chars.length)];
        }
        el.textContent = out;
        if (p < 1) requestAnimationFrame(step);
        else el.textContent = finalText;
      }
      requestAnimationFrame(step);
    }
    const seen = new Set();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const h = e.target.querySelector("h2, h1");
        if (!h || seen.has(h)) return;
        if (h.innerHTML !== h.textContent.trim() && h.innerHTML.replace(/<[^>]*>/g, "").trim() !== h.textContent.trim()) return;
        if (/<[a-z]/i.test(h.innerHTML)) return;
        seen.add(h);
        const final = h.textContent;
        scramble(h, final, 700);
        io.unobserve(e.target);
      });
    }, { threshold: 0.25 });
    $$("main > section").forEach((s) => io.observe(s));
  })();

  /* ---------- eye candy: aurora background ---------- */
  (function () {
    if (MOTION.lite) return;
    const el = document.createElement("div");
    el.className = "aurora-bg";
    el.setAttribute("aria-hidden", "true");
    document.body.prepend(el);
  })();

  /* ---------- eye candy: floating particles ---------- */
  (function () {
    if (MOTION.lite) return;
    const count = 26;
    for (let i = 0; i < count; i++) {
      const p = document.createElement("span");
      p.className = "particle";
      const size = 2 + Math.random() * 5;
      p.style.width = size + "px";
      p.style.height = size + "px";
      p.style.left = Math.random() * 100 + "vw";
      p.style.top = Math.random() * 100 + "vh";
      p.style.animationDuration = (8 + Math.random() * 14) + "s";
      p.style.animationDelay = (-Math.random() * 20) + "s";
      p.style.setProperty("--px", (Math.random() * 60 - 30) + "px");
      p.style.setProperty("--py", (-(60 + Math.random() * 120)) + "px");
      document.body.appendChild(p);
    }
  })();

  /* ---------- eye candy: parallax depth on scroll ---------- */
  (function () {
    if (MOTION.lite) return;
    let ticking = false;
    window.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY || 0;
        $$(".float-chip").forEach((el, i) => {
          el.style.transform = `translateY(${(-y * (0.02 + i * 0.005)).toFixed(1)}px)`;
        });
        const portrait = document.querySelector(".portrait");
        if (portrait && !portrait.classList.contains("tilt")) {
          portrait.style.transform = `translateY(${(y * 0.03).toFixed(1)}px) rotate(-1.5deg)`;
        }
        ticking = false;
      });
    }, { passive: true });
  })();

  /* ---------- eye candy: magnetic on all interactive ---------- */
  (function () {
    if (MOTION.lite) return;
    const sels = ".chip, .filter-btn, .refresh-btn, .to-top, .nav a, .link-card, .rel-card, .video-card, .home-post, .scrobble-card, .feed-card, .contact-card, .next-card";
    $$(sels).forEach((el) => {
      el.addEventListener("mousemove", (e) => {
        const r = el.getBoundingClientRect();
        const x = e.clientX - (r.left + r.width / 2);
        const y = e.clientY - (r.top + r.height / 2);
        el.style.transform = `${el.style.transform || ""}`.replace(/translate\([^)]*\)/, "").trim() + ` translate(${(x * 0.08).toFixed(1)}px, ${(y * 0.08).toFixed(1)}px)`;
      });
      el.addEventListener("mouseleave", () => {
        el.style.transform = el.style.transform.replace(/translate\([^)]*\)/, "").trim();
      });
    });
  })();

  /* ---------- eye candy: badge spin on hover ---------- */
  (function () {
    if (MOTION.lite) return;
    $$(".card-ico, .link-ico, .contact-ico, .feed-src-badge").forEach((el) => {
      el.addEventListener("mouseenter", () => { el.style.transition = "transform 0.4s ease"; el.style.transform = "rotate(360deg) scale(1.1)"; });
      el.addEventListener("mouseleave", () => { el.style.transform = ""; });
    });
  })();

  /* ---------- eye candy: ripple color variety ---------- */
  (function () {
    if (MOTION.lite) return;
    const colors = ["#7fe0ff", "#ff3b6b", "#ffffff", "#40b9ff"];
    document.addEventListener("click", (e) => {
      const r = document.createElement("span");
      r.className = "ripple";
      const size = 60;
      r.style.width = size + "px";
      r.style.height = size + "px";
      r.style.left = (e.clientX - size / 2) + "px";
      r.style.top = (e.clientY - size / 2) + "px";
      r.style.borderColor = colors[Math.floor(Math.random() * colors.length)];
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 750);
    }, true);
  })();

  /* ---------- eye candy: typing caret on hero tagline ---------- */
  (function () {
    const el = $("#hero-tagline");
    if (!el || MOTION.lite) return;
    const style = document.createElement("style");
    style.textContent = ".hero-tagline::after{content:'\\2588';animation:blink 1s steps(1) infinite;color:var(--cyan);margin-left:4px;}@keyframes blink{50%{opacity:0;}}";
    document.head.appendChild(style);
  })();

  /* ---------- eye candy: confetti on logo click ---------- */
  (function () {
    const brand = document.querySelector(".brand");
    if (!brand || MOTION.lite) return;
    brand.addEventListener("click", (e) => {
      if (typeof window.exyvtConfetti === "function") {
        window.exyvtConfetti(e.clientX, e.clientY, 40);
      }
    });
  })();

  /* ---------- eye candy: smooth anchor scroll highlight ---------- */
  (function () {
    if (MOTION.lite) return;
    document.querySelectorAll('a[href^="#"]').forEach((a) => {
      a.addEventListener("click", () => {
        const id = a.getAttribute("href").slice(1);
        const target = document.getElementById(id);
        if (!target) return;
        target.animate(
          [{ boxShadow: "0 0 0 0 rgba(127,224,255,0)" }, { boxShadow: "0 0 0 6px rgba(127,224,255,0.4)" }, { boxShadow: "0 0 0 0 rgba(127,224,255,0)" }],
          { duration: 900, easing: "ease-out" }
        );
      });
    });
  })();

  /* ---------- page transition fallback for browsers without view transitions ---------- */
  (function () {
    const supportsVT = "onpagereveal" in window;
    if (supportsVT || MOTION.lite) return;
    let leaving = false;
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const raw = a.getAttribute("href") || "";
      if (!raw || raw.charAt(0) === "#" || /^(mailto|tel|javascript):/i.test(raw)) return;
      let url;
      try { url = new URL(a.href, location.href); } catch (err) { return; }
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search && url.hash) return;
      e.preventDefault();
      if (leaving) return;
      leaving = true;
      const wipe = document.createElement("div");
      wipe.className = "page-wipe";
      wipe.setAttribute("aria-hidden", "true");
      document.body.appendChild(wipe);
      document.body.classList.add("page-leaving");
      setTimeout(() => { location.href = url.href; }, 230);
    });
    window.addEventListener("pageshow", () => {
      leaving = false;
      document.body.classList.remove("page-leaving");
      document.querySelectorAll(".page-wipe").forEach((el) => el.remove());
    });
  })();

  /* ---------- footer year ---------- */
  $$("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));
})();
