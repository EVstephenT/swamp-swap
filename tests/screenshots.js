// Screenshots of the page at desktop, iPhone 13 and 320px widths, using the fixture holdings, for checking layout by eye.
// Needs Playwright with Chromium (preinstalled in Claude's workspace). Output goes to tests/out/ (not committed).
// Card art is replaced with labelled placeholders (blue = Base, rainbow = Foil), because the image servers may be
// unreachable from where this runs. Optional: set FONTS to a folder of @fontsource packages for the real fonts.
const { chromium, devices } = require("playwright");
const fs = require("fs"), path = require("path");
const { A, B, html, nftsFrom, loadFixture } = require("./lib");

const OUT = path.join(__dirname, "out"); fs.mkdirSync(OUT, { recursive: true });
const [invA, invB] = loadFixture();
const toNfts = inv => nftsFrom(inv);
const wa = toNfts(invA), wb = toNfts(invB);
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY";
const LEDGER = { auto: [
  { id: "os-tx1", date: "2026-12-26T18:04:00.000Z", num: 104, finish: "Foil", sol: 0.34, usd: 41.6, tx: "tx1", goals: ["arcana"] },
  { id: "os-tx2", date: "2026-12-27T02:11:00.000Z", num: 8, finish: "Foil", sol: 0.1, usd: 12.2, tx: "tx2", goals: ["arcana", "prest"] },
  { id: "os-tx3", date: "2026-12-28T20:40:00.000Z", num: 50, finish: "Base", sol: 0.035, usd: 4.3, tx: "tx3", goals: [] }],
  manual: [
  { id: "m1", date: "2026-12-29", type: "buy", kind: "physical", num: 106, finish: "Foil", qty: 1, price: 85, cur: "USD", usd: 85, fees: 6.5, goal: "arcana", sets: 0, market: "Card show", note: "" },
  { id: "m2", date: "2027-01-04", type: "sell", kind: "physical", num: null, finish: null, qty: 1, price: 420, cur: "USD", usd: 420, fees: 61.4, goal: "arcana", copy: "ca1", sets: 1, market: "eBay", note: "Sleeved + top loaders" },
  { id: "m3", date: "2026-12-25", type: "cost", kind: "physical", num: null, finish: null, qty: 1, price: 22.14, cur: "USD", usd: 22.14, fees: 0, goal: null, sets: 0, item: "Redemption fee", market: "", note: "55 cards + 1 pack" },
  { id: "m4", date: "2026-12-20", type: "buy", kind: "digital", num: null, finish: null, qty: 1, price: 30, cur: "USD", usd: 30, fees: 0, goal: null, sets: 0, item: "Mudwater Pack", market: "OpenSea", note: "" }],
  assign: {}, updated: "2027-01-04T10:00:00.000Z" };   // Stephen's wallet: the only one with the Goals tab
const PHYSICAL = (() => { const cards = {}, urls = {}; for (let n = 1; n <= 120; n++) { cards[n + "|Base"] = { v: 4 + (n % 7), low: 4 + (n % 7), venue: "grimys", basis: "lowest_listing" }; cards[n + "|Foil"] = n % 3 ? { v: 18 + (n % 11), low: 18 + (n % 11), venue: "ebay", basis: "few_sales" } : null; urls[n] = "https://mudwatercards.com/swamp-origins/" + n; }
  const promos = { "prm-01": { name: "Away Game", v: 165.9, low: 186.99, venue: "ebay", url: "https://mudwatercards.com/apefest-2026/prm-01-away-game", thumb: null }, "prm-05": { name: "Hall of Mirrors", v: 12000, low: 12000, venue: "ebay", url: "https://mudwatercards.com/apefest-2026/prm-05-hall-of-mirrors", thumb: null }, "prm-07": { name: "Fear & Loathing", v: 255.9, low: 280, venue: "p2p", url: "https://mudwatercards.com/apefest-2026/prm-07-fear-and-loathing", thumb: null } };
  return { updated: "2026-12-25T20:30:00Z", cards, urls, promos, sealed: { "booster-pack": { name: "Booster Pack", v: 55.99, low: 55.99, venue: "grimys", url: null } } }; })();
const MOVES = [   // one redemption waiting for an answer, one on the way
  { id: "r2", to: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin", time: 1798390000, status: "new", redeemed: null, arrived: null, items: [{ id: "Xa", name: "Dead Calm", num: 5, finish: "Foil" }, { id: "Xb", name: "The Swamp", num: 108, finish: "Foil" }] },
  { id: "r1", to: "J2dAPPMJuGu1HSvyMTi2AC6eZzHNV8pgnsqFu7MKHXDF", time: 1798217982, status: "redeemed", redeemed: "2026-12-25", arrived: null, items: [
    ...Array.from({ length: 38 }, (_, i) => ({ id: "B" + i, name: "The Skipper", num: 9, finish: "Base" })), ...Array.from({ length: 17 }, (_, i) => ({ id: "F" + i, name: "The Swamp", num: 108, finish: "Foil" })), { id: "P", name: "Mudwater Pack", num: null, finish: null, pack: true }] }];
const GOALS = [
  { id: "arcana", name: "Arcana foils", alerts: true, est: "cheapest", sets: 3, missing: [], copies: [{ id: "ca1", status: "sold", created: "2026-12-20", listed: { date: "2027-01-02", where: "Whatnot", price: 40 }, sale: "m2" }, { id: "ca2", status: "active", created: "2026-12-26", listed: null, sale: null }, { id: "ca3", status: "active", created: "2026-12-28", listed: null, sale: null }], cards: [101, 104, 106, 108, 111, 115, 118, 119, 120].map(n => ({ num: n, finish: n === 118 ? "Serialized" : n === 120 ? "Ice" : "any", target: n === 104 ? 0.5 : null, ...(n === 111 ? { src: "digital" } : {}) })) },
  { id: "depth", name: "Market depth", alerts: false, missing: [], cards: [22, 25, 36, 109, 14, 60, 34, 52, 1].map(n => ({ num: n, finish: "any", target: n === 109 ? 0.44 : null })) },
  { id: "prest", name: "Club Prestige", alerts: false, missing: [], cards: [59, 60, 61, 62, 8, 21, 22, 33].map(n => ({ num: n, finish: "any", target: null })) }];
const REPORT = { at: "2026-12-27T14:30:46Z", usage: { input: 36854, output: 8112 }, data: {}, report: { headline: "Quiet day; two cheap Foils you need.", numbers: [], selling: [], moves: [], trends: [], dataNotes: [],
  opportunities: [[105, "Foil"], [61, "Foil"], [80, "Foil"]].map(([n, f]) => ({ num: String(n), finish: f, card: `#${n} · ${f}`, detail: "Floor under its 7-day and 30-day averages. Only 3 sales, so thin data.", price: "0.47 SOL ($28.40)" })),
  whatnot: { ready: [], priceCheck: [], restock: [{ num: "105", finish: "Base", card: "wrong Base row", detail: "", price: "" }, { num: "61", finish: "Foil", card: "#61 The Lowrider · Foil", detail: "For Club Prestige.", price: "$14.00" }] } } };
const snap = { updated: new Date(Date.now() - 6e5).toISOString(), finishes: ["Base", "Foil", "Serialized"], prices: {} };
for (let n = 1; n <= 120; n++) { snap.prices[n + "|Base"] = +(0.01 + n / 2000).toFixed(4); snap.prices[n + "|Foil"] = n === 84 || n === 106 ? null : +(0.08 + n / 400).toFixed(4); snap.prices[n + "|Serialized"] = null; }
snap.items = Object.fromEntries(Object.entries(snap.prices).filter(([, v]) => v != null).map(([k]) => [k, "Mint" + k.replace("|", "x")]));
// Official art IDs, to label each placeholder with its card number and finish
const ART_IDS = new Map();
html.match(/const OFFICIAL_ART = "([^"]+)"/)[1].split(";").forEach((r, i) => r.split("|").forEach((id, k) => ART_IDS.set("bafkrei" + id, ["#" + (i + 1), k > 0])));
const svg = (foil, label) => `<svg xmlns="http://www.w3.org/2000/svg" width="500" height="700"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">${foil ? '<stop offset="0" stop-color="#f6d97a"/><stop offset=".35" stop-color="#f3a6c8"/><stop offset=".65" stop-color="#9fd8f5"/><stop offset="1" stop-color="#b9f5c8"/>' : '<stop offset="0" stop-color="#2b3f78"/><stop offset="1" stop-color="#16213f"/>'}</linearGradient></defs><rect width="500" height="700" fill="url(#g)"/><text x="250" y="380" font-size="90" text-anchor="middle" fill="${foil ? "#3a2a4a" : "#9fb0e0"}" font-family="sans-serif">${label}</text></svg>`;
const FONTS = process.env.FONTS;
const fontFiles = [["Bungee", "bungee/files/bungee-latin-400-normal.woff2", 400], ["IBM Plex Sans", "ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2", 400], ["IBM Plex Sans", "ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2", 600], ["IBM Plex Mono", "ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", 400]];
const fontCss = fontFiles.map(([fam, f, w]) => `@font-face{font-family:'${fam}';font-weight:${w};src:url(https://fontfile.test/${f})}`).join("");

// Real OpenSea numbers for these Foil cards, Dec 27 2026: [cheapest listings], how many are listed, last sale (unix s, SOL)
const DEPTHS = { 22: [[3.5, 3.87, 4], 3, 1796496720, 3.45], 25: [[0.1899, 0.19, 0.197, 0.197, 0.197, 0.22], 18, 1798236902, 0.1881], 36: [[0.1485, 0.1485, 0.15, 0.17, 0.17, 0.17], 15, 1798232488, 0.1484], 109: [[0.46, 0.46, 0.4653, 0.5, 0.57, 0.7], 8, 1798025874, 0.2], 14: [[0.37, 0.52, 0.54, 0.57, 1.6], 5, 1798124439, 0.297], 60: [[9.7, 100], 2, 1796173824, 5.69], 52: [[0.42, 0.42], 2, 1798241323, 0.32], 1: [[0.35, 0.47, 0.7, 0.8, 3.33], 5, 1796482561, 0.348] };
const LAST = { updated: "x", through: 1798420000, from: 1792000000, done: true, last: Object.fromEntries(Object.entries(DEPTHS).map(([n, d]) => [n + "|Foil", [d[2], d[3]]])), typ: Object.fromEntries(Object.entries(DEPTHS).map(([n, d], i) => [n + "|Foil", i === 2 ? [null, 1, 30, 3] : [Math.round(d[3] * [0.45, 0.95, 1, 1.4][i % 4] * 1e4) / 1e4, 13 + i, 30, i]])) };
// #110 Still Here Foil: real sales (Pacific day: SOL), Oct 18 - Dec 23 2026, for the card page
const S110 = "12-23:0.2 12-05:0.8 12-03:0.2 12-02:0.197,0.197,0.22,0.27,0.197,0.8 12-01:0.13,0.12 11-29:0.22,0.197,0.27,0.25,0.197 11-28:0.17 11-26:0.169 11-23:0.05,0.1111,0.1111,0.15,0.16,0.1112,0.14 11-22:0.06 11-21:0.04,0.0076,0.0076 11-19:0.122 11-18:0.08,0.0799 11-13:0.087,0.07,0.07 11-09:0.14,0.12,0.11,0.125 11-03:0.1112,0.1112 10-29:0.197 10-25:0.098,0.187,0.1 10-24:0.177,0.25,0.067,0.013,0.127,0.099,0.12 10-20:0.087,0.0867,0.088,0.0119,0.0119 10-18:0.05,0.095,0.05";
const CARD_SALES = { updated: "x", through: 1798420000, from: 1792000000, done: true, w: ["4cadAAAA", "8ZwjBBBB", "GpTRCCCC", "EbAfDDDD"], active: { Foil: ["4cadAAAA"] }, s: { Foil: S110.split(" ").flatMap((g, i) => { const [d, v] = g.split(":"); return v.split(",").map((x, k) => [Date.parse(`2026-${d}T20:00:00Z`) / 1000, +x, i < 3 && i !== 1 ? 2 : i === 1 ? 0 : 2 + k % 2, i < 3 && i !== 1 ? 0 : 1]); }) } };
const FACTS = { level: 1, artist: "BAYC", edges: { top: 2, right: 2, bottom: 2, left: 2 }, finishes: { base: { printed: 21877, on_chain: 1406, holders: 748 }, foil: { printed: 2352, on_chain: 258, holders: 197 }, serialized: { printed: 99, on_chain: 0, holders: 0 } } };
const MV_ANSWER = { q: "what are these worth? base: #120, 84 foil: #21", a: { mentions: [{ text: "#120", ids: [120], how: "number", as: ["#120 The High Priest"] }, { text: "#21", ids: [21], how: "number", as: ["#21 Hot Table"] }], at: Date.parse("2026-12-31T23:30:00Z"), usage: { input: 21000, output: 2400 },
  answer: { verdict: "Somewhere between $952 and $1,264 (made-up example). Real sales support the low end; the high end is what sellers ask.", tone: "mixed", table: { columns: ["Card", "Sold", "Asking"], rows: [["#120 The High Priest · Base", "$246.00 digital, 4 sales", "$475.80 printed"], ["#84 The Box · Base", "$451.86 printed, few sales", "none listed"], ["#21 Hot Table · Foil", "$253.00 digital, 7 sales", "$788.00 printed"], ["Total", "$950.86 (3 of 3)", "$1,263.80 (2 of 3)"]] }, notes: ["#21: the asking price is over 3 times what it has sold for."], trade: { gave: [{ num: "21", finish: "Foil", kind: "physical", qty: 1 }], got: [] } } } };   // layout sample, not real prices
const listing = v => ({ price: { current: { currency: "SOL", decimals: 9, value: String(Math.round(v * 1e9)) } } });

(async () => {
  const br = await chromium.launch(); const report = {};
  for (const [name, opts] of [["desktop", { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 }], ["iphone", devices["iPhone 13"]], ["w320", { viewport: { width: 320, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
    const ctx = await br.newContext(opts), pg = await ctx.newPage(), errs = [];
    pg.on("pageerror", e => errs.push(e.message));
    await pg.route("https://site.test/**", r => { const u = new URL(r.request().url()); if (u.pathname.endsWith("prices.json")) return r.fulfill({ json: snap }); if (u.pathname.endsWith("last-sales.json")) return r.fulfill({ json: LAST }); if (/\/sales\/\d+\.json$/.test(u.pathname)) return r.fulfill({ json: CARD_SALES }); if (u.pathname.endsWith("physical.json")) return r.fulfill({ json: PHYSICAL }); if (u.pathname.endsWith("solana-web3.js")) return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(__dirname, "..", "solana-web3.js")) }); if (u.pathname.endsWith("qrcode.js")) return r.fulfill({ contentType: "text/javascript", body: fs.readFileSync(path.join(__dirname, "..", "qrcode.js")) }); if (/\.(png|jpg)$/.test(u.pathname)) return r.fulfill({ status: 404, body: "" }); r.fulfill({ contentType: "text/html", body: html }); });
    await pg.route("https://api.opensea.io/**", r => { const u = new URL(r.request().url());
      if (u.pathname.includes("/account/")) return r.fulfill({ json: { nfts: u.pathname.includes(A) ? wa : wb, next: null } });
      if (u.pathname.includes("/best")) { const t = JSON.parse(u.searchParams.get("traits")); const v = snap.prices[t[0].value + "|" + t[1].value], d = t[1].value === "Foil" && u.searchParams.get("limit") === "100" && DEPTHS[t[0].value]; return r.fulfill({ json: { listings: d ? Array.from({ length: d[1] }, (_, i) => listing(d[0][i] ?? d[0][d[0].length - 1] * 2)) : v == null ? [] : [listing(v)] } }); }
      if (u.pathname.includes("/events/")) return r.fulfill({ json: { asset_events: [], next: null } });
      r.fulfill({ status: 404, body: "" }); });
    // Physical-card store: starts empty, then keeps whatever the page saves (edit code TEST-CODE-1234)
    let saved = null, goals = GOALS.map(g => ({ ...g, cards: g.cards.map(c => ({ ...c })) }));
    await pg.addInitScript(() => { window.SWAMP_STORE = "https://store.test"; const c = new URLSearchParams(location.search).get("c"); if (c && !localStorage.getItem("swampswap.seeded")) { localStorage.setItem("swampswap.seeded", "1"); localStorage.setItem("swampswap.physical", JSON.stringify({ [c]: { "82": { b: 1 }, "90": { b: 2, f: 1 } } })); } });
    await pg.route("https://store.test/**", r => { const req = r.request(), h = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, X-Edit-Code", "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS" };
      if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: h });
      if (/\/ledger$/.test(req.url())) return r.fulfill({ headers: h, json: LEDGER });   // P/L, signed in
      if (/\/ledger\/buys$/.test(req.url())) return r.fulfill({ headers: h, json: { auto: [] } });
      if (/\/report$/.test(req.url())) return r.fulfill({ headers: h, json: REPORT });
      if (/\/moves$/.test(req.url())) return r.fulfill({ headers: h, json: { list: MOVES } });   // redemptions, signed in
      if (/\/goals$/.test(req.url())) { if (req.method() === "PUT") goals = JSON.parse(req.postData()).goals; return r.fulfill({ headers: h, json: { goals, updated: new Date().toISOString() } }); }   // Goals, signed in
      if (req.url().endsWith("/verify")) return r.fulfill({ status: 403, headers: h, json: { error: "wrong code" } });
      if (req.method() === "PUT") { const first = !saved; saved = JSON.parse(req.postData()).marks; return r.fulfill({ status: first ? 201 : 200, headers: h, json: first ? { code: "TEST-CODE-1234", updated: new Date().toISOString() } : { updated: new Date().toISOString() } }); }
      if (req.url().includes(B)) return r.fulfill({ headers: h, json: { marks: { "1": { b: 2 }, "2": { f: 1 } }, updated: new Date().toISOString() } });   // Blake's physical cards
      return saved ? r.fulfill({ headers: h, json: { marks: saved, updated: new Date().toISOString() } }) : r.fulfill({ status: 404, headers: h, json: { error: "none" } }); });
    if (FONTS) {
      await pg.route("https://fonts.googleapis.com/**", r => r.fulfill({ contentType: "text/css", body: fontCss }));
      await pg.route("https://fontfile.test/**", r => r.fulfill({ contentType: "font/woff2", body: fs.readFileSync(path.join(FONTS, new URL(r.request().url()).pathname.slice(1))) }));
    } else await pg.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
    await pg.route("https://assets.mudwater.bayc.com/**", r => { const [label, foil] = ART_IDS.get(r.request().url().match(/(bafkrei\w+)\.webp/)[1]) || ["?", false];
      return r.fulfill({ contentType: "image/svg+xml", body: svg(foil, label) }); });
    await pg.route(/api\.(coingecko|coinbase)\.com/, r => r.fulfill({ json: { solana: { usd: 59.85 } } }));
    await pg.goto(`https://site.test/?a=${A}&b=${B}&an=Alex&bn=Blake`); await pg.waitForTimeout(1500);
    const r = {};
    r.tabsFit = await pg.evaluate(() => { const t = document.querySelector("#tabs"); return t.scrollWidth <= t.clientWidth; });
    await pg.screenshot({ path: `${OUT}/${name}-1-top.png` });
    await pg.click("#laneGet [data-foilx]"); await pg.waitForTimeout(400);
    await pg.locator("#laneGet").screenshot({ path: `${OUT}/${name}-2-trade-lane.png` });
    await pg.click("#tab-binder"); await pg.waitForTimeout(300);
    await pg.screenshot({ path: `${OUT}/${name}-3-binders.png` });
    await pg.click("#tab-foil"); await pg.waitForTimeout(300);
    await pg.screenshot({ path: `${OUT}/${name}-4-foil-binder.png` });
    await pg.click('[data-ffilter="needYou"]'); await pg.click("#vswitch"); await pg.waitForTimeout(500);
    await pg.locator("#foilTribes .set").first().screenshot({ path: `${OUT}/${name}-5-foil-prices.png` });
    // Trade board with floor values on: SOL with ≈ $ underneath, and dollar totals in the tray
    await pg.click("#tab-trade"); await pg.waitForTimeout(300);
    await pg.locator("#laneGet input[data-sel]").first().check({ force: true }); await pg.waitForTimeout(1800);
    await pg.locator("#laneGet .item").first().screenshot({ path: `${OUT}/${name}-5b-trade-row-usd.png` });
    if (await pg.isVisible("#trayPill")) await pg.click("#trayPill");
    await pg.waitForTimeout(300); await pg.locator("#tray").screenshot({ path: `${OUT}/${name}-5c-tray-usd.png` });
    // Include physical cards: switch row and a spare labelled Physical
    await pg.click("[data-physx]"); await pg.waitForTimeout(600);
    await pg.locator("#tradePhys").screenshot({ path: `${OUT}/${name}-5d-physical-switch.png` });
    if (!(await pg.$("#laneGet .pchip"))) { const more = await pg.$('#laneGet [data-more="get"]'); if (more) { await more.click(); await pg.waitForTimeout(300); } }
    const pr = await pg.$("#laneGet .item:has(.pchip)"); if (pr) await pr.screenshot({ path: `${OUT}/${name}-5e-physical-spare.png` });
    r.physRow = pr ? await pr.evaluate(e => e.innerText.replace(/\s+/g, " ")) : "none";
    await pg.click("[data-physx]"); await pg.waitForTimeout(300);
    r.tradeUsd = await pg.evaluate(() => (document.querySelector("#laneGet .item .price small") || {}).textContent + " | " + document.querySelector("#trayGet").textContent + " | " + document.querySelector("#trayGive").textContent);
    r.noSideways = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    // My Collection
    await pg.goto(`https://site.test/?c=${A}&cn=Alex`); await pg.waitForTimeout(1500);
    r.ctabsFit = await pg.evaluate(() => { const t = document.querySelector("#ctabs"); return t.scrollWidth <= t.clientWidth; });
    await pg.screenshot({ path: `${OUT}/${name}-6-collection-top.png` });
    await pg.locator("#collection .copts").screenshot({ path: `${OUT}/${name}-6b-count-and-new-code.png` });
    await pg.click("#openShare"); await pg.waitForSelector("#physSync .phonecard"); if (await pg.$("#qrBox")) await pg.waitForSelector("#qrBox svg");
    await pg.locator("#physSync").screenshot({ path: `${OUT}/${name}-6c-edit-on-another-device.png` });
    r.qrLoaded = await pg.evaluate(() => document.querySelector("#qrBox svg") ? "QR code" : document.querySelector("#physSync .phonecard.touch") ? "touch: share/copy link" : "missing");
    await pg.click("#shareDone"); await pg.waitForTimeout(200);
    await pg.click('[data-src="physical"]'); await pg.waitForTimeout(300);
    await pg.locator("#cost").screenshot({ path: `${OUT}/${name}-6c-physical-only-cost.png` });
    await pg.click('[data-src="digital"]'); await pg.waitForTimeout(300);
    await pg.click('[data-goal="foil"]'); await pg.waitForTimeout(300);
    await pg.locator("#cost").screenshot({ path: `${OUT}/${name}-7-cost-foil.png` });
    // Ticked cards: the selection bar stays at the bottom of the screen while scrolling the list
    const ticks = await pg.$$("#cost input[data-cpick]:not(:disabled)");
    for (const t of ticks.slice(0, 3)) await t.check();
    await pg.waitForTimeout(200);
    await ticks[1].scrollIntoViewIfNeeded(); await pg.evaluate(() => scrollBy(0, -80));
    await pg.screenshot({ path: `${OUT}/${name}-7b-cost-picked.png` });
    r.pickBar = await pg.evaluate(() => { const b = document.querySelector("#cpickBar"); const rc = b.getBoundingClientRect(); return b.textContent.replace(/\s+/g, " ").trim() + " | in view: " + (rc.bottom <= innerHeight && rc.top >= 0); });
    await pg.click("#cpickClear");
    await pg.click("#ctab-runs"); await pg.waitForTimeout(300);
    await pg.locator("#runs").screenshot({ path: `${OUT}/${name}-8-collections.png` });
    await pg.click('[data-tier="base|2"]'); await pg.waitForTimeout(300); await pg.click("#physEdit"); await pg.waitForTimeout(300);
    await pg.click("#ctab-dupes"); await pg.click('[data-dsort="desc"]'); await pg.waitForTimeout(300);
    await pg.screenshot({ path: `${OUT}/${name}-8b-duplicates.png` });
    r.dupesHead = await pg.evaluate(() => document.querySelector("#dupes h4").textContent);
    r.noSidewaysD = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    await pg.click("#ctab-cbinder"); await pg.waitForTimeout(200);
    await pg.screenshot({ path: `${OUT}/${name}-9-collection-binder.png` });
    await pg.click('[data-cfilter="all"]'); await pg.waitForTimeout(200);
    await pg.click('[data-pstep="82|b|1"]'); await pg.click('[data-pstep="90|f|1"]'); await pg.waitForTimeout(1200);
    const t90 = pg.locator("#cbinder .tile", { hasText: "#90" }).first(); await t90.scrollIntoViewIfNeeded(); await t90.screenshot({ path: `${OUT}/${name}-9a-tile-counters.png` });
    await pg.click('[data-ctrack="any"]'); await pg.waitForTimeout(200);
    const set90 = pg.locator("#cbinder article.set", { hasText: "#90" }).first(); await set90.scrollIntoViewIfNeeded(); await set90.screenshot({ path: `${OUT}/${name}-9g-foil-look.png` });
    await pg.click('[data-ctrack="base"]'); await pg.waitForTimeout(200);
    await pg.locator("#cbinder .cctl").screenshot({ path: `${OUT}/${name}-9c-marking-instructions.png` });
    await pg.click('[data-promostep="prm-01|1|b"]'); await pg.click('[data-promostep="prm-01|1|f"]'); await pg.click('[data-promostep="prm-07|1|b"]'); await pg.waitForTimeout(300);
    await pg.locator("#cbinder .promos").first().screenshot({ path: `${OUT}/${name}-9e-promos.png` });
    r.promos = await pg.evaluate(() => document.querySelector("#cbinder .promos h3").textContent);
    await pg.locator("#cbinder .sealedsec").screenshot({ path: `${OUT}/${name}-9f-sealed.png` });
    // Note: on the emulated phones, Chromium stops reporting a touch screen once a screenshot taller than the screen has
    // been taken (6c/7/8), so this shot shows the computer version there. The phone version is shot in 6c-edit-on-another-device.
    await pg.click("#physEdit");
    await pg.waitForSelector("#cbinder .phonecard"); if (await pg.$("#cbinder #qrBox")) await pg.waitForSelector("#cbinder #qrBox svg");
    await pg.locator("#cbinder .phonecard").screenshot({ path: `${OUT}/${name}-9d-done-phone-qr.png` });
    r.qrAfterDone = await pg.evaluate(() => document.querySelector("#cbinder .phonecard svg") ? "QR code" : document.querySelector("#cbinder .phonecard.touch") ? "touch: share/copy link" : "missing");
    r.noSidewaysC = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    // Another browser: same marks, asks for the edit code
    await pg.evaluate(() => localStorage.removeItem("swampswap.physcodes")); await pg.reload(); await pg.waitForTimeout(1500);
    await pg.click("#ctab-cbinder"); await pg.click("#physEdit"); await pg.waitForTimeout(200);
    await pg.fill("#physCodeIn", "WRONG-CODE"); await pg.click("#physUnlockBtn"); await pg.waitForTimeout(300);
    await pg.locator("#cbinder .cctl").screenshot({ path: `${OUT}/${name}-9b-enter-code.png` });
    r.otherBrowser = await pg.evaluate(() => document.querySelector("#physCount").textContent);
    // Goals (Stephen's wallet): signed out, then signed in (session seeded; the passkey itself can't run here)
    await pg.goto(`https://site.test/?signin&c=${ME}`); await pg.waitForTimeout(1500);
    await pg.click("#ctab-goals"); await pg.waitForTimeout(200);
    await pg.locator("#goals").screenshot({ path: `${OUT}/${name}-10a-goals-signed-out.png` });
    r.goalsTabs = await pg.evaluate(() => { const t = document.querySelector("#ctabs"); return t.scrollWidth <= t.clientWidth + 1; });
    await pg.evaluate(() => localStorage.setItem("swampswap.gtoken", JSON.stringify("test-session"))); await pg.reload(); await pg.waitForTimeout(1500);
    await pg.click("#ctab-goals"); await pg.waitForTimeout(400);
    await pg.locator("#goals").screenshot({ path: `${OUT}/${name}-10b-goals-list.png` });
    await pg.click("[data-gpractice]"); await pg.waitForTimeout(150); await pg.locator(".gprac").screenshot({ path: `${OUT}/${name}-10g-practice.png` });
    await pg.click('[data-gopen="arcana"]'); await pg.waitForTimeout(200);
    await pg.locator("#goals").screenshot({ path: `${OUT}/${name}-10c-goal-detail.png` });
    // A set of ApeFest promos: each price links to the cheapest copy's listing (Dec 27)
    await pg.evaluate(() => { const g = { id: "promoset", name: "ApeFest promos", alerts: false, cards: ["prm-01", "prm-04", "prm-05", "prm-07"].map(num => ({ num, finish: "Foil", target: null })) }; gCopiesOf(g); state.g.list.push(g); state.g.open = g.id; renderGoals(); });
    await pg.waitForTimeout(200); await pg.locator("#goals .clist").screenshot({ path: `${OUT}/${name}-10h-promo-set.png` });
    r.noSidewaysP = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    await pg.evaluate(() => { state.g.list = state.g.list.filter(g => g.id !== "promoset"); state.g.open = "arcana"; renderGoals(); });
    await pg.locator(".gfill").first().screenshot({ path: `${OUT}/${name}-10f-targets.png` });
    r.noSidewaysG = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    await pg.click("#gEdit"); await pg.waitForTimeout(200);
    await pg.locator("#goals").screenshot({ path: `${OUT}/${name}-10d-goal-editor.png` });
    r.noSidewaysE = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    await pg.click("#gCancel"); await pg.click('[data-gview="pl"]'); await pg.waitForTimeout(400);
    await pg.locator("#goals").screenshot({ path: `${OUT}/${name}-11a-pl.png` });
    r.noSidewaysPL = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    r.plProfit = await pg.evaluate(() => [...document.querySelectorAll("#goals .plcards b")].map(b => b.textContent).join(" | "));
    await pg.click("#plAddSell"); await pg.waitForTimeout(200);
    await pg.fill("#plPrice", "120"); await pg.fill("#plYours", "4.5"); await pg.waitForTimeout(100);
    r.saleFees = await pg.evaluate(() => document.querySelector("#plMFees").value + " | " + document.querySelector("#plKeep").textContent);
    await pg.screenshot({ path: `${OUT}/${name}-11b-pl-add-sale.png` });
    await pg.click("#plCancel");
    await pg.locator("#goals [data-pledit]").first().click(); await pg.waitForTimeout(150); await pg.screenshot({ path: `${OUT}/${name}-11d-pl-edit-auto.png` }); await pg.click("#plCancel");
    // Trade log (Dec 26)
    await pg.click("#trNew"); await pg.waitForTimeout(150);
    for (const [sel, v] of [['[data-tr="gave:0:num"]', "elevator ride"]]) { await pg.fill(sel, v); await pg.press(sel, "Tab"); }
    await pg.click('[data-tradd="gave"]'); await pg.fill('[data-tr="gave:1:num"]', "82"); await pg.press('[data-tr="gave:1:num"]', "Tab");
    await pg.fill('[data-tr="got:0:num"]', "PRM-02"); await pg.press('[data-tr="got:0:num"]', "Tab"); await pg.fill("#trWho", "@chatbuddy"); await pg.waitForTimeout(200);
    await pg.locator("#goals .trform").screenshot({ path: `${OUT}/${name}-11c-trade.png` });
    await pg.click("#trCancel"); await pg.click('[data-gview="goals"]'); await pg.click('[data-gopen="arcana"]'); await pg.click("#gEdit"); await pg.waitForTimeout(200);
    await pg.selectOption("#gSet", "1"); await pg.waitForTimeout(200);
    await pg.locator("#goals").screenshot({ path: `${OUT}/${name}-10e-editor-picked-set.png` });
    r.pickedSet = await pg.evaluate(() => document.querySelectorAll("#goals .gtile").length);
    // Market report with two opportunities selected (Dec 27)
    await pg.click("#gCancel"); await pg.evaluate(() => { state.g.view = "ask"; renderGoals(); }); await pg.waitForTimeout(500);
    for (const b of (await pg.$$("[data-reppick]")).slice(0, 2)) await b.evaluate(e => { e.scrollIntoView({ block: "center" }); e.click(); });   // the floating total can cover a row at 320px until scrolled
    await pg.locator("#goals .rep").screenshot({ path: `${OUT}/${name}-12-report.png` });
    r.noSidewaysRep = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    r.repBar = await pg.evaluate(() => document.querySelector("#repPickBar").textContent);
    // Mudvisor's own window (Dec 31), with a kept answer; then back to the custom sets
    if (name === "desktop") await pg.setViewportSize({ width: 780, height: 1000 });
    await pg.evaluate(a => localStorage.setItem("swampswap.mudvisor", JSON.stringify(a)), MV_ANSWER);
    await pg.goto(`https://site.test/?c=${ME}&page=mudvisor`); await pg.waitForSelector("#askQ"); await pg.waitForTimeout(700);
    await pg.screenshot({ path: `${OUT}/${name}-12b-mudvisor.png`, fullPage: true });
    r.noSidewaysMudvisor = await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    r.mudvisorShows = await pg.evaluate(() => [...document.querySelectorAll("header, footer, .tabs, .modes, #bench, .ask, .rep, #physSync, #cSummary")].filter(e => e.offsetParent).map(e => e.className || e.tagName));
    if (name === "desktop") await pg.setViewportSize({ width: 1280, height: 900 });
    await pg.goto(`https://site.test/?c=${ME}`); await pg.waitForTimeout(1500); await pg.click("#ctab-goals"); await pg.waitForTimeout(600);
    await pg.screenshot({ path: `${OUT}/${name}-12c-mudvisor-link.png` });
    // Buy on OpenSea (Dec 27): review, then a pretend purchase with the real solana-web3.js (its fingerprint is checked by the
    // browser) and a pretend Phantom, OpenSea and Solana network. One price went up, one card isn't listed any more.
    const AS = ["9mzbHNSoQ5ESwP4pfqeynxjf1psix3PKbsVx2MtDZfhu", "7YLSSNsFG4J3QDTPUJNYo7WCjhReqDN1qrstmPrgie28", "7DD1cddnUv9ywTdc7AWAdzhgUHgPMwGdm6HWXhPwiY5x"], MK = "7Aru291A64wrTkUDaRv6HqxVBre6ivXWL94cUoCtQF9V", CBP = "ComputeBudget111111111111111111111111111111";
    await pg.click('[data-gview="goals"]'); if (await pg.$("#gBack")) await pg.click("#gBack"); await pg.click('[data-gopen="prest"]'); await pg.waitForTimeout(300);
    const picks = await pg.$$("[data-gpick]"); for (const b of picks.slice(0, 5)) await b.evaluate(e => { e.scrollIntoView({ block: "center" }); if (!e.checked) e.click(); });
    const sel = await pg.evaluate(() => buyFromSet().map(i => [i.key, i.x.v])), live = {}; sel.forEach(([k, v], i) => { live[k] = i === 1 ? v * 1.2 : i === 3 ? null : v; });
    const le = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b.toString("hex"); }, assetOf = i => AS[[0, 1, 2, 0, 2][i]], lam = {}; let bought = false;
    const A58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz", PublicKey = t => { let n = 0n; for (const c of t) n = n * 58n + BigInt(A58.indexOf(c)); return Buffer.from(n.toString(16).padStart(64, "0"), "hex"); };
    await pg.route("https://api.opensea.io/api/v2/listings/**", rt => { const u = new URL(rt.request().url());
      if (u.pathname.includes("/best")) { const t = JSON.parse(u.searchParams.get("traits")), k = t[0].value + "|" + t[1].value, i = sel.findIndex(x => x[0] === k); if (live[k] == null) return rt.fulfill({ json: { listings: [] } }); const value = String(Math.round(live[k] * 1e9)); lam["o" + i] = value;
        return rt.fulfill({ json: { listings: [{ protocol_address: MK, status: "ACTIVE", asset: { identifier: assetOf(i) }, svm_order: { id: "o" + i, maker: AS[0] }, price: { current: { currency: "SOL", decimals: 9, value } } }].concat(i === 0 ? [{ protocol_address: MK, status: "ACTIVE", asset: { identifier: AS[1] }, svm_order: { id: "o9", maker: AS[0] }, price: { current: { currency: "SOL", decimals: 9, value: String(Math.round(+value * 1.1)) } } }] : []) } }); }
      const o = JSON.parse(rt.request().postData()).listing.hash, i = +o.slice(1), key = (pubkey, S, W) => ({ pubkey, isSigner: !!S, isWritable: !!W });
      rt.fulfill({ json: { steps: [{ svmBuyItemsAction: { transaction: { from: { value: ME }, instructions: [{ programId: CBP, data: "0350c3000000000000" }, { programId: MK, data: "a9e357ff4c56ff19" + le(lam[o]), keys: [key(CBP), key(CBP), key(CBP), key(assetOf(i), 0, 1), key(ME, 1, 1)] }] } } }] } }); });
    const own = w => ({ lamports: 1, data: [Buffer.concat([Buffer.from([1]), Buffer.from(PublicKey(w)), Buffer.alloc(9)]).toString("base64"), "base64"] });
    await pg.route("https://solana-rpc.publicnode.com/**", rt => { const { method, params } = JSON.parse(rt.request().postData()), R = value => rt.fulfill({ json: { result: { value } } });
      if (method === "getBalance") return R(4e9); if (method === "getLatestBlockhash") return R({ blockhash: AS[1] }); if (method === "getSignatureStatuses") return R(params[0].map(() => null));
      if (method === "simulateTransaction") return R({ err: null, accounts: [{ lamports: 4e9 }, own(ME)] }); return R(params[0].map(() => own(bought ? ME : AS[0]))); });
    await pg.evaluate(me => { window.phantom = { solana: { isPhantom: true, connect: async () => ({ publicKey: me }), signAndSendAllTransactions: async t => { window.__txs = t.map(x => x.serialize({ requireAllSignatures: false, verifySignatures: false }).length); await new Promise(r => { window.__approve = r; }); return { signatures: t.map(() => "s") }; } } }; }, ME);
    await pg.evaluate(k => { const [n, f] = k.split("|"), c = state.C.cards.get(+n); if (c) delete c[f]; }, sel[0][0]);
    await pg.evaluate(() => { solBal.at = 0; solBal.busy = false; renderGoalPick(); }); await pg.waitForSelector(".cpbal"); await pg.screenshot({ path: `${OUT}/${name}-13a-buy-bar.png` });
    await pg.click("#gBuy"); await pg.waitForSelector("#buyGo"); await pg.waitForTimeout(200); await pg.screenshot({ path: `${OUT}/${name}-13b-buy-review.png` });
    r.noSidewaysBuy = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width && document.querySelector(".buycard").scrollWidth <= document.querySelector(".buycard").clientWidth);
    r.buyWhy = await pg.evaluate(() => document.querySelector("#buyWhy").textContent);
    await pg.click("#buyGo"); await pg.waitForFunction(() => window.__approve || (window.state === undefined && document.querySelector("#buyWhy") && document.querySelector("#buyWhy").textContent), null, { timeout: 15000 }); await pg.screenshot({ path: `${OUT}/${name}-13c-buy-approve.png` });
    bought = true; await pg.evaluate(() => window.__approve && window.__approve()); await pg.waitForFunction(() => /^Done$/.test(document.querySelector("#buyClose").textContent)); await pg.screenshot({ path: `${OUT}/${name}-13d-buy-done.png` });
    r.buy = await pg.evaluate(() => document.querySelector("#buyTitle").textContent + " | tx bytes " + window.__txs);
    // Market depth and last sale (Dec 27)
    await pg.click("#buyClose"); await pg.unroute("https://api.opensea.io/api/v2/listings/**"); await pg.evaluate(() => { DEPTH.clear(); state.g.picks.clear(); state.g.open = "depth"; renderGoals(); }); await pg.waitForTimeout(700);
    await pg.locator("#goals .clist").screenshot({ path: `${OUT}/${name}-14-depth.png` });
    r.noSidewaysDepth = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width && [...document.querySelectorAll(".cdepth")].every(e => e.scrollWidth <= e.clientWidth));
    // "I bought it" (Dec 28): PRM-07 from a promo set, the form filled in, then what shows afterwards
    await pg.evaluate(() => { const g = { id: "promoset", name: "All Promo Base", alerts: false, cards: ["prm-01", "prm-04", "prm-05", "prm-07"].map(num => ({ num, finish: "Base", target: null })) }; gCopiesOf(g); state.g.list.push(g); state.g.open = g.id; renderGoals(); setPhysCode(state.C.addr, "TEST-CODE-1234"); });
    await pg.locator('[data-bought="prm-07"]').click(); await pg.waitForTimeout(200); await pg.fill("#plPrice", "220"); await pg.fill("#plTax", "18.43"); await pg.fill("#plRef", "https://www.ebay.com/itm/123456789"); await pg.fill("#plNote", "Offer accepted");
    await pg.locator("#plBox .buycard").evaluate(e => { e.scrollTop = 0; }); await pg.screenshot({ path: `${OUT}/${name}-17a-bought.png` });
    r.noSidewaysBought = await pg.evaluate(() => { const c = document.querySelector("#plBox .buycard"); return c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= screen.width; });
    await pg.locator("#plBox .buycard").evaluate(e => { e.scrollTop = 9999; }); await pg.screenshot({ path: `${OUT}/${name}-17b-bought-end.png` });
    await pg.click("#plSaveEntry"); await pg.waitForTimeout(400); await pg.locator("#goals .clist").screenshot({ path: `${OUT}/${name}-17c-after.png` });
    await pg.evaluate(() => { state.g.open = null; renderGoals(); }); await pg.waitForTimeout(150); await pg.locator("#goals .gmoves").first().screenshot({ path: `${OUT}/${name}-17d-on-the-way.png` });
    await pg.evaluate(() => { state.g.view = "pl"; renderGoals(); }); await pg.waitForTimeout(150); await pg.locator("#goals").screenshot({ path: `${OUT}/${name}-17e-pl.png` });
    // Wallet history (Dec 28): packs and pulls, a deal to sort out, boxes
    await pg.evaluate(() => { const t = 1796000000, id = n => "Card" + n, W = "BobBobBobBobBobBobBobBobBobBobBobBobBobBobBo";
      state.g.trForm = null; state.g.hist = { v: 1, last: t, fee: 8, updated: "x", sales: [], packs: [1, 2, 3].map(n => ({ id: "Pack" + n, t: t - 5000, how: n === 3 ? "check" : "buy", sol: n === 3 ? 0 : 0.7, usd: n === 3 ? 0 : 52.4, tx: "TxTx" + n })), rips: [{ t, tx: "Rip1", cards: [[62, "Foil", 2900], [49, "Base", 415], [21, "Foil", 399], [120, "Base", 388], [1, "Base", 0.5], [2, "Base", 0.5], [3, "Foil", 9], [4, "Base", 0.4], [5, "Base", 0.4], [6, "Base", 0.3]].map(([n, f, v]) => [id(n), n, f, "", v]) }],
        groups: [{ id: "xBob-1", who: W, t, status: "new", out: [7, 8, 9, 10, 11, 12, 12].map((n, i) => ["Ot" + i, n, "Base", 0.6 * n, t]), in: [[60, "Base", 21.8], [87, "Foil", 40]].map(([n, f, v], i) => ["Jn" + i, n, f, v, t + 86400]).concat([["Pk", null, "pack", 41, t]]) }] };
      state.g.ledger.manual.push({ id: "bx1", date: "2026-12-20", type: "buy", kind: "physical", num: null, finish: null, qty: 5, price: 3750, cur: "USD", usd: 3750, fees: 0, goal: null, copy: null, sets: 0, item: "Mudwater Box", market: "", note: "" }, { id: "op1", date: "2026-12-28", type: "open", kind: "physical", num: null, finish: null, qty: 1, price: 0, cur: "USD", usd: 0, fees: 0, goal: null, copy: null, sets: 0, item: "Mudwater Box", market: "", note: "", from: "bx1", into: "packs" }); renderGoals(); });
    await pg.waitForTimeout(300); const hs = await pg.$$("#goals .hist"); for (const [i, h] of hs.entries()) await h.screenshot({ path: `${OUT}/${name}-18${"ab"[i]}-history.png` });
    await pg.locator("#goals article", { hasText: "Packs & items" }).last().screenshot({ path: `${OUT}/${name}-18c-boxes.png` }); r.noSidewaysHist = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    await pg.click("[data-plopen]"); await pg.waitForTimeout(150); await pg.screenshot({ path: `${OUT}/${name}-18d-open-box.png` }); await pg.click("#plCancel");
    // Whatnot order and gift (Dec 28)
    await pg.click("#orNew"); await pg.waitForTimeout(150); await pg.fill("#plPrice", "95"); await pg.fill("#plShip", "8.5"); await pg.fill("#orPacks", "2"); await pg.click('[data-oradd="prm-01"]'); await pg.fill("#orFind", "elevator"); await pg.press("#orFind", "Enter"); await pg.fill("#orFind", "110"); await pg.press("#orFind", "Enter"); await pg.waitForTimeout(150);
    r.noSidewaysOrder = await pg.evaluate(() => { const c = document.querySelector("#plBox .buycard"); return c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= screen.width; });
    await pg.locator("#plBox .buycard").evaluate(e => { e.scrollTop = 0; }); await pg.screenshot({ path: `${OUT}/${name}-19a-order.png` }); await pg.locator("#plBox .buycard").evaluate(e => { const l = e.querySelector(".orline"); e.scrollTop = l.offsetTop - 40; }); await pg.screenshot({ path: `${OUT}/${name}-19b-order-cards.png` });
    await pg.click("#plSaveEntry"); await pg.waitForTimeout(300); await pg.locator("#goals .plrow", { hasText: "Order" }).first().screenshot({ path: `${OUT}/${name}-19c-order-row.png` });
    await pg.click("#plAddBuy"); await pg.selectOption("#plWhat", "several"); await pg.fill("#plPrice", "90"); await pg.fill("#plTax", "7.54"); for (const q of ["60", "61", "110"]) { await pg.fill("#orFind", q); await pg.press("#orFind", "Enter"); }
    await pg.locator("#plBox .buycard").evaluate(e => { e.scrollTop = 0; }); await pg.screenshot({ path: `${OUT}/${name}-19e-several.png` }); await pg.locator("#plBox .buycard").evaluate(e => { e.scrollTop = e.querySelector(".orline").offsetTop - 40; }); await pg.screenshot({ path: `${OUT}/${name}-19f-several-cards.png` });
    r.noSidewaysSeveral = await pg.evaluate(() => { const c = document.querySelector("#plBox .buycard"); return c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= screen.width; }); await pg.click("#plCancel");
    // Selling a mixed lot (Dec 28)
    await pg.evaluate(() => { setPhys(110, "f", 3); setPhys(60, "b", 1); setPromo("prm-01", 2, "b"); }); await pg.click("#plAddSell"); await pg.selectOption("#plWhat", "lot"); await pg.fill("#plPrice", "150"); await pg.fill("#plYours", "6"); await pg.fill("#orSealed", "2"); await pg.click('[data-oradd="prm-01"]'); for (const q of ["60", "110", "61"]) { await pg.fill("#orFind", q); await pg.press("#orFind", "Enter"); }
    await pg.locator("#plBox .buycard").evaluate(e => { e.scrollTop = 0; }); await pg.screenshot({ path: `${OUT}/${name}-19g-lot.png` }); await pg.locator("#plBox .buycard").evaluate(e => { e.scrollTop = e.querySelector(".orline").offsetTop - 40; }); await pg.screenshot({ path: `${OUT}/${name}-19h-lot-cards.png` });
    r.noSidewaysLot = await pg.evaluate(() => { const c = document.querySelector("#plBox .buycard"); return c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= screen.width; });
    await pg.click("#plSaveEntry"); await pg.waitForTimeout(300); await pg.locator("#goals .plrow", { hasText: "Sell" }).filter({ hasText: "2 packs" }).first().screenshot({ path: `${OUT}/${name}-19i-lot-row.png` });
    await pg.click("#orGift"); await pg.click("#orAllCU"); await pg.waitForTimeout(150); await pg.screenshot({ path: `${OUT}/${name}-19d-gift.png` }); await pg.click("#plCancel");
    r.noSidewaysAfter = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width);
    // Dashboard (Dec 28)
    await pg.click('[data-gview="dash"]'); await pg.waitForTimeout(2500); await pg.locator("#goals").screenshot({ path: `${OUT}/${name}-20-dashboard.png` });
    r.noSidewaysDash = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width && [...document.querySelectorAll("#goals .set, #goals .gtop")].every(e => e.scrollWidth <= e.clientWidth + 1));
    // Card page (Dec 28): signed in, then a promo
    await pg.route("https://mudwatercards.com/api/**", rt => rt.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: /prices/.test(rt.request().url()) ? { finishes: { foil: { physical: { listed: 2, lowest: { usd: 21, shipping: 4, venue: "ebay", condition: "Near Mint" }, last_sold: { usd: 18.5, at: "2026-12-20" }, value: { usd: 19, basis: "median_30d" } } }, any: { physical: { listed: 1, lowest: { usd: 95, venue: "p2p" } } } } } : FACTS }));
    for (const [f, q] of [["15-card", "card=110&f=foil"], ["16-card-promo", "card=prm-06"]]) {
      await pg.goto(`https://site.test/?${q}&c=${ME}`); await pg.waitForTimeout(1500); await pg.screenshot({ path: `${OUT}/${name}-${f}.png`, fullPage: true });
      r["noSideways-" + f] = await pg.evaluate(() => document.documentElement.scrollWidth <= screen.width && [...document.querySelectorAll("#cardpage .cpx")].every(e => e.scrollWidth <= e.clientWidth));
    }
    r.errors = errs; report[name] = r; await ctx.close();
  }
  await br.close();
  console.log(JSON.stringify(report, null, 1));
  console.log("Screenshots saved in " + OUT);
})();
