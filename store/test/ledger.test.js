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
check(await logBuy(env, { tx: "5xTx1abc", num: 103, finish: "Foil", sol: 0.5, usd: 61.2, time: 1798160000 }) === true, "logs a buy");
check(await logBuy(env, { tx: "5xTx1abc", num: 103, finish: "Foil", sol: 0.5, usd: 61.2, time: 1798160000 }) === false, "the same transaction twice is logged once");
await logBuy(env, { tx: "5xTx2def", num: 118, finish: "Serialized", sol: 3, usd: 367.5, time: 1798160100 });
await logBuy(env, { tx: "5xTx3ghi", num: 50, finish: "Base", sol: 0.02, usd: null, time: 1798160200 });
check(await logBuy(env, { tx: "bad tx!", num: 5, finish: "Foil", sol: 1 }) === false && await logBuy(env, { tx: "5xTx4", num: 121, finish: "Foil", sol: 1 }) === false && await logBuy(env, { tx: "5xTx5", num: 5, finish: "Gold", sol: 1 }) === false, "bad buys refused (transaction, card, finish)");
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
check((await call("PUT", "/ledger", { manual: [{ ...sale, type: "trade" }], assign: {} }, tok)).status === 400, "bad ledger → 400");
check(cleanManual([{ ...sale, market: "x".repeat(80), note: "y".repeat(300) }])[0].market.length === 40, "long text is trimmed");

console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
