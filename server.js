"use strict";
/* ============================================================
   TradeFree server — sayt + API (hisoblar, profillar, e'lonlar)
   Hech qanday tashqi paket kerak emas: faqat Node.js (>=18)
   Ishga tushirish:  node server.js     (PORT env bilan o'zgaradi)
   Ma'lumotlar: data.json faylida (avtomatik yaratiladi).
   Admin: ADMIN_EMAIL / ADMIN_PASS env (standart: admin@tradefree.uz / admin123)
============================================================ */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@tradefree.uz").toLowerCase();
const ADMIN_PASS = process.env.ADMIN_PASS || "admin123";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".md": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8"
};

/* ---------- DB ---------- */
let db = { users: {}, announcements: [], meta: {} };
function loadDB() {
  try { db = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch (e) {}
  if (!db.users || typeof db.users !== "object") db.users = {};
  if (!Array.isArray(db.announcements)) db.announcements = [];
  if (!Array.isArray(db.pushSubs)) db.pushSubs = [];
  if (!db.meta || typeof db.meta !== "object") db.meta = {};
  if (!db.meta.secret) db.meta.secret = crypto.randomBytes(32).toString("hex");
}
function saveDB() {
  const tmp = DATA_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}
function hashPass(pw, salt) { return crypto.scryptSync(String(pw), salt, 64).toString("hex"); }
function makeUser(name, email, password, profile, role) {
  const salt = crypto.randomBytes(16).toString("hex");
  return { name, email, salt, hash: hashPass(password, salt), role: role || "user", createdAt: Date.now(), profile: profile || null };
}
function seedAdmin() {
  if (!db.users[ADMIN_EMAIL]) {
    db.users[ADMIN_EMAIL] = makeUser("Administrator", ADMIN_EMAIL, ADMIN_PASS, null, "admin");
    console.log("[admin] yaratildi:", ADMIN_EMAIL);
    if (!process.env.ADMIN_PASS) console.warn("[admin]⚠️ ADMIN_PASS belgilanmagan — default parol ishlatilmoqda! Productionda env bilan o'zgartiring.");
  }
}
function publicUser(u) { return { name: u.name, email: u.email, role: u.role || "user", createdAt: u.createdAt, profile: u.profile || null }; }
function countDrawings(profile) {
  if (!profile || !profile.drawingsBySymbol) return 0;
  return Object.values(profile.drawingsBySymbol).reduce((a, arr) => a + (Array.isArray(arr) ? arr.length : 0), 0);
}
function signToken(email) {
  const payload = Buffer.from(JSON.stringify({ email, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 })).toString("base64url");
  const sig = crypto.createHmac("sha256", db.meta.secret).update(payload).digest("hex");
  return payload + "." + sig;
}
function verifyToken(token) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const exp = crypto.createHmac("sha256", db.meta.secret).update(payload).digest("hex");
    if (sig.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) return null;
    const data = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (!data.exp || data.exp < Date.now()) return null;
    return db.users[data.email] || null;
  } catch (e) { return null; }
}
function checkPass(u, pw) {
  if (u.salt && u.hash) {
    const h = hashPass(pw, u.salt);
    return h.length === u.hash.length && crypto.timingSafeEqual(Buffer.from(h), Buffer.from(u.hash));
  }
  if (u.passHash) { // lokal (brauzer) hisobdan ko'chirilgan eski yozuv — tekshirib, scryptga yangilaymiz
    const legacy = crypto.createHash("sha256").update(u.email + "::" + pw).digest("hex");
    if (legacy === u.passHash) {
      const salt = crypto.randomBytes(16).toString("hex");
      u.salt = salt; u.hash = hashPass(pw, salt);
      delete u.passHash;
      saveDB();
      return true;
    }
    return false;
  }
  return false;
}
function validProfile(p) {
  if (p === null || p === undefined) return true;
  if (typeof p !== "object" || Array.isArray(p)) return false;
  try { return JSON.stringify(p).length < 600000; } catch (e) { return false; }
}

/* ---------- HTTP helpers ---------- */
function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS"
  });
  res.end(body);
}
function sendErr(res, status, msg, code) { sendJson(res, status, { error: msg, code: code || null }); }
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", c => {
      size += c.length;
      if (size > 5 * 1024 * 1024) { reject(new Error("body too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(new Error("bad json")); }
    });
    req.on("error", reject);
  });
}
function authUser(req) {
  const h = req.headers.authorization || "";
  if (h.startsWith("Bearer ")) return verifyToken(h.slice(7).trim());
  return null;
}
const loginHits = new Map();
function loginLimited(ip) {
  const now = Date.now();
  const arr = (loginHits.get(ip) || []).filter(t => now - t < 60000);
  arr.push(now);
  loginHits.set(ip, arr);
  return arr.length > 15;
}

/* ---------- bozor proxy (brauzer Binance'ga kira olmasa ham ishlaydi) ---------- */
async function upstreamJson(urls) {
  let lastErr = null;
  for (const u of urls) {
    try {
      const ctl = new AbortController();
      const to = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(u, { signal: ctl.signal, headers: { "User-Agent": "TradeFree-Server/1.0" } });
      clearTimeout(to);
      if (!r.ok) throw new Error("upstream " + r.status);
      return await r.json();
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("upstream failed");
}
const marketCache = new Map();
async function cachedUpstream(key, urls, ttl) {
  const now = Date.now();
  const hit = marketCache.get(key);
  if (hit && now - hit.t < (ttl || 1000)) return hit.data;
  const data = await upstreamJson(urls);
  marketCache.set(key, { t: now, data });
  return data;
}

/* ---------- spot oltin (XAUUSD ga yaqin manbalar: Bybit/OKX, zaxira — PAXG) ---------- */
const TF_BYBIT = { "1m": "1", "5m": "5", "15m": "15", "1H": "60", "4H": "240", "1D": "D", "1W": "W", "1M": "M" };
const TF_OKX = { "1m": "1m", "5m": "5m", "15m": "15m", "1H": "1H", "4H": "4H", "1D": "1D", "1W": "1W", "1M": "1M" };
const TF_BIN = { "1m": "1m", "5m": "5m", "15m": "15m", "1H": "1h", "4H": "4h", "1D": "1d", "1W": "1w", "1M": "1M" };
/* Sticky manba: muvaffaqiyatli manba 10 daqiqagacha birinchida qoladi —
   so'rovlar orasida OKX<->PAXG almashib, grafikda soxta "gap" hosil bo'lmaydi. */
let goldSticky = { src: null, t: 0 };
function goldOrder() {
  const base = ["okx", "bybit", "paxg"];
  if (goldSticky.src && Date.now() - goldSticky.t < 600000) {
    return [goldSticky.src, ...base.filter(x => x !== goldSticky.src)];
  }
  return base;
}
async function goldKlines(tf, limit) {
  const need = Math.max(1, Math.min(20, limit));
  const attempts = {
    okx: async () => {
      const url = "https://www.okx.com/api/v5/market/candles?instId=XAU-USDT-SWAP&bar=" + TF_OKX[tf] + "&limit=" + Math.min(limit, 300);
      const d = await upstreamJson([url]);
      if (d.code === "0" && Array.isArray(d.data)) {
        const candles = d.data.map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).filter(c => isFinite(c.c)).sort((a, b) => a.t - b.t);
        if (candles.length >= need) return { source: "OKX XAU perp", candles };
      }
      throw new Error("okx empty");
    },
    bybit: async () => {
      const url = "https://api.bybit.com/v5/market/kline?category=linear&symbol=XAUUSD&interval=" + TF_BYBIT[tf] + "&limit=" + Math.min(limit, 1000);
      const d = await upstreamJson([url]);
      const list = d && d.result && d.result.list;
      if (d.retCode === 0 && Array.isArray(list)) {
        const candles = list.map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).filter(c => isFinite(c.c)).sort((a, b) => a.t - b.t);
        if (candles.length >= need) return { source: "Bybit XAUUSD", candles };
      }
      throw new Error("bybit empty");
    },
    paxg: async () => {
      const q = "?symbol=PAXGUSDT&interval=" + TF_BIN[tf] + "&limit=" + limit;
      const raw = await cachedUpstream("k:PAXGUSDT:" + TF_BIN[tf] + ":" + limit, [
        "https://api.binance.com/api/v3/klines" + q,
        "https://data-api.binance.vision/api/v3/klines" + q
      ], 1000);
      const candles = raw.map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).filter(c => isFinite(c.c));
      if (candles.length >= 1) return { source: "Binance (PAXG)", candles };
      throw new Error("paxg empty");
    }
  };
  let lastErr = null;
  for (const name of goldOrder()) {
    try {
      const r = await attempts[name]();
      goldSticky = { src: name, t: Date.now() };
      return r;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("all gold sources failed");
}
async function goldTicker() {
  const attempts = {
    okx: async () => {
      const d = await upstreamJson(["https://www.okx.com/api/v5/market/ticker?instId=XAU-USDT-SWAP"]);
      const it = d && d.code === "0" && d.data && d.data[0];
      if (it && +it.last > 0) {
        const open24 = +it.open24h || 0;
        return { price: +it.last, bid: +it.bidPx || null, ask: +it.askPx || null, changePct: open24 > 0 ? ((+it.last / open24) - 1) * 100 : null, source: "OKX XAU perp" };
      }
      throw new Error("okx ticker empty");
    },
    bybit: async () => {
      const d = await upstreamJson(["https://api.bybit.com/v5/market/tickers?category=linear&symbol=XAUUSD"]);
      const it = d && d.result && d.result.list && d.result.list[0];
      if (d.retCode === 0 && it && +it.lastPrice > 0) {
        return { price: +it.lastPrice, bid: +it.bid1 || null, ask: +it.ask1 || null, changePct: it.price24hPcnt != null ? +it.price24hPcnt * 100 : null, source: "Bybit XAUUSD" };
      }
      throw new Error("bybit ticker empty");
    },
    paxg: async () => {
      const q = "?symbol=PAXGUSDT";
      const d = await cachedUpstream("t:PAXGUSDT", [
        "https://api.binance.com/api/v3/ticker/24hr" + q,
        "https://data-api.binance.vision/api/v3/ticker/24hr" + q
      ], 1000);
      if (d && +d.lastPrice > 0) {
        return { price: +d.lastPrice, bid: +d.bidPrice || null, ask: +d.askPrice || null, changePct: +d.priceChangePercent || null, source: "Binance (PAXG)" };
      }
      throw new Error("paxg ticker empty");
    }
  };
  let lastErr = null;
  for (const name of goldOrder()) {
    try {
      const r = await attempts[name]();
      goldSticky = { src: name, t: Date.now() };
      return r;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("all gold tickers failed");
}

/* ---------- API ---------- */
async function handleApi(req, res, url) {
  const m = req.method;
  const p = url.pathname;

  if (m === "OPTIONS") { sendJson(res, 204, {}); return; }

  if (m === "GET" && p === "/api/health") return sendJson(res, 200, { ok: true, mode: "server" });

  if (m === "GET" && p === "/api/market/klines") {
    const symbol = (url.searchParams.get("symbol") || "").toUpperCase();
    const interval = url.searchParams.get("interval") || "1h";
    const limit = Math.max(1, Math.min(1000, parseInt(url.searchParams.get("limit") || "500", 10) || 500));
    if (!/^[A-Z0-9]{5,20}$/.test(symbol) || !["1m", "5m", "15m", "1h", "4h", "1d", "1w", "1M"].includes(interval))
      return sendErr(res, 400, "Bad symbol/interval");
    const q = "?symbol=" + symbol + "&interval=" + interval + "&limit=" + limit;
    try {
      const data = await cachedUpstream("k:" + symbol + ":" + interval + ":" + limit, [
        "https://api.binance.com/api/v3/klines" + q,
        "https://data-api.binance.vision/api/v3/klines" + q,
        "https://api1.binance.com/api/v3/klines" + q
      ], 1000);
      return sendJson(res, 200, data);
    } catch (e) { return sendErr(res, 502, "Bozor manbasiga ulanib bo'lmadi", "UPSTREAM"); }
  }

  if (m === "GET" && p === "/api/market/ticker24") {
    let syms = [];
    try { syms = JSON.parse(url.searchParams.get("symbols") || "[]"); } catch (e) {}
    if (!Array.isArray(syms) || !syms.length || syms.length > 40 || !syms.every(s => /^[A-Z0-9]{5,20}$/.test(String(s).toUpperCase())))
      return sendErr(res, 400, "Bad symbols");
    syms = syms.map(s => String(s).toUpperCase());
    const q = "?symbols=" + encodeURIComponent(JSON.stringify(syms));
    try {
      const data = await cachedUpstream("t:" + syms.join(","), [
        "https://api.binance.com/api/v3/ticker/24hr" + q,
        "https://data-api.binance.vision/api/v3/ticker/24hr" + q,
        "https://api1.binance.com/api/v3/ticker/24hr" + q
      ], 1000);
      return sendJson(res, 200, data);
    } catch (e) { return sendErr(res, 502, "Bozor manbasiga ulanib bo'lmadi", "UPSTREAM"); }
  }

  if (m === "GET" && p === "/api/market/gold-klines") {
    const tf = url.searchParams.get("tf") || "1H";
    const limit = Math.max(1, Math.min(1000, parseInt(url.searchParams.get("limit") || "500", 10) || 500));
    if (!TF_BIN[tf]) return sendErr(res, 400, "Bad tf");
    try {
      const r = await goldKlines(tf, limit);
      return sendJson(res, 200, r);
    } catch (e) { return sendErr(res, 502, "Oltin manbasiga ulanib bo'lmadi", "UPSTREAM"); }
  }

  if (m === "GET" && p === "/api/market/gold-ticker") {
    try {
      const r = await goldTicker();
      return sendJson(res, 200, r);
    } catch (e) { return sendErr(res, 502, "Oltin manbasiga ulanib bo'lmadi", "UPSTREAM"); }
  }

  if (m === "GET" && p === "/api/push/vapid-public-key") {
    if (!webpush || !db.meta.vapid) return sendErr(res, 503, "Push mavjud emas", "NO_PUSH");
    return sendJson(res, 200, { publicKey: db.meta.vapid.publicKey });
  }

  if (m === "POST" && p === "/api/push/subscribe") {
    const b = await readBody(req).catch(() => null);
    const sub = b && b.subscription;
    if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth || !String(sub.endpoint).startsWith("https://"))
      return sendErr(res, 400, "Obuna formati noto'g'ri");
    const u = authUser(req);
    const rec = {
      endpoint: String(sub.endpoint),
      keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) },
      email: u ? u.email : null,
      ua: String(req.headers["user-agent"] || "").slice(0, 160),
      updatedAt: Date.now()
    };
    const idx = db.pushSubs.findIndex(s => s.endpoint === rec.endpoint);
    if (idx >= 0) db.pushSubs[idx] = rec;
    else db.pushSubs.push(rec);
    saveDB();
    return sendJson(res, 200, { ok: true });
  }

  if (m === "POST" && p === "/api/push/unsubscribe") {
    const b = await readBody(req).catch(() => null);
    if (b && b.endpoint) {
      db.pushSubs = db.pushSubs.filter(s => s.endpoint !== String(b.endpoint));
      saveDB();
    }
    return sendJson(res, 200, { ok: true });
  }

  if (m === "POST" && p === "/api/register") {
    const b = await readBody(req).catch(() => null);
    if (!b) return sendErr(res, 400, "Noto'g'ri ma'lumot");
    const name = String(b.name || "").trim();
    const email = String(b.email || "").trim().toLowerCase();
    const pass = String(b.password || "");
    if (name.length < 2) return sendErr(res, 400, "Ism kamida 2 harf bo'lsin");
    if (!EMAIL_RE.test(email)) return sendErr(res, 400, "Emailni to'g'ri kiriting");
    if (pass.length < 6) return sendErr(res, 400, "Parol kamida 6 belgi bo'lsin");
    if (!validProfile(b.profile)) return sendErr(res, 400, "Profil formati noto'g'ri");
    if (db.users[email]) return sendErr(res, 409, "Bu email bilan hisob allaqachon bor", "EXISTS");
    const role = email === ADMIN_EMAIL ? "admin" : "user";
    db.users[email] = makeUser(name, email, pass, b.profile || null, role);
    saveDB();
    return sendJson(res, 201, { token: signToken(email), user: publicUser(db.users[email]) });
  }

  if (m === "POST" && p === "/api/login") {
    const ip = req.socket.remoteAddress || "unknown";
    if (loginLimited(ip)) return sendErr(res, 429, "Juda ko'p urinish. Bir daqiqa kuting.", "RATE");
    const b = await readBody(req).catch(() => null);
    if (!b) return sendErr(res, 400, "Noto'g'ri ma'lumot");
    const email = String(b.email || "").trim().toLowerCase();
    const pass = String(b.password || "");
    const u = db.users[email];
    if (!u) return sendErr(res, 401, "Foydalanuvchi topilmadi", "NO_USER");
    if (!checkPass(u, pass)) return sendErr(res, 401, "Parol noto'g'ri", "BAD_PASS");
    return sendJson(res, 200, { token: signToken(email), user: publicUser(u) });
  }

  if (m === "GET" && p === "/api/profile") {
    const u = authUser(req);
    if (!u) return sendErr(res, 401, "Token yaroqsiz yoki muddati tugagan", "UNAUTHORIZED");
    return sendJson(res, 200, { user: publicUser(u) });
  }

  if (m === "PUT" && p === "/api/profile") {
    const u = authUser(req);
    if (!u) return sendErr(res, 401, "Token yaroqsiz", "UNAUTHORIZED");
    const b = await readBody(req).catch(() => null);
    if (!b || !validProfile(b.profile)) return sendErr(res, 400, "Profil formati noto'g'ri yoki juda katta");
    u.profile = b.profile;
    saveDB();
    return sendJson(res, 200, { ok: true });
  }

  if (m === "GET" && p === "/api/announcements") {
    const u = authUser(req);
    const visible = db.announcements.filter(a => !a.target || (u && a.target === u.email));
    return sendJson(res, 200, { announcements: visible });
  }

  if (m === "POST" && p === "/api/announcements") {
    const u = authUser(req);
    if (!u || u.role !== "admin") return sendErr(res, 403, "Faqat administrator yubora oladi", "FORBIDDEN");
    const b = await readBody(req).catch(() => null);
    if (!b) return sendErr(res, 400, "Noto'g'ri ma'lumot");
    const title = String(b.title || "").trim();
    const body = String(b.body || "").trim();
    if (!title || !body) return sendErr(res, 400, "Sarlavha va matn majburiy");
    const type = ["info", "warning", "promo"].includes(b.type) ? b.type : "info";
    let target = null;
    if (b.target) {
      target = String(b.target).trim().toLowerCase();
      if (!db.users[target]) return sendErr(res, 400, "Bunday foydalanuvchi topilmadi", "NO_USER");
    }
    const ann = { id: "a" + Date.now() + Math.floor(Math.random() * 999), title, body, type, target, createdAt: Date.now(), author: u.name };
    db.announcements.unshift(ann);
    saveDB();
    let pushed = 0, failed = 0;
    if (webpush) {
      const payload = JSON.stringify({ title: ann.title, body: ann.body, type: ann.type, id: ann.id });
      const dead = [];
      for (const s of (db.pushSubs || [])) {
        if (ann.target && s.email !== ann.target) continue;
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload);
          pushed++;
        } catch (e) {
          failed++;
          if (e.statusCode === 404 || e.statusCode === 410) dead.push(s.endpoint);
        }
      }
      if (dead.length) {
        db.pushSubs = db.pushSubs.filter(s => !dead.includes(s.endpoint));
        saveDB();
      }
    }
    return sendJson(res, 201, { announcement: ann, pushed, failed });
  }

  const annDel = p.match(/^\/api\/announcements\/(.+)$/);
  if (m === "DELETE" && annDel) {
    const u = authUser(req);
    if (!u || u.role !== "admin") return sendErr(res, 403, "Faqat administrator", "FORBIDDEN");
    const id = decodeURIComponent(annDel[1]);
    db.announcements = db.announcements.filter(a => a.id !== id);
    saveDB();
    return sendJson(res, 200, { ok: true });
  }

  if (m === "GET" && p === "/api/admin/users") {
    const u = authUser(req);
    if (!u || u.role !== "admin") return sendErr(res, 403, "Faqat administrator", "FORBIDDEN");
    const rows = Object.values(db.users).map(x => ({
      name: x.name, email: x.email, role: x.role || "user", createdAt: x.createdAt,
      drawingsCount: countDrawings(x.profile),
      profile: { symbol: x.profile && x.profile.symbol || null, tf: x.profile && x.profile.tf || null }
    }));
    return sendJson(res, 200, { users: rows, pushSubs: (db.pushSubs || []).length });
  }

  const userMatch = p.match(/^\/api\/admin\/users\/(.+?)(?:\/reset-password)?$/);
  if (userMatch && p.startsWith("/api/admin/users/")) {
    const u = authUser(req);
    if (!u || u.role !== "admin") return sendErr(res, 403, "Faqat administrator", "FORBIDDEN");
    const email = decodeURIComponent(userMatch[1]).toLowerCase();
    const target = db.users[email];
    if (!target) return sendErr(res, 404, "Foydalanuvchi topilmadi", "NO_USER");
    if (m === "DELETE" && !p.includes("reset-password")) {
      if (email === u.email) return sendErr(res, 400, "O'zingizni o'chira olmaysiz", "SELF");
      delete db.users[email];
      saveDB();
      return sendJson(res, 200, { ok: true });
    }
    if (m === "POST" && p.includes("reset-password")) {
      const b = await readBody(req).catch(() => null);
      const np = String((b && b.newPassword) || "");
      if (np.length < 6) return sendErr(res, 400, "Parol kamida 6 belgi bo'lsin");
      const salt = crypto.randomBytes(16).toString("hex");
      target.salt = salt;
      target.hash = hashPass(np, salt);
      delete target.passHash;
      saveDB();
      return sendJson(res, 200, { ok: true });
    }
  }

  if (m === "GET" && p === "/api/admin/backup") {
    const u = authUser(req);
    if (!u || u.role !== "admin") return sendErr(res, 403, "Faqat administrator", "FORBIDDEN");
    return sendJson(res, 200, { app: "TradeFree", v: 1, exportedAt: new Date().toISOString(), users: db.users, announcements: db.announcements });
  }

  if (m === "POST" && p === "/api/admin/import") {
    const u = authUser(req);
    if (!u || u.role !== "admin") return sendErr(res, 403, "Faqat administrator", "FORBIDDEN");
    const b = await readBody(req).catch(() => null);
    if (!b || typeof b.users !== "object" || !b.users || Array.isArray(b.users)) return sendErr(res, 400, "Import formati noto'g'ri");
    const clean = {};
    Object.entries(b.users).forEach(([em, rec]) => {
      if (rec && typeof rec === "object" && (rec.salt || rec.passHash || rec.hash)) {
        const email = String(rec.email || em).toLowerCase();
        clean[email] = Object.assign({}, rec, { email });
      }
    });
    if (!Object.keys(clean).length) return sendErr(res, 400, "Import faylida foydalanuvchilar topilmadi");
    db.users = clean;
    db.announcements = Array.isArray(b.announcements) ? b.announcements : [];
    saveDB();
    return sendJson(res, 200, { ok: true, users: Object.keys(clean).length });
  }

  return sendErr(res, 404, "API topilmadi", "NOT_FOUND");
}

/* ---------- server ---------- */
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) { await handleApi(req, res, url); return; }

    // statik fayllar
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const filePath = path.normalize(path.join(__dirname, rel));
    if (!filePath.startsWith(__dirname)) { res.writeHead(403); res.end("Forbidden"); return; }
    const base = path.basename(filePath);
    if (base === "data.json" || base.endsWith(".tmp") || base === "server.js" || base === "package.json" || base.startsWith(".")) {
      res.writeHead(404); res.end("Not found"); return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Not found"); return; }
      res.writeHead(200, { "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream" });
      res.end(data);
    });
  } catch (e) {
    console.error(e);
    try { sendErr(res, 500, "Server xatosi"); } catch (_) {}
  }
});

loadDB();
seedAdmin();
saveDB();

/* ---------- Web Push (VAPID) ---------- */
let webpush = null;
try { webpush = require("web-push"); } catch (e) { console.warn("[push] web-push paketi topilmadi — npm install qiling (push o'chiq)"); }
if (webpush) {
  try {
    if (!db.meta.vapid) {
      const keys = webpush.generateVAPIDKeys();
      db.meta.vapid = { publicKey: keys.publicKey, privateKey: keys.privateKey };
      saveDB();
      console.log("[push] VAPID kalitlar yaratildi (data.json da saqlandi)");
    }
    const subject = process.env.VAPID_SUBJECT || ("mailto:" + ADMIN_EMAIL);
    webpush.setVapidDetails(subject, db.meta.vapid.publicKey, db.meta.vapid.privateKey);
    console.log("[push] Web Push yoqilgan");
  } catch (e) {
    console.error("[push] VAPID xato:", e.message);
    webpush = null;
  }
}
server.listen(PORT, HOST, () => {
  console.log("TradeFree server: http://localhost:" + PORT + "  (API: /api/health)");
});
