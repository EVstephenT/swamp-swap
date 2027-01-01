// Mudvisor (Dec 26; "Ask Swamp Swap" until Dec 31): card-name matching (shortened names, nicknames, typos), the data sent, the answer shown,
// errors. Runs the real store code in memory; Claude's API is faked.
const { sleep, nftsFrom, loadFixture, fakeFetch, fakeStore, fakePasskey, open, check, done } = require("./lib");

const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY";
const [inv] = loadFixture();
const wa = nftsFrom(inv);
const prices = {}, items = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = n / 1000; prices[n + "|Foil"] = n / 100; }
const usd = base => async (u, o) => u.includes("coingecko") ? { ok: true, status: 200, json: async () => ({ solana: { usd: 50 } }) } : base(u, o);

(async () => {
  const st = await fakeStore("https://store.test");
  const physCards = {}; for (let n = 1; n <= 120; n++) { physCards[n + "|Base"] = { v: 2, low: 2, venue: "grimys", basis: "lowest_listing" }; physCards[n + "|Foil"] = { v: 20, low: 20, venue: "ebay", basis: "sales" }; }
  const physical = { updated: new Date().toISOString(), cards: physCards, urls: {}, promos: { "prm-02": { name: "The Joyride", v: 159.5, low: 160.59, venue: "p2p", url: null, thumb: null } }, sealed: {} };
  const fetch = st.wrap(usd(fakeFetch({ wallets: { [ME]: wa }, prices, items, physical })));
  // Claude's API, as the store calls it (Node's fetch inside the store code)
  const claude = [];
  let reply = { status: 200, body: { model: "claude-sonnet-5-6", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ verdict: "Yes, give #60 Elevator Ride + #82 Neon Cowboy.", tone: "good", table: { columns: ["You give", "Value"], rows: [["#60 Elevator Ride · Base", "$73.41"], ["#82 Neon Cowboy · Base", "$60.00"]] }, notes: ["No spare of #61 The Lowrider."] }) }], usage: { input_tokens: 18000, output_tokens: 700 } } };
  const nodeFetch = globalThis.fetch;
  const site = { "/prices.json": { updated: "x", prices }, "/physical.json": physical, "/market.json": { updated: "2026-12-26T20:47:00Z", today: "2026-12-26", historyFrom: "2026-11-26", floorsFrom: "2026-12-26", totals: { d1: { sales: 103, sol: 30 } }, cards: { "60|Base": { floor: 0.06, d1: { sales: 2, avg: 0.6, low: 0.5, high: 0.7 } } } } };
  globalThis.fetch = async (u, o) => {
    if (String(u).startsWith("https://api.anthropic.com/")) { claude.push(JSON.parse(o.body)); return { ok: reply.status < 400, status: reply.status, json: async () => reply.body }; }
    if (String(u).startsWith("https://swamp.onehundred8.com/")) { const b = site[new URL(u).pathname]; return { ok: !!b, status: b ? 200 : 404, json: async () => b }; }
    if (String(u).includes("coingecko")) return { ok: true, status: 200, json: async () => ({ solana: { usd: 50 } }) };
    return nodeFetch(u, o);
  };

  const pk = fakePasskey();
  const p = await open(`https://x.test/swap/?signin&c=${ME}`, { fetch, store: st.url, passkey: pk }).ready(1300);
  const G = () => p.d.querySelector("#goals");
  const click = sel => { const e = p.d.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); };
  p.d.querySelector("#ctab-goals").click();
  click("#gSignIn"); await sleep(200);
  p.d.querySelector("#gSetupIn").value = await st.setupCode(); click("#gSetupGo"); await sleep(600);

  console.log("card names: shortened, nicknamed, misspelled");
  const men = q => JSON.parse(p.w.eval(`JSON.stringify(askMentions(${JSON.stringify(q)}))`));
  const ids = q => men(q).map(m => m.ids.join("/"));
  const joy = men("i'm looking to trade The Joyride promo for two of these in base set, doesn't matter which: elevator ride, lowrider, sewer hoard, neon cowboy");
  check(JSON.stringify(joy.map(m => m.ids[0])) === JSON.stringify(["prm-02", 60, 61, 81, 82].sort((a, b) => joy.findIndex(m => m.ids[0] === a) - joy.findIndex(m => m.ids[0] === b))) && joy.length === 5, "the Joyride message: PRM-02, #60, #61 The Lowrider, #81, #82", joy.map(m => [m.text, m.ids, m.how]));
  check(men("lowrider").some(m => m.ids[0] === 61 && m.how === "name"), "\"lowrider\" (no \"The\") = #61 The Lowrider");
  check(ids("is gary worth it").includes("49"), "\"gary\" = #49 Good Boy Gary (part of the name)");
  check(men("elevater ride").some(m => m.ids[0] === 60 && m.how === "close spelling"), "\"elevater ride\" (typo) = #60 Elevator Ride");
  check(ids("what about #61 and card 120").join() === "61,120", "#61 and card 120 by number", men("what about #61 and card 120"));
  check(ids("prm 2 or PRM-08").join() === "prm-02,prm-08", "PRM numbers");
  check(men("away game").some(m => m.ids.includes(37) && m.ids.includes("prm-01")), "\"away game\": both #37 and the PRM-01 promo listed");
  check(ids("Fear & Loathing").join() === "prm-07" && ids("fear and loathing").join() === "prm-07", "\"&\" or \"and\" both match Fear & Loathing");
  check(ids("base: #120, 84, 106 foil: #21, 85,88, 38").join() === "120,21,84,106,85,88,38", "a list of numbers: all seven cards", ids("base: #120, 84, 106 foil: #21, 85,88, 38"));
  check(ids("#21, 3 copies for $85, 88 each").join() === "21", "amounts and quantities after a card number aren't cards", ids("#21, 3 copies for $85, 88 each"));
  check(men("I still have a few to sell, would you trade?").length === 0, "ordinary words (still, trade, would) don't match cards");

  console.log("asking");
  p.w.eval('state.g.view = "ask"; renderGoals()'); await sleep(200);
  check(/Ask Mudvisor/.test(G().textContent) && p.d.querySelector("#askQ") && /Daily market report/.test(G().textContent), "Mudvisor: question box and the report placeholder");
  p.d.querySelector("#askQ").value = "Can I trade the Joyride promo for a lowrider and neon cowboy?";
  click("#askGo");
  check(/Thinking/.test(G().textContent), "while waiting: Thinking…", G().textContent.slice(0, 400));
  await sleep(600);
  check(/isn't switched on yet/.test(G().textContent) && claude.length === 0, "no key in Cloudflare yet: says Mudvisor isn't switched on, Claude not called", [claude.length, G().textContent.slice(300, 900), st.calls.filter(c => /ask/.test(c.url)).length]);
  st.env.ANTHROPIC_API_KEY = "sk-test";
  click("#askGo"); await sleep(800);
  const sent = claude[0], ctx = sent && JSON.parse(sent.messages[0].content.split("\n")[1]);
  check(sent && /lowrider/.test(sent.messages[0].content) && ctx.cards.length === 120 && ctx.promos.length === 8 && ctx.solUsd === 50, "question + data for all 120 cards, 8 promos, SOL rate sent");
  const r61 = ctx.cards.find(c => c[0] === 61), exp = p.w.eval(`spareEither(digCount(61, "Base"), physOf(61).b, true, true)`);
  check(r61[1] === "The Lowrider" && r61[6].B === exp && r61[9].B.askSol === 0.061 && r61[9].B.ask === 3.05 && r61[8].B.ask === 2 && r61[8].B.sold === undefined && r61[8].F.sold === 20, "#61 row: name, spare Base (Main Collection rule); an asking price is never sent as sold", r61);
  check(ctx.mentions.some(m => m.ids[0] === 61) && /Understood as:.*lowrider.*#61 The Lowrider/.test(G().textContent), "matched names sent and shown (\"lowrider → #61 The Lowrider\")");
  check(/Yes, give #60 Elevator Ride/.test(G().textContent) && p.d.querySelectorAll(".askans tr").length === 3 && /No spare of #61/.test(G().textContent), "answer: verdict, table, notes");
  check(/18\.0k tokens in, 0\.7k out ≈ 4\.3¢/.test(G().textContent), "token use and cost shown", p.d.querySelector(".askcost") && p.d.querySelector(".askcost").textContent);
  check(!st.calls.some(c => c.method === "PUT" && /\/ask/.test(c.url)) && st.calls.filter(c => /\/ask$/.test(c.url)).every(c => c.method === "POST"), "only POST /ask; nothing saved");
  reply = { status: 400, body: { type: "error", error: { type: "billing_error" } } };
  click("#askGo"); await sleep(800);
  check(/credits have run out/.test(G().textContent), "out of credits: says so");
  check(p.d.querySelector("#askQ").value === "Can I trade the Joyride promo for a lowrider and neon cowboy?", "the question stays in the box");

  console.log("daily report");
  const doc = () => JSON.parse(st.kv.get("owner:goals"));
  const inv = doc().inv, expInv = JSON.parse(p.w.eval(`JSON.stringify(gInv())`));
  check(inv && JSON.stringify(inv) === JSON.stringify(expInv) && inv.cards.length > 50, "holdings synced for the report (as this page counts them)", inv && inv.cards.length);
  const r60 = inv.cards.find(r => r[0] === 60);
  check(!r60 || r60[3][0] === p.w.eval(`spareEither(digCount(60, "Base"), physOf(60).b, true, true)`), "spares by the base set rule");
  check(/No report yet/.test(G().textContent) && p.d.querySelector("#repRun"), "no report yet: says so, with Write a new one now");
  reply = { status: 200, body: { model: "claude-sonnet-5-6", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ headline: "Prestige floors firmed up; two cheap Foils you need.", numbers: [{ value: "103", label: "sales yesterday" }], opportunities: [{ card: "#109 Fossil Record · Foil", detail: "Main Collection gap · 20% under its 7-day average", price: "0.20 SOL" }], whatnot: { ready: [{ card: "All Skulls copy #1", detail: "market ≈ $410", price: "$300" }], restock: [], priceCheck: [] }, selling: ["#86 The Convergence: 4 spares, floor up 31% this week"], moves: [{ card: "#60 Elevator Ride · Base", detail: "+12% in a day", price: "0.06 SOL" }], trends: ["Cosmic led the week"], dataNotes: ["Sales history starts Nov 26."] }) }], usage: { input_tokens: 30000, output_tokens: 2500 } } };
  claude.length = 0;
  click("#repRun");
  check(/Writing/.test(G().textContent), "writing: button says so");
  await sleep(900);
  const rq = claude[0], rctx = rq && JSON.parse(rq.messages[0].content.split("\n")[1]);
  check(rctx && rctx.holdings.cards.length === inv.cards.length && rctx.market["60|Base"].d1.sales === 2, "the report gets his holdings and the market summary");
  check(/Prestige floors firmed up/.test(G().textContent) && /Opportunities for you/.test(G().textContent) && /#109 Fossil Record/.test(G().textContent) && !/All Skulls copy #1/.test(G().textContent) && /Selling signals/.test(G().textContent) && /Cosmic led the week/.test(G().textContent), "report shows: headline, opportunities, Whatnot, selling, trends (a set copy isn't listed as ready when none is complete)");
  const repText = p.d.querySelector(".rep").textContent, order = ["Opportunities for you", "Whatnot", "Selling signals", "Price moves", "Trends"].map(t => repText.indexOf(t));
  check(order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), "sections in the agreed order: Opportunities first, then Whatnot", order);
  const opp = p.d.querySelector(".rep table tr:nth-child(2)");
  const exp109 = p.w.eval(`(() => { const d = state.C.cards.get(109) || {}, ph = physOf(109); return { f: (d.Foil || 0) + ph.f, b: (d.Base || 0) + ph.b }; })()`);
  check(opp && opp.querySelector("img.thumb") && /109/.test(p.w.eval(`artFor(109, "Foil", 256)`) ? opp.querySelector("img.thumb").getAttribute("src") === p.w.eval(`artFor(109, "Foil", 256)`) && "109" : ""), "opportunity row: the card's Foil picture (read from \"#109 … · Foil\" in an older report)");
  const own = opp && opp.querySelector(".own").textContent;
  check(own && /Base/.test(own) && /Foil/.test(own) && opp.querySelector(".own span.on").textContent.startsWith("Foil") && (exp109.f ? !/Foil none/.test(own) : /Foil none/.test(own)), "what you own of it, live, with the report's finish highlighted", own);
  check(p.w.eval(`JSON.stringify([repRef({ num: "prm-02", finish: "Base", card: "x" }), repRef({ num: "61", finish: "Serialized", card: "x" }), repRef({ card: "All Skulls copy #1" }), repRef({ card: "#61 The Lowrider · Foil" }), repRef({ card: "#80 Foil" })])`) === '[{"num":"prm-02","fin":"Base"},{"num":61,"fin":"Serialized"},null,{"num":61,"fin":"Foil"},{"num":80,"fin":"Foil"}]', "num / finish used when given; older text read only when the card's name is there (\"copy #1\" isn't card #1)", p.w.eval(`JSON.stringify([repRef({ card: "All Skulls copy #1" })])`));
  check(p.w.eval(`repRef({ num: "", finish: "", card: "All Skulls copy" })`) === null, "a row that isn't a card: no picture");
  check(/≈ 8\.5¢/.test(G().textContent), "cost shown", p.d.querySelector(".rep .askcost") && p.d.querySelector(".rep .askcost").textContent);
  click("#repRun"); await sleep(600);
  check(/less than 2 hours ago/.test(G().textContent) && claude.length === 1, "again right away: refused, nothing spent");
  done("ask");
})();
