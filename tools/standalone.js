// Из корня проекта запустите node tools/standalone.js
"use strict";

const { readFileSync, writeFileSync } = require("node:fs");
const { join, basename } = require("node:path");

const root = join(__dirname, "..");
const read = file => readFileSync(join(root, file), "utf8");
const output = join(root, "Новогодний адвент.html");
const scripts = [];
const fonts = new Set();
const mime = { webp: "image/webp", ttf: "font/ttf", woff2: "font/woff2" };

// В автономном файле уже нет отдельных запросов за шрифтами.
let html = read("index.html")
  .replace(/<link rel="preload"[^>]*as="font"[^>]*>/g, "")
  .replace(/<link rel="stylesheet" href="style\.css">/, () =>
    "<style>\n" + read("style.css") + "\n</style>")
  .replace(/<script defer src="(calendar\.js|gifts\.js|advent\.js)"><\/script>/g, (_, file) => {
    const js = read(file).replace(/<\/script/gi, "<\\/script");
    scripts.push("<script>\n" + js + "\n</script>");
    return "";
  })
  .replace("</body>", () => scripts.join("\n") + "\n</body>")
  .replace(/(?:\.\/)?(assets\/[\w./-]+\.(webp|ttf|woff2))\b/g, (_, file, type) => {
    if (type !== "webp") fonts.add(basename(file).split("-")[0]);
    return "data:" + mime[type] + ";base64," + readFileSync(join(root, file), "base64");
  });

if (scripts.length !== 3 || !fonts.size || html.includes("assets/")) {
  throw new Error("Проверьте подключения скриптов, шрифтов и иллюстраций в исходных файлах.");
}

for (const font of fonts) {
  html += "\n<!-- " + font + "\n" + read("assets/fonts/" + font + "-OFL.txt") + "\n-->\n";
}

writeFileSync(output, html);
console.log(output, Buffer.byteLength(html), "байт");

// Сохраняем вариант для отправки с обычным расписанием.
if (html.includes('<html lang="ru" data-preview>')) {
  const scheduled = join(root, "Новогодний адвент — по расписанию.html");
  writeFileSync(scheduled, html.replace('<html lang="ru" data-preview>', '<html lang="ru">'));
  console.log(scheduled);
}
