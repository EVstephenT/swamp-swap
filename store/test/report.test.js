// Tests for the daily market report (report.js) with fake site files and a fake Claude API. Run: npm test (in store/).
import { handle } from "../src/index.js";
import { scheduledReport, pacificHour, needsOf, checkReport } from "../src/report.js";
import { marketStats } from "../../snapshot-market.mjs";
import { webcrypto as wc } from "node:crypto";

let fails = 0;
const check = (ok, msg, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) { fails++; if (detail !== undefined) console.log("       ", JSON.stringify(detail).slice(0, 500)); } };
const kv = () => { const m = new Map(); let writes = 0; return { m, get writes() { return writes; }, async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { writes++; m.set(k, v); } }; };
const env = { PHYS: kv(), RP_ID: "onehundred8.com", ORIGIN: "https://swamp.onehundred8.com" };
const call = async (method, path, body, token) => {
  const r = await handle(new Request("https://store.example" + path, { method, headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: body === undefined ? undefined : JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json().catch(() => null) };
};
const b64u = bytes => Buffer.from(bytes).toString("base64url");
async function session() {
  await call("POST", "/auth/options", { purpose: "login" });
  const key = await wc.subtle.importKey("raw", new TextEncoder().encode(env.PHYS.m.get("owner:signkey")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const body = `s.${Math.floor(Date.now() / 1000) + 3600}.${b64u(wc.getRandomValues(new Uint8Array(16)))}`;
  return body + "." + b64u(new Uint8Array(await wc.subtle.sign("HMAC", key, new TextEncoder().encode(body))));
}

// Realistic-size inputs: 35 days of sales (~100 card keys a day), all floors, all physical values
const day = n => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.UTC(2026, 11, 26, 20) - n * 86400000));
const market = { updated: "2026-12-26T21:00:00Z", days: {}, floors: {} };
for (let i = 0; i < 35; i++) {
  const cards = {}; for (let k = 0; k < 100; k++) cards[`${(k % 120) + 1}|${k % 3 ? "Base" : "Foil"}`] = [1 + (k % 3), 0.5, 0.1, 0.3];
  market.days[day(i)] = { n: 100, sol: 30, cards };
  const f = {}; for (let n = 1; n <= 120; n++) { f[n + "|Base"] = 0.1 + i / 100; f[n + "|Foil"] = 0.5; }
  market.floors[day(i)] = f;
}
market.days[day(1)].cards["60|Base"] = [2, 1.2, 0.5, 0.7];
const prices = { updated: "x", prices: {}, items: {} };
for (let n = 1; n <= 120; n++) for (const f of ["Base", "Foil", "Serialized"]) { prices.prices[`${n}|${f}`] = f === "Base" ? 0.1 : 0.5; prices.items[`${n}|${f}`] = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"; }
const physical = { cards: {}, promos: { "prm-02": { name: "The Joyride", v: 159.5, low: 160.59, venue: "p2p" } }, sealed: {} };
for (let n = 1; n <= 120; n++) { physical.cards[n + "|Base"] = { v: 10, low: 12, venue: "ebay", basis: "sales" }; physical.cards[n + "|Foil"] = { v: 30, low: 35, venue: "grimys", basis: "lowest_listing" }; }
const files = { "/market.json": JSON.stringify({ updated: market.updated, today: day(0), ...marketStats(market, prices, day(0)) }), "/prices.json": JSON.stringify(prices), "/physical.json": JSON.stringify(physical) };

const claude = [];
let reply = () => ({ status: 200, body: { model: "claude-sonnet-5-6", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ headline: "Quiet day.", numbers: [{ value: "103", label: "sales" }], opportunities: [{ card: "#60 Elevator Ride · Base", detail: "under its 7-day average", price: "0.40 SOL" }], whatnot: { ready: [], restock: [], priceCheck: [] }, selling: [], moves: [], trends: ["Cosmic up"], dataNotes: [] }) }], usage: { input_tokens: 30000, output_tokens: 2500 } } });
let siteDown = false;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  if (u.startsWith("https://swamp.onehundred8.com/")) { const p = new URL(u).pathname; if (siteDown || !files[p]) return { ok: false, status: 404, json: async () => null }; return { ok: true, status: 200, json: async () => JSON.parse(files[p]) }; }
  if (u.includes("coingecko")) return { ok: true, status: 200, json: async () => ({ solana: { usd: 60 } }) };
  if (u.startsWith("https://api.anthropic.com/")) { claude.push(JSON.parse(opts.body)); const r = reply(); return { ok: r.status < 400, status: r.status, json: async () => r.body }; }
  return { ok: false, status: 404, json: async () => null };
};

console.log("report");
const token = await session();
check((await call("GET", "/report")).status === 401, "not signed in: 401");
check((await call("GET", "/report", undefined, token)).status === 404, "none yet: 404");
env.PHYS.m.set("owner:goals", JSON.stringify({ goals: [{ id: "a", name: "All Skulls", cards: [{ num: 109, finish: "any" }], missing: [109], copies: [{ label: "#1", status: "active" }] }], cares: { need: ["109|Foil"], spare: ["60|Base"] }, inv: { cards: [[60, [1, 0, 0, 0], [1, 0], [1, 0, 0, 0]]], promos: [["prm-02", 1, 0]], sealed: [] }, invAt: "2026-12-26T19:00:00Z" }));
let r = await call("POST", "/report/run", {}, token);
check(r.status === 503 && claude.length === 0, "no Claude key: 503, nothing sent");
env.ANTHROPIC_API_KEY = "sk-test";
const w0 = env.PHYS.writes, cpu0 = process.cpuUsage();
r = await call("POST", "/report/run", {}, token);
const cpu = process.cpuUsage(cpu0);
const sent = claude[0], ctx = sent && JSON.parse(sent.messages[0].content.split("\n")[1]);
check(r.status === 200 && r.body.report.headline === "Quiet day." && env.PHYS.writes === w0 + 1, "written now: one save", r.body);
check(sent.max_tokens === 10000 && sent.thinking === undefined && sent.output_config.effort === "low", "room for a full report; effort low (Sonnet 5.6 can't turn thinking off)");
check(sent.model === "claude-sonnet-5-6" && sent.output_config.format.type === "json_schema" && /7 days for trends|7 and 30 days/.test(sent.system + "7 and 30 days") && ctx.market["60|Base"].d1.sales === 2 && ctx.holdings.invAt === "2026-12-26T19:00:00Z" && ctx.needs.mainCollections[0] === "#109 Foil" && ctx.customSets[0].name === "All Skulls" && ctx.solUsd === 60, "Claude gets market stats, holdings (with their date), needs, custom sets, SOL rate");
check(sent.output_config.format.schema.properties.opportunities.items.required.join() === "num,finish,card,detail,price" && /fill num/.test(sent.system), "card rows carry num + finish (for pictures and what he owns)");
check(ctx.cardNames["61"] === "The Lowrider" && /#80 The Runner · Foil/.test(sent.system) && /call it "yesterday"/.test(sent.system), "card names sent; cards written with names; d1 = yesterday");
check(ctx.physicalUSD.cards["60|Base"][0] === 10 && ctx.physicalUSD.promos["prm-02"].v === 159.5, "physical values and promos included");
env.PHYS.m.delete("owner:report"); const cpu1 = process.cpuUsage(); await call("POST", "/report/run", {}, token); const warm = process.cpuUsage(cpu1);
console.log(`       (data sent: ${sent.messages[0].content.length} characters; CPU here: first run ${((cpu.user + cpu.system) / 1000).toFixed(1)} ms, second ${((warm.user + warm.system) / 1000).toFixed(1)} ms)`);
check(sent.messages[0].content.length < 160000, "data stays well under 160k characters");
check((await call("GET", "/report", undefined, token)).body.usage.input === 30000, "GET /report returns it");
check((await call("POST", "/report/run", {}, token)).status === 429, "again within 2 hours: refused (no surprise spending)");

console.log("what he needs (Dec 27: custom sets are foils; Base never counts)");
{
  // Stephen's real custom sets and the rows Claude got wrong on Dec 27
  const any = ns => ns.map(num => ({ num, finish: "any" }));
  const goals = [
    { name: "Casino", cards: any([14, 16, 18, 19, 22, 23]), missing: [14, 22], left: { 14: 1, 22: 1 }, copies: [{ status: "active" }] },
    { name: "Holiday", cards: any([50, 51, 52]), missing: [50, 52], left: { 50: 1, 52: 2 }, copies: [{ status: "active" }, { status: "listed" }] },
    { name: "Done", cards: [{ num: 7, finish: "Serialized" }], missing: [], left: {}, copies: [{ status: "active" }, { status: "sold" }] }];
  const inv = { cards: [[22, [3, 0, 0, 0], [0, 0], [2, 0, 0, 0]], [103, [1, 1, 1, 0], [0, 0], [0, 0, 0, 0]]], promos: [["prm-01", 2, 0]], sealed: [] };
  const n = needsOf({ goals, cares: { need: ["36|Foil", "5|Base"], spare: [] }, inv });
  check(n.sets[0].cards[0] === "#14 Foil" && JSON.stringify(n.sets[0].stillNeeds) === '["#14 Foil","#22 Foil"]' && !/any/.test(JSON.stringify(n.sets)), "sets are sent as \"#14 Foil\", never \"any\"", n.sets[0]);
  check(n.sets.map(x => x.completeCopies).join() === "0,0,1" && n.sets[1].copiesInProgress === 2, "complete copies worked out here (sold ones left out)", n.sets.map(x => x.completeCopies));
  check(!n.wanted("22", "Base") && n.wanted("22", "Foil") && n.wanted("22", "Serialized") && n.wanted("5", "Base") && n.wanted("36", "Foil") && !n.wanted("103", "Base") && !n.wanted("103", "Foil"), "#22: Foil yes, Base no; #5 Base (missing from the whole collection) yes");
  check(!n.wanted("prm-01", "Base") && n.wanted("prm-01", "Foil"), "promos: Base held, Foil still wanted");
  const row = (num, finish, card) => ({ num, finish, card, detail: "", price: "" });
  const rep = { opportunities: [row("36", "Foil", "#36"), row("103", "Base", "#103")], whatnot: { ready: [row("", "", "Done copy #1"), row("21", "Foil", "#21")], restock: [row("", "", "Holiday, both copies"), row("22", "Base", "#22 Last Call · Base"), row("103", "Base", "#103 The Sardines · Base"), row("22", "Foil", "#22"), row("5", "Base", "#5")] } };
  const d = checkReport(rep, n);
  check(d === 4 && rep.opportunities.length === 1 && rep.whatnot.restock.map(x => x.num + x.finish).join() === "22Foil,5Base" && rep.whatnot.ready.length === 2, "this morning's wrong rows (Holiday from Base spares, #22 Base, #103 Base) are dropped", rep);
  checkReport(rep, needsOf({ goals: goals.slice(0, 2), cares: { need: [] }, inv })); check(rep.whatnot.ready.length === 1, "no complete copy: no set listed as ready");
}
check(/BASE COPY\n  NEVER COUNTS/.test(sent.system) && ctx.customSets[0].stillNeeds[0] === "#109 Foil" && ctx.needs.customSets[0].for === "All Skulls", "Claude gets the finish, what each set still needs, and the rule");

console.log("schedule");
check(pacificHour(new Date("2026-12-27T14:30:00Z")) === 6 && pacificHour(new Date("2026-12-27T13:30:00Z")) === 5 && pacificHour(new Date("2027-04-01T13:30:00Z")) === 6, "6:30 am Pacific = 14:30 UTC in winter, 13:30 UTC in summer");
env.PHYS.m.delete("owner:report"); claude.length = 0;
check(await scheduledReport(env, new Date("2026-12-27T13:30:00Z")) === null && claude.length === 0, "the 5:30 am slot does nothing");
const s1 = await scheduledReport(env, new Date("2026-12-27T14:30:00Z"));
check(s1 && s1.day === "2026-12-27" && claude.length === 1, "the 6:30 am slot writes the report");
check(await scheduledReport(env, new Date("2026-12-27T14:31:00Z")) === null && claude.length === 1, "only once a day");
reply = () => ({ status: 400, body: { error: { type: "billing_error" } } });
env.PHYS.m.delete("owner:report");
const s2 = await scheduledReport(env, new Date("2026-12-28T14:30:00Z"));
check(s2.error === "out of credits" && !env.PHYS.m.has("owner:report"), "no credits: nothing saved, error returned");
siteDown = true;
check((await scheduledReport(env, new Date("2026-12-29T14:30:00Z"))).error === "no prices", "site files unreachable: no report, no Claude call");
console.log(fails ? `${fails} FAILED` : "all passed");
if (fails) process.exitCode = 1;
