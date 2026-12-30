"use strict";

const { createHmac, randomBytes } = require("node:crypto");
const { isIP, SocketAddress } = require("node:net");
const { DatabaseSync } = require("node:sqlite");

function canonicalIp(address) {
  if (typeof address !== "string" || !isIP(address) || address.includes("%")) {
    throw new TypeError("Invalid IP address");
  }
  if (!address.includes(":")) return address;
  const ip = new SocketAddress({ address, family: "ipv6" }).address;
  return ip.replace(/^::ffff:(?=\d+\.)/, "");
}

function clientIp(request, trustedProxyIp) {
  const peer = canonicalIp(request.socket?.remoteAddress);
  if (!trustedProxyIp || canonicalIp(trustedProxyIp) !== peer) return peer;

  // Только последний адрес добавлен непосредственно доверенным прокси.
  const forwarded = request.headers?.["x-forwarded-for"];
  if (typeof forwarded !== "string") throw new TypeError("Missing X-Forwarded-For");
  return canonicalIp(forwarded.slice(forwarded.lastIndexOf(",") + 1).trim());
}

function createProgress(filename) {
  const db = new DatabaseSync(filename, { timeout: 5000 });
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS secret (
        id INTEGER PRIMARY KEY CHECK(id = 1), key BLOB NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS opened (
        visitor BLOB NOT NULL, year INTEGER NOT NULL,
        gift INTEGER NOT NULL CHECK(gift BETWEEN 0 AND 4),
        PRIMARY KEY(visitor, year, gift)
      ) STRICT, WITHOUT ROWID;
    `);
    db.prepare("INSERT INTO secret VALUES (1, ?) ON CONFLICT DO NOTHING").run(randomBytes(32));
    const { key } = db.prepare("SELECT key FROM secret WHERE id = 1").get();
    const visitor = ip => createHmac("sha256", key).update(canonicalIp(ip)).digest();
    const read = db.prepare("SELECT gift FROM opened WHERE visitor = ? AND year = ? ORDER BY gift");
    const write = db.prepare("INSERT INTO opened VALUES (?, ?, ?) ON CONFLICT DO NOTHING");
    return {
      list(ip, year) {
        return read.all(visitor(ip), year).map(row => row.gift);
      },
      mark(ip, year, index) {
        write.run(visitor(ip), year, index);
      },
      close() {
        db.close();
      }
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

module.exports = { createProgress, clientIp };
