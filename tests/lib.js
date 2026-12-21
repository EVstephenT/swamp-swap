// Shared helpers for the Swamp Swap tests: load index.html in jsdom with a fake OpenSea, and check results.
const { JSDOM } = require("jsdom");
const fs = require("fs");
const path = require("path");

const PAGE = process.env.PAGE || path.join(__dirname, "..", "index.html");
const html = fs.readFileSync(PAGE, "utf8");

// Made-up wallet addresses (valid base58 shape, not real wallets).
const A = "AxTestWa" + "2".repeat(34);
const B = "BxTestWa" + "3".repeat(34);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const FIN = { B: "Base", F: "Foil", S: "Serialized" };

// One NFT the way OpenSea's account endpoint returns it.
function nft(num, finish, serial, img) {
  return {
    identifier: `x${num}${finish}${serial || ""}${Math.random().toString(36).slice(2, 8)}`,
    name: "Card", image_url: img || `https://img.test/${num}-${finish}.png`,
    traits: [{ trait_type: "Finish", value: finish }, { trait_type: "Card Number", value: String(num) }]
      .concat(serial ? [{ trait_type: "Serial", value: serial }] : [])
  };
}
// Holdings line "65=B4F2;66=B1" -> Map(65 => {Base:4, Foil:2}, ...)
function parseHoldings(line) {
  const m = new Map();
  for (const part of line.trim().split(";")) {
    const [n, s] = part.split("="); const f = {};
    for (const [, c, k] of s.matchAll(/([BFS])(\d+)/g)) f[FIN[c]] = +k;
    m.set(+n, f);
  }
  return m;
}
function nftsFrom(holdings) {
  const out = [];
  for (const [n, f] of holdings) for (const [fin, k] of Object.entries(f)) for (let i = 0; i < k; i++) out.push(nft(n, fin));
  return out;
}
function loadFixture() { return fs.readFileSync(path.join(__dirname, "fixtures", "holdings.txt"), "utf8").trim().split("\n").map(parseHoldings); }

// Fake fetch. wallets: {addr: [nft...]}. prices: {"num|Finish": SOL or null} used for both prices.json and live lookups.
// snapshot: false makes prices.json return 404. items: {"num|Finish": OpenSea item ID} for those listings (optional;
// older snapshots have none).
function fakeFetch({ wallets, prices = {}, items, snapshot = true, finishes = ["Base", "Foil", "Serialized"], calls = {} }) {
  const json = b => ({ ok: true, status: 200, json: async () => b });
  return async url => {
    if (url === "prices.json") {
      calls.snapshot = (calls.snapshot || 0) + 1;
      return snapshot ? json({ updated: new Date(Date.now() - 6e5).toISOString(), finishes, prices, ...(items ? { items } : {}) }) : { ok: false, status: 404, json: async () => ({}) };
    }
    const u = new URL(url);
    if (u.pathname.includes("/account/")) {
      calls.account = (calls.account || 0) + 1;
      const addr = Object.keys(wallets).find(a => u.pathname.includes(a));
      return json({ nfts: addr ? wallets[addr] : [], next: null });
    }
    if (u.pathname.includes("/best")) {
      calls.best = (calls.best || 0) + 1;
      const t = JSON.parse(u.searchParams.get("traits"));
      (calls.bestTraits = calls.bestTraits || []).push(t);
      const key = t[0].value + "|" + t[1].value, v = prices[key], id = items && items[key];
      return json({ listings: v == null ? [] : [{ ...(id ? { asset: { identifier: id, contract: id } } : {}), price: { current: { decimals: 9, value: String(Math.round(v * 1e9)) } } }] });
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

// Open the page. Returns helpers; wait for loading with `await sleep(...)` or `await p.ready()`.
// store: the physical-card store address the page uses ("" = this browser only, the default here).
// qr: load the real qrcode.js into the page first (in the browser it's loaded on demand from the site).
// touch: act like a phone (touch screen, share sheet); shared links are collected in window.__shared.
function open(url, { fetch, storage, store = "", qr = false, touch = false } = {}) {
  const errs = [];
  let clip = "";
  const dom = new JSDOM(html, {
    runScripts: "dangerously", url,
    beforeParse(w) {
      w.fetch = fetch; w.CSS = { escape: s => s }; w.SWAMP_STORE = store;
      if (touch) { w.matchMedia = q => ({ matches: /pointer: coarse/.test(q), media: q, addEventListener() {}, removeEventListener() {} }); w.__shared = []; w.navigator.share = async d => { w.__shared.push(d); }; }
      if (qr) w.eval(require("fs").readFileSync(require("path").join(__dirname, "..", "qrcode.js"), "utf8") + ";window.qrcode = qrcode;");
      w.navigator.clipboard = { writeText: async t => { clip = t; } };
      for (const [k, v] of Object.entries(storage || {})) w.localStorage.setItem(k, v);
    }
  });
  const w = dom.window, d = w.document;
  w.addEventListener("error", e => errs.push(e.message));
  return {
    w, d, errs, clip: () => clip,
    tick(sel, on = true) { const b = d.querySelector(`input[data-sel="${sel}"]`); if (!b) throw new Error("no checkbox " + sel); b.checked = on; b.dispatchEvent(new w.Event("change", { bubbles: true })); },
    storage: () => Object.fromEntries(Object.keys(w.localStorage).map(k => [k, w.localStorage.getItem(k)])),
    async ready(ms = 900) { await sleep(ms); return this; }
  };
}

// Tiny assertion helper: prints ok/FAIL and sets the exit code.
let fails = 0;
function check(cond, msg, detail) {
  if (cond) console.log("  ok   " + msg);
  else { fails++; process.exitCode = 1; console.log("  FAIL " + msg + (detail !== undefined ? "\n       " + JSON.stringify(detail).slice(0, 600) : "")); }
}
function done(name) { console.log(fails ? `${name}: ${fails} FAILED` : `${name}: all passed`); }

// The real physical-card store (store/src/index.js) running in memory, at address `url`. Wrap a fake fetch with it.
// down: true makes it unreachable (fetch throws), like being offline.
async function fakeStore(url = "https://store.test") {
  const { handle } = await import("../store/src/index.js");
  const m = new Map(), calls = [];
  const env = { PHYS: { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } } };
  const st = { url, kv: m, calls, down: false,
    wrap(base) {
      const f = async (u, opts = {}) => {
        if (typeof u === "string" && u.startsWith(url)) {
          calls.push({ url: u, method: opts.method || "GET", code: opts.headers && opts.headers["X-Edit-Code"], body: opts.body });
          if (st.down) throw new TypeError("Failed to fetch");
          return handle(new Request(u, { method: opts.method || "GET", headers: opts.headers, body: opts.body }), env);
        }
        return base(u, opts);
      };
      f.calls = base.calls; return f;
    },
    marks(addr) { const v = m.get("p:" + addr); return v ? JSON.parse(v).marks : null; }
  };
  return st;
}

module.exports = { A, B, html, sleep, nft, parseHoldings, nftsFrom, loadFixture, fakeFetch, fakeStore, open, check, done };
