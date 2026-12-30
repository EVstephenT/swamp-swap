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
// older snapshots have none). physical: the physical.json to serve (MudwaterCards prices), or null for 404.
function fakeFetch({ wallets, prices = {}, items, snapshot = true, finishes = ["Base", "Foil", "Serialized"], calls = {}, physical = null }) {
  const json = b => ({ ok: true, status: 200, json: async () => b });
  return async url => {
    if (url === "physical.json") { calls.physical = (calls.physical || 0) + 1; return physical ? json(physical) : { ok: false, status: 404, json: async () => ({}) }; }
    if (url === "prices.json") {
      calls.snapshot = (calls.snapshot || 0) + 1;
      return snapshot ? json({ updated: new Date(Date.now() - 6e5).toISOString(), finishes, prices, ...(items ? { items } : {}) }) : { ok: false, status: 404, json: async () => ({}) };
    }
    const u = new URL(url);
    if (u.pathname.includes("/account/") && /^bad-friends-/.test(u.searchParams.get("collection") || "")) return json({ nfts: [], next: null });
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
      return json({ listings: v == null ? [] : [{ ...(id ? { asset: { identifier: id, contract: id } } : {}), price: { current: { currency: "SOL", decimals: 9, value: String(Math.round(v * 1e9)) } } }] });
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };
}

// Open the page. Returns helpers; wait for loading with `await sleep(...)` or `await p.ready()`.
// store: the physical-card store address the page uses ("" = this browser only, the default here).
// qr: load the real qrcode.js into the page first (in the browser it's loaded on demand from the site).
// touch: act like a phone (touch screen, share sheet); shared links are collected in window.__shared.
// passkey: a fakePasskey() to act as the browser's passkey support.
function open(url, { fetch, storage, store = "", qr = false, touch = false, passkey = null } = {}) {
  const errs = [];
  let clip = "";
  const dom = new JSDOM(html, {
    runScripts: "dangerously", url,
    beforeParse(w) {
      w.fetch = fetch; w.CSS = { escape: s => s }; w.SWAMP_STORE = store;
      if (passkey) { w.PublicKeyCredential = function PublicKeyCredential() {}; Object.defineProperty(w.navigator, "credentials", { value: passkey.credentials, configurable: true }); }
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
async function fakeStore(url = "https://store.test", extra = {}) {
  const { handle } = await import("../store/src/index.js");
  const goalsApi = await import("../store/src/goals.js");
  const ledgerApi = await import("../store/src/ledger.js");
  const movesApi = await import("../store/src/moves.js");
  const m = new Map(), calls = [];
  const env = { RP_ID: "x.test", ORIGIN: "https://x.test", ...extra, PHYS: { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } } };
  const st = { url, kv: m, calls, env, down: false,
    wrap(base) {
      const f = async (u, opts = {}) => {
        if (typeof u === "string" && u.startsWith(url)) {
          calls.push({ url: u, method: opts.method || "GET", code: opts.headers && opts.headers["X-Edit-Code"], auth: opts.headers && opts.headers.Authorization, body: opts.body });
          if (st.down) throw new TypeError("Failed to fetch");
          return handle(new Request(u, { method: opts.method || "GET", headers: opts.headers, body: opts.body }), env);
        }
        return base(u, opts);
      };
      f.calls = base.calls; return f;
    },
    marks(addr) { const v = m.get("p:" + addr); return v ? JSON.parse(v).marks : null; },
    goals() { const v = m.get("owner:goals"); return v ? JSON.parse(v).goals : null; },
    setupCode: () => goalsApi.makeSetupCode(env),    // what Telegram /setup gets (over the service binding)
    watch: async () => ({ cards: await goalsApi.watchCards(env) }),
    logBuy: b => ledgerApi.logBuy(env, b),            // what Swamp Watch sends for each of Stephen's OpenSea buys
    ledger() { const v = m.get("owner:ledger"); return v ? JSON.parse(v) : null; },
    logMove: mv => movesApi.logMove(env, mv),         // what Swamp Watch sends when cards leave Stephen's wallet
    moves() { const v = m.get("owner:moves"); return v ? JSON.parse(v).list : []; },
    env
  };
  return st;
}

// A simulated passkey for the test browser (navigator.credentials): one P-256 key that answers create() and get()
// like a platform authenticator. `origin` is what the browser would report.
function fakePasskey(origin = "https://x.test") {
  const crypto = require("node:crypto"), path = require("path");
  const { encodeCBOR } = require(path.join(__dirname, "..", "store", "node_modules", "@levischuck", "tiny-cbor"));
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" }), credId = crypto.randomBytes(16);
  const ab = buf => { const b = Buffer.from(buf); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const b64u = buf => Buffer.from(buf).toString("base64url");
  const pk = { saved: false, calls: [] };
  const cd = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge: b64u(challenge), origin, crossOrigin: false }));
  pk.credentials = {
    async create({ publicKey: o }) {
      pk.calls.push("create");
      const rpHash = crypto.createHash("sha256").update(o.rp.id).digest();
      const cose = encodeCBOR(new Map([[1, 2], [3, -7], [-1, 1], [-2, new Uint8Array(Buffer.from(jwk.x, "base64url"))], [-3, new Uint8Array(Buffer.from(jwk.y, "base64url"))]]));
      const authData = Buffer.concat([rpHash, Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), Buffer.from([0, 16]), credId, Buffer.from(cose)]);
      const att = encodeCBOR(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", new Uint8Array(authData)]]));
      pk.saved = true; pk.rpId = o.rp.id;
      return { id: b64u(credId), rawId: ab(credId), type: "public-key", getClientExtensionResults: () => ({}), response: { clientDataJSON: ab(cd("webauthn.create", o.challenge)), attestationObject: ab(att), getTransports: () => ["internal", "hybrid"] } };
    },
    async get({ publicKey: o }) {
      pk.calls.push("get");
      if (!pk.saved || pk.cancel) { const e = new Error("cancelled"); e.name = "NotAllowedError"; throw e; }
      const rpHash = crypto.createHash("sha256").update(o.rpId).digest();
      const authData = Buffer.concat([rpHash, Buffer.from([0x05]), Buffer.alloc(4)]);
      const c = cd("webauthn.get", o.challenge);
      const sig = crypto.sign("sha256", Buffer.concat([authData, crypto.createHash("sha256").update(c).digest()]), privateKey);
      return { id: b64u(credId), rawId: ab(credId), type: "public-key", getClientExtensionResults: () => ({}), response: { clientDataJSON: ab(c), authenticatorData: ab(authData), signature: ab(sig), userHandle: ab(Buffer.from("swamp-owner")) } };
    }
  };
  return pk;
}


module.exports = { A, B, html, sleep, nft, parseHoldings, nftsFrom, loadFixture, fakeFetch, fakeStore, fakePasskey, open, check, done };
