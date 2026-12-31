// node tests/server-flow.cjs (Playwright доступен через NODE_PATH).
"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const { existsSync } = require("node:fs");
const { chromium } = require("playwright");
const { createAdventServer } = require("../server.cjs");

let serverMs = Date.parse("2026-12-30T23:55:00+03:00");
const server = createAdventServer({ database: ":memory:", now: () => serverMs });
const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const browsers = [];
const errors = [];

async function profile(zone, spoof = false) {
  const browser = await chromium.launch({ executablePath: existsSync(chrome) ? chrome : undefined });
  browsers.push(browser);
  const page = await browser.newPage({ timezoneId: zone, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  page.on("pageerror", error => errors.push(error));
  if (spoof) {
    await page.clock.setFixedTime(new Date("2028-01-01T00:00:00Z"));
    await page.addInitScript(() => localStorage.setItem("winter-advent-2026", "[0,1,2,3,4]"));
  }
  const [response] = await Promise.all([
    page.waitForResponse("**/api/state"),
    page.goto("http://127.0.0.1:" + server.address().port + "/")
  ]);
  assert.equal(response.request().method(), "GET");
  assert.ok(response.ok());
  return page;
}

async function check(page, statuses, event) {
  if (event) await page.evaluate(type => {
    const target = type === "visibilitychange" ? document : window;
    target.dispatchEvent(new Event(type));
  }, event);
  await page.waitForFunction(expected =>
    Array.from(document.querySelectorAll(".slot"), el => el.dataset.status).join(" ") === expected,
    statuses);
}

async function unwrap(page, index) {
  await page.locator(".slot").nth(index).click();
  await page.locator("#conversation .to-gift").click();
  await page.locator("dialog[open] .present:enabled").click();
  await page.locator("dialog[open] .present:disabled").waitFor();
}

(async () => {
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const a = await profile("Asia/Tokyo", true);
    const b = await profile("America/Los_Angeles");
    await check(a, "locked locked locked locked locked");
    await a.locator(".slot").nth(1).click();
    assert.ok(await a.locator("#conversation").isHidden());
    assert.equal(await a.locator("dialog[open]").count(), 0);

    serverMs = Date.parse("2026-12-31T06:00:00+03:00");
    await check(a, "ready ready locked locked locked", "focus");
    await check(b, "ready ready locked locked locked", "pageshow");
    await unwrap(a, 1);
    await check(a, "ready opened locked locked locked");
    await a.locator("dialog .gift-cup").waitFor();
    await a.locator("dialog .action").click();
    await a.reload();
    await check(a, "ready opened locked locked locked");

    await check(b, "ready opened locked locked locked", "focus");
    const tea = b.locator(".slot").nth(1);
    assert.equal(await tea.locator(".status use").getAttribute("href"), "#check");
    await b.locator(".calendar-cup").waitFor();
    await tea.click();
    await b.locator("dialog[open] .present:disabled").waitFor();
    await b.locator("dialog .gift-cup").waitFor();
    await b.locator("dialog .action").click();

    serverMs = Date.parse("2027-01-01T00:00:00+03:00");
    await check(b, "ready opened ready ready ready", "visibilitychange");
    assert.equal((await b.locator("#letter-body").textContent()).trim(), "");
    await unwrap(b, 4);
    await check(b, "ready opened ready ready opened");
    const certificate = b.locator("dialog[open] .certificate");
    await certificate.waitFor();
    assert.match(await certificate.innerText(), /\bLIPS\b/);
    await check(a, "ready opened ready ready opened", "focus");
    await a.locator(".slot").nth(4).click();
    await a.locator("dialog[open] .certificate").waitFor();
    assert.match(await a.locator(".certificate").innerText(), /\bLIPS\b/);
    for (const page of [b, a]) {
      await page.locator(".open-letter").click();
      const body = page.locator("#letter[open] #letter-body");
      await body.waitFor();
      assert.match(await body.innerText(), /Я\s+бесконечно\s+тебя\s+люблю\./);
      await page.locator(".letter-next").click();
      await page.waitForFunction(() => document.querySelector(".letter-scroll").scrollTop > 0);
      await page.locator("#letter .letter-back").click();
      assert.equal(await page.locator("dialog[open]").count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log("Серверное время, чашка, сертификат и письмо в двух браузерах ✓");
  } finally {
    await Promise.all(browsers.map(browser => browser.close()));
    server.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
