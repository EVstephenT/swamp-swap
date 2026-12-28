// market history (snapshot-market.mjs): sales folded per Pacific day and card + finish, de-duplicated across runs, and
// the market.json summary the daily report reads (last 1 / 7 / 30 full days, floors 1 and 7 days ago).
const { check, done } = require("./lib");
(async () => {
  process.env.OPENSEA_API_KEY = "test";
  const { saleOf, addSales, noteLast, trim, pacificDay, marketStats } = await import("../snapshot-market.mjs");
  const ev = (tx, ts, num, fin, sol, extra = {}) => ({ event_type: "sale", transaction: tx, event_timestamp: ts, nft: { identifier: "m" + tx, traits: [{ trait_type: "Card Number", value: String(num) }, { trait_type: "Finish", value: fin }, ...(extra.serial ? [{ trait_type: "Serial", value: extra.serial }] : [])] }, payment: { quantity: String(Math.round(sol * 1e9)), decimals: 9, symbol: extra.symbol || "SOL" } });
  console.log("market history");
  check(saleOf(ev("a", 1798300000, 115, "Base", 0.0108)).key === "115|Base" && Math.abs(saleOf(ev("a", 1, 115, "Base", 0.0108)).sol - 0.0108) < 1e-9, "a sale: card + finish and SOL from the event");
  check(saleOf(ev("b", 1, 62, "Serialized", 9, { serial: "1/1" })).key === "62|Cracked Ice 1/1" && saleOf(ev("c", 1, 62, "Serialized", 2, { serial: "3/5" })).key === "62|Serialized", "Serialized 1/1 = Cracked Ice; numbered = Serialized");
  check(saleOf(ev("d", 1, 5, "Base", 1, { symbol: "USDC" })) === null && saleOf({ event_type: "sale", nft: { traits: [] }, payment: { symbol: "SOL", quantity: "1" } }) === null, "not SOL, or not a card: skipped");
  const T = 1798300800;   // Dec 27, 2026 00:00 UTC = Dec 26 16:00 Pacific
  const m = { days: {}, floors: {}, through: 0, recent: [] };
  check(addSales(m, [ev("t1", T - 3600, 60, "Base", 0.5), ev("t2", T - 1800, 60, "Base", 0.7), ev("t3", T - 60, 82, "Foil", 1.2)]) === 3, "3 sales added");
  const d = m.days[pacificDay(T - 3600)];
  check(pacificDay(T) === "2026-12-26" && d.n === 3 && Math.abs(d.sol - 2.4) < 1e-9 && JSON.stringify(d.cards["60|Base"]) === "[2,1.2,0.5,0.7]", "per Pacific day: count, SOL total, lowest, highest", d);
  check(addSales(m, [ev("t3", T - 60, 82, "Foil", 1.2), ev("t4", T + 30, 82, "Foil", 1.0)]) === 1 && m.days["2026-12-26"].n === 4, "next run: the overlap sale isn't counted twice");
  m.days["2026-11-01"] = { n: 1, sol: 1, cards: {} }; m.floors["2026-11-01"] = {}; m.floors["2026-12-20"] = {};
  trim(m, "2026-12-26");
  check(!m.days["2026-11-01"] && !m.floors["2026-11-01"] && m.floors["2026-12-20"], "older than 35 days: dropped");

  const L = noteLast({}, [ev("a1", T - 100, 60, "Foil", 0.5), ev("a2", T, 60, "Foil", 0.4), ev("a3", T - 900, 60, "Foil", 9), ev("a4", T, 60, "Base", 0.01), ev("a5", T, 7, "Serialized", 3, { serial: "1/1" })]);
  check(JSON.stringify(L) === JSON.stringify({ "60|Foil": [T, 0.4], "60|Base": [T, 0.01], "7|Cracked Ice 1/1": [T, 3] }), "last sale per card + finish: the newest, in any order", L);
  check(noteLast(L, [ev("a6", T - 5000, 60, "Foil", 1)])["60|Foil"][1] === 0.4, "reading older sales later doesn't replace a newer one");

  console.log("market.json summary");
  const day = n => pacificDay(Math.floor((Date.UTC(2026, 11, 27, 20) - n * 86400000) / 1000));   // day(0) = Dec 27
  const h = { days: {}, floors: {} };
  for (let i = 0; i < 35; i++) { h.days[day(i)] = { n: 10, sol: 3, cards: { "60|Base": [1, 0.3, 0.3, 0.3] } }; h.floors[day(i)] = { "60|Base": 0.1 + i / 100 }; }
  h.days[day(1)].cards["60|Base"] = [2, 1.2, 0.5, 0.7];
  const prices = { prices: { "60|Base": 0.09, "61|Base": 0.4 } };
  const s = marketStats(h, prices, day(0)), c = s.cards["60|Base"];
  check(c.floor === 0.09 && c.floor1d === 0.11 && c.floor7d === 0.17, "floor now, 1 day ago, 7 days ago", c);
  check(c.d1.sales === 2 && c.d1.avg === 0.6 && c.d1.low === 0.5 && c.d1.high === 0.7, "last full day (yesterday): sales, average, low, high (today's partial day left out)", c.d1);
  check(c.d7.sales === 2 + 6 && s.totals.d7.sales === 70 && s.totals.d30.sales === 300 && s.historyFrom === day(34), "7 and 30 full days; totals; history start", [c.d7, s.totals]);
  check(s.cards["61|Base"].floor === 0.4 && !s.cards["61|Base"].d30, "a card with no sales: floor only");
  check(JSON.stringify(marketStats(null, prices, day(0)).totals.d30) === '{"sales":0,"sol":0}', "no history yet: zeros, floors only");
  const s2 = marketStats(Object.assign({}, h, { completeFrom: day(20) }), prices, day(0));
  check(s2.historyFrom === day(20) && s2.totals.d30.sales === 200, "a partial first day (cut-off back-fill) is left out", [s2.historyFrom, s2.totals.d30]);
  done("market-history");
})();
