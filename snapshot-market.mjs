// Swamp Swap market history (Dec 26, 2026), for the daily market report.
// Runs on GitHub Actions with the floor-price snapshot (every 30 minutes). Reads OpenSea sale events for Mudwater cards
// and keeps 35 days of daily totals per card + finish (Pacific dates), plus a daily floor snapshot from prices.json, in
// market-history.json; then writes market.json, the small summary the 6:30 am report reads (all the adding up happens
// here, not in the Cloudflare Worker, which has 10 ms of CPU per run).
// Public market data only (nothing about any wallet's holdings); MudwaterCards physical prices are NOT kept here
// (their terms: not for reselling as a feed). The first run back-fills 30 days; later runs read only new sales.
// Checked Dec 26, 2026: sale events carry nft.traits (Card Number, Finish, Serial) and payment {quantity, decimals,
// symbol}; about 100 sales a day, 50 per page.
//
//   market-history.json = { updated, through (last sale time read, unix s), recent: [tx…] (overlap de-duplication),
//                   completeFrom (first full day; earlier days are partial and left out of the summary),
//                   days: { "YYYY-MM-DD": { n, sol, cards: { "num|Finish": [sales, SOL total, lowest, highest] } } },
//                   floors: { "YYYY-MM-DD": { "num|Base" / "num|Foil": SOL } } }
//   market.json = { updated, today, historyFrom, floorsFrom, totals { d1, d7, d30: { sales, sol } },
//                   cards { "num|Finish": { floor, floor1d, floor7d, d1/d7/d30: { sales, avg, low, high } } } }
//   last-sales.json = { updated, through, from, done, last: { "num|Finish": [unix s, SOL] } } (Dec 27, for custom sets): the
//                   latest sale of every card + finish. Kept in market-history.json as last / lastFrom / lastDone and read
//                   back to the first sale a bit per run. NOT from OpenSea's trait-filtered events: checked Dec 27, those
//                   miss about 80% of sales (68 of 360 Foil sales, Dec 6-26); the unfiltered feed is complete.
// Usage: node snapshot-market.mjs <market-history.json> <prices.json> <market.json> <last-sales.json>

import { readFile, writeFile } from "node:fs/promises";

const API = "https://api.opensea.io/api/v2", SLUG = "mudwater-cards";
const OUT = process.argv[2] || "market-history.json", PRICES = process.argv[3] || "prices.json", SUMMARY = process.argv[4] || "market.json", LAST = process.argv[5] || "last-sales.json";
const BACK_MS = 150000;   // longest time one run spends reading older sales for last-sales.json
const KEEP_DAYS = 35, BACKFILL_DAYS = 30, OVERLAP = 600, MAX_PAGES = 200;
const KEY = process.env.OPENSEA_API_KEY;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function os(path) {
  for (let attempt = 0; attempt < 6; attempt++) {
    let res;
    try { res = await fetch(API + path, { headers: { "x-api-key": KEY, accept: "application/json" } }); }
    catch (e) { await sleep(1000 * (attempt + 1)); continue; }
    if (res.ok) return res.json();
    if (res.status === 429 || res.status >= 500) { await sleep(1500 * (attempt + 1)); continue; }
    throw new Error(`${res.status} on ${path}`);
  }
  throw new Error(`Gave up on ${path}`);
}

const PT_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
export const pacificDay = t => PT_DAY.format(new Date(t * 1000));
const round = v => Math.round(v * 1e6) / 1e6;

// One sale event → { key "num|Finish", sol } or null (not a card, not paid in SOL)
export function saleOf(ev) {
  const a = ev && (ev.nft || ev.asset), p = ev && ev.payment;
  if (!a || !p || p.symbol !== "SOL") return null;
  const t = Object.fromEntries((a.traits || []).map(x => [x.trait_type, x.value]));
  const num = Number(t["Card Number"]);
  if (!Number.isInteger(num) || num < 1 || num > 120 || !t.Finish) return null;
  const fin = t.Finish === "Serialized" && /^1\s*\/\s*1$/.test(String(t.Serial || "")) ? "Cracked Ice 1/1" : t.Finish;
  const sol = Number(p.quantity) / 10 ** (p.decimals ?? 9);
  return Number.isFinite(sol) && sol > 0 ? { key: `${num}|${fin}`, sol } : null;
}

// Fold sale events into the history (pure; tested). Returns the number of sales added.
export function addSales(m, events) {
  const seen = new Set(m.recent || []);
  let added = 0;
  for (const ev of events) {
    const id = ev.transaction || `${(ev.nft || {}).identifier}:${ev.event_timestamp}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const s = saleOf(ev); if (!s) continue;
    const day = pacificDay(ev.event_timestamp), d = (m.days[day] ||= { n: 0, sol: 0, cards: {} });
    const c = d.cards[s.key] || [0, 0, s.sol, s.sol];
    d.cards[s.key] = [c[0] + 1, round(c[1] + s.sol), Math.min(c[2], s.sol), Math.max(c[3], s.sol)];
    d.n++; d.sol = round(d.sol + s.sol); added++;
  }
  const latest = Math.max(m.through || 0, ...events.map(e => e.event_timestamp || 0));
  m.through = latest;
  m.recent = events.filter(e => e.event_timestamp >= latest - OVERLAP).map(e => e.transaction || `${(e.nft || {}).identifier}:${e.event_timestamp}`);
  return added;
}

// Latest sale per card + finish (pure; tested): keeps the newest, whatever order events come in
export function noteLast(last, events) {
  for (const ev of events) {
    const s = saleOf(ev); if (!s) continue;
    const o = last[s.key]; if (!o || ev.event_timestamp > o[0]) last[s.key] = [ev.event_timestamp, round(s.sol)];
  }
  return last;
}

const r2 = v => Math.round(v * 100) / 100, r4 = v => Math.round(v * 10000) / 10000;
// Per card + finish: floor now / 1 day / 7 days ago, sales and average price over the last 1, 7 and 30 full days
// (ending yesterday, Pacific: the 6:30 am report would otherwise see only a few hours of "today") (pure; tested)
export function marketStats(market, prices, today) {
  const days = Object.keys((market && market.days) || {}).filter(d => !(market.completeFrom && d < market.completeFrom)).sort(), fdays = Object.keys((market && market.floors) || {}).sort();
  const ago = n => pacificDay(Math.floor((Date.parse(today + "T12:00:00Z") - n * 86400000) / 1000));
  const cut = { 1: ago(1), 7: ago(7), 30: ago(30) }, start = { 1: ago(2), 7: ago(8), 30: ago(31) };   // computed once
  const within = (d, n) => d > start[n] && d <= cut[1];
  const out = {}, tot = { d1: [0, 0], d7: [0, 0], d30: [0, 0] };
  const get = k => out[k] || (out[k] = {});
  for (const d of days) {
    const day = market.days[d];
    for (const [w, n] of [["d1", 1], ["d7", 7], ["d30", 30]]) if (within(d, n)) { tot[w][0] += day.n; tot[w][1] += day.sol; }
    for (const [k, c] of Object.entries(day.cards || {})) for (const [w, n] of [["d1", 1], ["d7", 7], ["d30", 30]]) if (within(d, n)) {
      const o = get(k), a = o[w] || [0, 0, null, null];
      o[w] = [a[0] + c[0], a[1] + c[1], a[2] == null ? c[2] : Math.min(a[2], c[2]), a[3] == null ? c[3] : Math.max(a[3], c[3])];
    }
  }
  const floorOn = (d, k) => { const f = market && market.floors && market.floors[d]; return f && typeof f[k] === "number" ? f[k] : null; };
  const pick = n => fdays.filter(d => d <= cut[n]).pop();
  const f1 = pick(1), f7 = pick(7);
  for (const [k, v] of Object.entries((prices && prices.prices) || {})) if (typeof v === "number") get(k).floor = r4(v);
  for (const k of Object.keys(out)) {
    const o = out[k];
    if (f1 && floorOn(f1, k) != null) o.floor1d = floorOn(f1, k);
    if (f7 && floorOn(f7, k) != null) o.floor7d = floorOn(f7, k);
    for (const w of ["d1", "d7", "d30"]) if (o[w]) o[w] = { sales: o[w][0], avg: r4(o[w][1] / o[w][0]), low: r4(o[w][2]), high: r4(o[w][3]) };
  }
  return { cards: out, totals: Object.fromEntries(Object.entries(tot).map(([w, [n, sol]]) => [w, { sales: n, sol: r2(sol) }])), historyFrom: days[0] || null, floorsFrom: fdays[0] || null };
}


export function trim(m, today) {
  const keep = d => (Date.parse(today) - Date.parse(d)) / 86400000 < KEEP_DAYS;
  for (const k of ["days", "floors"]) for (const d of Object.keys(m[k])) if (!keep(d)) delete m[k][d];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!KEY) { console.error("OPENSEA_API_KEY is not set."); process.exit(1); }
  let m;
  try { m = JSON.parse(await readFile(OUT, "utf8")); } catch { m = null; }
  if (!m || !m.days) m = { days: {}, floors: {}, through: 0, recent: [] };
  m.floors ||= {};
  const now = Math.floor(Date.now() / 1000);
  const after = m.through ? m.through - OVERLAP : now - BACKFILL_DAYS * 86400;
  const events = []; let next = null, pages = 0;
  do {
    const j = await os(`/events/collection/${SLUG}?event_type=sale&after=${after}&limit=50${next ? "&next=" + encodeURIComponent(next) : ""}`);
    events.push(...(j.asset_events || [])); next = j.next; pages++;
  } while (next && pages < MAX_PAGES);
  if (next) console.warn(`Stopped after ${pages} pages: older sales in this window are missing from the history.`);
  events.sort((a, b) => a.event_timestamp - b.event_timestamp);
  const added = addSales(m, events);
  m.last ||= {}; noteLast(m.last, events);
  // Older sales, newest first, until the first one ever (an empty page): carries on next run if time runs out
  if (!m.lastDone) try {
    const t0 = Date.now(); let cur = null, n = 0; const before = (m.lastFrom || after) + 1;
    while (Date.now() - t0 < BACK_MS) {
      const j = await os(`/events/collection/${SLUG}?event_type=sale&before=${before}&limit=200${cur ? "&next=" + encodeURIComponent(cur) : ""}`), E = j.asset_events || [];
      noteLast(m.last, E); n += E.length;
      if (E.length) m.lastFrom = Math.min(m.lastFrom || Infinity, ...E.map(e => e.event_timestamp));
      cur = j.next; if (!E.length || !cur) { m.lastDone = true; break; }
    }
    console.log(`Last sales: read ${n} older sales back to ${m.lastFrom ? new Date(m.lastFrom * 1000).toISOString() : "?"}${m.lastDone ? " (all)" : ", more next run"}.`);
  } catch (e) { console.warn("Older sales: " + e.message); }
  // The oldest day of a cut-off back-fill is partial: count from the next full day (Dec 26: the first run read 6,000
  // sales, about 22 days, and stopped mid-day)
  if (!m.completeFrom || next) { const first = Object.keys(m.days).sort()[0]; if (first) m.completeFrom = pacificDay(Math.floor(Date.parse(first + "T12:00:00Z") / 1000) + 86400); }
  // Daily floor snapshot (Base and Foil), from this run's prices.json
  try {
    const p = JSON.parse(await readFile(PRICES, "utf8"));
    const f = {}; for (const [k, v] of Object.entries(p.prices || {})) if (/\|(Base|Foil)$/.test(k) && typeof v === "number") f[k] = round(v);
    if (Object.keys(f).length > 100) m.floors[pacificDay(now)] = f;
  } catch (e) { console.warn("No prices.json for the floor snapshot."); }
  trim(m, pacificDay(now));
  m.updated = new Date().toISOString();
  await writeFile(OUT, JSON.stringify(m) + "\n");
  await writeFile(LAST, JSON.stringify({ updated: m.updated, through: m.through, from: m.lastFrom || null, done: !!m.lastDone, last: m.last }) + "\n");
  let prices = null; try { prices = JSON.parse(await readFile(PRICES, "utf8")); } catch {}
  await writeFile(SUMMARY, JSON.stringify({ updated: m.updated, today: pacificDay(now), ...marketStats(m, prices, pacificDay(now)) }) + "\n");
  console.log(`Read ${events.length} sale events in ${pages} pages, added ${added}; ${Object.keys(m.days).length} days kept.`);
}
