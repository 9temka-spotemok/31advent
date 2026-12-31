"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { createAdventServer } = require("../server.cjs");
const hints = require("../gifts.js");

const start = Date.parse("2026-12-31T00:00:00+03:00");
const interval = 6 * 60 * 60 * 1000;
const alice = "192.0.2.1";
const bob = "192.0.2.2";
const letterTitle = /Моей любимой девочке/;
const letterText = /Я бесконечно тебя люблю\./;

async function setup(t) {
  let ms = start - 1;
  const server = createAdventServer({
    database: ":memory:", now: () => ms, trustedProxyIp: "127.0.0.1"
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = "http://127.0.0.1:" + server.address().port;

  async function request(path, ip = alice, body, status = 200) {
    const response = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: { "X-Forwarded-For": ip, "Content-Type": "application/json" },
      body: body && JSON.stringify(body)
    });
    const text = await response.text();
    assert.equal(response.status, status, path);
    if (status !== 200 || !path.startsWith("/api/")) return text;
    const state = JSON.parse(text);
    assert.equal(state.now, ms);
    assert.deepEqual(state.hints, hints.slice(0, state.available));
    if (state.opened.includes(4)) {
      assert.match(state.certificate, /\bLIPS\b/);
      assert.match(state.letter, letterTitle);
      assert.match(state.letter, letterText);
      assert.doesNotMatch(state.letter, /Твой, навсегда/);
    } else {
      assert.equal(state.certificate, undefined);
      assert.equal(state.letter, undefined);
      assert.doesNotMatch(text, /\bLIPS\b/);
      assert.doesNotMatch(text, letterTitle);
      assert.doesNotMatch(text, letterText);
    }
    return state;
  }
  return {
    request, at: time => { ms = time; },
    state: ip => request("/api/state", ip),
    open: (index, ip, status) => request("/api/open", ip, { index }, status)
  };
}

test("пять открытий по серверному времени, включая полночь 1 января", async t => {
  const { at, state, open } = await setup(t);
  for (let i = 0; i < 5; i++) {
    at(start + i * interval - 1);
    assert.equal((await state()).available, i);
    await open(i, alice, 423);
    at(start + i * interval);
    const ready = await state();
    assert.equal(ready.available, i + 1);
    assert.ok(!ready.opened.includes(i));
    const opened = await open(i);
    assert.deepEqual(opened.opened, [...ready.opened, i]);
    assert.deepEqual(await open(i), opened);
    assert.deepEqual(await state(), opened);
    assert.deepEqual((await state(bob)).opened, []);
  }
  assert.deepEqual((await open(2, bob)).opened, [2]);
  assert.deepEqual((await state(alice)).opened, [0, 1, 2, 3, 4]);
});

test("некорректный индекс не меняет прогресс", async t => {
  const { at, state, open } = await setup(t);
  at(start + 4 * interval);
  for (const index of [-1, 5, 0.5, "4", null, undefined]) await open(index, alice, 400);
  assert.deepEqual((await state()).opened, []);
});

test("автономные подарки и база недоступны по HTTP", async t => {
  const { request } = await setup(t);
  for (const path of ["/gifts.js", "/Новогодний адвент.html", "/.data/progress.sqlite"]) {
    await request(path, alice, undefined, 404);
  }
});

test("публичная страница и скрипты не раскрывают подарки и письмо", async t => {
  const { request } = await setup(t);
  for (const path of ["/", "/index.html", "/advent.js", "/calendar.js"]) {
    const text = await request(path);
    assert.doesNotMatch(text, /\bLIPS\b/);
    assert.doesNotMatch(text, letterTitle);
    assert.doesNotMatch(text, letterText);
    for (const line of hints.flatMap(Object.values)) {
      if (typeof line === "string") assert.ok(!text.includes(line), path + " содержит реплику");
    }
  }
});
