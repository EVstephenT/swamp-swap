// Swamp Swap sales history (Dec 28, 2026), for the card pages (?card=110&f=foil) and "last sold" in custom sets.
// Runs on GitHub Actions with the floor-price snapshot. Keeps every OpenSea sale of the 120 cards: time, SOL price,
// seller, buyer. Read from the complete, unfiltered sales feed: OpenSea's trait-filtered events miss about 80% of sales
// (checked Dec 27: 68 of 360 Foil sales). About 60,000 sales back to the first one (Oct 18), about 200 more a day.
// Public market data only; wallets are the public addresses OpenSea shows on each sale.
//
//   sales.json      = the archive, carried from run to run: { v, updated, through, from, done, w: [address…],
//                     s: { "num|Finish": [[unix s, SOL, seller index, buyer index]… newest first] } }
//                     through / from = newest / oldest sale time read; done = read back to the first sale ever
//   sales/<num>.json = one card for its page: { updated, through, from, done, w, active: { Finish: [address…] },
//                     s: { Finish: [[t, SOL, seller, buyer]…] } }
//   last-sales.json = { updated, through, from, done, last: { "num|Finish": [unix s, SOL] }, typ: { "num|Finish":
//                     [typical SOL or null when there are too few sales, sales used, days, trades left out] } }
//                     typ = the card page's rule (cpTypical in index.html); tests/sales-history.test.js keeps them the same
//   active = "very active wallets" (Stephen, Dec 28): in 10% or more of a finish's trades (as buyer or seller) over the last
//            30 days. Their sales are shown but left out of the typical price. Worked out per finish.
// Usage: node snapshot-sales.mjs <sales.json> <sales folder> <last-sales.json>

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { saleOf, os, SLUG } from "./snapshot-market.mjs";

const OUT = process.argv[2] || "sales.json", DIR = process.argv[3] || "sales", LAST = process.argv[4] || "last-sales.json";
const OVERLAP = 3600, BACK_MS = 240000, MAX_NEW = 400;   // re-read the last hour each run; longest time one run reads older sales
export const ACTIVE = { days: 30, share: 0.1, min: 50 };   // fewer than 50 trades in a finish: nobody is marked
const round = v => Math.round(v * 1e6) / 1e6;

// One event → { key, t, v, s, b } or null
export function rowOf(ev) {
  const x = saleOf(ev); if (!x || !ev.event_timestamp) return null;
  return { key: x.key, t: ev.event_timestamp, v: round(x.sol), s: ev.seller || "", b: ev.buyer || "" };
}
export const unpack = a => a && a.s ? Object.entries(a.s).flatMap(([key, L]) => L.map(([t, v, s, b]) => ({ key, t, v, s: a.w[s], b: a.w[b] }))) : [];
export function pack(rows) {
  const w = [], at = new Map(), s = {}, id = a => { if (!at.has(a)) { at.set(a, w.length); w.push(a); } return at.get(a); };
  for (const r of rows.slice().sort((a, b) => b.t - a.t)) (s[r.key] ||= []).push([r.t, r.v, id(r.s), id(r.b)]);
  return { w, s };
}
// Newer sales: everything from `cut` on is replaced by what was just read, so nothing is doubled and copies sold in the
// same second at the same price all stay. Older sales: the same, up to and including `cut`.
export const mergeNew = (rows, fresh, cut) => rows.filter(r => r.t < cut).concat(fresh.filter(r => r.t >= cut));
export const mergeOld = (rows, older, cut) => rows.filter(r => r.t > cut).concat(older.filter(r => r.t <= cut));

export function activeWallets(rows, now) {
  const by = {}, out = {};
  for (const r of rows) if (r.t > now - ACTIVE.days * 86400) { const f = r.key.split("|")[1], o = by[f] ||= { n: 0, m: new Map() }; o.n++; for (const a of new Set([r.s, r.b])) if (a) o.m.set(a, (o.m.get(a) || 0) + 1); }
  for (const [f, o] of Object.entries(by)) out[f] = o.n < ACTIVE.min ? [] : [...o.m].filter(([, n]) => n / o.n >= ACTIVE.share).map(([a]) => a);
  return out;
}
export function cardFiles(rows, active, head) {
  const by = {}; for (const r of rows) { const [n, f] = r.key.split("|"); (by[n] ||= []).push({ ...r, key: f }); }
  return Object.fromEntries(Object.entries(by).map(([n, L]) => { const p = pack(L); return [n, { ...head, w: p.w, active: Object.fromEntries(Object.keys(p.s).map(f => [f, active[f] || []])), s: p.s }]; }));
}
export const lastOf = rows => { const o = {}; for (const r of rows) if (!o[r.key] || r.t > o[r.key][0]) o[r.key] = [r.t, r.v]; return o; };

// Typical sale: the middle price of the last 30 days without the very active wallets' trades (60 days if fewer than 3)
export function typicals(rows, active, now) {
  const by = {}, out = {}; for (const r of rows) if (r.t > now - 60 * 86400) (by[r.key] ||= []).push(r);
  for (const [key, L] of Object.entries(by)) {
    const act = new Set(active[key.split("|")[1]] || []); let first = null;
    for (const days of [30, 60]) {
      const all = L.filter(r => r.t > now - days * 86400), use = all.filter(r => !act.has(r.s) && !act.has(r.b)).map(r => r.v).sort((a, b) => a - b), m = use.length >> 1, o = [null, use.length, days, all.length - use.length];
      if (use.length >= 3) { o[0] = round(use.length % 2 ? use[m] : (use[m - 1] + use[m]) / 2); first = o; break; } first ||= o;
    }
    out[key] = first;
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let a = null; try { a = JSON.parse(await readFile(OUT, "utf8")); } catch {}
  let rows = unpack(a), { through = 0, from = 0, done = false } = a || {};
  const now = Math.floor(Date.now() / 1000), path = q => `/events/collection/${SLUG}?event_type=sale&limit=200&${q}`;
  const read = async (q, stop) => { const L = []; let cur = null; for (;;) { const j = await os(path(q) + (cur ? "&next=" + encodeURIComponent(cur) : "")), E = j.asset_events || []; L.push(...E); cur = j.next; if (!E.length || !cur) return { L, end: true }; if (stop(L)) return { L, end: false }; } };
  try {
    if (process.env.OPENSEA_API_KEY == null) throw new Error("OPENSEA_API_KEY is not set");
    if (through) {
      const cut = through - OVERLAP; let pages = 0; const { L, end } = await read(`after=${cut - 1}`, () => ++pages >= MAX_NEW);
      if (!end) throw new Error("too many new sales for one run");   // keep the archive whole rather than leave a hole
      rows = mergeNew(rows, L.map(rowOf).filter(Boolean), cut); console.log(`Read ${L.length} sales since ${new Date(cut * 1000).toISOString()}.`);
      through = Math.max(through, ...L.map(e => e.event_timestamp || 0));
    }
    if (!done) {
      const cut = from || now, t0 = Date.now(), { L, end } = await read(`before=${cut + 2}`, () => Date.now() - t0 > BACK_MS);
      if (L.length) {
        const oldest = L.reduce((m, e) => Math.min(m, e.event_timestamp || m), Infinity);
        rows = mergeOld(rows, L.map(rowOf).filter(Boolean), cut); from = oldest; through ||= L.reduce((m, e) => Math.max(m, e.event_timestamp || 0), 0);
      }
      done = end; console.log(`Read ${L.length} older sales back to ${from ? new Date(from * 1000).toISOString() : "?"}${done ? " (all)" : ", more next run"}.`);
    }
  } catch (e) { console.warn("Sales: " + e.message + ". Publishing what's already kept."); process.exitCode = 1; }
  if (rows.length) {   // always written, also when OpenSea couldn't be read: the site folder starts empty each run
    const head = { updated: new Date().toISOString(), through, from, done }, active = activeWallets(rows, now), files = cardFiles(rows, active, head);
    await writeFile(OUT, JSON.stringify({ v: 1, ...head, ...pack(rows) }) + "\n");
    await writeFile(LAST, JSON.stringify({ ...head, last: lastOf(rows), typ: typicals(rows, active, now) }) + "\n");
    await mkdir(DIR, { recursive: true });
    for (const [n, f] of Object.entries(files)) await writeFile(`${DIR}/${n}.json`, JSON.stringify(f) + "\n");
    console.log(`${rows.length} sales of ${Object.keys(files).length} cards kept. Very active wallets: ${Object.entries(active).map(([f, L]) => `${f} ${L.length}`).join(", ")}.`);
  }
}
