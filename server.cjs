"use strict";

const http = require("node:http");
const { readFileSync, mkdirSync } = require("node:fs");
const { join, dirname, extname } = require("node:path");
const { getState } = require("./calendar.js");
const hints = require("./gifts.js");
const { createProgress, clientIp } = require("./progress.cjs");

const year = 2026;
const types = {
  ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".ttf": "font/ttf", ".webp": "image/webp", ".txt": "text/plain; charset=utf-8"
};
const read = file => readFileSync(join(__dirname, file));

// У автономного предпросмотра и сайта общая вёрстка, но на сайте нет будущих сюрпризов.
function publicFiles() {
  let certificate, letter;
  const html = read("index.html").toString()
    .replace(" data-preview", " data-server")
    .replace('<script defer src="gifts.js"></script>', "")
    .replace(/<!-- certificate-start -->(.*?)<!-- certificate-end -->/s, (_, card) => {
      certificate = card.trim();
      return "";
    })
    .replace(/<!-- letter-start -->(.*?)<!-- letter-end -->/s, (_, message) => {
      letter = message.trim();
      return "";
    });
  if (!certificate || !letter || !html.includes(" data-server") || html.includes("gifts.js")
      || /<!-- (certificate|letter)-(start|end) -->/.test(html)) {
    throw new Error("Проверьте шаблон календаря в index.html");
  }
  const files = new Map();
  for (const path of ["/", "/index.html"]) {
    files.set(path, { type: "text/html; charset=utf-8", body: Buffer.from(html) });
  }
  // Не раздаём каталог проекта, файлы БД и автономные версии.
  for (const file of [
    "style.css", "calendar.js", "advent.js", "assets/rose.webp", "assets/hosts.webp",
    "assets/cup.webp", "assets/present.webp", "assets/terrace.webp", "assets/winter.webp",
    "assets/terrace-mobile.webp", "assets/fonts/GreatVibes-Regular.ttf", "assets/fonts/Lora-Medium.ttf",
    "assets/fonts/GreatVibes-OFL.txt", "assets/fonts/Lora-OFL.txt"
  ]) {
    files.set("/" + file, { type: types[extname(file)], body: read(file) });
  }
  return { files, certificate, letter };
}

function json(res, code, payload) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

async function readIndex(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") return null;
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 256) return null;
  }
  try { return JSON.parse(body)?.index; } catch { return null; }
}

function createAdventServer({
  database = join(__dirname, ".data", "progress.sqlite"), trustedProxyIp, now = Date.now
} = {}) {
  const { files, certificate, letter } = publicFiles();
  if (database !== ":memory:") mkdirSync(dirname(database), { recursive: true, mode: 0o700 });
  const progress = createProgress(database);

  async function handle(req, res) {
    const path = req.url.split("?")[0];
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    const file = files.get(path);
    if (file && (req.method === "GET" || req.method === "HEAD")) {
      if (path.startsWith("/assets/")) res.setHeader("Cache-Control", "public, max-age=3600");
      res.writeHead(200, { "Content-Type": file.type, "Content-Length": file.body.length });
      return res.end(file.body);
    }

    const opening = path === "/api/open";
    if (!opening && path !== "/api/state") return json(res, 404, { error: "not_found" });
    if (req.method !== (opening ? "POST" : "GET")) return json(res, 405, { error: "method" });
    if (req.headers["sec-fetch-site"] === "cross-site") return json(res, 403, { error: "origin" });
    let ip;
    try { ip = clientIp(req, trustedProxyIp); }
    catch { return json(res, 400, { error: "address" }); }

    const index = opening ? await readIndex(req) : null;
    const time = now();
    const { available } = getState(new Date(time), year);
    if (opening) {
      if (!Number.isInteger(index) || index < 0 || index >= hints.length) {
        return json(res, 400, { error: "index" });
      }
      if (index >= available) return json(res, 423, { error: "locked" });
      progress.mark(ip, year, index);
    }
    const opened = progress.list(ip, year).filter(i => i < available);
    const result = { now: time, available, opened, hints: hints.slice(0, available) };
    if (opened.some(i => hints[i].certificate)) {
      result.certificate = certificate;
      result.letter = letter;
    }
    json(res, 200, result);
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(error => {
      console.error("Ошибка календаря", error.code || error.name);
      if (!res.headersSent) json(res, 500, { error: "server" });
      else res.end();
    });
  });
  server.once("close", () => progress.close());
  return server;
}

module.exports = { createAdventServer };
if (require.main === module) {
  const host = process.env.HOST || "127.0.0.1";
  const port = Number(process.env.PORT || 3112);
  const server = createAdventServer({
    database: process.env.ADVENT_DB || undefined,
    trustedProxyIp: process.env.TRUSTED_PROXY_IP
  });
  server.listen(port, host, () => console.log("Календарь запущен на http://" + host + ":" + port + "/"));
}
