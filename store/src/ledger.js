// Private profit & loss ledger for Stephen's goal sets (Dec 24, 2026). He buys on OpenSea (logged automatically by
// Swamp Watch) and enters physical buys elsewhere and sales by hand. Two KV keys, each written by only one side, so the
// two can never overwrite each other:
//   owner:ledger:auto  { auto: [...] }              OpenSea buys, appended by Swamp Watch only (logBuy, service binding)
//   owner:ledger       { manual: [...], assign: {}, updated }   manual entries and goal choices, from the page only
//
//   GET /ledger  (signed in) -> { auto, manual, assign, updated }
//   PUT /ledger  (signed in) { manual, assign } -> { updated }
//
// auto entry:   { id: "os-<tx>", date (ISO), num, finish ("Base"|"Foil"|"Serialized"|"Cracked Ice 1/1"), sol, usd|null,
//                 tx, goals: [ids of goals that wanted this card/finish when it was bought] }
// manual entry: { id, date "YYYY-MM-DD", type "buy"|"sell"|"cost" (fees, supplies, redemption), kind "physical"|"digital", num|null, finish|null, qty,
//                 price, cur "USD"|"SOL", usd, fees (USD), goal|null, copy (custom set copy id)|null,
//                 sets (sales: how many sets), item (pack, box, … when not a card or a set), market, note,
//                 trade, val, who (trades only: trade id, value at trade time in USD, who it was with) }
// rates:        { "<marketplace>": percent }   Stephen's adjusted fee rates (e.g. Whatnot commission)
// assign:       { "<auto id>": { goal: id|null, hidden: bool, copy: id|null } }   Stephen's goal choice for an auto entry, or hide it
import { signedIn } from "./goals.js";

const MAX_LEDGER_BODY = 524288, MAX_MANUAL = 2000, MAX_AUTO = 5000;
const FIN = ["Base", "Foil", "Serialized", "Cracked Ice 1/1"];
const TRADE = /^t[a-z0-9]{1,20}$/;
const ID = /^[a-z0-9-]{1,100}$/i, GOAL = /^[a-z0-9]{1,20}$/, COPY = /^c[a-z0-9]{1,15}$/, DAY = /^\d{4}-\d{2}-\d{2}$/;
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const str = (v, max) => String(v == null ? "" : v).trim().slice(0, max);

// Does a bought finish satisfy a goal card's wanted finish? (same rules as Swamp Watch's alerts)
export function finishFits(bought, want) {
  if (want === "Base" || want === "Foil") return bought === want;   // promo cards
  if (want === "any") return bought === "Foil" || bought === "Serialized" || bought === "Cracked Ice 1/1";
  if (want === "Serialized") return bought === "Serialized";
  if (want === "Ice") return bought === "Cracked Ice 1/1";
  return false;
}

export function cleanManual(list) {
  if (!Array.isArray(list) || list.length > MAX_MANUAL) return null;
  const out = [], ids = new Set();
  for (const e of list) {
    if (!e || typeof e !== "object") return null;
    const id = str(e.id, 100);
    if (!ID.test(id) || ids.has(id) || !DAY.test(String(e.date || ""))) return null;
    if (!["buy", "sell", "cost"].includes(e.type) || !["physical", "digital"].includes(e.kind) || !["USD", "SOL"].includes(e.cur)) return null;
    const promo = /^prm-0[1-8]$/.test(String(e.num));   // ApeFest promo cards (Dec 25)
    const n = e.num == null || e.num === "" ? null : promo ? String(e.num) : num(e.num, 1, 120);
    if (e.num != null && e.num !== "" && (n === null || (!promo && !Number.isInteger(n)))) return null;
    const finish = e.finish == null || e.finish === "" ? null : e.finish;
    if (finish !== null && !FIN.includes(finish)) return null;
    const qty = num(e.qty, 1, 999), price = num(e.price, 0, 1e7), usd = num(e.usd, 0, 1e9), fees = num(e.fees || 0, 0, 1e7);
    const sets = num(e.sets || 0, 0, 99), goal = e.goal == null || e.goal === "" ? null : String(e.goal), copy = e.copy == null || e.copy === "" ? null : String(e.copy);
    if (!Number.isInteger(qty) || price === null || usd === null || fees === null || !Number.isInteger(sets) || (goal !== null && !GOAL.test(goal)) || (copy !== null && !COPY.test(copy))) return null;
    // Trades (Dec 26): each card given is a "sell" and each card received a "buy", linked by trade id; val = that card's
    // value at trade time (USD, all copies), so the trade's paper result can be shown
    const trade = e.trade == null || e.trade === "" ? null : String(e.trade), val = e.val == null || e.val === "" ? null : num(e.val, 0, 1e9);
    if ((trade !== null && !TRADE.test(trade)) || (e.val != null && e.val !== "" && val === null)) return null;
    ids.add(id);
    const rec = { id, date: e.date, type: e.type, kind: e.kind, num: n, finish, qty, price, cur: e.cur, usd, fees, goal, copy, sets, item: str(e.item, 40), market: str(e.market, 40), note: str(e.note, 200) };
    if (trade) { rec.trade = trade; rec.val = val; rec.who = str(e.who, 40); }
    out.push(rec);
  }
  return out;
}
// Fee rates Stephen can adjust: { "<marketplace>": percent 0–30 } (e.g. Whatnot's commission drops with volume)
export function cleanRates(r) {
  if (r == null) return {};
  if (typeof r !== "object" || Array.isArray(r) || Object.keys(r).length > 12) return null;
  const out = {};
  for (const [k, v] of Object.entries(r)) { const n = num(v, 0, 30); if (!/^[A-Za-z /]{1,20}$/.test(k) || n === null) return null; out[k] = n; }
  return out;
}
export function cleanAssign(a) {
  if (!a || typeof a !== "object" || Array.isArray(a)) return null;
  const out = {}; let n = 0;
  for (const [k, v] of Object.entries(a)) {
    if (++n > MAX_AUTO || !ID.test(k) || !v || typeof v !== "object") return null;
    const goal = v.goal == null || v.goal === "" ? null : String(v.goal);
    const copy = v.copy == null || v.copy === "" ? null : String(v.copy);
    if ((goal !== null && !GOAL.test(goal)) || (copy !== null && !COPY.test(copy))) return null;
    out[k] = { goal, hidden: !!v.hidden, copy };
  }
  return out;
}

// From Swamp Watch: one of Stephen's OpenSea purchases. Returns true if it was new.
export async function logBuy(env, b) {
  if (!b || typeof b !== "object") return false;
  const tx = str(b.tx, 120), n = num(b.num, 1, 120), sol = num(b.sol, 0, 1e7), usd = b.usd == null ? null : num(b.usd, 0, 1e9);
  if (!/^[A-Za-z0-9:_-]{4,120}$/.test(tx) || n === null || !Number.isInteger(n) || sol === null || !FIN.includes(b.finish)) return false;
  const date = new Date(Number(b.time) * 1000 || Date.now()).toISOString(), id = "os-" + tx.replace(/[^A-Za-z0-9-]/g, "").slice(0, 90);
  const rec = (await env.PHYS.get("owner:ledger:auto", "json")) || { auto: [] };
  if (rec.auto.some(e => e.id === id)) return false;
  const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] };
  const goals = g.goals.filter(goal => goal.cards.some(c => c.num === n && finishFits(b.finish, c.finish))).map(goal => goal.id);
  rec.auto.push({ id, date, num: n, finish: b.finish, sol, usd, tx, goals });
  if (rec.auto.length > MAX_AUTO) rec.auto = rec.auto.slice(-MAX_AUTO);
  await env.PHYS.put("owner:ledger:auto", JSON.stringify(rec));
  return true;
}

export async function handleLedger(req, env, json, readBody) {
  if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
  if (req.method === "GET") {
    const a = (await env.PHYS.get("owner:ledger:auto", "json")) || { auto: [] };
    const m = (await env.PHYS.get("owner:ledger", "json")) || { manual: [], assign: {}, updated: null };
    return json({ auto: a.auto, manual: m.manual, assign: m.assign, rates: m.rates || {}, updated: m.updated }, 200, { "Cache-Control": "no-store" });
  }
  if (req.method === "PUT") {
    const b = await readBody(req, MAX_LEDGER_BODY); if (!b) return json({ error: "bad body" }, 400);
    const manual = cleanManual(b.manual), assign = cleanAssign(b.assign || {}), rates = cleanRates(b.rates);
    if (!manual || !assign || !rates) return json({ error: "bad ledger" }, 400);
    const prev = await env.PHYS.get("owner:ledger", "json");
    if (prev && JSON.stringify([prev.manual, prev.assign, prev.rates || {}]) === JSON.stringify([manual, assign, rates])) return json({ updated: prev.updated });
    const updated = new Date().toISOString();
    await env.PHYS.put("owner:ledger", JSON.stringify({ manual, assign, rates, updated }));
    return json({ updated });
  }
  return json({ error: "method" }, 405);
}
