// Build one self-contained HTML document for hosts that take a single file (12Studios).
// All pages become views inside one document. Internal links use hash routes.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "public");
const API_BASE = "https://exyvt-machjg-preview.freebuff.site";
const ORIGIN = "https://exyvt.lynks.cyou";
const read = (p) => readFileSync(join(pub, p), "utf8");
const readBuf = (p) => readFileSync(join(pub, p));

const PAGES = [
  { route: "/", file: "index.html", view: "view-home" },
  { route: "/music", file: "music.html", view: "view-music" },
  { route: "/videos", file: "videos.html", view: "view-videos" },
  { route: "/projects", file: "projects.html", view: "view-projects" },
  { route: "/feed", file: "feed.html", view: "view-feed" },
  { route: "/contact", file: "contact.html", view: "view-contact" },
  { route: "/links", file: "links.html", view: "view-links" },
];
const ROUTES = ["music", "videos", "projects", "feed", "contact", "links"];

const avatarUri = "data:image/jpeg;base64," + readBuf("assets/avatar.jpg").toString("base64");
const faviconUri = "data:image/svg+xml;base64," + readBuf("favicon.svg").toString("base64");

function fixHtml(html) {
  let out = html;
  out = out.replace(/href="\/feed\.xml"/g, `href="${API_BASE}/feed.xml"`);
  out = out.replace(/href="\/"/g, 'href="#/"');
  for (const r of ROUTES) out = out.replace(new RegExp(`href="/${r}"`, "g"), `href="#/${r}"`);
  out = out.replace(/src="\/assets\/avatar\.jpg"/g, `src="${avatarUri}"`);
  out = out.replace(/href="\/assets\/avatar\.jpg"/g, `href="${avatarUri}"`);
  return out;
}

function pageTitle(html) {
  const m = html.match(/<title>([\s\S]*?)<\/title>/);
  return m ? m[1].trim() : "exyvt's site (v3)";
}

function mainInner(html) {
  const m = html.match(/<main[^>]*>([\s\S]*?)<\/main>/);
  if (!m) throw new Error("page has no main");
  return m[1];
}

const indexHtml = read("index.html");
const header = fixHtml(indexHtml.match(/<header[\s\S]*?<\/header>/)[0]);
const footer = fixHtml(indexHtml.match(/<footer[\s\S]*?<\/footer>/)[0]);

const views = PAGES.map((p) => {
  const html = read(p.file);
  const inner = fixHtml(mainInner(html));
  const hidden = p.route === "/" ? "" : " hidden";
  return `<div class="view" id="${p.view}" data-route="${p.route}"${hidden}>\n${inner}\n</div>`;
}).join("\n");

/* ---------- CSS: make reveal selectors work inside views ---------- */
let css = read("styles.css").replace(/main > section/g, ".view > section");
css += `\n/* single-document host additions */\n.view[hidden] { display: none !important; }\n.motion-full .route-entering main { animation: pageIn 0.52s cubic-bezier(.2, .8, .2, 1) both; }\n`;

/* ---------- icons ---------- */
const iconsJs = read("icons.js").replace(/<\/script/gi, "<\\/script");

/* ---------- app.js patch: API base, avatar, hash routes, nested views ---------- */
let appJs = read("app.js");
appJs = appJs.replace(
  '"use strict";',
  '"use strict";\n  const API_BASE = window.EX_API_BASE || "";\n  const AVATAR = window.EX_AVATAR || "/assets/avatar.jpg";'
);
appJs = appJs.replace(/fetch\("(\/(?:api|data)\/[^"]*)"/g, 'fetch(API_BASE + "$1"');
appJs = appJs.replace(/fetch\(`(\/(?:api|data)\/[^`]*)`/g, "fetch(API_BASE + `$1`");
appJs = appJs.replace(/"\/assets\/avatar\.jpg"/g, "AVATAR");
appJs = appJs.replace(/"main > section"/g, '".view > section"');
appJs = appJs.replace(/href: "\/(music|videos|projects|feed|contact|links)?"/g, (m, p) => `href: "#/${p || ""}"`);
appJs = appJs.replace(/href="\/(music|videos|projects|feed|contact|links)?"/g, (m, p) => `href="#/${p || ""}"`);
appJs = appJs.replace(
  'const res = await fetch(API_BASE + "/data/releases.json");\n        if (res.ok) list = await res.json();',
  "if (Array.isArray(window.EX_RELEASES)) list = window.EX_RELEASES;"
);
appJs = appJs.replace(
  'const path = location.pathname.replace(/\\/$/, "") || "/";',
  'const path = location.hash.replace(/^#/, "").replace(/\\/$/, "") || "/";'
);
appJs = appJs.replace(
  'const idx = links.findIndex((a) => (a.getAttribute("href").replace(/\\/$/, "") || "/") === path);',
  'const idx = links.findIndex((a) => ((a.getAttribute("href") || "").replace(/^#/, "").replace(/\\/$/, "") || "/") === path);'
);
appJs = appJs.replace(
  'const active = nav.querySelector("a.active") || links[0];',
  'const active = () => nav.querySelector("a.active") || links[0];'
);
appJs = appJs.replace(/move\(active\)/g, "move(active())");
appJs = appJs.replace(/<\/script/gi, "<\\/script");

/* ---------- releases data fallback ---------- */
let releases = [];
try {
  releases = JSON.parse(read("data/releases.json"));
} catch (e) {}

/* ---------- hash router + in-document page transitions ---------- */
const routeMap = Object.fromEntries(PAGES.map((p) => [p.route, { view: p.view, title: pageTitle(read(p.file)) }]));
const routerJs = `(function () {
  var routes = ${JSON.stringify(routeMap)};
  var views = Array.prototype.slice.call(document.querySelectorAll("#main > .view"));
  function norm(value) {
    var r = String(value || "").replace(/^#/, "");
    r = r.replace(/^\\/+/, "/").replace(/\\/+$/, "");
    if (!r) r = "/";
    if (r.charAt(0) !== "/") r = "/" + r;
    return routes[r] ? r : "/";
  }
  var revealIO = ("IntersectionObserver" in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (e.isIntersecting) { e.target.classList.add("seen"); revealIO.unobserve(e.target); }
    });
  }, { rootMargin: "0px 0px -40px 0px", threshold: 0.01 }) : null;
  var current = null;
  function navLinks() { return Array.prototype.slice.call(document.querySelectorAll(".nav a")); }
  function routeOf(a) {
    return (a.getAttribute("href") || "").replace(/^#/, "").replace(/\\/$/, "") || "/";
  }
  function setActive(route) {
    navLinks().forEach(function (a) {
      var on = routeOf(a) === route;
      a.classList.toggle("active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  function updateNext(route) {
    var links = navLinks();
    if (!links.length) return;
    var idx = links.findIndex(function (a) { return routeOf(a) === route; });
    var next = links[(idx + 1) % links.length];
    var card = document.querySelector(".page-next .next-card");
    if (!next || !card) return;
    card.setAttribute("href", next.getAttribute("href"));
    var b = card.querySelector("b");
    if (b) b.textContent = next.textContent.trim();
  }
  function resetReveal() {
    views.forEach(function (v) {
      Array.prototype.forEach.call(v.querySelectorAll("section"), function (s) {
        s.classList.remove("seen");
        if (revealIO) revealIO.observe(s);
      });
    });
  }
  function markVisible(view) {
    var vh = window.innerHeight || 800;
    Array.prototype.forEach.call(view.querySelectorAll("section"), function (s) {
      var rect = s.getBoundingClientRect();
      if (rect.height && rect.top < vh * 0.9) s.classList.add("seen");
    });
  }
  function apply(route) {
    current = route;
    views.forEach(function (v) {
      if (v.id === routes[route].view) v.removeAttribute("hidden");
      else v.setAttribute("hidden", "");
    });
    document.title = routes[route].title;
    setActive(route);
    updateNext(route);
    var view = document.getElementById(routes[route].view);
    if (view) markVisible(view);
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event("resize"));
    var bd = document.querySelector(".cmdk-backdrop.open");
    if (bd) bd.classList.remove("open");
  }
  function show(route, animate) {
    var r = routes[route] ? route : "/";
    if (r === current) return;
    if (!animate) { apply(r); return; }
    var lite = document.documentElement.classList.contains("motion-lite");
    if (lite) { apply(r); return; }
    if (document.startViewTransition) {
      document.startViewTransition(function () { apply(r); });
    } else {
      var wipe = document.createElement("div");
      wipe.className = "page-wipe";
      wipe.setAttribute("aria-hidden", "true");
      document.body.appendChild(wipe);
      document.body.classList.add("page-leaving");
      setTimeout(function () {
        apply(r);
        document.body.classList.remove("page-leaving");
        document.body.classList.add("route-entering");
        setTimeout(function () { document.body.classList.remove("route-entering"); }, 600);
        setTimeout(function () { wipe.remove(); }, 80);
      }, 170);
    }
  }
  function fromHash() { return norm(location.hash || "/"); }
  resetReveal();
  window.addEventListener("hashchange", function () { show(fromHash(), true); });
  show(fromHash(), false);
})();`;
const routerSafe = routerJs.replace(/<\/script/gi, "<\\/script");

/* ---------- head ---------- */
const desc = (indexHtml.match(/<meta name="description" content="([^"]*)"/) || [])[1] || "";
const ldMatch = indexHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
let ld = ldMatch ? ldMatch[1].trim() : "{}";
ld = ld.replace('"url":"/"', `"url":"${ORIGIN}/"`).replace(/"image":"[^"]*"/, `"image":"${API_BASE}/assets/avatar.jpg"`);

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${routeMap["/"].title}</title>
  <meta name="description" content="${desc}">
  <meta name="theme-color" content="#04156b">
  <meta property="og:title" content="${routeMap["/"].title}">
  <meta property="og:description" content="The website for all things exyvt and related: music, code, videos and links.">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${ORIGIN}/">
  <meta property="og:image" content="${API_BASE}/assets/avatar.jpg">
  <link rel="icon" href="${faviconUri}" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Archivo+Black&family=Barlow+Condensed:ital,wght@0,600;0,700;0,800;1,700;1,800&family=Inter:wght@400;500;600;700&family=League+Spartan:wght@600;700;800&display=swap" rel="stylesheet">
  <style>
${css}
  </style>
  <script type="application/ld+json">
${ld}
  </script>
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
${header}
  <main id="main">
${views}
  </main>
${footer}
  <script>
window.EX_API_BASE = ${JSON.stringify(API_BASE)};
window.EX_AVATAR = ${JSON.stringify(avatarUri)};
window.EX_RELEASES = ${JSON.stringify(releases)};
  </script>
  <script>
${iconsJs}
  </script>
  <script>
${appJs}
  </script>
  <script>
${routerSafe}
  </script>
</body>
</html>
`;

mkdirSync(join(root, "dist"), { recursive: true });
const outPath = join(root, "dist", "exyvt-lynks.html");
writeFileSync(outPath, html);
// Also publish the bundle next to the site, so the small 12Studios bootstrap can load it.
const hostedPath = join(pub, "lynks.html");
writeFileSync(hostedPath, html);

// Small document for 12Studios (their deploy tool takes HTML text, not files).
const shell = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${routeMap["/"].title}</title>
  <meta name="description" content="${desc}">
  <meta name="theme-color" content="#04156b">
  <meta property="og:title" content="${routeMap["/"].title}">
  <meta property="og:description" content="The website for all things exyvt and related: music, code, videos and links.">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${ORIGIN}/">
  <meta property="og:image" content="${API_BASE}/assets/avatar.jpg">
  <link rel="icon" href="${faviconUri}" type="image/svg+xml">
  <style>
    html, body { margin: 0; height: 100%; background: #04156b; color: #ffffff; }
    body { display: grid; place-items: center; font-family: "League Spartan", system-ui, sans-serif; }
    #boot { padding: 24px; font-size: 18px; letter-spacing: 0.04em; text-align: center; }
    #boot a { color: #7fe0ff; }
  </style>
</head>
<body>
  <div id="boot">loading exyvt's site…</div>
  <noscript><div id="boot"><a href="${API_BASE}/lynks.html">open exyvt's site</a></div></noscript>
  <script>
  (function () {
    var SRC = ${JSON.stringify(API_BASE + "/lynks.html")};
    fetch(SRC, { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
      .then(function (text) { document.open(); document.write(text); document.close(); })
      .catch(function () {
        var boot = document.getElementById("boot");
        if (boot) boot.innerHTML = 'the site could not load right now. <a href="' + SRC + '">open the backup copy</a>';
      });
  })();
  </script>
</body>
</html>
`;
const shellPath = join(root, "dist", "exyvt-lynks-shell.html");
writeFileSync(shellPath, shell);

const bytes = Buffer.byteLength(html);
console.log(`wrote ${outPath} (${(bytes / 1024).toFixed(1)} KB)`);
console.log(`wrote ${hostedPath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
console.log(`wrote ${shellPath} (${(Buffer.byteLength(shell) / 1024).toFixed(1)} KB)`);
if (bytes > 500 * 1024) {
  console.error("single HTML is over 500 KB");
  process.exit(1);
}
