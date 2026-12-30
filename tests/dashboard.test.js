// Dashboard (Stephen, Dec 28): what he holds, cost against "typical sale, after fees"; where the cost of each copy comes from.
const { open, fakeFetch, fakeStore, fakePasskey, nftsFrom, parseHoldings, sleep, check, done } = require("./lib");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY", RED = "RedRedRedRedRedRedRedRedRedRedRedRedRedRedRe", BOB = "BobBobBobBobBobBobBobBobBobBobBobBobBobBobBo";
(async () => {
  const now = Math.floor(Date.now() / 1000), t = now - 20 * 86400;
  // Digital: #60 Foil ×2 (ripped), #1 Base ×2 (one ripped, one unknown), #82 Base (trade), #84 Foil ×1 (bought twice, one sent away), #62 Foil (typical missing: floor)
  const physical = { updated: new Date().toISOString(), cards: { "60|Base": { v: 100, low: 100, basis: "lowest_listing" }, "110|Foil": { v: 50, low: 60, basis: "few_sales" }, "1|Base": { v: 1, low: 1, basis: "median_90d" }, "2|Base": { v: 6.41, low: 6.41, basis: "lowest_listing" }, "3|Base": { v: 6.41, low: 6.41, basis: "lowest_listing" }, "61|Base": { v: 40, low: 40, basis: "lowest_listing" } }, urls: {}, promos: { "prm-01": { v: 200, low: 210, basis: "lowest_listing" } }, sealed: { "booster-pack": { name: "Booster Pack", v: 50, low: 55 }, "booster-box": { name: "Booster Box", v: 700, low: 700 } } };
  const typ = { "60|Foil": [2, 9, 30, 0], "1|Base": [0.1, 20, 30, 0], "2|Base": [0.006, 20, 30, 0], "60|Base": [0.3, 9, 30, 0], "82|Base": [0.5, 4, 30, 0], "84|Foil": [1, 8, 30, 0], "62|Foil": [null, 1, 60, 0] };
  const base = fakeFetch({ wallets: { [ME]: nftsFrom(parseHoldings("60=F2;1=B2;82=B1;84=F1;62=F1")) }, prices: { "60|Foil": 3, "62|Foil": 10, "1|Base": 0.2 }, physical });
  const net = async (u, o) => typeof u !== "string" ? base(u, o) : u === "last-sales.json" ? { ok: true, status: 200, json: async () => ({ updated: "x", through: now - 600, from: 0, done: true, last: {}, typ }) } : u.includes("coingecko") ? { ok: true, status: 200, json: async () => ({ solana: { usd: 100 } }) } : u.includes("/best") || u.includes("/events/") ? { ok: true, status: 200, json: async () => ({ listings: [], asset_events: [], next: null }) } : base(u, o);
  const st = await fakeStore("https://store.test"), p = await open(`https://x.test/swap/?signin&c=${ME}`, { fetch: st.wrap(net), store: st.url, passkey: fakePasskey() }).ready(1300);
  const $ = s => p.d.querySelector(s), T = e => e ? e.textContent.replace(/\s+/g, " ").trim() : "", G = () => T($("#goals")), click = s => { const e = $(s); if (!e) throw new Error("nothing to click: " + s); e.click(); }, near = (a, b) => Math.abs(a - b) < .011;
  click("#ctab-goals"); click("#gSignIn"); await sleep(200); $("#gSetupIn").value = await st.setupCode(); click("#gSetupGo"); await sleep(600);
  const m = (id, o) => Object.assign({ id, date: "2026-12-10", type: "buy", kind: "physical", num: null, finish: null, qty: 1, price: o.usd || 0, cur: "USD", usd: 0, fees: 0, goal: null, copy: null, sets: 0, item: "", market: "", note: "" }, o);
  const manual = [m("tr1", { type: "buy", kind: "digital", num: 82, finish: "Base", usd: 30, trade: "tabc", val: 30, market: "Trade" }), m("tr2", { type: "sell", kind: "digital", num: 1, finish: "Base", usd: 30, trade: "tabc", val: 5, market: "Trade" }),
    m("p1", { num: 61, finish: "Base", usd: 20, fees: 2, market: "eBay" }), m("p2", { num: 61, finish: "Base", usd: 30, market: "eBay", date: "2026-12-20" }), m("s1", { type: "sell", num: 61, finish: "Base", usd: 50, fees: 6, market: "Whatnot", date: "2026-12-22" }), m("w1", { num: "prm-01", finish: "Base", usd: 250, fees: 10, market: "eBay", way: true }),
    m("f1", { type: "cost", item: "Redemption fee", usd: 10, note: `Redemption Dec 12 · ${RED.slice(0, 4)}…${RED.slice(-4)}` }), m("pk", { item: "Mudwater Pack", qty: 2, usd: 60 })];
  st.kv.set("owner:ledger", JSON.stringify({ manual, assign: {}, updated: "2026-12-28T00:00:00.000Z" }));
  await st.logBuy({ tx: "Buy1", num: 84, finish: "Foil", sol: 0.5, usd: 40, time: t }); await st.logBuy({ tx: "Buy2", num: 84, finish: "Foil", sol: 0.6, usd: 60, time: t + 86400 });
  // One pack at $92 + $8 rip: its cards' values decide the split. R3 redeemed, R5 traded away
  st.kv.set("owner:history", JSON.stringify({ v: 1, last: now, fee: 8, updated: "2026-12-28T00:00:00.000Z", sales: [], packs: [{ id: "P1", t, how: "buy", sol: 1, usd: 92, tx: "a" }], rips: [{ t: t + 60, tx: "r", cards: [["R1", 60, "Foil", "", 40], ["R2", 60, "Foil", "", 40], ["R3", 60, "Base", "", 10], ["R4", 1, "Base", "", 5], ["R5", 1, "Base", "", 5]] }],
    groups: [{ id: "g1", who: BOB, t: t + 5000, status: "trade", trade: "tabc", out: [["R5", 1, "Base", 5, t + 5000]], in: [["J1", 82, "Base", 30, t + 5000]] }, { id: "g2", who: RED, t: t + 9000, status: "redeemed", out: [["R3", 60, "Base", 10, t + 9000]], in: [] }, { id: "g3", who: BOB, t: t + 3 * 86400, status: "mine", out: [["B9", 84, "Foil", 50, t + 3 * 86400]], in: [] }] }));
  st.kv.set("owner:moves", JSON.stringify({ list: [{ id: "r1", to: RED, time: t + 9000, items: [{ id: "R3", name: "x", num: 60, finish: "Base", pack: false }], status: "redeemed", redeemed: "2026-12-12", arrived: null }] }));
  p.w.eval(`state.g.moves = null; state.g.ledger = null; state.g.hist = null; setPhys(61, "b", 1); setPhys(110, "f", 1); setPhys(1, "b", 3)`);

  console.log("costs, copy by copy");
  click('[data-gview="dash"]'); check($('[data-gview="dash"]').getAttribute("aria-pressed") === "true" && $('[data-gview="goals"]').getAttribute("aria-pressed") === "false", "its own tab"); await sleep(900);
  const R = (kind, num, fin, way) => JSON.parse(p.w.eval(`JSON.stringify((dashData().rows.find(r => r.kind === "${kind}" && String(r.num) === "${num}" && r.fin === "${fin}" && !!r.way === ${!!way}) || null))`));
  let x = R("digital", 60, "Foil"); check(x.n === 2 && near(x.cost, 80) && near(x.P.net, 2 * 100 * .94) && near(x.worth, 376) && near(x.gain, 296) && x.main === 1, "ripped: its share of the pack and the $8; worth = typical sale minus OpenSea's 6%", x);
  x = R("digital", 1, "Base"); check(x.n === 2 && x.known === 1 && near(x.cost, 5) && near(x.gain, 9.4 - 5), "a copy with no known cost is counted in worth, not in up or down; the one traded away is gone", x);
  x = R("digital", 82, "Base"); check(near(x.cost, 30) && x.units[0].src === "trade" && x.units.length === 1, "traded in: costs what it was worth then, once", x);
  x = R("digital", 84, "Foil"); check(x.n === 1 && near(x.cost, 60), "bought twice, one sent away: the older one went first", x);
  x = R("digital", 62, "Foil"); check(x.P.how === "floor" && near(x.P.net, 940) && x.known === 0 && x.gain === null, "too few sales: the floor, marked", x.P);
  x = R("physical", 61, "Base"); const keep = 1 - .08 - .029; check(x.n === 1 && near(x.cost, 30) && near(x.P.net, 40 * keep) && x.P.how === "asking", "physical: MudwaterCards' value minus Whatnot's 10.9%", x);
  x = R("physical", 60, "Base", true); check(x && near(x.cost, 20) && x.units[0].src === "redeem", "redeemed, on the way: its digital cost plus the fee", x);
  x = R("physical", "prm-01", "Base", true); check(x && near(x.cost, 260) && x.main === 1, "bought, not here yet: counted, and it's the Main Collection copy", x);

  console.log("the page");
  const worth = 376 + 18.8 + 47 + 94 + 940 + (40 + 50 + 3 + 100 + 200) * keep + 2 * 50 * keep, pl = 50 - 6 + 30 - (30 + 22 + 30 + 260 + 10 + 60 + 40 + 60 + 92 + 8), m$ = v => p.w.eval(`money(${v})`), cards = () => [...p.d.querySelectorAll("#goals .dtop .plcards > div")].map(T);
  check(cards()[0].includes(m$(worth)) && /14 cards, 2 sealed items/.test(cards()[0]), "worth now adds up", [cards()[0], worth]);
  check(cards()[3].includes(m$(worth + pl)), "overall = P/L's money in minus out, plus the worth", [cards()[3], worth + pl]);
  check(/Still missing/.test(G()) && /No ripped sealed box in P\/L yet/.test(G()) && /cheapest copy for sale/.test(G()), "says what's missing and how sure it is");
  check(/Ripped digital packs/.test(G()) && /Redeemed to physical/.test(G()) && /eBay/.test(G()) && /No cost logged yet/.test(G()), "where the cards came from");
  check(/Whatnot1 sale · \$50\.00 − \$6\.00 fees and shipping\$44\.00\$22\.00\+\$22\.00/.test(G()), "sales by marketplace, with the cost of the copy that went", G().match(/What you've sold.{0,200}/));
  const L = () => [...p.d.querySelectorAll(".dashrow")].map(T); check(/#60 Elevator Ride/.test(L()[0]) && /typical 2(\.0+)? SOL \(9 sales\) · floor 3/.test(L()[0]) && $(".dashrow img"), "card by card, best first, with art and both prices", L()[0]);
  click('[data-dsort="down"]'); check(L().length > 0 && L().every(l => /−\$/.test(l)), "most down"); click('[data-dsort="none"]'); check(L().some(l => /#62/.test(l)) && !L().some(l => /#82/.test(l)), "no cost yet"); click('[data-dsort="worth"]'); click('[data-dshow="extra"]'); check(!L().some(l => /#62/.test(l)) && L().some(l => /#60/.test(l)), "extras only");

  console.log("a ripped sealed box");
  p.w.eval(`state.g.ledger.manual.push(${JSON.stringify(m("bx", { item: "Mudwater Box", usd: 800 }))}, ${JSON.stringify(m("op", { type: "open", item: "Mudwater Box", from: "bx", into: "cards" }))}); setPhys(60, "b", 1); renderGoals()`);
  const a = R("physical", 110, "Foil"), b = R("physical", 60, "Base"), c = R("physical", 1, "Base"); check(near(a.cost + b.cost, 800) && near(b.cost / a.cost, 2) && a.units[0].src === "box" && c.known === 0, "its $800 goes to foils and Rare+ without a cost, by value; commons get none", [a.cost, b.cost, c]);
  check(!/No ripped sealed box/.test(G()) && /Ripped sealed boxes/.test(G()), "and the reminder goes away"); check(p.w.eval("dashData().rows.every(r => r.units.length === r.n)"), "every copy accounted for");
  p.w.eval(`setPhys(2, "b", 10); setPhys(3, "b", 1); renderGoals()`); const c2 = R("physical", 2, "Base"), c3 = R("physical", 3, "Base"), c1 = R("physical", 1, "Base"), c60 = R("physical", 60, "Base");
  check(c2.P.how === "os" && near(c2.P.net, .6 * keep) && near(c2.worth, 6 * keep), "a printed common with only asking prices: what the digital one typically sells for, minus Whatnot's fees", c2); check(c3.P.how === "asking" && near(c3.P.v, 6.41) && c1.P.how === "sales" && near(c1.P.v, 1) && near(c60.P.v, 100), "no digital sales: the asking price; printed sales win when there are some; Rare or better unchanged", [c3.P, c1.P, c60.P]);
  check(/\$5\.35 of commons and uncommons at what the same digital cards typically sell for on OpenSea/.test(G()), "and the page says so", G().match(/Physical \$.{0,200}/)); click('[data-dsort="none"]'); click('[data-dshow="all"]'); const mm = $("#dMore"); if (mm) mm.click(); check(L().some(l => /#2 .*typically sells for \$0\.60 on OpenSea · printed ones: asking \$6\.41/.test(l)), "both prices on the card's line", L().slice(0, 4));
  click('[data-gview="pl"]'); await sleep(500); check(/Spent/.test(G()), "P/L still opens"); check(p.errs.length === 0, "no page errors", p.errs); done("dashboard");
})().catch(e => { console.log("  FAIL crashed:", e); process.exit(1); });
