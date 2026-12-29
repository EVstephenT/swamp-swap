// Market depth and last sale in custom set rows (Stephen, Dec 27): "how many are listed … floor + 5 deep … last sale price and date".
const { open, fakeFetch, fakeStore, fakePasskey, parseHoldings, nftsFrom, sleep, check, done } = require("./lib");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY", day = 86400, now = Math.floor(Date.now() / 1000);
(async () => {
  const wa = nftsFrom(parseHoldings("60=B1")), J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b });
  const L = (v, maker = "x", cur = "SOL") => ({ status: "ACTIVE", asset: { identifier: "id" + v }, svm_order: { id: "o" + v, maker }, price: { current: { currency: cur, decimals: 9, value: String(Math.round(v * 1e9)) } } });
  const M = { "30|Foil": { listings: [0.22, 0.19, 0.197, 0.1899, 0.197, 0.197, 0.22, 0.3].map(v => L(v)) }, "31|Foil": { listings: [L(0.5), L(0.55, ME)] }, "32|Foil": { listings: [] }, "33|Foil": null, "34|Foil": { listings: Array.from({ length: 100 }, (_, i) => L(0.02 + i / 1000)), next: "more" }, "36|1/1": { listings: [L(12.5)] } };
  const prices = { "30|Foil": 0.25, "31|Foil": 0.5, "32|Foil": 0.4, "33|Foil": 0.3, "34|Foil": 0.02, "35|Foil": 0.2 }, calls = { best: [], ev: [] };
  const ev = (num, fin, v, t, serial) => ({ event_type: "sale", event_timestamp: t, payment: { symbol: "SOL", decimals: 9, quantity: String(Math.round(v * 1e9)) }, nft: { traits: [{ trait_type: "Card Number", value: String(num) }, { trait_type: "Finish", value: fin }, ...(serial ? [{ trait_type: "Serial", value: serial }] : [])] } });
  const file = { updated: "x", through: now - 3 * day, from: now - 70 * day, done: true, last: { "30|Foil": [now - 5 * day, 0.21], "31|Foil": [now - 4 * day, 0.6] }, typ: { "30|Foil": [0.09, 13, 30, 2], "31|Foil": [0.62, 5, 60, 0], "34|Foil": [null, 1, 30, 4] } };
  let F = file;
  const base = fakeFetch({ wallets: { [ME]: wa }, prices });
  const net = async (u, o) => {
    if (u === "last-sales.json") return F ? J(F) : J({}, 404);
    if (typeof u === "string" && u.includes("/best")) { const q = new URL(u).searchParams, t = JSON.parse(q.get("traits")), k = t[0].value + "|" + t[t.length - 1].value; if (q.get("limit") === "100") { calls.best.push(k); if (M[k] === null) return J({}, 500); return J(M[k] || { listings: [] }); } }
    if (typeof u === "string" && u.includes("event_type=sale")) { calls.ev.push(u); return J({ asset_events: [ev(30, "Foil", 0.195, now - 2 * 3600), ev(36, "Serialized", 11, now - day, "1/1"), ev(36, "Serialized", 0.5, now - 60, "44/500")], next: null }); }
    return base(u, o);
  };
  const st = await fakeStore("https://store.test"), pk = fakePasskey();
  const p = await open(`https://x.test/swap/?signin&c=${ME}`, { fetch: st.wrap(net), store: st.url, passkey: pk }).ready(1300);
  const $ = s => p.d.querySelector(s), txt = e => e ? e.textContent.replace(/\s+/g, " ").trim() : "", row = n => [...p.d.querySelectorAll("#goals .crow")].find(r => txt(r).includes(`#${n} `)), boxes = n => [...((row(n) && row(n).querySelectorAll(".dbox")) || [])], dep = n => boxes(n).map(b => txt(b.querySelector(".dh")) + ": " + [...b.querySelectorAll(".dp, .dl, .dn")].map(txt).join(" | ")).join(" // ");
  const d = t => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  check(calls.best.length === 0 && calls.ev.length === 0, "nothing extra is loaded for visitors, or until a custom set is open");
  $("#ctab-goals").click(); $("#gSignIn").click(); await sleep(200); $("#gSetupIn").value = await st.setupCode(); $("#gSetupGo").click(); await sleep(600);
  const cards = [[30, "any"], [31, "any"], [32, "any"], [33, "any"], [34, "any"], [36, "Ice"]].map(([num, finish]) => ({ num, finish, target: null }));
  p.w.eval(`{ const g = { id: gNewId(), alerts: false, name: "Depth", cards: ${JSON.stringify(cards)} }; gCopiesOf(g); state.g.list.push(g); state.g.open = g.id; renderGoals(); gSave(); }`); await sleep(500);
  const has = n => p.w.eval(`!!DATA.cards.find(c => c.number === ${n})`);
  check([30, 31, 32, 33, 34].every(has), "the test's card numbers exist");
  const r30 = dep(30);
  check(r30.startsWith("8 Foil for sale on OpenSea ↗: Floor 0.1899 SOL | 0.19 SOL | 0.197 SOL | 0.197 SOL | 0.197 SOL | 0.22 SOL | +2 more // "), "how many are for sale, then one box per copy like OpenSea: the floor + the next 5, cheapest first, then how many more", r30);
  check(r30.includes(`Last Foil sold ↗: 0.195 SOL | ${d(now - 2 * 3600)} · `), "last sale: one newer than the file wins, with its date", r30);
  check(/^0\.1899 SOL/.test(txt(row(30).querySelector(".cprice"))), "the row's own price follows the live floor (was 0.25)", txt(row(30).querySelector(".cprice")));
  check(dep(31).startsWith("2 Foil for sale on OpenSea ↗: Floor 0.50 SOL | 0.55 SOL yours // ") && dep(31).includes(`0.60 SOL | ${d(now - 4 * day)} · 4 days ago`), "his own listing is pointed out; fewer than 6 shows them all; last sale from the file", dep(31));
  check(/^Foil on OpenSea ↗: None for sale/.test(dep(32)) && /Never sold/.test(dep(32)), "none listed, never sold", dep(32));
  check(/Couldn't load the listings/.test(dep(33)), "OpenSea error: says so, doesn't claim none", dep(33));
  check(/^100\+ Foil for sale on OpenSea ↗: Floor 0\.02 SOL \| 0\.021 SOL/.test(dep(34)) && /\+94\+ more/.test(dep(34)), "more than 100: 100+", dep(34));
  if (has(36) && row(36)) check(/^1 Cracked Ice for sale on OpenSea ↗: Floor 12\.50 SOL/.test(dep(36)) && /sold ↗: 11\.00 SOL/.test(dep(36)), "Cracked Ice: the 1/1 only, not other serials", dep(36));
  check(calls.ev.length === 1 && !/traits/.test(calls.ev[0]) && calls.ev[0].includes(`after=${file.through - 600}`), "sales: one unfiltered request from where the file ends", calls.ev);
  // Prices as OpenSea writes them (seen on opensea.io Dec 27)
  check(p.w.eval('[3.5, 4, 0.197, 0.1485, 0.1, 0.0999, 0.0055, 10.7].map(depthSol).join()') === "3.50,4.00,0.197,0.1485,0.10,0.0999,0.0055,10.70", "same number style as OpenSea");
  const u = a => { const x = new URL(a.href); return [x.origin + x.pathname, x.searchParams.get("status") || x.searchParams.get("activityTypes"), x.searchParams.get("traits"), x.searchParams.get("numericTraits")].join(" "); }, hs = boxes(30).map(b => b.querySelector("a.dh"));
  check(u(hs[0]) === 'https://opensea.io/collection/mudwater-cards listed [{"traitType":"Finish","values":["Foil"]}] [{"traitType":"Card Number","min":30,"max":30}]' && u(hs[1]) === 'https://opensea.io/collection/mudwater-cards/activity sale [{"traitType":"Finish","values":["Foil"]}] [{"traitType":"Card Number","min":30,"max":30}]', "the headings open the same card and finish on OpenSea: listings, and sales", hs.map(u));
  check(boxes(30)[0].querySelector("a.dp").href.endsWith("/id0.1899"), "a price opens that copy on OpenSea");
  check(/^OpenSea prices checked \d+:\d\d [AP]M\./.test(txt($("#gDepthNote"))), "says when the prices were checked", txt($("#gDepthNote")));
  const n = calls.best.length; p.w.eval("state.g.open = null; renderGoals(); state.g.open = state.g.list[0].id; renderGoals()"); await sleep(200);
  check(calls.best.length === n && /^8 Foil/.test(dep(30)), "opening it again within 2 minutes doesn't ask OpenSea again", calls.best.length - n);
  M["30|Foil"].listings.push(L(0.15)); $("#cRefresh").click(); await sleep(1500);
  check(/^9 Foil for sale on OpenSea ↗: Floor 0\.15 SOL/.test(dep(30)), "↻ Refresh reads it again", dep(30));
  // The site reloads his sets from the server while prices are being checked (new objects, same set): every row still gets the live price
  p.w.eval('DEPTH.clear(); prices.set("36|" + ICE, 1); prices.set("31|Foil", 1); renderGoals(); state.g.list = JSON.parse(JSON.stringify(state.g.list));'); await sleep(500);
  check(/12\.5/.test(txt(row(36).querySelector(".cprice"))) && /0\.5/.test(txt(row(31).querySelector(".cprice"))), "sets reloaded mid-check: the rows still end on the live price", txt(row(36).querySelector(".cprice")));
  console.log("typical sale and Fill");
  p.w.eval("DEPTH.clear()"); M["30|Foil"].listings = M["30|Foil"].listings.filter(l => l.price.current.value !== "150000000"); p.w.eval("lastSales.at = 0; renderGoals()"); await sleep(500);
  const typ = n => { const b = boxes(n)[2]; return b ? txt(b) : ""; };
  check(/^Typical Foil sale ↗0\.09 SOL13 sales in 30 daysFloor is 2\.1× typical$/.test(typ(30)) && /card=30&f=foil/.test(boxes(30)[2].querySelector("a").href), "typical sale beside the last one, linked to the card's page; the floor is marked when well above it", typ(30));
  check(/0\.62 SOL5 sales in 60 daysFloor is 19% below typical/.test(typ(31)) && /Too few sales to say/.test(typ(34)) && !typ(32), "a floor below typical; too few sales says so; nothing made up without data", [typ(31), typ(34), typ(32)]);
  const tg = () => JSON.parse(p.w.eval("JSON.stringify(state.g.list.find(g => g.id === state.g.open).cards.map(c => c.target))")), pick = (id, v) => { const e = $("#" + id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new p.w.Event("change", { bubbles: true })); };
  const t0 = $('[data-gtarget="31"]'); t0.value = "0.99"; t0.dispatchEvent(new p.w.Event("change", { bubbles: true })); await sleep(50);
  check(/Your Target is 60% above typical/.test(typ(31)), "a Target well above typical is pointed out", typ(31));
  check($("#gFillBy").value === "low" && txt($("#gFillGo")) === "Fill 4", "Fill starts from the lower of floor and typical", txt($("#gFillBar")));
  $("#gFillPct").value = "10"; $("#gFillGo").click(); await sleep(50);
  check(tg()[0] === 0.081 && tg()[1] === 0.99 && tg()[2] === null && tg()[4] === 0.018, "typical where it's lower, the floor where there's no typical, nothing without a price; a typed Target stays", tg());
  $("#gFillUndo").click(); await sleep(50); check(JSON.stringify(tg()) === "[null,0.99,null,null,null,null]" && !$("#gFillUndo"), "Undo puts them back", tg());
  pick("gFillBy", "typ"); pick("gFillAll", true); check(txt($("#gFillGo")) === "Fill 2", "typical only: just the cards that have one", txt($("#gFillGo")));
  $("#gFillGo").click(); await sleep(50); check(tg()[0] === 0.081 && tg()[1] === 0.558, "Replace changes a typed one too", tg());
  $("#gFillUndo").click(); await sleep(50); check(tg()[1] === 0.99, "and Undo brings his own back"); pick("gFillAll", false); pick("gFillBy", "low");
  console.log("no file yet");
  F = null; p.w.eval("lastSales.at = 0; lastSales.map = null; DEPTH.clear(); renderGoals()"); await sleep(400);
  check(/0\.195 SOL/.test(dep(30)) && /None since /.test(dep(32)) && !/Never/.test(dep(32)), "without the file: the last 7 days live, and it never claims 'never sold'", dep(32));
  check(p.errs.length === 0, "no page errors", p.errs);
  done("depth");
})().catch(e => { console.log("  FAIL crashed:", e); process.exit(1); });
