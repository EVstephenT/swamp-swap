// Daily market report (Dec 26, 2026): every morning at 6:30 am Pacific, Claude (Sonnet) writes a private report for
// Stephen from public market data and his own holdings, saved as one KV key (1 write a day). Shown on Swamp Swap's
// Market & Ask page (signed in).
//
// Inputs (all read here; the heavy lifting is done on GitHub, so this run stays far under the 10 ms CPU limit):
//   market.json   (Swamp Swap site, built on GitHub every 30 min by snapshot-market.mjs): per card + finish, current
//                 floor, floor 1 and 7 days ago, sales count / average / low / high over 1, 7 and 30 days; totals
//   prices.json   current OpenSea floors · physical.json  MudwaterCards.com physical values (current only)
//   owner:goals   custom sets (cards, missing, copies), cares (needed / spares), inv (his holdings as of his last visit)
// Look-back (Stephen, Dec 26): 7 days for trends, 30 days for values.
//
//   GET  /report       -> { report, at, usage, model, data } | 404 none yet          (signed in)
//   POST /report/run   -> writes a new one now, at most once every 2 hours           (signed in)
// Claude: room for 10k output tokens (Dec 26: the first live run hit a 4,000 limit and was cut off) and effort "low".
// Sonnet 5.6 always thinks (thinking can't be turned off: {type: "disabled"} is a 400, per its migration guide);
// thinking counts toward max_tokens, and effort is the control for how much it thinks.
// Cron: "30 13,14 * * *" (UTC) and run only when it's the 6 o'clock hour in Pacific time (covers PST and PDT).
import { signedIn } from "./goals.js";
import { NAMES } from "./names.js";

const SITE = "https://swamp.onehundred8.com";
const API = "https://api.anthropic.com/v1/messages", VERSION = "2026-10-21", MODEL = "claude-sonnet-5-6";
const RUN_GAP = 2 * 3600 * 1000;

export const pacificHour = d => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" }).format(d));
const PT_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });
const pacificDay = d => PT_DAY.format(d);   // one formatter, made once (creating one per call costs real CPU)

const SYSTEM = `You write Stephen's private daily market report for BAYC Mudwater cards (120 cards #1-#120 in Base, Foil,
Serialized, plus 8 Cracked Ice 1/1s; digital on Solana via OpenSea, many also physical) and the 8 ApeFest 2026 promos
(PRM-01..PRM-08, physical only). He keeps one full set of each Main Collection: Base and Foil (every card, digital OR
physical), Serialized (digital), Cracked Ice (the 8), Promo Base and Promo Foil. Write them as "Main Collection – Foil" and so on.
Everything beyond them is spare, to trade or sell. He builds
custom sets from spares and sells copies, mostly physical, on Whatnot (fees: commission + 2.9% + $0.30 processing).

You get: market stats per card+finish (current OpenSea floor in SOL, floor 1 and 7 days ago when known, sales count and
average / low / high price over 1, 7 and 30 days), market totals, MudwaterCards.com physical values in USD (value, cheapest
copy, where, basis), his holdings and spares (as of his last Swamp Swap visit: invAt), needs (mainCollections = cards missing from
his whole collection; customSets = cards his custom sets still need, with the finish), his custom sets (cards with the
finish each needs, stillNeeds, copiesInProgress, completeCopies), and the SOL to USD rate.

Rules:
- Use only this data; never invent prices, sales or cards. Market history may be shorter than 30 days (historyFrom /
  floorsFrom): say so where it limits a conclusion. Few sales = thin data: say so.
- Custom sets are built from the finish shown for each card. "Foil" there means Foil, Serialized or Cracked Ice; a BASE COPY
  NEVER COUNTS toward it, digital or physical, spare or not. stillNeeds and completeCopies are already worked out: use
  them as they are. Never say a set copy is ready, buildable or close unless completeCopies / stillNeeds show it.
- opportunities: only cards in needs, in the finish listed there; at or below normal (floor vs 7/30-day averages, physical cheapest vs value), most
  useful first, max 6.
- whatnot.ready: complete custom set copies (only when completeCopies > 0) and his biggest spare values, with a suggested start price and the
  market value; whatnot.restock: the cheapest cards to buy to finish his custom sets, one single card per row, only from
  needs.customSets in that finish (a Base card only if it's in needs.mainCollections), saying which set it's for;
  whatnot.priceCheck: anything priced oddly.
  There's no Whatnot sales data yet: don't claim any.
- selling: spares whose price is rising or high vs history. moves: the biggest floor or price moves (max 8).
- trends: 2-5 short points (tribes, rarities, finishes, volume). numbers: 3-4 headline figures.
- Write every card as number, name and finish, e.g. "#80 The Runner · Foil" (names are in cardNames; promos as
  "PRM-02 The Joyride"). The "d1" window is yesterday (a full day), not the last 24 hours: call it "yesterday".
- In every card row also fill num (the card number as text, e.g. "80", or a promo id, e.g. "prm-02") and finish
  ("Base", "Foil", "Serialized" or "Cracked Ice 1/1"); for a row that isn't one card (a set copy), use "" for both.
- Keep each detail under 20 words. Money as $12.34, SOL as 0.54 SOL. Short, plain, practical. Not financial advice.`;

// num / finish let Swamp Swap show the card's picture and what Stephen owns of it next to each row (Dec 26)
const row = { type: "object", properties: { num: { type: "string" }, finish: { type: "string" }, card: { type: "string" }, detail: { type: "string" }, price: { type: "string" } }, required: ["num", "finish", "card", "detail", "price"], additionalProperties: false };
const SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string" },
    numbers: { type: "array", items: { type: "object", properties: { value: { type: "string" }, label: { type: "string" } }, required: ["value", "label"], additionalProperties: false } },
    opportunities: { type: "array", items: row },
    whatnot: { type: "object", properties: { ready: { type: "array", items: row }, restock: { type: "array", items: row }, priceCheck: { type: "array", items: { type: "string" } } }, required: ["ready", "restock", "priceCheck"], additionalProperties: false },
    selling: { type: "array", items: { type: "string" } },
    moves: { type: "array", items: row },
    trends: { type: "array", items: { type: "string" } },
    dataNotes: { type: "array", items: { type: "string" } }
  },
  required: ["headline", "numbers", "opportunities", "whatnot", "selling", "moves", "trends", "dataNotes"],
  additionalProperties: false
};

async function getJson(url) { try { const r = await fetch(url, { headers: { accept: "application/json" } }); return r.ok ? await r.json() : null; } catch { return null; } }
async function solUsd() {
  const a = await getJson("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd");
  if (a && a.solana && a.solana.usd) return a.solana.usd;
  const b = await getJson("https://api.coinbase.com/v2/prices/SOL-USD/spot");
  return b && b.data ? Number(b.data.amount) || null : null;
}

// What he needs, worked out here so Claude doesn't have to (Dec 27: custom sets were sent as "any" + bare numbers, and
// Claude took "any" to include Base). Returns { sets (for Claude), setNeeds (for Claude), wanted(num, finish) } (tested).
const cardLabel = n => typeof n === "number" ? "#" + n : String(n).toUpperCase();
const finOf = f => f === "any" ? "Foil" : f === "Ice" ? "Cracked Ice 1/1" : f;
const FITS = { any: ["Foil", "Serialized", "Cracked Ice 1/1"], Ice: ["Cracked Ice 1/1"] };
export function needsOf(g) {
  const want = new Set(), setNeeds = [], sets = [];
  for (const s of g.goals || []) {
    const active = (s.copies || []).filter(c => c.status !== "sold").length, miss = s.cards.filter(c => (s.missing || []).includes(c.num)), left = c => (s.left && s.left[c.num]) || 1;
    for (const c of miss) { for (const f of FITS[c.finish] || [c.finish]) want.add(c.num + "|" + f); setNeeds.push({ card: `${cardLabel(c.num)} ${finOf(c.finish)}`, for: s.name, copies: left(c) }); }
    sets.push({ name: s.name, cards: s.cards.map(c => `${cardLabel(c.num)} ${finOf(c.finish)}`), stillNeeds: miss.map(c => `${cardLabel(c.num)} ${finOf(c.finish)}`), copiesInProgress: active, completeCopies: Math.max(0, active - Math.max(0, ...miss.map(left))) });
  }
  const base = new Set((g.cares && g.cares.need) || []), inv = g.inv;
  const wanted = (num, fin) => {
    const n = String(num).toLowerCase(), k = n + "|" + (fin === "Cracked Ice" ? "Cracked Ice 1/1" : fin);
    if (want.has(k) || base.has(k)) return true;
    if (!inv || !g.cares) return true;   // holdings not synced yet: can't tell
    if (n.startsWith("prm-")) { const r = inv.promos.find(p => p[0] === n); return !(r && r[fin === "Foil" ? 2 : 1] > 0); }
    if (fin === "Base" || fin === "Foil") return false;
    const r = inv.cards.find(c => c[0] === Number(n)); return !(r && r[1][fin === "Serialized" ? 2 : 3] > 0);
  };
  return { sets, setNeeds, want, wanted };
}
// Last check on Claude's rows: opportunities and restock only hold cards he needs in that finish; restock rows are single
// cards; a set copy is "ready" only when one is complete. Returns how many rows were dropped.
export function checkReport(rep, need) {
  let dropped = 0; const keep = (a, ok) => (a || []).filter(x => ok(x) || (dropped++, false));
  rep.opportunities = keep(rep.opportunities, x => !x.num || need.wanted(x.num, x.finish));
  rep.whatnot.restock = keep(rep.whatnot.restock, x => !!x.num && need.wanted(x.num, x.finish));
  rep.whatnot.ready = keep(rep.whatnot.ready, x => !!x.num || need.sets.some(s => s.completeCopies > 0));
  return dropped;
}

// Gather, ask Claude, save. Returns the saved record or { error }.
export async function writeReport(env, now = new Date()) {
  if (!env.ANTHROPIC_API_KEY) return { error: "not set up" };
  const [market, prices, physical, rate] = await Promise.all([getJson(SITE + "/market.json"), getJson(SITE + "/prices.json"), getJson(SITE + "/physical.json"), solUsd()]);
  if (!prices) return { error: "no prices" };
  const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] };
  const today = pacificDay(now), m = market && market.cards ? market : { cards: {}, totals: null, historyFrom: null, floorsFrom: null };
  const inv = g.inv || { cards: [], promos: [], sealed: [] };
  const held = new Set(inv.cards.map(r => r[0]));
  const needs = (g.cares && g.cares.need) || [], need = needsOf(g);
  // Keep the data small: only cards with sales in 30 days, or that he holds or needs
  const cards = {};
  for (const [k, v] of Object.entries(m.cards)) { const num = Number(k.split("|")[0]); if (v.d30 || held.has(num) || needs.includes(k) || need.want.has(k)) cards[k] = v; }
  const phys = {};
  for (const [k, v] of Object.entries((physical && physical.cards) || {})) if (v && (v.v != null || v.low != null)) phys[k] = [v.v, v.low, v.venue || null, v.basis || null];
  const context = {
    date: today, cardNames: Object.fromEntries(NAMES.map((n, i) => [i + 1, n])), solUsd: rate, marketUpdated: market && market.updated, historyFrom: m.historyFrom, floorsFrom: m.floorsFrom,
    totals: m.totals, market: cards, physicalUSD: { legend: "[value, cheapest copy, where, basis]", cards: phys, promos: (physical && physical.promos) || {}, sealed: (physical && physical.sealed) || {} },
    holdings: { invAt: g.invAt || null, legend: "cards: [number, digital [B,F,S,Ice], physical [B,F], spare beyond his Main Collections [B,F,S,Ice]]; promos: [id, B, F]; sealed: [id, count]", ...inv },
    needs: { mainCollections: needs.map(k => "#" + k.replace("|", " ")), customSets: need.setNeeds }, customSets: need.sets
  };
  let r, j;
  try {
    r = await fetch(API, { method: "POST", headers: { authorization: "Bearer " + env.ANTHROPIC_API_KEY, "anthropic-version": VERSION, "content-type": "application/json" },
      body: JSON.stringify({ model: MODEL, max_tokens: 10000, system: SYSTEM, messages: [{ role: "user", content: "Data:\n" + JSON.stringify(context) + "\n\nWrite today's report." }], output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } } }) });
    j = await r.json();
  } catch (e) { return { error: "claude unreachable" }; }
  if (!r.ok) return { error: r.status === 402 || (j && j.error && j.error.type) === "billing_error" ? "out of credits" : "claude error", status: r.status, message: String((j && j.error && j.error.message) || "").slice(0, 300) };
  const text = (j.content || []).filter(c => c && c.type === "text").map(c => c.text).pop();
  let report; try { report = JSON.parse(text); } catch { return { error: j.stop_reason === "max_tokens" ? "report too long" : "bad report" }; }
  const dropped = checkReport(report, need), u = j.usage || {};
  const rec = { report, at: now.toISOString(), day: today, model: j.model || MODEL, usage: { input: u.input_tokens || 0, output: u.output_tokens || 0 }, data: { marketUpdated: context.marketUpdated || null, historyFrom: m.historyFrom || null, invAt: context.holdings.invAt, dropped } };
  await env.PHYS.put("owner:report", JSON.stringify(rec));
  return rec;
}

export async function scheduledReport(env, when) {
  if (pacificHour(when) !== 6) return null;   // the other UTC slot is the wrong hour this time of year
  const prev = await env.PHYS.get("owner:report", "json");
  if (prev && prev.day === pacificDay(when)) return null;
  return writeReport(env, when);
}

export async function handleReport(req, env, url, json) {
  if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
  if (url.pathname === "/report" && req.method === "GET") {
    const rec = await env.PHYS.get("owner:report", "json");
    return rec ? json(rec, 200, { "Cache-Control": "no-store" }) : json({ error: "none" }, 404);
  }
  if (url.pathname === "/report/run" && req.method === "POST") {
    const prev = await env.PHYS.get("owner:report", "json");
    if (prev && Date.now() - Date.parse(prev.at) < RUN_GAP) return json({ error: "too soon", at: prev.at }, 429);
    const rec = await writeReport(env);
    return rec.error ? json(rec, rec.error === "not set up" ? 503 : 502) : json(rec);
  }
  return json({ error: "not found" }, 404);
}
