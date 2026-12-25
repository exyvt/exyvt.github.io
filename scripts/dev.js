// Local dev server: runs the same worker against the public/ folder.
import worker from "../src/worker.js";

const ROOT = new URL("../public/", import.meta.url).pathname;
const PORT = Number(process.env.PORT) || 8787;

const TYPES = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8",
  svg: "image/svg+xml",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  ico: "image/x-icon",
  txt: "text/plain; charset=utf-8",
};

Bun.serve({
  port: PORT,
  hostname: "127.0.0.1",
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/") || url.pathname === "/feed.xml") {
      return worker.fetch(req, {});
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const file = Bun.file(ROOT + rel.replace(/^\/+/, ""));
    if (await file.exists()) {
      const ext = rel.split(".").pop().toLowerCase();
      return new Response(file, { headers: { "content-type": TYPES[ext] || "application/octet-stream" } });
    }
    // no .html extension -> try it
    const html = Bun.file(ROOT + rel.replace(/^\/+/, "") + ".html");
    if (await html.exists()) return new Response(html, { headers: { "content-type": TYPES.html } });
    return new Response("Not found", { status: 404 });
  },
});

console.log(`exyvt site running at http://127.0.0.1:${PORT}`);
