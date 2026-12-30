// Tests for the private P/L ledger: auto OpenSea buys from Swamp Watch (logBuy), manual entries and goal choices from the
// page, sign-in required, validation, and the two keys never overwriting each other. Run: npm test (in store/).
import { handle } from "../src/index.js";
import { logBuy, cleanManual, finishFits } from "../src/ledger.js";
import { webcrypto as wc } from "node:crypto";

let fails = 0;
const check = (ok, msg, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) { fails++; if (detail !== undefined) console.log("       ", JSON.stringify(detail).slice(0, 300)); } };
const kv = () => { const m = new Map(); return { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } }; };
const env = { PHYS: kv(), RP_ID: "onehundred8.com", ORIGIN: "https://swamp.onehundred8.com" };
const call = async (method, path, body, token) => {
  const r = await handle(new Request("https://store.example" + path, { method, headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: body === undefined ? undefined : JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json().catch(() => null) };
};
// A session token made the way the store makes them (it signs with its own key, kept in KV)
const b64u = bytes => Buffer.from(bytes).toString("base64url");
async function session() {
  await call("POST", "/auth/options", { purpose: "login" });   // makes the store's signing key
  const key = await wc.subtle.importKey("raw", new TextEncoder().encode(env.PHYS.m.get("owner:signkey")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const body = `s.${Math.floor(Date.now() / 1000) + 3600}.${b64u(wc.getRandomValues(new Uint8Array(16)))}`;
  return body + "." + b64u(new Uint8Array(await wc.subtle.sign("HMAC", key, new TextEncoder().encode(body))));
}

env.PHYS.m.set("owner:goals", JSON.stringify({ goals: [
  { id: "tarot", name: "Tarot run", alerts: true, sets: null, cards: [{ num: 103, finish: "any", target: null }, { num: 106, finish: "Ice", target: null }], missing: [], left: {} },
  { id: "arcana", name: "Arcana foils", alerts: false, sets: 3, cards: [{ num: 103, finish: "any", target: null }, { num: 118, finish: "Serialized", target: null }], missing: [], left: {} }
] }));

console.log("finish rules");
check(finishFits("Foil", "any") && finishFits("Serialized", "any") && finishFits("Cracked Ice 1/1", "any") && !finishFits("Base", "any"), "any foil = Foil, Serialized or Cracked Ice");
check(finishFits("Serialized", "Serialized") && !finishFits("Cracked Ice 1/1", "Serialized") && finishFits("Cracked Ice 1/1", "Ice") && !finishFits("Serialized", "Ice"), "Serialized and Cracked Ice goals");

console.log("auto buys (from Swamp Watch)");
check((await logBuy(env, { tx: "5xTx1abc", num: 103, finish: "Foil", sol: 0.5, usd: 61.2, time: 1798160000 })).added === true, "logs a buy");
check((await logBuy(env, { tx: "5xTx1abc", num: 103, finish: "Foil", sol: 0.5, usd: 61.2, time: 1798160000 })).added === false, "the same transaction twice is logged once");
await logBuy(env, { tx: "5xTx2def", num: 118, finish: "Serialized", sol: 3, usd: 367.5, time: 1798160100 });
await logBuy(env, { tx: "5xTx3ghi", num: 50, finish: "Base", sol: 0.02, usd: null, time: 1798160200 });
check(!(await logBuy(env, { tx: "bad tx!", num: 5, finish: "Foil", sol: 1 })).added && !(await logBuy(env, { tx: "5xTx4", num: 121, finish: "Foil", sol: 1 })).added && !(await logBuy(env, { tx: "5xTx5", num: 5, finish: "Gold", sol: 1 })).added, "bad buys refused (transaction, card, finish)");
const auto = JSON.parse(env.PHYS.m.get("owner:ledger:auto")).auto;
check(auto.length === 3 && auto[0].id === "os-5xTx1abc" && auto[0].date === new Date(1798160000 * 1000).toISOString() && auto[0].sol === 0.5 && auto[0].usd === 61.2, "auto entry: id from the transaction, date, SOL and USD", auto[0]);
check(JSON.stringify(auto[0].goals) === JSON.stringify(["tarot", "arcana"]) && JSON.stringify(auto[1].goals) === JSON.stringify(["arcana"]) && !auto[2].goals.length, "goals that wanted the card/finish are noted (#103 foil: both; #118 Serialized: Arcana; #50 Base: none)");

console.log("page: GET / PUT /ledger");
check((await call("GET", "/ledger")).status === 401 && (await call("PUT", "/ledger", { manual: [], assign: {} })).status === 401, "needs signing in");
const tok = await session();
let r = await call("GET", "/ledger", undefined, tok);
check(r.status === 200 && r.body.auto.length === 3 && Array.isArray(r.body.manual) && !r.body.manual.length, "signed in: auto buys and (empty) manual list");
const sale = { id: "m1", date: "2026-12-30", type: "sell", kind: "physical", num: null, finish: null, qty: 1, price: 250, cur: "USD", usd: 250, fees: 32.5, goal: "tarot", sets: 1, market: "eBay", note: "PSA sleeves" };
const pbuy = { id: "m2", date: "2026-12-26", type: "buy", kind: "physical", num: 106, finish: "Foil", qty: 2, price: 40, cur: "USD", usd: 40, fees: 5, goal: "tarot", sets: 0, market: "Card show", note: "" };
r = await call("PUT", "/ledger", { manual: [sale, pbuy], assign: { "os-5xTx1abc": { goal: "tarot" }, "os-5xTx3ghi": { hidden: true } } }, tok);
check(r.status === 200 && r.body.updated, "saves manual entries and goal choices");
r = await call("GET", "/ledger", undefined, tok);
check(r.body.manual.length === 2 && r.body.manual[0].fees === 32.5 && r.body.manual[0].sets === 1 && r.body.assign["os-5xTx1abc"].goal === "tarot" && r.body.assign["os-5xTx3ghi"].hidden === true, "reads them back", r.body);
const before = env.PHYS.m.get("owner:ledger");
r = await call("PUT", "/ledger", { manual: [sale, pbuy], assign: { "os-5xTx1abc": { goal: "tarot" }, "os-5xTx3ghi": { hidden: true } } }, tok);
check(env.PHYS.m.get("owner:ledger") === before, "unchanged save uses no KV write");
await logBuy(env, { tx: "5xTx6jkl", num: 103, finish: "Foil", sol: 0.6, usd: 70, time: 1798170000 });
r = await call("GET", "/ledger", undefined, tok);
check(r.body.auto.length === 4 && r.body.manual.length === 2, "a new auto buy doesn't touch manual entries (separate keys)");

console.log("validation");
for (const [bad, why] of [
  [{ ...sale, type: "trade" }, "type"], [{ ...sale, date: "Dec 30" }, "date"], [{ ...sale, num: 121 }, "card 121"], [{ ...sale, finish: "Gold" }, "finish"],
  [{ ...sale, qty: 0 }, "quantity 0"], [{ ...sale, price: -1 }, "negative price"], [{ ...sale, cur: "EUR" }, "currency"], [{ ...sale, goal: "Bad Goal" }, "goal id"]
]) check(cleanManual([bad]) === null, `refused: ${why}`);
check(cleanManual([sale, { ...pbuy, id: "m1" }]) === null, "refused: same id twice");
console.log("trades (Dec 26)");
{
  const gave = { ...sale, id: "tA1", type: "sell", market: "Trade", trade: "tabc", val: 73.41, who: "@chatbuddy" };
  const got = { ...pbuy, id: "tA2", type: "buy", num: "prm-02", finish: "Base", market: "Trade", trade: "tabc", val: 159.5, who: "@chatbuddy" };
  const ok = cleanManual([gave, got]);
  check(ok && ok[0].trade === "tabc" && ok[0].val === 73.41 && ok[1].num === "prm-02" && ok[1].who === "@chatbuddy", "trade sides kept: trade id, value at trade time, who");
  check(cleanManual([sale])[0].trade === undefined, "ordinary entries unchanged");
  check(cleanManual([{ ...gave, trade: "bad id" }]) === null && cleanManual([{ ...gave, val: -5 }]) === null, "refused: bad trade id, negative value");
}

check(cleanManual([{ ...pbuy, num: "prm-03", finish: "Base" }])[0].num === "prm-03" && cleanManual([{ ...pbuy, num: "prm-09", finish: "Base" }]) === null, "P/L entries can be ApeFest promo cards (prm-01..08)");
check(cleanManual([{ ...sale, type: "cost", item: "Redemption fee" }])[0].type === "cost" && cleanManual([{ ...pbuy, num: null, item: "Mudwater Pack" }])[0].item === "Mudwater Pack", "cost entries and items (packs) are allowed");
r = await call("PUT", "/ledger", { manual: [sale], assign: {}, rates: { Whatnot: 6.5 } }, tok);
check(r.status === 200 && (await call("GET", "/ledger", undefined, tok)).body.rates.Whatnot === 6.5, "fee rates are saved");
check((await call("PUT", "/ledger", { manual: [sale], assign: {}, rates: { Whatnot: 45 } }, tok)).status === 400, "fee rate over 30% refused");
check(cleanManual([{ ...sale, copy: "c2" }])[0].copy === "c2" && cleanManual([sale])[0].copy === null && cleanManual([{ ...sale, copy: "Copy 2" }]) === null, "manual entries can name a copy (c…), or none");
console.log("hand-entered details, edits to automatic buys, two devices (Dec 28)");
const ebay = { id: "m9", date: "2026-12-28", type: "buy", kind: "physical", num: "prm-07", finish: "Base", qty: 1, price: 220, cur: "USD", usd: 220, fees: 18.43, tax: 18.43, goal: null, base: true, copy: null, sets: 0, item: "", market: "eBay", note: "offer accepted", mkt: 280, ref: "https://www.ebay.com/itm/1", phys: true, way: true };
const [c9] = cleanManual([ebay]);
check(c9.tax === 18.43 && c9.mkt === 280 && c9.base && c9.phys && c9.way && c9.ref === ebay.ref && c9.note === "offer accepted", "tax, market price, Main Collection, on the way, order link and note are kept", c9);
check(!("tax" in cleanManual([{ ...ebay, tax: "", mkt: null, ref: "", base: false, phys: false, way: false }])[0]) && cleanManual([{ ...ebay, tax: 50 }]) === null && cleanManual([{ ...ebay, mkt: "abc" }]) === null, "left out when empty; tax above the fees total or a bad number is refused");
check(!("base" in cleanManual([{ ...ebay, goal: "tarot" }])[0]), "a buy for a custom set isn't also a Main Collection buy");
r = await call("GET", "/ledger", undefined, tok); let seen = r.body.updated;
await new Promise(z => setTimeout(z, 5));   // the next save gets a later time
r = await call("PUT", "/ledger", { manual: [sale, ebay], assign: { "os-5xTx1abc": { note: "gift for Sam", usd: 25.5, fees: 2, hidden: false } }, seen }, tok);
check(r.status === 200, "saving with the version it last read"); const newer = r.body.updated;
r = await call("GET", "/ledger", undefined, tok); const as = r.body.assign["os-5xTx1abc"];
check(as.note === "gift for Sam" && as.usd === 25.5 && as.fees === 2 && !("goal" in as) && r.body.auto.find(e => e.id === "os-5xTx1abc").usd !== 25.5, "his note and figures sit beside the logged buy, which stays as it was", as);
r = await call("PUT", "/ledger", { manual: [sale], assign: {}, seen }, tok);
check(r.status === 409 && r.body.manual.length === 2 && r.body.updated === newer, "saved from another device meanwhile: refused, with the current ledger");
check((await call("PUT", "/ledger", { manual: [{ ...sale, type: "trade" }], assign: {} }, tok)).status === 400, "bad ledger → 400");
check(cleanManual([{ ...sale, market: "x".repeat(80), note: "y".repeat(300) }])[0].market.length === 40, "long text is trimmed");

console.log("shared costs of opened packs (Dec 29)");
{
  const pot = { ...sale, id: "o1-0-a", type: "cost", kind: "physical", num: null, finish: null, qty: 1, price: 40.69, cur: "USD", usd: 40.69, fees: 0, goal: null, copy: null, sets: 0, order: "o1", packs: 0, who: "x", pot: true, market: "Whatnot", item: "Opened packs" };
  const split = { ...pot, id: "sp1", type: "split", price: 0, usd: 0, order: undefined, pot: undefined, packs: undefined, market: "", item: "Shared costs", pots: [{ name: "Sealed boxes", ids: ["op"], cost: 800, cu: 107, given: [["g1", 85, 60.01]] }, { name: "Whatnot", ids: ["o1-0-a"], cost: 40.69, cu: 3, given: [] }], cards: [[84, "Base", 1, 700, 0], ["prm-01", "Base", 2, 30.5, 1], [1, "Base", 5, 50.18, -1]] };
  const one = x => cleanManual([x]), bad = (o, why) => check(one({ ...split, ...o }) === null, "refused: " + why);
  let r = one(pot); check(r && r[0].pot === true && r[0].packs === 0 && r[0].market === "Whatnot", "an order of opened packs keeps its mark", r); check(one({ ...pot, type: "buy" }) === null && one({ ...pot, order: undefined }) === null, "only on an order's cost line");
  r = one(split); check(r && r[0].cards.length === 3 && r[0].pots[0].given[0][2] === 60.01 && r[0].pots[1].cu === 3, "locked costs are kept", r); check(JSON.stringify(one(r[0])) === JSON.stringify(r), "saving it again changes nothing");
  bad({ cards: [[84, "Base", 1, 700.01, 0], ...split.cards.slice(1)] }, "a cent off"); bad({ usd: 5, price: 5 }, "with money of its own"); bad({ cards: [[121, "Base", 1, 700, 0], ...split.cards.slice(1)] }, "no such card"); bad({ cards: [[84, "Serialized", 1, 700, 0], ...split.cards.slice(1)] }, "not a physical finish");
  bad({ cards: [[84, "Base", 1, 700, 2], ...split.cards.slice(1)] }, "a pot that isn't there"); bad({ pots: [split.pots[0], { ...split.pots[1], ids: ["op"] }] }, "one entry in two pots"); bad({ pots: [] }, "no pots"); bad({ cards: null }, "no cards"); bad({ cuv: -1 }, "a negative price"); check(one({ ...split, cuv: 0.5 })[0].cuv === 0.5, "his own price for commons is kept");
}

console.log("Main Collection first (Dec 27)");
{
  const e2 = { PHYS: kv(), RP_ID: env.RP_ID, ORIGIN: env.ORIGIN }; e2.PHYS.m.set("owner:signkey", env.PHYS.m.get("owner:signkey"));
  const T0 = 1798390000, iso = t => new Date(t * 1000).toISOString();
  const skulls = { id: "skulls", name: "All Skulls", cards: [{ num: 116, finish: "any" }, { num: 50, finish: "any" }, { num: 23, finish: "any" }] };
  e2.PHYS.m.set("owner:goals", JSON.stringify({ goals: [skulls], invAt: iso(T0), inv: { cards: [[116, [7, 0, 0, 0], [0, 0], [6, 0, 0, 0]], [50, [1, 1, 0, 0], [0, 0], [0, 0, 0, 0]], [23, [1, 0, 0, 0], [0, 1], [0, 0, 0, 0]]] } }));
  const buy = (tx, num, finish, t) => logBuy(e2, { tx, num, finish, sol: 0.3463, usd: 20.97, time: t });
  let b = await buy("skull116a", 116, "Foil", T0 + 60);
  check(b.added && b.base === true, "his first #116 Foil (7 Base, no Foil): fills the Main Collection", b);
  check((await buy("skull116a", 116, "Foil", T0 + 60)).base === true, "asked again: same answer");
  check((await buy("skull116b", 116, "Foil", T0 + 120)).base === false, "a second one: for the custom set");
  check((await buy("x50aaaa", 50, "Foil", T0 + 60)).base === false && (await buy("x23aaaa", 23, "Foil", T0 + 60)).base === false, "he already has a digital Foil, or a physical one: not a gap");
  check((await buy("x50ssss", 50, "Serialized", T0 + 60)).base === true, "first Serialized of a card: Main Collection too");
  const G = JSON.parse(e2.PHYS.m.get("owner:goals")); G.invAt = iso(T0 + 500); G.inv.cards = [[50, [1, 1, 0, 0], [0, 0], [0, 0, 0, 0]], [116, [7, 3, 0, 0], [0, 0], [6, 2, 0, 0]]]; e2.PHYS.m.set("owner:goals", JSON.stringify(G));
  check((await buy("late116", 116, "Foil", T0 + 400)).base === false, "holdings saved after the buy already count it (3 Foils: not a gap)");
  const call2 = async (m, path, body, token) => { const r = await handle(new Request("https://store.example" + path, { method: m, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body && JSON.stringify(body) }), e2); return { status: r.status, body: await r.json() }; };
  const pb = (tx, base, num = 23) => ({ tx, num, finish: "Foil", sol: 0.2, usd: 12, base });
  check((await call2("POST", "/ledger/buys", { buys: [pb("page1", true)] })).status === 401, "Buy button log: needs signing in");
  let q = await call2("POST", "/ledger/buys", { buys: [pb("page1", true)] }, tok);
  check(q.status === 200 && q.body.auto[0].id === "os-page1" && q.body.auto[0].base === true && q.body.auto[0].goals.join() === "skulls", "the page logs its own buy at once", q);
  const raw = e2.PHYS.m.get("owner:ledger:page"); await call2("POST", "/ledger/buys", { buys: [pb("page1", true)] }, tok); check(raw === e2.PHYS.m.get("owner:ledger:page"), "sent twice: saved once");
  check((await buy("page1", 23, "Foil", T0 + 900)).base === true, "Swamp Watch logs the same buy later: the page's answer wins");
  const g2 = (await call2("GET", "/ledger", undefined, tok)).body.auto.filter(x => x.id === "os-page1");
  check(g2.length === 1 && g2[0].base === true && g2[0].sol === 0.3463, "shown once, with Swamp Watch's price");
  await call2("POST", "/ledger/buys", { buys: [{ ...pb("skull116a", true, 116) }] }, tok);
  check((await call2("POST", "/ledger/buys", { buys: [{ ...pb("page9", true), num: 500 }] }, tok)).status === 400 && (await call2("POST", "/ledger/buys", { buys: [] }, tok)).status === 400, "bad buys → 400");
}

console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
