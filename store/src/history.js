// Stephen's wallet history (Dec 28, 2026): what happened before Swamp Watch started logging, and every rip, pack buy and trade
// since. His page reads it from OpenSea (all events of his wallet), shows it to him first, and saves it here. Private: signed in only.
//
// owner:history = { v: 1, updated, last (unix s of the newest event read), fee (USD paid to rip one pack),
//   packs:  [{ id (asset), t, how: "buy" | "free" | "check" | "trade", sol, usd, tx, out (true: left the wallet unopened) }]
//   rips:   [{ t, tx, cards: [[asset id, card number, finish, serial, what that card was selling for then (USD) or null]] }]
//   sales:  [{ id, t, num, finish, sol, usd, tx }]   his own digital sales on OpenSea
//   groups: [{ id, who (address), t, status: "new" | "trade" | "gift" | "mine" | "redeemed", note, trade (P/L trade id),
//              out: [[asset id, card number or null for a pack, finish, value then (USD) or null, unix s]], in: [same] }] }
// Costs are worked out on the page: packs are used oldest first, and a pack's cost + the rip fee is shared over its 10 cards
// by what each was selling for then ("By what each card was worth", Stephen, Dec 28).
import { signedIn } from "./goals.js";

const FIN = ["Base", "Foil", "Serialized", "Cracked Ice 1/1"], MAX_BODY = 1500000;
const ASSET = /^[1-9A-HJ-NP-Za-km-z]{3,44}$/, TX = /^[A-Za-z0-9:_-]{4,120}$/, GID = /^x[A-Za-z0-9-]{1,40}$/, TRADE = /^t[a-z0-9]{1,20}$/;
const num = (v, lo, hi) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const time = t => Number.isInteger(t) && t > 1.6e9 && t < 4e9, money = v => v === null || num(v, 0, 1e7);
const card = n => Number.isInteger(n) && n >= 1 && n <= 120;
const all = (L, max, fn) => Array.isArray(L) && L.length <= max ? L.map(fn) : [null];

export function cleanHistory(h) {
  if (!h || typeof h !== "object") return null;
  const packs = all(h.packs, 5000, p => p && ASSET.test(p.id) && time(p.t) && ["buy", "free", "check", "trade"].includes(p.how) && money(p.sol) && money(p.usd) && (p.tx === "" || TX.test(p.tx)) ? { id: p.id, t: p.t, how: p.how, sol: p.sol, usd: p.usd, tx: p.tx, ...(p.out ? { out: true } : {}) } : null);
  const rips = all(h.rips, 5000, r => { if (!r || !time(r.t) || !TX.test(r.tx)) return null;
    const cards = all(r.cards, 60, c => Array.isArray(c) && ASSET.test(c[0]) && card(c[1]) && FIN.includes(c[2]) && typeof c[3] === "string" && c[3].length <= 12 && money(c[4]) ? c.slice(0, 5) : null);
    return cards.length && cards.every(Boolean) ? { t: r.t, tx: r.tx, cards } : null; });
  const sales = all(h.sales, 5000, s => s && ASSET.test(s.id) && time(s.t) && card(s.num) && FIN.includes(s.finish) && money(s.sol) && money(s.usd) && TX.test(s.tx) ? { id: s.id, t: s.t, num: s.num, finish: s.finish, sol: s.sol, usd: s.usd, tx: s.tx } : null);
  const item = i => Array.isArray(i) && ASSET.test(i[0]) && (i[1] === null ? i[2] === "pack" : card(i[1]) && (FIN.includes(i[2]) || i[2] === null)) && money(i[3]) && time(i[4]) ? i.slice(0, 5) : null;
  const ids = new Set(), groups = all(h.groups, 2000, g => {
    if (!g || !GID.test(g.id) || ids.has(g.id) || !ASSET.test(g.who) || !time(g.t) || !["new", "trade", "gift", "mine", "redeemed"].includes(g.status) || (g.trade != null && !TRADE.test(g.trade))) return null;
    const out = all(g.out, 500, item), inn = all(g.in, 500, item); if (![...out, ...inn].every(Boolean) || !(out.length + inn.length)) return null;
    ids.add(g.id); const note = String(g.note || "").trim().slice(0, 500);
    return { id: g.id, who: g.who, t: g.t, status: g.status, ...(note ? { note } : {}), ...(g.trade ? { trade: g.trade } : {}), out, in: inn };
  });
  if (![...packs, ...rips, ...sales, ...groups].every(Boolean) || !(h.last === 0 || time(h.last)) || !num(h.fee, 0, 1000)) return null;
  return { v: 1, last: h.last, fee: h.fee, packs, rips, sales, groups };
}

export async function handleHistory(req, env, json, readBody) {
  if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
  if (req.method === "GET") return json((await env.PHYS.get("owner:history", "json")) || { none: true, updated: null }, 200, { "Cache-Control": "no-store" });
  if (req.method !== "PUT") return json({ error: "method" }, 405);
  const b = await readBody(req, MAX_BODY), h = b && cleanHistory(b.history); if (!h) return json({ error: "bad history" }, 400);
  const prev = await env.PHYS.get("owner:history", "json");
  if (prev && (prev.updated || "") > (b.seen || "")) return json(Object.assign({ error: "changed" }, prev), 409);   // another tab or device saved since
  h.updated = new Date().toISOString(); await env.PHYS.put("owner:history", JSON.stringify(h));
  return json({ updated: h.updated });
}
