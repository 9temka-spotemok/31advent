"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdtempSync, readFileSync, unlinkSync, rmdirSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createProgress, clientIp } = require("../progress.cjs");

const ip = "192.0.2.23";
const proxy = "127.0.0.1";
const req = (remoteAddress, forwarded) => ({
  socket: { remoteAddress }, headers: { "x-forwarded-for": forwarded }
});

test("без доверенного прокси поддельный заголовок игнорируется", () => {
  assert.equal(clientIp(req(ip, "192.0.2.11")), ip);
  assert.equal(clientIp(req(ip, "192.0.2.11"), proxy), ip);
  assert.throws(() => clientIp(req(undefined, ip)));
  assert.throws(() => clientIp(req("127.0.0.1:80", ip)));
});

test("IPv6 и IPv4-mapped IPv6 нормализуются", () => {
  assert.equal(clientIp(req("2001:0DB8:0:0:0:0:0:1")), "2001:db8::1");
  assert.equal(clientIp(req("::ffff:c000:217")), ip);
  assert.equal(clientIp(req("::ffff:" + ip)), ip);
  assert.equal(clientIp(req("::ffff:0:42:1")), "::ffff:0:42:1");
});

test("от одного доверенного прокси берётся крайний правый IP", () => {
  assert.equal(clientIp(req("::ffff:" + proxy, "192.0.2.11, " + ip), proxy), ip);
  assert.equal(clientIp(req("::1", ip + ", 2001:0DB8::10 "), "0:0:0:0:0:0:0:1"), "2001:db8::10");
  for (const bad of [undefined, "", " ", ip + ",", "bad", [ip], ip + ":80"]) {
    assert.throws(() => clientIp(req(proxy, bad), proxy));
  }
});

test("повторные открытия не дублируются, годы и IP изолированы", t => {
  const progress = createProgress(":memory:");
  t.after(() => progress.close());
  for (const i of [4, 2, 0, 0, 4]) progress.mark(ip, 2026, i);
  progress.mark(ip, 2025, 1);
  progress.mark("2001:db8::1", 2026, 3);
  assert.deepEqual(progress.list("::ffff:" + ip, 2026), [0, 2, 4]);
  assert.deepEqual(progress.list(ip, 2025), [1]);
  assert.deepEqual(progress.list("2001:0DB8::1", 2026), [3]);
  assert.deepEqual(progress.list("192.0.2.1", 2026), []);
  assert.throws(() => progress.mark(ip, 2026, 5));
});

test("повторное подключение сохраняет прогресс, адрес в файле отсутствует", t => {
  const dir = mkdtempSync(join(tmpdir(), "advent-"));
  const file = join(dir, "test.sqlite");
  t.after(() => {
    unlinkSync(file);
    rmdirSync(dir);
  });
  const first = createProgress(file);
  try {
    first.mark(ip, 2026, 4);
  } finally {
    first.close();
  }
  assert.equal(readFileSync(file).includes(ip), false);
  const second = createProgress(file);
  try {
    assert.deepEqual(second.list(ip, 2026), [4]);
  } finally {
    second.close();
  }
});
