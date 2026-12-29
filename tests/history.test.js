// Wallet history (Stephen, Dec 28): packs, rips, card buys, sends and receives read from OpenSea, shown before saving, costs shared by
// value; trades sorted out with notes; sealed boxes opened into packs or cards.
const { open, fakeFetch, fakeStore, fakePasskey, nftsFrom, parseHoldings, sleep, check, done } = require("./lib");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY", BOB = "BobBobBobBobBobBobBobBobBobBobBobBobBobBobBo", RED = "RedRedRedRedRedRedRedRedRedRedRedRedRedRedRe", ANN = "AnnAnnAnnAnnAnnAnnAnnAnnAnnAnnAnnAnnAnnAnnAn";
(async () => {
  const day = 86400, D0 = Math.floor(Date.now() / 1000) - 40 * day, J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b });
  const pay = v => ({ symbol: "SOL", decimals: 9, quantity: String(Math.round(v * 1e9)) }), P = id => ({ identifier: id, collection: "mudwater-packs", name: "Mudwater Pack", traits: [] }), C = (id, n, f, serial) => ({ identifier: id, collection: "mudwater-cards", name: "Card", traits: [{ trait_type: "Card Number", value: String(n) }, { trait_type: "Finish", value: f }].concat(serial ? [{ trait_type: "Serial", value: serial }] : []) });
  const sale = (nft, v, t, seller, buyer, tx) => [{ event_type: "sale", event_timestamp: t, payment: pay(v), seller, buyer, nft, transaction: tx }, { event_type: "transfer", transfer_type: "transfer", event_timestamp: t + 2, from_address: seller, to_address: buyer, nft, transaction: tx }];
  const mint = (nft, t, tx) => ({ event_type: "transfer", transfer_type: "mint", event_timestamp: t, from_address: "M1nt", to_address: ME, nft, transaction: tx }), send = (nft, t, from, to) => ({ event_type: "transfer", transfer_type: "transfer", event_timestamp: t, from_address: from, to_address: to, nft, transaction: "tx" + nft.identifier + t });
  const rip = (k, t, cards) => cards.map(([n, f, s], i) => mint(C(`R${k}c${i === 9 ? "X" : i + 1}`, n, f, s), t, "Rip" + k)), commons = f => Array.from({ length: 9 }, (_, i) => [1, f]);
  let EV = [mint(P("Free1"), D0, "FreeTx1"), ...rip(1, D0 + 100, [[60, "Foil"], ...commons("Base")]),                                 // free pack: only the $8
    ...sale(P("Buy1"), 0.7, D0 + day, "Sell1", ME, "TxP1"), ...sale(P("Buy2"), 0.6, D0 + day + 60, "Sell1", ME, "TxP2"), ...rip(2, D0 + day + 200, [[60, "Foil"], ...commons("Base")]),
    mint(P("Free2"), D0 + 5 * day, "FreeTx2"), ...sale(C("Card1", 84, "Foil"), 0.5, D0 + 6 * day, "Sell1", ME, "TxC1"), ...sale(C("Card2", 84, "Foil"), 0.5, D0 + 7 * day, "Sell1", ME, "TxC2"),
    send(C("R1c2", 1, "Base"), D0 + 8 * day, ME, BOB), send(C("R1c3", 1, "Base"), D0 + 8 * day, ME, BOB), send(C("Jn1", 82, "Base"), D0 + 8 * day + 500, BOB, ME), send(P("Jn2"), D0 + 9 * day, BOB, ME), send(C("R1c4", 1, "Base"), D0 + 9 * day, ME, BOB),
    send(C("R2c2", 1, "Base"), D0 + 12 * day, ME, RED), send(P("Buy2"), D0 + 12 * day, ME, RED), send(C("R2c3", 1, "Base"), D0 + 13 * day, ME, ANN)];
  const rows = {}, w = Array.from({ length: 120 }, (_, i) => "w" + i), R = (k, v, n = 8) => rows[k] = Array.from({ length: n }, (_, i) => [D0 + i * 2 * day, v, i, 60 + i]);
  R("60|Foil", 5); R("1|Base", 0.05); R("84|Foil", 0.5); rows["1|Base"].push(...Array.from({ length: 30 }, (_, i) => [D0 + i * 3600, 0.9, 110, 111]));   // one wallet pair trading with itself: left out
  rows["1|Base"].push(...Array.from({ length: 40 }, (_, i) => [D0 + 3 * day + i, 0.05, i, 50 + i]));
  const net0 = fakeFetch({ wallets: { [ME]: nftsFrom(parseHoldings("60=F2;84=F2")) }, prices: { "60|Foil": 5, "1|Base": 0.05 } }); let down = false;
  const net = async (u, o) => { if (typeof u !== "string") return net0(u, o);
    if (u.includes("/events/accounts/")) { const q = new URL(u).searchParams, a = +q.get("after") || 0, L = EV.filter(e => e.event_timestamp >= a).sort((x, y) => y.event_timestamp - x.event_timestamp), i = +(q.get("next") || 0); return J({ asset_events: L.slice(i, i + 10), next: i + 10 < L.length ? String(i + 10) : null }); }
    if (u.includes("/events/collection/mudwater-packs")) return J({ asset_events: [0.6, 0.65, 0.7].map(v => ({ payment: pay(v), quantity: 1 })), next: null });
    if (u.includes("market_chart")) return down ? J({}, 429) : J({ prices: Array.from({ length: 41 * 24 }, (_, i) => [(D0 - 3600 + i * 3600) * 1000, 100]) });
    if (u === "sales.json") return J({ w, s: rows });
    if (u.includes("/best")) return J({ listings: [] }); if (u.includes("event_type=sale")) return J({ asset_events: [], next: null });
    return net0(u, o); };
  const st = await fakeStore("https://store.test"), p = await open(`https://x.test/swap/?signin&c=${ME}`, { fetch: st.wrap(net), store: st.url, passkey: fakePasskey() }).ready(1300);
  const $ = s => p.d.querySelector(s), T = e => e ? e.textContent.replace(/\s+/g, " ").trim() : "", G = () => T($("#goals")), click = s => { const e = $(s); if (!e) throw new Error("nothing to click: " + s); e.click(); }, set = (s, v) => { const e = $(s); if (!e) throw new Error("no field " + s); e.value = v; for (const k of ["input", "change"]) e.dispatchEvent(new p.w.Event(k, { bubbles: true })); };
  const saved = () => JSON.parse(st.kv.get("owner:history") || "null"), card = n => { const b = [...p.d.querySelectorAll("#goals .plsum .plcards > div")].find(d => T(d).startsWith(n)); return b && b.querySelector("b").textContent; };
  click("#ctab-goals"); click("#gSignIn"); await sleep(200); $("#gSetupIn").value = await st.setupCode(); click("#gSetupGo"); await sleep(600);
  st.kv.set("owner:moves", JSON.stringify({ list: [{ id: "r1", to: RED, time: D0 + 12 * day, items: [{ id: "R2c2" }], status: "redeemed", redeemed: null, arrived: null }] }));
  await st.logBuy({ tx: "TxC2", num: 84, finish: "Foil", sol: 0.5, usd: 50, time: D0 + 7 * day });   // this one was already logged
  p.w.eval("state.g.moves = null"); click('[data-gview="pl"]'); await sleep(400);

  console.log("reading and checking before saving");
  down = true; click("#histStart"); await sleep(300); check(/Couldn't get SOL's past prices/.test(G()) && !saved(), "SOL prices unavailable: says so, nothing made up"); down = false;
  click("#histStart"); await sleep(600);
  check(/check it, then save/.test(G()) && !saved(), "shown before anything is saved");
  const h = T($(".hist"));
  check(/Packs bought\$130\.002 packs · 1\.30 SOL/.test(h) && /Ripping them\$16\.002 packs at \$8 each/.test(h) && /20 cards pulled/.test(h) && /1 free · 1 to check · 1 received · 1 sent unopened/.test(h), "packs bought, free, to check, received, sent; rips at $8", h.slice(0, 500));
  check(/#60 Elevator Ride/.test(h) && /worth \$500\.00/.test(h) && $(".hist .htile.big img"), "best pulls with their art and value that day", h.slice(300, 700));
  check(/aren't in your P\/L yet: \$50\.00/.test(h) && /#84 .*Main Collection – Foil/.test(T($(".hbuys"))) && p.d.querySelectorAll(".hbuys li").length === 1, "only the card buy that wasn't logged; the first copy goes to the Main Collection", T($(".hbuys")));
  check(/Sends and receives to sort out 3/.test(G()) && !/couldn't be identified/.test(G()), "3 to sort out: the redemption already recorded isn't one of them", G().match(/Sends and receives.{0,80}/));
  const cost = JSON.parse(p.w.eval("JSON.stringify(histCost(state.g.histPrev.H).rips.map(r => ({ cost: r.cost, sum: r.cards.reduce((t, c) => t + c.cost, 0), hit: r.cards[0].cost, common: r.cards[1].cost, v: r.cards[1].v })))"));
  check(cost[0].cost === 8 && cost[1].cost === 78 && cost.every(r => Math.abs(r.cost - r.sum) < 1e-9), "oldest pack first: the free one costs $8, the bought one $70 + $8; the cards add up to it exactly", cost);
  check(cost[1].v === 5 && Math.abs(cost[1].hit / cost[1].common - 100) < 1e-6, "shared by what each was worth ($500 against $5), without one wallet pair's trades", cost[1]);
  click("#histNo"); check(!saved() && $("#histStart"), "Not now: nothing kept"); click("#histStart"); await sleep(600); click("#histSave"); await sleep(900);
  check(saved() && saved().rips.length === 2 && saved().packs.length === 5 && saved().groups.length === 4 && saved().groups.find(g => g.who === RED).status === "redeemed", "saved", saved() && [saved().packs.length, saved().groups.map(g => g.status)]);
  check(card("Spent") === "$246.00" && /Digital packsbought and ripped\$146\.00/.test(G()) && JSON.parse(st.kv.get("owner:ledger:page")).auto[0].date.slice(0, 10) === new Date((D0 + 6 * day) * 1000).toISOString().slice(0, 10), "P/L: packs $130 + rips $16 + both cards $100, on their own dates", [card("Spent"), G().match(/Digital packs.{0,60}/)]);
  check([...p.d.querySelectorAll("#goals .plrow")].filter(r => /From your wallet/.test(T(r))).length === 3 && !/Digital pack/.test(T([...p.d.querySelectorAll("#goals h4")].find(e => /Packs & items/.test(T(e))) || $("h1"))), "one line a day in the entries");
  const line = [...p.d.querySelectorAll("#goals .plrow")].find(r => /Digital pack/.test(T(r))); line.querySelector("[data-pledit]").click(); set("#plNote", "first day buying"); click("#plSaveEntry"); await sleep(400);
  check(/first day buying/.test(G()) && !$("#plPrice"), "a note on a day's packs");

  console.log("the pack to check, and the rip fee");
  check(/To check: a pack minted to you free/.test(G()), "the second free pack is one to check"); set("[data-hpaid]", "12.5"); await sleep(400);
  check(saved().packs.find(x => x.id === "Free2").usd === 12.5 && card("Spent") === "$258.50", "paid for it: counted", card("Spent"));
  click("[data-hfree]"); await sleep(400); check(!/To check/.test(G()) && card("Spent") === "$246.00", "or it was a free claim");
  set("#histFee", "10"); await sleep(400); check(card("Spent") === "$250.00", "the rip fee can be changed", card("Spent")); set("#histFee", "8"); await sleep(400);

  console.log("sorting out sends and receives");
  const grp = t => [...p.d.querySelectorAll(".hgroup")].find(g => T(g).includes(t)), bob = () => [...p.d.querySelectorAll(".hgroup")].filter(g => /BobB/.test(T(g)));
  check(bob().length === 2 && /You sent 1.*You got 1 · \$65\.00.*Pack/.test(T(bob()[0])) && /You sent 2 · \$10\.00/.test(T(bob()[1])) && /#1 ×2/.test(T(bob()[1])) && bob()[1].querySelector(".htile img"), "by wallet and day, with art, how many, and that day's values", bob().map(T));
  bob()[0].querySelector("[data-hjoin]").click(); await sleep(400);
  check(bob().length === 1 && /You sent 3/.test(T(bob()[0])) && /You got 2/.test(T(bob()[0])), "two days put together as one deal", T(bob()[0]));
  bob()[0].querySelector("[data-hsplit]").click(); await sleep(400); check(bob().length === 2, "and separated again"); bob()[0].querySelector("[data-hjoin]").click(); await sleep(400);
  bob()[0].querySelector("[data-hsave]").click(); await sleep(300);
  check(/has no price for that day/.test(T(bob()[0])), "#82 has no sales in the data: it asks for the value instead of guessing", T(bob()[0]).slice(-300));
  set(`[data-hf^="xBob"][data-hf$="|note"]`, "Deal with Bob <b>"); bob()[0].querySelector("[data-hfull]").click();
  const f = $(".trform"); check(f && /Also in this deal: you got 1 digital pack \(\$65\.00\)/.test(T(f)) && $("#trNote").value === "Deal with Bob <b>" && [...f.querySelectorAll('[data-tr$=":num"]')].map(i => i.value).join() === "1,82", "the full trade form opens filled in", T(f));
  set('[data-tr="got:0:val"]', "9"); $("#trWho").value = "@bob"; click("#trSave"); await sleep(600);
  let man = st.ledger().manual; const bg = saved().groups.find(g => g.who === BOB);
  check(man.length === 3 && man.every(m => m.trade === bg.trade && m.who === "@bob") && man.find(m => m.item === "Digital pack").usd === 65 && man.find(m => m.type === "sell").usd === 74 && bg.status === "trade", "saved as a trade: 3 commons brought in $74 of cards and a pack", man);
  const ann = () => grp("AnnA"); ann().querySelector("[data-hsave]").click(); await sleep(100); check(/Enter the cash you got/.test(T(ann())), "only sent: asks for the cash");
  set(`[data-hf^="xAnn"][data-hf$="|cin"]`, "6"); ann().querySelector("[data-hsave]").click(); await sleep(500);
  man = st.ledger().manual; check(man.length === 4 && man[3].type === "sell" && man[3].usd === 6 && !/to sort out/.test(G()), "sold for cash; nothing left to sort", man[3]);
  const del = $(`[data-pldel="${man[3].id}"]`); del.click(); del.click(); await sleep(600); check(ann() && saved().groups.find(g => g.who === ANN).status === "new" && st.ledger().manual.length === 3, "deleting it in P/L brings it back to sort out");
  ann().querySelector("[data-hgift]").click(); await sleep(400); check(!ann() && saved().groups.find(g => g.who === ANN).status === "gift" && st.ledger().manual.length === 3, "a gift: no money in P/L");

  console.log("new activity later");
  EV.push(...sale(P("Buy9"), 0.5, D0 + 20 * day, "Sell1", ME, "TxP9"), ...rip(9, D0 + 20 * day + 60, [[60, "Foil"], ...commons("Base")]), send(C("New1", 1, "Base"), D0 + 21 * day, BOB, ME));
  p.w.eval("histAt = 0"); click('[data-gview="goals"]'); await sleep(200); click('[data-gview="pl"]'); await sleep(900);
  check(saved().rips.length === 3 && saved().packs.length === 6 && saved().groups.length === 4 && /with|@bob/.test(T(grp("@bob") || $("h1"))) && saved().groups.filter(g => g.status !== "new").length === 3, "opening P/L adds what's new, keeps what's sorted, and knows Bob's wallet by name", [saved().rips.length, saved().packs.length, saved().groups.map(g => g.status), T($(".hgroup"))]);

  console.log("sealed boxes");
  click("#plAddBuy"); set("#plWhat", "box"); set("#plPrice", "800"); click("#plSaveEntry"); await sleep(300); click("#plAddBuy"); set("#plWhat", "box"); set("#plQty", "5"); set("#plPrice", "3750"); click("#plSaveEntry"); await sleep(300);
  const inv = n => T([...p.d.querySelectorAll("#goals .pltable tr")].find(r => T(r).startsWith(n))), spent = card("Spent");
  check(/^Mudwater Box6 in stock · 6 bought · 0 sold · cost \$758\.33 each.*\$4,550\.00/.test(inv("Mudwater Box")), "6 boxes, $4,550", inv("Mudwater Box"));
  click("[data-plopen]"); const opt = [...$("#plFrom").options].map(o => T(o)); check(opt.some(o => /\$800\.00 box/.test(o) && /1 left/.test(o)) && opt.some(o => /\$750\.00 box/.test(o) && /5 left/.test(o)), "asks which box", opt);
  set("#plFrom", [...$("#plFrom").options].find(o => /\$800/.test(o.textContent)).value); set("#plInto", "cards"); check(/\$800\.00 goes to the 240 cards/.test(T($("#plTotal"))), "ripping: says where the cost goes"); set("#plQty", "2"); click("#plSaveEntry"); check(/Only 1 of those left/.test(T($("#plBox"))), "can't open more than he has"); set("#plQty", "1"); click("#plSaveEntry"); await sleep(300);
  check(/Cards from ripped boxes1 box · 240 physical cards · \$3\.33 a card/.test(inv("Cards from")) && /5 in stock.*\$3,750\.00/.test(inv("Mudwater Box")), "ripped: its $800 moves to the cards", [inv("Cards from"), inv("Mudwater Box")]);
  click("[data-plopen]"); check(/Adds 24 packs to your stock at \$31\.25 each/.test(T($("#plTotal"))), "to sell: 24 packs at $31.25", T($("#plTotal"))); click("#plSaveEntry"); await sleep(300);
  check(/^Mudwater Pack24 in stock.*24 from boxes.*cost \$31\.25 each.*\$750\.00/.test(inv("Mudwater Pack")) && /4 in stock.*1 opened|4 in stock.*2 opened/.test(inv("Mudwater Box")) && card("Spent") === spent, "stock moves with its cost; total spent doesn't change", [inv("Mudwater Pack"), inv("Mudwater Box"), card("Spent"), spent]);
  let csv = null; p.w.URL.createObjectURL = b => { csv = b; return "blob:x"; }; p.w.HTMLAnchorElement.prototype.click = function () {}; click("#plCsv"); check(!!csv, "the spreadsheet still downloads");
  const bad = p.w.eval("plTotals(plEntries()).profit"); check(Number.isFinite(bad), "totals are numbers", bad);
  check(p.errs.length === 0, "no page errors", p.errs); done("history");
})().catch(e => { console.log("  FAIL crashed:", e); process.exit(1); });
