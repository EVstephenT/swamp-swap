// Private profit & loss ledger for Stephen's goal sets (Dec 24, 2026). He buys on OpenSea (logged automatically by
// Swamp Watch) and enters physical buys elsewhere and sales by hand. Two KV keys, each written by only one side, so the
// two can never overwrite each other:
//   owner:ledger:auto  { auto: [...] }              OpenSea buys, appended by Swamp Watch only (logBuy, service binding)
//   owner:ledger       { manual: [...], assign: {}, updated }   manual entries and goal choices, from the page only
//   owner:ledger:page  { auto: [...] }              buys made with the site's Buy button (Dec 27), logged by the page the moment
//                      they confirm; Swamp Watch's own entry for the same purchase replaces it (same id), keeping its `base`
//
//   GET /ledger  (signed in) -> { auto, manual, assign, updated }
//   PUT /ledger  (signed in) { manual, assign } -> { updated }
//   POST /ledger/buys  (signed in) { buys: [{ tx, num, finish, sol, usd, base }] } -> { auto: [the entries] }
//
// auto entry:   { id: "os-<tx>", date (ISO), num, finish ("Base"|"Foil"|"Serialized"|"Cracked Ice 1/1"), sol, usd|null,
//                 tx, goals: [ids of goals that wanted this card/finish when it was bought],
//                 base: true if it filled a Main Collection gap (his first copy of that finish), so no custom set got it (Dec 27) }
// manual entry: { id, date "YYYY-MM-DD", type "buy"|"sell"|"cost" (fees, supplies, redemption), kind "physical"|"digital", num|null, finish|null, qty,
//                 price, cur "USD"|"SOL", usd, fees (USD), goal|null, copy (custom set copy id)|null,
//                 sets (sales: how many sets), item (pack, box, … when not a card or a set), market, note,
//                 trade, val, who (trades only: trade id, value at trade time in USD, who it was with) }
//                 Added Dec 28, only kept when filled in: tax, ship (USD, already part of fees), extra (sales: what the buyer
//                 paid for shipping + tax), mkt (cheapest listed copy that day, USD each), ref (order number or link),
//                 pot (an order of opened packs whose cards aren't known: its cost is shared out by a "split" entry, Dec 29),
//                 base (a buy for the Main Collection), phys (it changed his physical counts), way (bought, not arrived yet)
// split entry:  type "split" (Dec 29): the locked costs of cards from opened packs and boxes. No money of its own.
//                 pots: [{ name, ids: [entries it covers], cost, cu (commons and uncommons), given: [[gift id, cards, cost]] }]
//                 cards: [[num, finish, qty, cost of all of them, pot index | -1 for commons and uncommons blended]]
//                 cuv: his own price for a common or uncommon (USD), if he used one
//                 cards + given must add up to the pots, to the cent
// rates:        { "<marketplace>": percent }   Stephen's adjusted fee rates (e.g. Whatnot commission)
// assign:       { "<auto id>": { goal: id|null, hidden: bool, copy: id|null } }   Stephen's goal choice for an auto entry, or hide it
//                 plus, only when he edits one (Dec 28): note, ref, usd (his figure instead of the logged one), fees (extra
//                 costs). The logged purchase itself (SOL, date, transaction) never changes. No `goal` = not chosen yet.
// Two devices (Dec 28): PUT may send seen = the `updated` it last read. If someone saved since, 409 with the current ledger,
// and the page puts its own changes on top and saves again.
// (Only if ours is newer: a read here can be up to a minute old, and must not undo what the page just saved.)
import { signedIn } from "./goals.js";

const MAX_LEDGER_BODY = 524288, MAX_MANUAL = 2000, MAX_AUTO = 5000, MAX_NOTE = 500;
const FIN = ["Base", "Foil", "Serialized", "Cracked Ice 1/1"];
const ORDER = /^o[a-z0-9]{1,20}$/, TRADE = /^t[a-z0-9]{1,20}$/;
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

const isCard = n => /^prm-0[1-8]$/.test(String(n)) || (Number.isInteger(n) && n >= 1 && n <= 120), whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi, cents = v => typeof v === "number" && num(v, 0, 1e7) !== null ? Math.round(v * 100) : null;
function cleanSplit(e) {
  const P = e.pots, C = e.cards; if (!Array.isArray(P) || !P.length || P.length > 10 || !Array.isArray(C) || C.length > 1000) return null;
  let sum = 0; const pots = [], seen = new Set();
  for (const p of P) {
    const cost = p && cents(p.cost), given = p && (p.given || []);
    if (!p || cost === null || !str(p.name, 40) || !whole(p.cu, 0, 99999) || !Array.isArray(p.ids) || !p.ids.length || p.ids.length > 500 || !p.ids.every(i => ID.test(String(i)) && !seen.has(String(i)) && seen.add(String(i))) || !Array.isArray(given) || given.length > 50) return null;
    sum += cost; for (const g of given) { const c = Array.isArray(g) ? cents(g[2]) : null; if (c === null || !ID.test(String(g[0])) || !whole(g[1], 1, 9999)) return null; sum -= c; }
    pots.push({ name: str(p.name, 40), ids: p.ids.map(String), cost: cost / 100, cu: p.cu, given: given.map(g => [String(g[0]), g[1], cents(g[2]) / 100]) });
  }
  for (const c of C) { const v = Array.isArray(c) ? cents(c[3]) : null; if (v === null || !isCard(c[0]) || !["Base", "Foil"].includes(c[1]) || !whole(c[2], 1, 999) || !whole(c[4], -1, P.length - 1)) return null; sum -= v; }
  if (e.cuv != null && (typeof e.cuv !== "number" || num(e.cuv, 0, 1e6) === null)) return null;
  return sum ? null : { ...(e.cuv != null ? { cuv: e.cuv } : {}), pots, cards: C.map(c => [c[0], c[1], c[2], cents(c[3]) / 100, c[4]]) };
}
export function cleanManual(list) {
  if (!Array.isArray(list) || list.length > MAX_MANUAL) return null;
  const out = [], ids = new Set();
  for (const e of list) {
    if (!e || typeof e !== "object") return null;
    const id = str(e.id, 100);
    if (!ID.test(id) || ids.has(id) || !DAY.test(String(e.date || ""))) return null;
    if (!["buy", "sell", "cost", "open", "gift", "split"].includes(e.type) || !["physical", "digital"].includes(e.kind) || !["USD", "SOL"].includes(e.cur)) return null;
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
    const opt = k => e[k] == null || e[k] === "" ? null : num(e[k], 0, 1e7), extras = {};
    for (const k of ["tax", "ship", "extra", "mkt"]) { const v = opt(k); if (v === null) { if (e[k] != null && e[k] !== "") return null; } else if (v) extras[k] = v; }
    if ((extras.tax || 0) + (e.type === "sell" ? 0 : extras.ship || 0) > fees + 0.011) return null;   // tax and shipping are part of fees
    if (str(e.ref, 300)) extras.ref = str(e.ref, 300);
    // Opening sealed boxes (Dec 28): from = the buy it came out of, into = "packs" (24 each, to sell) or "cards" (ripped). No money moves.
    if (e.type === "open") { if (!ID.test(String(e.from || "")) || !["packs", "cards"].includes(e.into) || usd || price || fees || !str(e.item, 40)) return null; extras.from = String(e.from); extras.into = e.into; }
    // Orders (Dec 28): one price for packs + cards, saved as buys linked by an order id; val = worth when logged, packs = in the order
    if (e.order != null) { const v = e.val == null ? null : num(e.val, 0, 1e9), k = num(e.packs || 0, 0, 999); if (!ORDER.test(String(e.order)) || trade !== null || (e.val != null && v === null) || !Number.isInteger(k)) return null; Object.assign(extras, { order: String(e.order), packs: k, ...(v !== null ? { val: v } : {}), who: str(e.who, 40) }); }
    if (e.pot) { if (e.type !== "cost" || !extras.order) return null; extras.pot = true; }
    if (e.type === "split") { const x = usd || price || fees || n !== null || goal !== null ? null : cleanSplit(e); if (!x) return null; Object.assign(extras, x); }
    // Gifts: the cards that left, no money but shipping
    if (e.type === "gift") {
      const L = Array.isArray(e.cards) && e.cards.length && e.cards.length <= 200 ? e.cards : null, ok = c => Array.isArray(c) && (/^prm-0[1-8]$/.test(String(c[0])) || (Number.isInteger(c[0]) && c[0] >= 1 && c[0] <= 120)) && FIN.includes(c[1]) && Number.isInteger(c[2]) && c[2] >= 1 && c[2] <= 999;
      if (!L || !L.every(ok) || usd || price) return null; Object.assign(extras, { cards: L.map(c => c.slice(0, 3)), who: str(e.who, 40) }); if (e.phys) extras.phys = true;
    }
    if (e.base && e.type === "buy" && goal === null) extras.base = true;
    if (e.phys && e.kind === "physical" && n !== null) extras.phys = true;
    if (e.way && e.type === "buy" && e.kind === "physical") extras.way = true;
    ids.add(id);
    const rec = { id, date: e.date, type: e.type, kind: e.kind, num: n, finish, qty, price, cur: e.cur, usd, fees, goal, copy, sets, item: str(e.item, 40), market: str(e.market, 40), note: str(e.note, MAX_NOTE), ...extras };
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
    const usd = v.usd == null || v.usd === "" ? null : num(v.usd, 0, 1e9), fees = v.fees == null || v.fees === "" ? null : num(v.fees, 0, 1e7);
    if ((v.usd != null && v.usd !== "" && usd === null) || (v.fees != null && v.fees !== "" && fees === null)) return null;
    out[k] = { ...("goal" in v ? { goal } : {}), hidden: !!v.hidden, copy, ...(str(v.note, MAX_NOTE) ? { note: str(v.note, MAX_NOTE) } : {}), ...(str(v.ref, 300) ? { ref: str(v.ref, 300) } : {}), ...(usd !== null ? { usd } : {}), ...(fees ? { fees } : {}) };
  }
  return out;
}

// Main Collection first (Stephen's rule): his first copy of a card in a finish, digital or physical, belongs to the Main Collection, so a
// buy that fills such a gap isn't a custom set's cost. The page knows this exactly for its own buys; for buys made on
// OpenSea itself it's worked out from the holdings the page last saved (inv, dated invAt) and the buys logged since.
function filledBase(rec, others, n, finish, date) {
  if (!rec.inv || !Array.isArray(rec.inv.cards) || !rec.invAt) return false;
  const k = FIN.indexOf(finish), row = rec.inv.cards.find(r => r[0] === n);
  let have = row ? (row[1][k] || 0) + (k < 2 ? row[2][k] || 0 : 0) : 0;
  if (rec.invAt > date) have -= 1;   // saved after this buy: it already counts it
  else have += others.filter(e => e.num === n && e.finish === finish && e.date > rec.invAt && e.date <= date).length;
  return have <= 0;
}
const buyId = tx => "os-" + tx.replace(/[^A-Za-z0-9-]/g, "").slice(0, 90);
const wantedBy = (rec, n, finish) => rec.goals.filter(g => g.cards.some(c => c.num === n && finishFits(finish, c.finish))).map(g => g.id);
function cleanBuy(b) {
  if (!b || typeof b !== "object") return null;
  const tx = str(b.tx, 120), n = num(b.num, 1, 120), sol = num(b.sol, 0, 1e7), usd = b.usd == null ? null : num(b.usd, 0, 1e9);
  return !/^[A-Za-z0-9:_-]{4,120}$/.test(tx) || n === null || !Number.isInteger(n) || sol === null || !FIN.includes(b.finish) ? null : { tx, n, sol, usd, finish: b.finish };
}
// From the page's Buy button. The page sends every buy of its session each time, because KV can serve a copy up to a minute old.
export async function logPageBuys(env, list) {
  if (!Array.isArray(list) || !list.length || list.length > 200) return null;
  const clean = list.map(b => { const c = cleanBuy(b); const t = Number(b && b.time); return c && Object.assign(c, { base: !!b.base, date: Number.isInteger(t) && t > 1.6e9 && t * 1000 <= Date.now() ? new Date(t * 1000).toISOString() : null }); });
  // time: a buy from before the logging started (history import)
  if (clean.some(c => !c)) return null;
  const rec = (await env.PHYS.get("owner:ledger:page", "json")) || { auto: [] }, g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] };
  const now = new Date().toISOString(), out = []; let added = false;
  for (const c of clean) {
    const id = buyId(c.tx); let e = rec.auto.find(x => x.id === id);
    if (!e) { e = { id, date: c.date || now, num: c.n, finish: c.finish, sol: c.sol, usd: c.usd, tx: c.tx, goals: wantedBy(g, c.n, c.finish), base: c.base }; rec.auto.push(e); added = true; }
    out.push(e);
  }
  if (rec.auto.length > MAX_AUTO) rec.auto = rec.auto.slice(-MAX_AUTO);
  if (added) await env.PHYS.put("owner:ledger:page", JSON.stringify(rec));
  return out;
}
// Swamp Watch's entries plus the page's: one per purchase; the page's `base` wins (it saw his holdings at that moment)
export function mergeBuys(auto, page) {
  const p = new Map(page.map(e => [e.id, e])), out = auto.map(e => p.has(e.id) ? Object.assign({}, e, { base: p.get(e.id).base }) : e), have = new Set(auto.map(e => e.id));
  return out.concat(page.filter(e => !have.has(e.id)));
}

// From Swamp Watch: one of Stephen's OpenSea purchases. Returns { added (new), base (filled a Main Collection gap) }.
export async function logBuy(env, b) {
  const c = cleanBuy(b); if (!c) return { added: false, base: false };
  const date = new Date(Number(b.time) * 1000 || Date.now()).toISOString(), id = buyId(c.tx);
  const rec = (await env.PHYS.get("owner:ledger:auto", "json")) || { auto: [] };
  const old = rec.auto.find(e => e.id === id); if (old) return { added: false, base: !!old.base };
  const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] };
  const page = ((await env.PHYS.get("owner:ledger:page", "json")) || { auto: [] }).auto, mine = page.find(e => e.id === id);
  const base = mine ? !!mine.base : filledBase(g, mergeBuys(rec.auto, page), c.n, c.finish, date);
  rec.auto.push({ id, date, num: c.n, finish: c.finish, sol: c.sol, usd: c.usd, tx: c.tx, goals: wantedBy(g, c.n, c.finish), base });
  if (rec.auto.length > MAX_AUTO) rec.auto = rec.auto.slice(-MAX_AUTO);
  await env.PHYS.put("owner:ledger:auto", JSON.stringify(rec));
  return { added: true, base };
}

export async function handleLedger(req, env, json, readBody) {
  if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
  if (new URL(req.url).pathname === "/ledger/buys") {
    if (req.method !== "POST") return json({ error: "method" }, 405);
    const b = await readBody(req, 65536), auto = b && await logPageBuys(env, b.buys);
    return auto ? json({ auto }) : json({ error: "bad buys" }, 400);
  }
  if (req.method === "GET") {
    const a = (await env.PHYS.get("owner:ledger:auto", "json")) || { auto: [] };
    const m = (await env.PHYS.get("owner:ledger", "json")) || { manual: [], assign: {}, updated: null };
    const p = (await env.PHYS.get("owner:ledger:page", "json")) || { auto: [] };
    return json({ auto: mergeBuys(a.auto, p.auto), manual: m.manual, assign: m.assign, rates: m.rates || {}, updated: m.updated }, 200, { "Cache-Control": "no-store" });
  }
  if (req.method === "PUT") {
    const b = await readBody(req, MAX_LEDGER_BODY); if (!b) return json({ error: "bad body" }, 400);
    const manual = cleanManual(b.manual), assign = cleanAssign(b.assign || {}), rates = cleanRates(b.rates);
    if (!manual || !assign || !rates) return json({ error: "bad ledger" }, 400);
    const prev = await env.PHYS.get("owner:ledger", "json");
    if (b.seen !== undefined && prev && (prev.updated || "") > (b.seen || "")) return json({ error: "changed", manual: prev.manual, assign: prev.assign, rates: prev.rates || {}, updated: prev.updated }, 409);
    if (prev && JSON.stringify([prev.manual, prev.assign, prev.rates || {}]) === JSON.stringify([manual, assign, rates])) return json({ updated: prev.updated });
    const updated = new Date().toISOString();
    await env.PHYS.put("owner:ledger", JSON.stringify({ manual, assign, rates, updated }));
    return json({ updated });
  }
  return json({ error: "method" }, 405);
}
