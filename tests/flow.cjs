// node tests/flow.cjs (Playwright должен быть доступен через NODE_PATH).
"use strict";

const assert = require("node:assert/strict");
const { existsSync } = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

const times = ["00:00", "06:00", "12:00", "18:00", "00:00"];
const first = Date.parse("2026-12-31T00:00:00+03:00");
const interval = 6 * 60 * 60 * 1000;
const scheduled = "Новогодний адвент — по расписанию.html";

async function check(browser, file) {
  const preview = file !== scheduled;
  const page = await browser.newPage({
    timezoneId: "America/Los_Angeles", reducedMotion: "reduce",
    viewport: { width: 390, height: 844 }
  });
  const errors = [];
  page.on("pageerror", error => errors.push(error));
  await page.context().setOffline(true);
  await page.clock.install({ time: new Date(first - 60000) });
  await page.clock.pauseAt(new Date(first - 1000));
  await page.goto(pathToFileURL(resolve(__dirname, "..", file)).href);
  await page.evaluate(() => document.fonts.ready);
  const [title, countdown, timer, bubble] = await Promise.all(
    ["h1", ".countdown", ".timer", ".bubble"].map(selector => page.locator(selector).boundingBox())
  );
  assert.ok(title && countdown && timer && bubble, "Видны заголовок, отсчёт и реплика");
  assert.ok(Math.abs(timer.x + timer.width / 2 - page.viewportSize().width / 2) <= 1, "Таймер по центру");
  const gap = countdown.y - (title.y + title.height);
  assert.ok(gap >= 0 && gap <= title.height, "Отсчёт сразу под заголовком");
  assert.ok(countdown.y + countdown.height <= bubble.y, "Отсчёт выше реплики");

  const slots = page.locator(".slot");
  const conversation = page.locator("#conversation");
  const toGift = conversation.locator(".to-gift");
  const later = conversation.locator(".later");
  const dirty = conversation.getByRole("button", { name: "Грязнулька", exact: true });
  const clean = conversation.getByRole("button", { name: "Чистюлька", exact: true });
  const clockLine = conversation.locator(".clock-line");
  const candleLine = conversation.locator(".candle-line");
  const cup = conversation.locator("img.cup");
  const cupLine = conversation.locator(".cup-line");
  const dialog = page.locator("dialog[open]");
  const gift = dialog.locator("button.present");
  const giftCup = dialog.locator(".gift-cup");
  const certificate = dialog.locator(".certificate");
  const openLetter = dialog.locator(".open-letter");
  const letter = page.locator("#letter");
  const calendarCup = page.locator(".calendar-cup");
  let openedCup = false;
  const message = dialog.locator("#message");
  const saved = () => page.evaluate(() => localStorage.getItem("winter-advent-2026"));
  const state = async () => [await slots.evaluateAll(nodes => nodes.map(n => n.dataset.status)), await saved()];
  const ready = page.locator('.slot[data-status="ready"]');
  assert.equal(await slots.count(), times.length);
  assert.equal(await toGift.locator("svg").count(), 0);
  assert.ok(await calendarCup.isHidden());

  async function choose(index) {
    const before = await state();
    await slots.nth(index).click();
    assert.ok(await conversation.isVisible());
    assert.equal(await dialog.count(), 0);
    assert.equal(await calendarCup.isVisible(), openedCup && index !== 1);
    assert.equal(await cup.isVisible(), index === 1);
    assert.equal(await cupLine.isVisible(), index === 1);
    if (index === 1) {
      assert.equal(await cupLine.innerText(), "Пора подсластить жизнь!");
      assert.ok(await clockLine.isHidden() && await candleLine.isHidden());
    } else {
      assert.ok(await clockLine.isVisible() && (await clockLine.innerText()).trim());
      if (index !== 0) assert.ok(await candleLine.isVisible() && (await candleLine.innerText()).trim());
    }
    if (index === 2) {
      assert.equal(await clockLine.innerText(), "Полдень! Из коробки торчит закладка.");
      assert.equal(await candleLine.innerText(), "Кажется, в библиотеке кому-то тесно!");
    }
    if (index === 3) {
      assert.equal(await clockLine.innerText(), "Смотри, в складках пледа записка!");
      assert.equal(await candleLine.innerText(), "«Пусть он согревает тебя, когда я не рядом».");
    }
    assert.equal(await later.isVisible(), index === 4);
    if (index === 4) assert.equal(await later.innerText(), "Позже");
    if (index === 0) {
      assert.equal(await clockLine.innerText(), "Ты грязнулька или чистюлька?");
      assert.ok(await toGift.isHidden());
      assert.ok(await dirty.isVisible() && await dirty.isEnabled());
      assert.ok(await clean.isVisible() && await clean.isEnabled());
    } else {
      assert.ok(await dirty.isHidden() && await clean.isHidden());
      assert.ok(await toGift.isVisible() && await toGift.isEnabled());
      assert.equal(await toGift.innerText(), index === 4 ? "Забрать сертификат" : "К подарку");
    }
    assert.deepEqual(await state(), before);
  }

  if (preview) {
    assert.equal(await ready.count(), times.length);
    assert.equal(await saved(), null);
    await page.evaluate(() => localStorage.setItem("winter-advent-2026", "[1,3]"));
    await page.reload();
    assert.equal(await ready.count(), times.length);
    const before = await state();
    await choose(0);
    const firstHint = await conversation.innerText();
    await choose(1);
    await choose(2);
    assert.notEqual(await conversation.innerText(), firstHint);
    await page.keyboard.press("Escape");
    assert.ok(await conversation.isHidden());
    assert.ok(await calendarCup.isHidden());
    assert.equal(await dialog.count(), 0);
    assert.deepEqual(await state(), before);
  }

  for (const index of preview ? [4, 1, 3, 0, 2] : times.keys()) {
    const time = times[index];
    const slot = slots.nth(index);
    if (!preview) {
      if (index) await page.clock.fastForward(interval - 1000);
      assert.equal(await slot.getAttribute("data-status"), "locked");
      await slot.click();
      assert.equal(await dialog.count(), 0);
      assert.ok(await conversation.isHidden());
      assert.ok((await page.locator("#speech").innerText()).includes(time));
      await page.clock.runFor(1000);
    }
    assert.equal(await slot.getAttribute("data-status"), "ready");
    if (index === 4) {
      const before = await state();
      await choose(index);
      await later.click();
      assert.ok(await conversation.isHidden());
      assert.equal(await dialog.count(), 0);
      assert.deepEqual(await state(), before);
    }
    for (const step of ["close", "Escape", "click", "Enter"]) {
      const before = await state();
      await choose(index);
      if (index === 0 && step === "click") {
        const previous = await candleLine.textContent();
        await clean.click();
        assert.ok(await candleLine.isVisible());
        assert.notEqual(await candleLine.textContent(), previous);
        assert.equal(await candleLine.innerText(), "У меня только для грязнульки подарок");
        assert.equal(await dialog.count(), 0);
        assert.deepEqual(await state(), before);
        assert.ok(await dirty.isVisible() && await dirty.isEnabled());
      }
      await (index === 0 ? dirty : toGift).click();
      assert.ok(await gift.isVisible() && await gift.isEnabled());
      assert.ok(await giftCup.isHidden());
      assert.ok(await certificate.isHidden());
      assert.ok(await openLetter.isHidden());
      assert.equal(await message.innerText(), "Нажми на подарок");
      assert.deepEqual(await state(), before);
      if (step === "close" || step === "Escape") {
        if (step === "close") await dialog.locator(".close").click();
        else await page.keyboard.press("Escape");
        assert.deepEqual(await state(), before);
      } else {
        if (step === "click") await gift.click();
        else await gift.press("Enter");
        assert.ok(await gift.isDisabled());
        assert.equal(await certificate.isVisible(), index === 4);
        assert.equal(await openLetter.isVisible(), index === 4);
        if (index === 4) {
          const text = await certificate.innerText();
          assert.match(text, /Подарочный\s+сертификат/iu);
          assert.match(text, /\bLIPS\b/);
          assert.ok(await letter.isHidden());
          await openLetter.click();
          assert.ok(await letter.isVisible());
          const body = (await letter.locator("#letter-body").innerText()).replace(/\s+/g, " ");
          assert.match(body, /Моей любимой девочке/);
          assert.match(body, /Я люблю тебя\. Бесконечно\./);
          assert.doesNotMatch(body, /Твой, навсегда/);
          if (step === "click") await letter.locator(".letter-close").click();
          else await page.keyboard.press("Escape");
          assert.ok(await letter.isHidden());
          assert.ok(await certificate.isVisible());
        }
        assert.equal(await giftCup.isVisible(), index === 1);
        if (index === 1) {
          const box = await gift.boundingBox();
          const mug = await giftCup.boundingBox();
          assert.ok(mug.x + mug.width / 2 > box.x + box.width / 2, "Чашка справа от центра коробки");
          openedCup = true;
        }
        assert.equal(await message.innerText(), index === times.length - 1 ? "С Новым годом!" : "Подарок открыт!");
        assert.equal(await slot.getAttribute("data-status"), "opened");
        if (!preview) assert.ok(JSON.parse(await saved()).includes(index));
        await dialog.locator(".action").click();
      }
      assert.equal(await dialog.count(), 0);
      assert.equal(await calendarCup.isVisible(), openedCup);
      if (preview && index === 1 && step === "click") {
        await choose(2);
        await page.keyboard.press("Escape");
        assert.ok(await conversation.isHidden() && await calendarCup.isVisible());
      }
      if (preview) assert.equal(await saved(), "[1,3]");
    }
    console.log(file, index + 1, time, "МСК ✓");
  }

  assert.equal(await page.locator('.slot[data-status="opened"]').count(), times.length);
  await page.reload();
  assert.equal(await calendarCup.isVisible(), !preview);
  if (preview) {
    assert.equal(await ready.count(), times.length);
    assert.equal(await saved(), "[1,3]");
  } else {
    assert.equal(await page.locator('.slot[data-status="opened"]').count(), times.length);
  }
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const chrome = "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser = await chromium.launch({ executablePath: existsSync(chrome) ? chrome : undefined });
  try {
    for (const file of ["index.html", "Новогодний адвент.html", scheduled]) await check(browser, file);
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
