// Goals (private mini collections): only on Stephen's wallet, passkey sign-in against the real store code in memory,
// building a goal, finishes, target prices, the Telegram alerts list (/watch), backup key, sign out, other browsers.
const { sleep, nftsFrom, loadFixture, fakeFetch, fakeStore, fakePasskey, open, check, done, A } = require("./lib");

const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY";
const [inv] = loadFixture();
const wa = nftsFrom(inv);
const prices = {}, items = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = n / 1000; prices[n + "|Foil"] = n / 100; prices[n + "|Serialized"] = n / 10; }
const usd = base => async (u, o) => u.includes("coingecko") ? { ok: true, status: 200, json: async () => ({ solana: { usd: 50 } }) } : base(u, o);
const SAVE_WAIT = 900;

(async () => {
  const st = await fakeStore("https://store.test");
  const physCards = {}; for (let n = 1; n <= 120; n++) { physCards[n + "|Base"] = { v: 1, low: 1, venue: "grimys", basis: "lowest_listing" }; physCards[n + "|Foil"] = { v: 10, low: 10, venue: "ebay", basis: "lowest_listing" }; }
  const physical = { updated: new Date().toISOString(), cards: physCards, urls: {}, promos: { "prm-01": { name: "Away Game", v: 165.9, low: 186.99, venue: "ebay", url: "https://mudwatercards.com/apefest-2026/prm-01-away-game", thumb: null }, "prm-08": { name: "Blissfully Unbothered", v: 70.48, low: 75, venue: "ebay", url: null, thumb: null } }, sealed: { "booster-pack": { name: "Booster Pack", v: 55.99, low: 55.99, venue: "grimys", url: null } } };
  const fetch = st.wrap(usd(fakeFetch({ wallets: { [ME]: wa, [A]: wa }, prices, items, physical })));
  const page = (opts = {}, addr = ME, door = "signin&") => open(`https://x.test/swap/?${door}c=${addr}`, { fetch, store: st.url, ...opts }).ready(1300);
  const G = p => p.d.querySelector("#goals");
  const click = (p, sel) => { const e = p.d.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); };

  console.log("only on Stephen's wallet");
  const other = await page({}, A);
  check(other.d.querySelector("#ctab-goals").hidden && !G(other).textContent.trim(), "another wallet: no Goals tab, nothing rendered");
  check(!st.calls.some(c => /\/goals|\/auth/.test(c.url)), "…and nothing is asked of the goals service");

  const guest = await page({ passkey: fakePasskey() }, ME, ""), away = e => e.closest("[hidden]") || e.closest("script, style");
  check(guest.d.querySelector("#ctab-goals").hidden && !G(guest).textContent.trim() && !st.calls.some(c => /\/goals|\/auth/.test(c.url)), "someone else opening Stephen's wallet: no tab, no sign-in box, nothing asked");
  const seen = [...guest.d.querySelectorAll("body *")].filter(e => !e.children.length && !away(e)).map(e => e.textContent + " " + (e.title || "")).join(" "); check(/Cost to complete/.test(seen) && !/custom sets?/i.test(seen), "…and custom sets aren't mentioned anywhere they can see", seen.match(/.{40}custom set.{40}/i));
  const plain = await open("https://x.test/swap/?signin", { fetch, store: st.url, passkey: fakePasskey() }).ready(1500);
  check(!G(plain).hidden && plain.d.querySelector("#gSignIn") && !/signin/.test(plain.w.location.href), "the ?signin address: opens his sign-in, and leaves the address bar", plain.w.location.href);

  console.log("first visit: set up a passkey");
  const pk = fakePasskey();
  const p = await page({ passkey: pk });
  const tab = p.d.querySelector("#ctab-goals");
  check(!tab.hidden && /Custom sets 🔒/.test(tab.textContent), "Stephen's wallet: Custom sets 🔒 tab shows");
  tab.click();
  check(!G(p).hidden && /Your custom sets are private/.test(G(p).textContent) && p.d.querySelector("#gSignIn"), "signed out: private note and Sign in with Face ID / Touch ID");
  click(p, "#gSignIn"); await sleep(200);
  check(/No passkey set up yet/.test(G(p).textContent) && p.d.querySelector("#gSetupIn"), "sign in before setup: says so and shows the setup code box");
  p.d.querySelector("#gSetupIn").value = "wrong"; click(p, "#gSetupGo"); await sleep(200);
  check(/setup code isn.t right or has expired/.test(G(p).textContent) && !pk.saved, "wrong setup code: refused, no passkey made");
  p.d.querySelector("#gSetupIn").value = await st.setupCode(); click(p, "#gSetupGo"); await sleep(400);
  check(pk.saved && pk.rpId === "x.test", "right setup code: passkey created for this site");
  const token = p.w.localStorage.getItem("swampswap.gtoken");
  check(token && token.length > 20, "signed in: session kept in this browser");
  check(/No custom sets yet/.test(G(p).textContent) && p.d.querySelector("#gNew"), "empty state with + New custom set");

  console.log("Main Collection");
  const bs = p.w.eval(`JSON.stringify(["Base","Foil","Serialized","Cracked Ice 1/1"].map(f => (f === "Cracked Ice 1/1" ? DATA.cards.filter(c => c.rarity === "Legendary") : DATA.cards).filter(c => ((state.C.cards.get(c.number) || {})[f] || 0) > 0).length))`);
  const [hb, hf, hs, hi] = JSON.parse(bs);
  const brows = [...p.d.querySelectorAll("#goals .gbrow")].map(r => [...r.children].map(c => c.textContent).join(" ").replace(/\s+/g, " ").trim());
  check(brows.length === 6 && brows[4].includes("Promo Base") && /\/7/.test(brows[4]) && /Promo Foil \d\/8|Promo Foil\d\/8/.test(brows[5]) && brows[0].includes(`Base ${hb}/120`) && brows[1].includes(`Foil ${hf}/120`) && brows[2].includes(`Serialized ${hs}/120`) && brows[3].includes(`Cracked Ice ${hi}/8`), "Main Collection card: Base / Foil / Serialized / Cracked Ice progress from the wallet", brows);
  check(new RegExp(`${hb + hf + hs + hi}/383 cards`).test(G(p).textContent), "total out of 383: 368 cards + 7 promos in Base + 8 in Foil");
  click(p, "#gBaseToggle");
  check(p.d.querySelectorAll("#goals .gbmiss span").length === 383 - (hb + hf + hs + hi), "Show missing lists every missing card, promos too");
  p.w.eval(`setPromo("prm-01", 2, "b"); setPromo("prm-08", 1, "f"); renderGoals()`); { const b = p.w.eval(`JSON.stringify(mainStats().slice(4).map(x => [x.label, x.have, x.total]))`); check(b === '[["Promo Base",1,7],["Promo Foil",1,8]]', "promos: one of each finish counts, extras are for custom sets", b); } p.w.eval(`setPromo("prm-01", 0, "b"); setPromo("prm-08", 0, "f"); renderGoals()`); await sleep(SAVE_WAIT);
  click(p, "#gBaseToggle");

  console.log("build a goal");
  click(p, "#gNew");
  check(p.d.querySelectorAll("#goals .gtile:not([data-gtoggle^=prm])").length === 120, "editor shows all 120 cards");
  const pick = v => { const sel = p.d.querySelector("#gSet"); sel.value = v; sel.dispatchEvent(new p.w.Event("change", { bubbles: true })); };
  const on = () => p.d.querySelectorAll("#goals .gtile.on:not([data-gtoggle^=prm])").length, tiles = () => p.d.querySelectorAll("#goals .gtile:not([data-gtoggle^=prm])").length;
  check(on() === 0 && !p.d.querySelector("[data-gaddtribe]"), "new goal: nothing selected, no add-a-whole-group buttons");
  pick("1");   // No Crying in the Casino
  check(tiles() === 12 && on() === 0 && p.d.querySelector("#gSet").value === "1", "picking No Crying in the Casino shows just its 12 cards, none selected");
  check(/Showing No Crying in the Casino: 12 cards, 0 in this custom set/.test(G(p).textContent) && p.d.querySelector("#gAddShown") && /Add all 12/.test(p.d.querySelector("#gAddShown").textContent), "says what's showing, offers Add all 12", G(p).querySelector(".pnote").textContent);
  click(p, '[data-gtoggle="21"]'); click(p, '[data-gtoggle="22"]');
  check(tiles() === 12 && on() === 2 && p.d.querySelectorAll("#goals .gline").length === 2, "tap #21 and #22: just those two are in the goal");
  click(p, '[data-gerar="Prestige"]');
  check(tiles() === 2 && /No Crying in the Casino · Prestige/.test(G(p).textContent), "Rarity combines with the set (No Crying · Prestige = 2 cards)");
  click(p, "#gShowAll");
  check(tiles() === 120 && p.d.querySelector("#gSet").value === "" && on() === 2, "Show all cards: back to all 120, picks kept");
  pick("1"); click(p, "#gAddShown");
  check(on() === 12 && /Remove these 12/.test(G(p).textContent), "Add all 12 (only when asked) adds the rest of the set");
  click(p, "#gRemoveShown");
  check(on() === 0 && !p.d.querySelectorAll("#goals .gline").length, "Remove these 12 empties it again");
  click(p, '[data-getribe="Arcana"]');
  check(tiles() === 20 && on() === 0 && p.d.querySelector("#gSet").value === "", "Arcana shows the 20 Arcana cards (clears the set), none selected");
  click(p, "#gAddShown"); await sleep(20);
  check(on() === 20, "Add all 20 adds the Arcana cards");
  click(p, '[data-getribe="Cosmic"]');
  check(p.d.querySelectorAll("#goals .gtile:not([data-gtoggle^=prm])").length === 16 && p.d.querySelectorAll("#goals .gtile.on").length === 0, "Show Cosmic filters the grid (16 cards, none picked yet)");
  click(p, '[data-gtoggle="90"]');
  click(p, '[data-gerar="Legendary"]');
  click(p, '[data-gtoggle="101"]');   // not in the Legendary view; toggle via the finish list instead
  check(!p.d.querySelector('#goals .gtile[data-gtoggle="101"]'), "rarity filter hides non-Legendary cards");
  p.d.querySelector('#goals .gline [data-gtoggle="101"]') && click(p, '#goals .gline [data-gtoggle="101"]');
  check(p.d.querySelectorAll("#goals .gline").length === 20, "finish list: Arcana 20 + #90 − #101 = 20", p.d.querySelectorAll("#goals .gline").length);
  const fin = p.d.querySelector('select[data-gfin="118"]'); fin.value = "Serialized"; fin.dispatchEvent(new p.w.Event("change", { bubbles: true }));
  const fin2 = p.d.querySelector('select[data-gfin="120"]'); fin2.value = "Ice"; fin2.dispatchEvent(new p.w.Event("change", { bubbles: true }));
  click(p, "#gSaveGoal");
  check(/Give the custom set a name/.test(G(p).textContent), "no name: asks for one");
  p.d.querySelector("#gName").value = "Arcana foils"; click(p, "#gSaveGoal"); await sleep(200);
  const saved = st.goals();
  check(saved && saved.length === 1 && saved[0].name === "Arcana foils" && saved[0].cards.length === 20 && saved[0].alerts === false, "saved online: 20 cards, alerts off by default", saved);
  const sc = n => saved[0].cards.find(c => c.num === n);
  check(sc(118).finish === "Serialized" && sc(120).finish === "Ice" && sc(90).finish === "any" && !sc(101), "finishes saved per card");

  console.log("goal detail");
  check(/Arcana foils/.test(G(p).textContent) && /Collecting copy #1 · \d+\/20/.test(G(p).textContent), "opens the new custom set (collecting copy #1)");
  const rows = [...p.d.querySelectorAll("#goals .crow")];
  check(rows.length === 20, "one row per card", rows.length);
  const r118 = rows.find(r => /#118 /.test(r.textContent)), r120 = rows.find(r => /#120 /.test(r.textContent));
  check(r118 && /Serialized/.test(r118.textContent) && (/✓ Collected/.test(r118.textContent) || /11\.8|◎/.test(r118.textContent)), "#118 Sun Dog wants Serialized; priced from the Serialized floor or collected", r118 && r118.textContent);
  check(r120 && /Cracked Ice 1\/1/.test(r120.textContent) && (/✓ Collected/.test(r120.textContent) || /—/.test(r120.textContent)), "#120 The High Priest wants Cracked Ice; no price data shows —", r120 && r120.textContent);
  const st0 = p.w.eval(`gStats(state.g.list[0])`);
  check(/To finish/.test(p.d.querySelector("#goals .ctotal").textContent) && st0.miss.length + st0.have === 20, "to-finish total row", st0.have);

  console.log("target price and alerts");
  const miss = st0.miss.find(x => x.v != null);
  const ti = p.d.querySelector(`input[data-gtarget="${miss.num}"]`);
  ti.value = String(miss.v + 1); ti.dispatchEvent(new p.w.Event("change", { bubbles: true })); await sleep(20);
  check(/🎯 under target/.test([...p.d.querySelectorAll("#goals .crow")].find(r => r.textContent.includes(`#${miss.num} `)).textContent), "target above the floor shows 🎯 under target");
  await sleep(SAVE_WAIT);
  check(st.goals()[0].cards.find(c => c.num === miss.num).target === Math.round((miss.v + 1) * 10000) / 10000, "target saved online");
  check((await st.watch()).cards.length === 0, "alerts off: Swamp Watch gets nothing");
  click(p, "#goals [data-galerts]"); await sleep(SAVE_WAIT);
  const w = (await st.watch()).cards;
  check(w.length === st0.miss.length && w.every(c => c.goal === "Arcana foils"), "alerts on: Swamp Watch gets exactly the missing cards", { w: w.length, miss: st0.miss.length });
  check(w.find(c => c.num === miss.num).target != null, "…with the target price");

  console.log("selection total");
  const boxes = [...p.d.querySelectorAll("#goals input[data-gpick]")].slice(0, 2);
  boxes.forEach(b => { b.checked = true; b.dispatchEvent(new p.w.Event("change", { bubbles: true })); });
  const bar = p.d.querySelector("#gPickBar");
  check(!bar.hidden && /2 cards selected/.test(bar.textContent), "two picked: selected total shows", bar.textContent);

  console.log("goal list, sorts, back");
  click(p, '[data-gsort="num"]');
  const nums = [...p.d.querySelectorAll("#goals .crow:not(.ghave) .nm")].map(e => +e.textContent.match(/#(\d+)/)[1]);
  check(nums.every((n, i) => !i || nums[i - 1] < n), "Card # sort", nums);
  click(p, "#gBack");
  const card = p.d.querySelector("#goals .gcard");
  check(card && /Arcana foils/.test(card.textContent) && /🔔/.test(card.textContent) && /\d+\/20/.test(card.textContent), "goal card: name, alerts bell, progress", card && card.textContent);

  console.log("copies of a custom set");
  click(p, "#gNew");
  for (const n of [103, 107, 108, 114]) { p.d.querySelector('[data-getribe="Arcana"]').click(); click(p, `[data-gtoggle="${n}"]`); }
  p.d.querySelector("#gName").value = "Tarot run"; click(p, "#gSaveGoal"); await sleep(400);
  // Stitches owns 2 foils each of #103, #107, #108 and 1 of #114. His Main Collection keeps 1 of each, so custom sets can use
  // 1 spare of #103, #107, #108 and none of #114
  const head = () => p.d.querySelector("#goals .set-head h4").textContent;
  const copyRows = () => [...p.d.querySelectorAll("#goals .gcopy")].map(r => [...r.children].map(c => c.textContent).join(" ").replace(/\s+/g, " ").trim());
  const TR = () => st.goals().find(g => g.name === "Tarot run");
  check(/Collecting copy #1 · 3\/4/.test(head()) && TR().copies.length === 1 && TR().copies[0].status === "active", "new custom set starts with copy #1 (Main Collection kept: #114 has no spare → 3/4)", head());
  check(/To finish copy #1 \(1\)/.test(G(p).textContent) && /1\.14 SOL/.test(p.d.querySelector("#goals .ctotal").textContent), "cost to finish copy #1 = #114's floor");
  const r103 = () => [...p.d.querySelectorAll("#goals .crow")].find(r => /#103 /.test(r.textContent)).textContent;
  check(/×1/.test(r103()) && /✓ #1/.test(r103()), "rows show spare copies (×1) and ✓ #1", r103());
  check(copyRows().length === 1 && /#1 Collecting 3\/4/.test(copyRows()[0]) && /Remove/.test(copyRows()[0]), "Copies: #1 Collecting 3/4", copyRows());
  click(p, "#gAddCopy"); await sleep(300);
  check(TR().copies.length === 2 && copyRows().length === 2 && /#2 Collecting 0\/4/.test(copyRows()[1]), "+ Start another copy adds #2 (0/4: no card has 2 spares)", copyRows());
  check(/All 2 copies in progress \(5 more cards\)/.test(G(p).textContent) && /5\.46 SOL/.test(G(p).textContent) && JSON.stringify(TR().left) === JSON.stringify({ 103: 1, 107: 1, 108: 1, 114: 2 }), "all 2 copies: 5 more cards, 5.46 SOL; Swamp Watch told what each card still needs", TR().left);
  const act = (attr, n) => p.d.querySelector(`#goals [data-${attr}="${TR().copies[n].id}"]`);
  act("cremove", 1).click(); act("cremove", 1).click(); await sleep(300);
  check(TR().copies.length === 1 && JSON.stringify(TR().left) === JSON.stringify({ 114: 1 }), "Remove (tap twice) drops copy #2");
  click(p, "#gEdit"); p.d.querySelector('[data-getribe="Arcana"]').click(); click(p, '[data-gtoggle="114"]'); click(p, "#gSaveGoal"); await sleep(300);
  check(/Copy #1 complete ✓/.test(head()) && /#1 Complete/.test(copyRows()[0]) && /Mark listed/.test(copyRows()[0]) && /no logged buys yet/.test(copyRows()[0]), "without #114: copy #1 Complete, with Mark listed / Mark sold", copyRows());

  // cost per copy, from logged buys (oldest first)
  const C1 = TR().copies[0].id;
  p.w.eval(`state.g.ledger.manual.push(
    { id: "tb1", date: "2026-12-20", type: "buy", kind: "digital", num: 103, finish: "Foil", qty: 1, price: 5, cur: "USD", usd: 5, fees: 0, goal: "${TR().id}", copy: null, sets: 0, market: "", note: "" },
    { id: "tb2", date: "2026-12-21", type: "buy", kind: "digital", num: 107, finish: "Foil", qty: 1, price: 12, cur: "USD", usd: 12, fees: 0, goal: "${TR().id}", copy: null, sets: 0, market: "", note: "" },
    { id: "tb3", date: "2026-12-22", type: "buy", kind: "physical", num: 108, finish: "Foil", qty: 1, price: 12, cur: "USD", usd: 12, fees: 2, goal: "${TR().id}", copy: null, sets: 0, market: "", note: "" },
    { id: "tb4", date: "2026-12-23", type: "buy", kind: "digital", num: 103, finish: "Foil", qty: 1, price: 10, cur: "USD", usd: 10, fees: 0, goal: "${TR().id}", copy: null, sets: 0, market: "", note: "" }); plSave(true); renderGoals();`);
  await sleep(300);
  check(/cost \$31\.00/.test(copyRows()[0]) && !/cards with a logged cost/.test(copyRows()[0]), "copy #1 cost = oldest #103 ($5) + #107 ($12) + #108 ($12 + $2 fees) = $31", copyRows()[0]);
  click(p, "#gAddCopy"); await sleep(300);
  check(/cost \$10\.00/.test(copyRows()[1]) && /1\/3 cards with a logged cost/.test(copyRows()[1]), "copy #2 gets the later #103 buy ($10)", copyRows()[1]);
  click(p, '[data-gview="pl"]'); await sleep(200);
  const tb1 = p.d.querySelector('[data-plcopy="tb1"]');
  check(tb1 && tb1.options.length === 3, "P/L: buys in a custom set with 2 copies get a copy picker (auto, #1, #2)");
  tb1.value = TR().copies[1].id; tb1.dispatchEvent(new p.w.Event("change", { bubbles: true })); await sleep(300);
  click(p, '[data-gview="goals"]'); click(p, `[data-gopen="${TR().id}"]`); await sleep(200);
  check(/cost \$36\.00/.test(copyRows()[0]) && /cost \$5\.00/.test(copyRows()[1]), "moving the $5 buy to #2: #1 = $36, #2 = $5", copyRows());
  act("cremove", 1).click(); act("cremove", 1).click(); await sleep(300);

  // listed and sold
  act("clist", 0).click();
  check(/Break-even on Whatnot: \$35\.13/.test(G(p).textContent), "list form: break-even on Whatnot for a $31 copy is $35.13 (8% + 2.9% + $0.30)", (p.d.querySelector("#cfBE") || {}).textContent);
  const cw = p.d.querySelector("#cfWhere"); cw.value = "eBay"; cw.dispatchEvent(new p.w.Event("change", { bubbles: true }));
  check(/Break-even on eBay: \$36\.20/.test(p.d.querySelector("#cfBE").textContent), "switching to eBay: break-even $36.20 (13.25% + $0.40)", p.d.querySelector("#cfBE").textContent);
  cw.value = "Whatnot"; cw.dispatchEvent(new p.w.Event("change", { bubbles: true }));
  p.d.querySelector("#cfPrice").value = "50"; click(p, "#cfSave"); await sleep(300);
  check(TR().copies[0].status === "listed" && TR().copies[0].listed.where === "Whatnot" && TR().copies[0].listed.price === 50 && /#1 Listed .* Whatnot · \$50\.00/.test(copyRows()[0]), "Mark listed: Whatnot, $50 start", copyRows()[0]);
  check(/break-even \$35\.13 on Whatnot/.test(copyRows()[0]), "listed copy shows its break-even on Whatnot", copyRows()[0]);
  check(/market ≈ \$30\.00/.test(copyRows()[0]), "listed copy shows its physical market value: 3 foils × $10 = $30", copyRows()[0]);
  p.w.eval(`setPhys(103, "f", 2); setPhys(107, "f", 1)`); await sleep(1200);
  act("csell", 0).click(); await sleep(100);
  check(/takes this copy's 3 foil cards off your physical counts/.test(G(p).textContent), "sell form says the 3 foil cards come off physical counts");
  const typeIn = (id, v) => { const el = p.d.querySelector("#" + id); el.value = v; el.dispatchEvent(new p.w.Event("input", { bubbles: true })); };
  typeIn("cfPrice", "120");
  check(p.d.querySelector("#cfMFees").value === "13.38", "Whatnot fees fill in by themselves: $13.38 on $120 (8% + 2.9% + $0.30)", p.d.querySelector("#cfMFees").value);
  typeIn("cfExtra", "10");
  check(p.d.querySelector("#cfMFees").value === "13.67", "buyer's $10 shipping + tax adds 2.9% processing: $13.67", p.d.querySelector("#cfMFees").value);
  typeIn("cfExtra", ""); typeIn("cfYours", "1.62");
  check(/You keep \$105\.00 · profit \$74\.00/.test(p.d.querySelector("#cfKeep").textContent), "sale form shows You keep $105 · profit $74", p.d.querySelector("#cfKeep").textContent);
  click(p, "#cfSave"); await sleep(1200);
  const saleE = st.ledger().manual.find(m => m.type === "sell");
  check(TR().copies[0].status === "sold" && saleE && saleE.copy === C1 && saleE.goal === TR().id && saleE.usd === 120 && saleE.fees === 15 && saleE.market === "Whatnot" && saleE.kind === "physical", "Mark sold: P/L sale tied to copy #1 (Whatnot, $120, $15 fees, physical)", saleE);
  check(p.w.eval("physOf(103).f") === 1 && p.w.eval("physOf(107).f") === 0 && p.w.eval("physOf(108).f") === 0 && st.marks(ME)[103].f === 1, "physical counts: one of each card taken off (and saved online)", st.marks(ME));
  check(/#1 Sold/.test(copyRows()[0]) && /profit \$74\.00/.test(copyRows()[0]) && /No copies in progress/.test(head()), "sold copy shows profit $74 (120 − 15 − $31; with copy #2 removed, the $5 buy is back in #1)", copyRows()[0]);
  act("cundo", 0).click(); act("cundo", 0).click(); await sleep(1200);
  check(TR().copies[0].status === "listed" && !st.ledger().manual.some(m => m.type === "sell") && p.w.eval("physOf(103).f") === 2, "Undo sale: back to Listed, sale removed, physical counts restored");
  p.w.eval(`setPhys(103, "f", 0); setPhys(107, "f", 0); setPhys(108, "f", 0); state.g.ledger.manual = []; plSave(true)`); await sleep(1200);
  click(p, "#gBack");
  const tc = [...p.d.querySelectorAll("#goals .gcard")].find(c => /Tarot run/.test(c.textContent));
  check(tc && /Copy #1 complete ✓/.test(tc.textContent) && /Done ✓/.test(tc.textContent), "custom set card shows Copy #1 complete / Done", tc && tc.textContent);
  click(p, `[data-gopen="${TR().id}"]`); click(p, "#gDel"); click(p, "#gDel"); await sleep(300);
  check(st.goals().length === 1 && st.goals()[0].name === "Arcana foils", "cleaned up the test custom set");

  console.log("P/L");
  click(p, "#gNew"); p.d.querySelector('[data-getribe="Arcana"]').click(); click(p, '[data-gtoggle="103"]');
  p.d.querySelector("#gName").value = "Tarot again"; click(p, "#gSaveGoal"); await sleep(300); click(p, "#gBack");
  const gid = name => st.goals().find(g => g.name === name).id, ARC = gid("Arcana foils"), TAR = gid("Tarot again");
  { const rec = JSON.parse(st.kv.get("owner:goals")); delete rec.inv; st.kv.set("owner:goals", JSON.stringify(rec)); }   // Main Collection gaps are tested in buy.test.js and store/test/ledger.test.js; here every buy is for a custom set
  await st.logBuy({ tx: "txA1", num: 103, finish: "Foil", sol: 1, usd: 120, time: 1798160000 });          // in both goals
  await st.logBuy({ tx: "txB2", num: 118, finish: "Serialized", sol: 5, usd: 600, time: 1798160100 });    // only Arcana wants Serialized #118
  await st.logBuy({ tx: "txC3", num: 50, finish: "Base", sol: 0.02, usd: 2.4, time: 1798160200 });       // in no goal
  click(p, '[data-gview="pl"]'); await sleep(300);
  const plRows = () => [...p.d.querySelectorAll("#goals .plrow")], rowOf = n => plRows().find(r => r.textContent.includes(`#${n} `));
  const plCard = label => [...p.d.querySelectorAll("#goals .plcards > div")].find(d => d.querySelector("small").textContent === label).querySelector("b").textContent;
  check(plRows().length === 3 && plRows().every(r => /OpenSea \(automatic\)/.test(r.textContent)), "P/L lists the 3 OpenSea buys Swamp Watch logged", plRows().map(r => r.textContent.trim().slice(0, 40)));
  check(rowOf(103).querySelector("select.plpick") && rowOf(118).querySelector("select").value === ARC && rowOf(50).querySelector("select").value === "", "#103 (in 2 goals) asks you to pick; #118 → Arcana foils; #50 → not in a goal");
  check(plCard("Spent") === "$722.40" && /3 cards bought/.test(G(p).textContent), "Spent = $722.40 for 3 cards", plCard("Spent"));
  const pickSel = rowOf(103).querySelector("select"); pickSel.value = TAR; pickSel.dispatchEvent(new p.w.Event("change", { bubbles: true })); await sleep(SAVE_WAIT);
  check(st.ledger().assign["os-txA1"].goal === TAR && !rowOf(103).querySelector("select.plpick"), "picking Tarot again for #103 is saved");
  click(p, '[data-plhide="os-txC3"]');
  check(!rowOf(50) && plCard("Spent") === "$720.00" && /Show 1 hidden/.test(G(p).textContent), "Hide #50: out of the totals and list (Show 1 hidden)");
  click(p, "#plAddSell");
  const fill = (id, v) => { p.d.querySelector("#" + id).value = v; };
  const pickV = (id, v) => { const el = p.d.querySelector("#" + id); el.value = v; el.dispatchEvent(new p.w.Event("change", { bubbles: true })); };
  const type = (id, v) => { const el = p.d.querySelector("#" + id); el.value = v; el.dispatchEvent(new p.w.Event("input", { bubbles: true })); };
  pickV("plWhat", "set"); pickV("plWhere", "eBay");
  fill("plGoal", ARC); fill("plSets", "1"); type("plPrice", "1000");
  check(p.d.querySelector("#plMFees").value === "132.9", "P/L sale on eBay: fees fill in as $132.90 (13.25% + $0.40)", p.d.querySelector("#plMFees").value);
  type("plMFees", "130"); type("plPrice", "1000");
  check(p.d.querySelector("#plMFees").value === "130", "fees typed by hand stay put");
  click(p, "#plSaveEntry"); await sleep(300);
  const man = st.ledger().manual;
  check(man.length === 1 && man[0].type === "sell" && man[0].usd === 1000 && man[0].fees === 130 && man[0].goal === ARC && man[0].sets === 1 && man[0].kind === "physical" && man[0].market === "eBay", "add a sale: saved (physical, eBay, $1,000, $130 fees, 1 set of Arcana foils)", man[0]);
  check(plCard("Sold") === "$1,000.00" && plCard("Sale fees") === "$130.00" && plCard("Profit") === "$150.00" && p.d.querySelector("#goals .plcards .plup"), "totals: sold $1,000, fees $130, profit $150", [plCard("Sold"), plCard("Profit")]);
  const goalRow = name => [...p.d.querySelectorAll("#goals .pltable tbody tr")].find(r => r.textContent.startsWith(name)).textContent;
  check(/\$600\.00.*\$870\.00.*\$270\.00/.test(goalRow("Arcana foils")) && /\$120\.00.*−\$120\.00/.test(goalRow("Tarot again")), "per goal: Arcana foils +$270, Tarot again −$120", [goalRow("Arcana foils"), goalRow("Tarot again")]);
  click(p, "#plAddBuy"); fill("plPrice", "40"); click(p, "#plSaveEntry");
  check(/Pick the card\./.test(p.d.querySelector("#plBox").textContent), "add a buy without a card: asks for it");
  fill("plNum", "106"); fill("plQty", "2"); fill("plPrice", "40"); fill("plFees", "5"); fill("plGoal", TAR); click(p, "#plSaveEntry"); await sleep(300);
  check(st.ledger().manual.length === 2 && plCard("Spent") === "$765.00" && /4 cards bought/.test(G(p).textContent), "physical buy of 2 × #106 ($40 + $5 fees): Spent $765, 4 cards (hidden #50 not counted)", plCard("Spent"));
  let csv = null; p.w.URL.createObjectURL = b => { csv = b; return "blob:x"; }; p.w.HTMLAnchorElement.prototype.click = function () {};   // jsdom can't download
  click(p, "#plCsv"); const text = csv && await new Promise(r => { const fr = new p.w.FileReader(); fr.onload = () => r(fr.result); fr.readAsText(csv); });
  check(text && text.split("\n")[0].startsWith("Date,Type,Source,Where") && text.split("\n").length === 6 && /OpenSea \(automatic\).*#?103|103,The Full Moon|103,/.test(text) && /,yes$/m.test(text), "Download spreadsheet: CSV with all 5 entries (hidden marked yes)", text);
  console.log("costs, packs and fee rates");
  click(p, "#plAddCost");
  check(p.d.querySelector("#plItem").value === "Redemption fee", "Add cost starts as a Redemption fee");
  fill("plPrice", "22.14"); click(p, "#plSaveEntry"); await sleep(300);
  const cost = st.ledger().manual.find(m => m.type === "cost");
  check(cost && cost.usd === 22.14 && cost.item === "Redemption fee" && plCard("Spent") === "$787.14" && /\$22\.14 other costs/.test(G(p).textContent), "redemption fee $22.14: saved as a cost, added to Spent ($787.14)", cost);
  click(p, "#plAddBuy"); pickV("plWhat", "pack");
  check(p.d.querySelector("#plItem").value === "Mudwater Pack" && !p.d.querySelector("#plNum"), "buying a pack: item Mudwater Pack, no card picker");
  fill("plQty", "3"); fill("plPrice", "30"); click(p, "#plSaveEntry"); await sleep(300);
  click(p, "#plAddSell"); pickV("plWhat", "pack"); type("plPrice", "25");
  check(p.d.querySelector("#plMFees").value === "3.03", "Whatnot fees on a $25 pack: $3.03", p.d.querySelector("#plMFees").value);
  click(p, "#plSaveEntry"); await sleep(300);
  const packRow = [...p.d.querySelectorAll("#goals .pltable tbody tr")].find(r => r.textContent.startsWith("Mudwater Pack"));
  check(packRow && /^Mudwater Pack2 in stock · 3 bought · 1 sold · cost \$10\.00 each · market \$55\.99 each \(\$111\.98 in stock\)\$30\.00\$21\.97−\$8\.03$/.test(packRow.textContent), "Packs & items: 2 in stock, spent $30, sold net $21.97", packRow && packRow.textContent);
  check(/4 cards bought/.test(G(p).textContent), "packs don't count as cards bought");
  click(p, "#plRatesToggle");
  const wr = p.d.querySelector('[data-plrate="Whatnot"]'); wr.value = "6"; wr.dispatchEvent(new p.w.Event("change", { bubbles: true })); await sleep(SAVE_WAIT);
  check(st.ledger().rates && st.ledger().rates.Whatnot === 6 && p.w.eval('feeFor("Whatnot", 100)') === 9.2, "Whatnot rate changed to 6%: saved, $100 sale → $9.20 fees", st.ledger().rates);
  click(p, "#plRatesToggle");
  p.w.eval(`state.g.ledger.manual = state.g.ledger.manual.filter(m => m.type !== "cost" && !m.item); state.g.ledger.rates = {}; plSave(true)`); await sleep(SAVE_WAIT); click(p, '[data-gview="goals"]'); click(p, '[data-gview="pl"]'); await sleep(300);
  const delBtn = () => p.d.querySelector(`[data-pldel="${st.ledger().manual.find(m => m.type === "buy").id}"]`);
  delBtn().click(); delBtn().click(); await sleep(300);
  check(st.ledger().manual.length === 1 && plCard("Spent") === "$720.00", "delete a manual entry (tap twice)");
  click(p, '[data-gview="goals"]'); click(p, `[data-gopen="${TAR}"]`); click(p, "#gDel"); click(p, "#gDel"); await sleep(300);
  check(st.goals().length === 1, "cleaned up the test goal");

  console.log("promo cards in custom sets");
  {
    p.w.eval(`state.g.view = "goals"; state.g.open = null; renderGoals();`); await sleep(200);
    click(p, "#gNew");
    const ptile = id => p.d.querySelector(`#goals .gtile[data-gtoggle="${id}"]`);
    check(ptile("prm-01") && ptile("prm-08") && /ApeFest promos/.test(G(p).textContent), "editor shows the 8 ApeFest promos to pick");
    click(p, '#goals .gtile[data-gtoggle="prm-01"]'); click(p, '#goals .gtile[data-gtoggle="prm-08"]'); click(p, '#goals .gtile[data-gtoggle="9"]');
    const sel01 = p.d.querySelector('select[data-gfin="prm-01"]'), sel08 = p.d.querySelector('select[data-gfin="prm-08"]');
    check(sel01 && [...sel01.options].map(o => o.value).join() === "Base,Foil" && sel01.value === "Base" && [...sel08.options].map(o => o.value).join() === "Foil", "promo finishes: Base / Foil (starts Base); PRM-08 Foil only");
    sel01.value = "Foil"; sel01.dispatchEvent(new p.w.Event("change", { bubbles: true }));
    p.d.querySelector("#gName").value = "Promo test"; click(p, "#gSaveGoal"); await sleep(SAVE_WAIT);
    const sg = st.goals().find(g => g.name === "Promo test");
    check(sg && sg.cards.some(c => c.num === "prm-01" && c.finish === "Foil") && sg.cards.some(c => c.num === "prm-08" && c.finish === "Foil") && sg.missing.includes("prm-01"), "saved with PRM-01 Foil and PRM-08 Foil; both missing", sg);
    p.w.eval(`state.g.open = "${sg.id}"; renderGoals();`); await sleep(300);
    const prow = () => [...p.d.querySelectorAll("#goals .crow")].map(r => r.textContent.replace(/\s+/g, " ")).find(t => /PRM-01/.test(t));
    check(/PRM-01 Away Game ApeFest promo/.test(prow()) && /Foil/.test(prow()) && /physical only/.test(prow()) && /\$186\.99 ↗/.test(prow()) && /physical · eBay/.test(prow()) && !p.d.querySelector('[data-gsrc="prm-01|digital"]'), "set view: PRM-01 row, physical only, priced $186.99 on eBay (no D)", prow());
    {   // the price opens the listing: looked up on tap, the card's MudwaterCards page if that fails
      const link = p.d.querySelector('[data-physbuy="prm-01|any"]'), f0 = p.w.fetch, asked = [], tabs = []; let answer = { finishes: { any: { physical: { lowest: { usd: 186.99, venue: "ebay", url: "https://mudwatercards.com/?go=ebay&card=prm-01" } } } } };
      p.w.open = () => { const w = { opener: 1, document: { body: {} }, location: { href: "" } }; tabs.push(w); return w; };
      p.w.fetch = async (u, o) => { if (String(u).startsWith("https://mudwatercards.com/")) { asked.push(String(u)); if (!answer) throw new Error("down"); return { ok: true, status: 200, json: async () => answer }; } return f0(u, o); };
      const tap = async () => { link.dispatchEvent(new p.w.MouseEvent("click", { bubbles: true, cancelable: true })); await sleep(30); };
      check(link.getAttribute("href") === "https://mudwatercards.com/apefest-2026/prm-01-away-game" && link.target === "_blank", "promo price is a link (its MudwaterCards page until tapped)");
      await tap(); check(tabs.length === 1 && tabs[0].location.href === "https://mudwatercards.com/?go=ebay&card=prm-01" && tabs[0].opener === null && /\/cards\/prm-01\/prices/.test(asked[0]), "tapped: opens the cheapest copy's listing in a new tab", [tabs.map(t => t.location.href), asked]);
      await tap(); check(asked.length === 1 && tabs[1].location.href.includes("go=ebay"), "again within 10 minutes: no second lookup");
      p.w.eval("physBuy.clear()"); answer = null; await tap(); check(tabs[2].location.href === link.href, "lookup down: opens the card's page instead");
      answer = { finishes: { any: { physical: { lowest: { url: "https://evil.test/x" } } } } }; await tap(); check(tabs[3].location.href === link.href, "a link to any other site is ignored");
      p.w.fetch = f0; p.w.eval("physBuy.clear()");
    }
    p.w.eval(`setPromo("prm-01", 1, "f"); renderGoals();`); await sleep(SAVE_WAIT + 200);
    check(!/✓/.test(prow()), "1 foil PRM-01 is kept back (like the Main Collection), so it doesn't count yet", prow());
    p.w.eval(`setPromo("prm-01", 2, "f"); setPromo("prm-08", 2, "f"); renderGoals();`); await sleep(SAVE_WAIT + 200);
    check(/✓/.test(prow()) && !st.goals().find(g => g.id === sg.id).missing.includes("prm-01"), "a second foil PRM-01 completes that card and updates what's missing", prow());
    p.w.eval(`setPromo("prm-01", 0, "f"); setPromo("prm-08", 0, "f"); state.g.list = state.g.list.filter(g => g.id !== "${sg.id}"); state.g.open = null; gSave(true); renderGoals();`); await sleep(SAVE_WAIT);
  }

  console.log("Main Collection: digital OR physical (Dec 26)");
  {
    // a card with no digital Foil: a physical foil covers the Main Collection, so it isn't a spare; a second one is
    const n = p.w.eval(`DATA.cards.map(c => c.number).find(n => !(state.C.cards.get(n) || {}).Foil && !(state.C.cards.get(n) || {}).Serialized && !(state.C.cards.get(n) || {})["Cracked Ice 1/1"] && !physOf(n).f)`);
    const before = p.w.eval(`gStats ? mainStats()[1].have : 0`);
    p.w.eval(`setPhys(${n}, "f", 1)`);
    check(p.w.eval(`mainStats()[1].have`) === before + 1 && p.w.eval(`gAvail({ num: ${n}, finish: "any" }, true, true)`) === 0, `#${n}: 1 physical foil fills the Main Collection's Foil, no spare for custom sets`);
    p.w.eval(`setPhys(${n}, "f", 2)`);
    check(p.w.eval(`gAvail({ num: ${n}, finish: "any" }, true, true)`) === 1 && p.w.eval(`gAvail({ num: ${n}, finish: "any" }, false, true)`) === 1 && p.w.eval(`gAvail({ num: ${n}, finish: "any" }, true, false)`) === 0, "2 physical foils: 1 spare (Both or Physical only), none from digital");
    const d = p.w.eval(`DATA.cards.map(c => c.number).find(n => (state.C.cards.get(n) || {}).Foil === 1 && !(state.C.cards.get(n) || {}).Serialized && !(state.C.cards.get(n) || {})["Cracked Ice 1/1"] && !physOf(n).f)`);
    if (d) { p.w.eval(`setPhys(${d}, "f", 1)`); check(p.w.eval(`gAvail({ num: ${d}, finish: "any" }, true, false)`) === 1 && p.w.eval(`gAvail({ num: ${d}, finish: "any" }, true, true)`) === 1, `#${d}: 1 digital + 1 physical foil → 1 spare; Count Digital shows the digital one (the physical covers the Main Collection)`); p.w.eval(`setPhys(${d}, "f", 0)`); }
    p.w.eval(`setPhys(${n}, "f", 0)`); await sleep(SAVE_WAIT);
  }

  console.log("physical alerts switches");
  {
    p.w.eval(`state.g.view = "goals"; state.g.open = null; renderGoals();`); await sleep(200);
    const doc = () => JSON.parse(st.kv.get("owner:goals"));
    check(p.d.querySelector("[data-gpromoalerts]").getAttribute("aria-checked") === "false", "ApeFest promo alerts switch starts off");
    click(p, "[data-gpromoalerts]"); await sleep(SAVE_WAIT);
    check(doc().promoAlerts === true && /cheaper physical copy/.test(G(p).textContent), "promo alerts on: saved", doc().promoAlerts);
    const gid0 = st.goals()[0].id; click(p, `[data-gopen="${gid0}"]`); await sleep(300);
    check(p.d.querySelector("[data-gphysalerts]").getAttribute("aria-checked") === "false", "custom set Physical alerts switch starts off");
    click(p, "[data-gphysalerts]"); await sleep(SAVE_WAIT);
    check(st.goals()[0].physAlerts === true && doc().promoAlerts === true, "Physical alerts on: saved, promo setting kept");
    click(p, "[data-gphysalerts]"); click(p, "#gBack"); click(p, "[data-gpromoalerts]"); await sleep(SAVE_WAIT);
    check(st.goals()[0].physAlerts === false && doc().promoAlerts === false, "both off again");
  }

  console.log("big-move alerts (Dec 26)");
  {
    const doc = () => JSON.parse(st.kv.get("owner:goals"));
    p.w.eval(`state.g.view = "goals"; state.g.open = null; renderGoals();`); await sleep(200);
    check(p.d.querySelector("[data-gbigalerts]").getAttribute("aria-checked") === "false", "Big-move alerts switch starts off");
    const c = doc().cares, exp = JSON.parse(p.w.eval(`JSON.stringify(gCares())`));
    check(c && JSON.stringify(c) === JSON.stringify(exp) && c.need.length + c.spare.length > 0, "needs and spares are synced for Swamp Watch", c && [c.need.length, c.spare.length]);
    const bs = p.w.eval(`mainStats()[0].missing.length + mainStats()[1].missing.length`);
    check(c.need.length === bs, "needs = the Main Collection's missing Base + Foil", [c.need.length, bs]);
    const n = Number(c.need[0].split("|")[0]), f = c.need[0].split("|")[1];
    p.w.eval(`setPhys(${n}, "${f === "Base" ? "b" : "f"}", 1)`); await sleep(SAVE_WAIT);
    check(!doc().cares.need.includes(c.need[0]), `marking a physical copy of #${n} ${f}: no longer needed`);
    p.w.eval(`setPhys(${n}, "${f === "Base" ? "b" : "f"}", 2)`); await sleep(SAVE_WAIT);
    check(doc().cares.spare.includes(c.need[0]), "a second copy: now a spare");
    p.w.eval(`setPhys(${n}, "${f === "Base" ? "b" : "f"}", 0)`); await sleep(SAVE_WAIT);
    check(JSON.stringify(doc().cares) === JSON.stringify(c), "back to 0: lists as before");
    const w0 = st.calls.filter(x => x.method === "PUT" && /\/goals$/.test(x.url)).length; p.w.eval(`gSyncMissing()`); await sleep(SAVE_WAIT);
    check(st.calls.filter(x => x.method === "PUT" && /\/goals$/.test(x.url)).length === w0, "nothing changed: no save sent");
    click(p, "[data-gbigalerts]"); await sleep(SAVE_WAIT);
    check(doc().bigAlerts === true && /floor drops 25%/.test(G(p).textContent), "switch on: saved");
    click(p, "[data-gbigalerts]"); await sleep(SAVE_WAIT);
    check(doc().bigAlerts === false, "off again");
  }

  console.log("Auto agent: practice run and Targets");
  {
    const doc = () => JSON.parse(st.kv.get("owner:goals")), T = s => (p.d.querySelector(s) || { textContent: "" }).textContent.replace(/\s+/g, " ");
    const sw = () => p.d.querySelector("[data-gpractice]");
    check(sw().getAttribute("aria-checked") === "false" && /Nothing is spent/.test(T(".gprac")) && !doc().practice, "switch starts off and says nothing is spent");
    click(p, "[data-gpractice]"); await sleep(SAVE_WAIT); const on = doc().practice;
    check(/^\d{4}-.*Z$/.test(on) && sw().getAttribute("aria-checked") === "true" && /\d+ of \d+ cards your sets need have a Target/.test(T(".gprac")), "on: saved with its start time; says how many cards have a Target", [on, T(".gprac")]);
    p.w.eval(`{ const g = state.g.list.find(g => gStats(g).rows.some(x => x.left > 0 && x.v > 0)); g.cards.forEach(c => { c.target = null; }); state.g.open = g.id; renderGoals(); }`);
    const rows = () => JSON.parse(p.w.eval(`JSON.stringify(gStats(state.g.list.find(g => g.id === state.g.open)).rows.filter(x => x.left > 0 && !isPromoNum(x.num)).map(x => [x.num, x.v, x.target]))`)), fillable = rows().filter(r => r[1] > 0);
    check(/0 of \d+ needed cards have a Target/.test(T(".gfill")) && T("#gFillGo") === "Fill " + fillable.length && !p.d.querySelector("#gFillClear"), "custom set: how many have a Target, and a Fill button", T(".gfill"));
    const box = p.d.querySelector(`[data-gtarget="${fillable[0][0]}"]`); box.value = "0.07"; box.dispatchEvent(new p.w.Event("change", { bubbles: true }));
    p.d.querySelector("#gFillPct").value = "20"; if (p.d.querySelector("#gFillGo")) click(p, "#gFillGo"); await sleep(SAVE_WAIT);
    const r = rows();
    check(r[0] && r.find(x => x[0] === fillable[0][0])[2] === 0.07 && r.filter(x => x[1] > 0 && x[0] !== fillable[0][0]).every(x => x[2] === Math.round(x[1] * 0.8 * 1e4) / 1e4), "Fill: 20% under today's floor; a typed Target stays", r.slice(0, 4));
    check(doc().practice === on && doc().goals.some(g => g.cards.some(c => c.target === 0.07)), "saved; the practice run's start time is unchanged");
    click(p, "#gFillClear"); check(/Tap again/.test(T("#gFillClear")) && rows().some(x => x[2] != null), "Clear asks first"); click(p, "#gFillClear"); await sleep(SAVE_WAIT);
    check(rows().every(x => x[2] == null), "Clear: all Targets gone");
    p.w.eval(`state.g.open = null; renderGoals()`); click(p, "[data-gpractice]"); await sleep(SAVE_WAIT); check(doc().practice === null, "off again");
  }

  console.log("Refresh picks up new buys");
  {
    p.w.eval(`state.g.view = "pl"; state.g.open = null; state.g.ledger = null; state.g.plStatus = ""; renderGoals();`); await sleep(600);
    const n0 = p.d.querySelectorAll("#goals .plrow").length;
    await st.logBuy({ tx: "txRefresh1", num: 52, finish: "Foil", sol: 0.3, usd: 19.63, time: Math.floor(Date.now() / 1000) });
    click(p, "#cRefresh"); await sleep(2000);
    check(p.d.querySelectorAll("#goals .plrow").length === n0 + 1 && /#52 /.test(p.d.querySelector("#goals").textContent), "Refresh: a buy Swamp Watch just logged shows up in P/L without reloading", [n0, p.d.querySelectorAll("#goals .plrow").length]);
    p.w.eval(`state.g.view = "goals"; renderGoals();`);
  }

  console.log("estimates: digital / physical / cheapest");
  {
    const nums = p.w.eval(`DATA.cards.map(c => c.number).filter(n => gOwned({ num: n, finish: "any" }) === 0).slice(0, 3)`);
    p.w.eval(`state.g.list.push({ id: "estx", name: "Estimate test", alerts: false, sets: null, cards: ${JSON.stringify(nums)}.map(n => ({ num: n, finish: "any", target: null })), missing: [], left: {}, copies: [{ id: "ce1", status: "active", created: "2026-12-25", listed: null, sale: null }], est: "digital" }); state.g.view = "goals"; state.g.open = "estx"; renderGoals();`); await sleep(300);
    const rate = p.w.eval("state.usd.rate"), dig = nums.map(n => p.w.eval(`gPrice({ num: ${n}, finish: "any" }).v`) * rate), tot = () => [...p.d.querySelectorAll("#goals .ctotal")].map(e => e.textContent.replace(/\s+/g, " "))[0];
    const fmt = v => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    check(new RegExp(fmt(dig.reduce((a, b) => a + b, 0)).replace(/[$.]/g, "\\$&") + ".*all digital").test(tot()), "Digital (default): total = OpenSea floors in USD", [tot(), dig]);
    click(p, '[data-gest="physical"]'); await sleep(SAVE_WAIT);
    check(st.goals().find(g => g.id === "estx").est === "physical" && /\$30\.00\s*all physical/.test(tot()), "Physical: 3 × cheapest copy $10 = $30, choice saved", tot());
    click(p, `[data-gsrc="${nums[0]}|digital"]`); await sleep(SAVE_WAIT);
    const mixed = 20 + dig[0];
    check(st.goals().find(g => g.id === "estx").cards[0].src === "digital" && tot().includes(fmt(mixed)) && /digital .* \+ \$20\.00 physical/.test(tot()) && /your pick/.test(G(p).textContent), "one card set to D: total mixes digital + $20 physical, pick saved", tot());
    click(p, `[data-gsrc="${nums[0]}|digital"]`); await sleep(SAVE_WAIT);
    check(!("src" in st.goals().find(g => g.id === "estx").cards[0]) && /\$30\.00/.test(tot()), "tapping it again goes back to the set's choice");
    click(p, '[data-gest="cheapest"]'); await sleep(200);
    const cheap = dig.reduce((a, d) => a + Math.min(d, 10), 0);
    check(tot().includes(fmt(cheap)), "Cheapest: each card at the lower of digital and physical", [tot(), cheap]);
    const allBtn = () => p.d.querySelector("#gPickAll"), noneBtn = () => p.d.querySelector("#gPickNone"), boxes = () => [...p.d.querySelectorAll("#goals input[data-gpick]")];
    check(allBtn() && allBtn().textContent === "Select all 3" && !allBtn().disabled && noneBtn().disabled && boxes().length === 3 && allBtn().closest(".pickrow").nextElementSibling.matches(".crow"), "Select all 3 and Select none, right above the cards");
    click(p, "#gPickAll");
    check(boxes().every(b => b.checked) && /3 cards selected/.test(p.d.querySelector("#gPickBar").textContent) && allBtn().disabled && !noneBtn().disabled, "Select all ticks every card; Select none lights up", p.d.querySelector("#gPickBar").textContent);
    boxes()[0].click(); 
    check(!allBtn().disabled && !noneBtn().disabled && /2 cards selected/.test(p.d.querySelector("#gPickBar").textContent), "unticking one: 2 selected, both buttons usable");
    click(p, "#gPickNone");
    check(boxes().every(b => !b.checked) && p.d.querySelector("#gPickBar").hidden, "Select none clears them all");
    p.w.eval(`state.g.list = state.g.list.filter(g => g.id !== "estx"); state.g.open = null; gSave(true); renderGoals();`); await sleep(SAVE_WAIT);
  }

  console.log("redemptions");
  {
    const OA = "J2dAPPMJuGu1HSvyMTi2AC6eZzHNV8pgnsqFu7MKHXDF", OB = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
    const id = k => ("Xtm" + k).padEnd(43, "a");
    await st.logMove({ to: OA, time: 1798217982, items: [{ id: id(1), name: "The Skipper", num: 9, finish: "Base" }, { id: id(2), name: "The Skipper", num: 9, finish: "Base" }, { id: id(3), name: "Lion Dance", num: 42, finish: "Foil" }, { id: id(4), name: "Mudwater Pack", num: null, finish: null, pack: true }, { id: id(5), name: "Mystery", num: null, finish: null }] });
    await st.logMove({ to: OB, time: 1798300000, items: [{ id: id(6), name: "Dead Calm", num: 5, finish: "Foil" }] });
    p.w.eval(`setPhys(9, "b", 1); setPhys(42, "f", 0); state.g.view = "goals"; state.g.open = null; renderGoals(); movesLoad()`); await sleep(1200);
    const mvRows = () => [...p.d.querySelectorAll("#goals .gmoves .mvrow")].map(r => r.textContent.replace(/\s+/g, " ").trim());
    check(mvRows().length === 2 && /1 item left your wallet on .* to 9xQe…VFin/.test(mvRows()[0]) && /5 items left your wallet .* to J2dA…HXDF/.test(mvRows()[1]) && /3 cards \(2 Base, 1 Foil\) \+ 1 pack \+ 1 not identified/.test(mvRows()[1]), "Redemptions card lists both batches, newest first, with what's in them", mvRows());
    const rid = st.moves().find(b => b.to === OA).id, oid = st.moves().find(b => b.to === OB).id;
    click(p, `[data-mvshow="${rid}"]`);
    check(/#9 The Skipper · Base ×2/.test(G(p).textContent) && /Mudwater Pack/.test(G(p).textContent), "Show items lists the cards");
    click(p, `[data-mvign="${oid}"]`); await sleep(400);
    check(st.moves().find(b => b.id === oid).status === "ignored" && mvRows().length === 1 && /Show history \(1\)/.test(G(p).textContent), "Not a redemption: hidden under history");
    click(p, `[data-mvred="${rid}"]`); await sleep(600);
    check(p.d.querySelector("#mvFee") && /Add 1 Mudwater Pack to Packs/.test(G(p).textContent) && /1 item couldn't be identified/.test(G(p).textContent), "Redeemed form: fee, the pack, a note about the unidentified item");
    p.d.querySelector("#mvFee").value = "22.14"; p.d.querySelector("#mvPackCost0").value = "30"; click(p, "#mvSave"); await sleep(1500);
    const L = st.ledger().manual, fe = L.find(m => m.item === "Redemption fee"), pk = L.find(m => m.item === "Mudwater Pack");
    check(st.moves().find(b => b.id === rid).status === "redeemed" && fe && fe.usd === 22.14 && fe.type === "cost" && pk && pk.type === "buy" && pk.qty === 1 && pk.usd === 30, "saved: on the way, $22.14 redemption fee cost and the pack ($30) in P/L", L);
    check(/On the way/.test(mvRows()[0]) && p.w.eval("physOf(9).b") === 1, "shows On the way; physical counts not changed yet", mvRows()[0]);
    click(p, `[data-mvarr="${rid}"]`); await sleep(1500);
    check(st.moves().find(b => b.id === rid).status === "arrived" && p.w.eval("physOf(9).b") === 3 && p.w.eval("physOf(42).f") === 1 && st.marks(ME)[9].b === 3 && st.marks(ME)[42].f === 1, "Arrived: 2 Base #9 and 1 foil #42 added to physical cards (saved online)", st.marks(ME));
    check(/Nothing on the way/.test(G(p).textContent), "nothing left on the way");
    click(p, "#mvHist"); const u = () => p.d.querySelector(`[data-mvundo="${rid}"]`); u().click(); u().click(); await sleep(1500);
    check(st.moves().find(b => b.id === rid).status === "redeemed" && p.w.eval("physOf(9).b") === 1 && !p.w.eval("physOf(42).f"), "Undo arrived: back to on the way, physical cards taken back off");
    u().click(); u().click(); await sleep(1500);
    check(st.moves().find(b => b.id === rid).status === "new" && !st.ledger().manual.some(m => m.note && m.note.startsWith("Redemption ")), "Undo redeemed: back to a question, fee and pack removed from P/L");
    p.w.eval(`setPhys(9, "b", 0)`); st.kv.delete("owner:moves"); p.w.eval("movesLoad()"); await sleep(600);
    check(!p.d.querySelector("#goals .gmoves"), "no moves: no Redemptions card");
  }

  console.log("another browser on the same computer signs in with the passkey");
  const p2 = await page({ passkey: pk });
  p2.d.querySelector("#ctab-goals").click();
  check(/Your custom sets are private/.test(G(p2).textContent) && !/Arcana foils/.test(G(p2).textContent), "new browser: signed out, goals not shown");
  click(p2, "#gSignIn"); await sleep(400);
  check(/Arcana foils/.test(G(p2).textContent), "Face ID / Touch ID sign-in loads the goals");

  console.log("cancelled sign-in");
  const p3 = await page({ passkey: pk });
  p3.d.querySelector("#ctab-goals").click(); pk.cancel = true;
  click(p3, "#gSignIn"); await sleep(300); pk.cancel = false;
  check(/Cancelled/.test(G(p3).textContent) && !p3.w.localStorage.getItem("swampswap.gtoken"), "cancelling says so; stays signed out");

  console.log("backup key");
  click(p2, "#gBackup"); await sleep(200);
  const key = p2.d.querySelector("#goals .codebox .code").textContent;
  check(key && key.length >= 16 && /keep it private/i.test(G(p2).textContent), "Backup key shows once with a keep-private note");
  const p4 = await page();   // no passkey support at all
  p4.d.querySelector("#ctab-goals").click();
  check(/can't use passkeys/.test(G(p4).textContent) && !p4.d.querySelector("#gSignIn"), "browser without passkeys: says so, offers backup key");
  click(p4, "#gKeyShow"); p4.d.querySelector("#gKeyIn").value = "nope"; click(p4, "#gKeyGo"); await sleep(200);
  check(/backup key isn't right/.test(G(p4).textContent), "wrong backup key refused");
  p4.d.querySelector("#gKeyIn").value = key; click(p4, "#gKeyGo"); await sleep(400);
  check(/Arcana foils/.test(G(p4).textContent), "right backup key signs in");

  console.log("delete, sign out, expired session");
  click(p4, "[data-gopen]"); click(p4, "#gDel");
  check(/Tap again/.test(p4.d.querySelector("#gDel").textContent) && st.goals().length === 1, "Delete asks to tap again first");
  click(p4, "#gDel"); await sleep(200);
  check(st.goals().length === 0 && /No custom sets yet/.test(G(p4).textContent), "second tap deletes it online");
  click(p4, "#gOut");
  check(!p4.w.localStorage.getItem("swampswap.gtoken") && p4.d.querySelector("#ctab-goals").hidden && !G(p4).textContent.trim() && !p4.w.localStorage.getItem("swampswap.owner"), "Sign out forgets the session and hides the tab");
  const p5 = await page({ passkey: pk, storage: { "swampswap.gtoken": JSON.stringify("l.1.x.bad") } }, ME, "");
  p5.d.querySelector("#ctab-goals").click(); await sleep(200); check(!p5.d.querySelector("#ctab-goals").hidden, "his own browser keeps the tab when the 30 days are up");
  check(/Your custom sets are private/.test(G(p5).textContent), "a bad or expired session goes back to sign in");

  for (const x of [other, guest, plain, p, p2, p3, p4, p5]) check(!x.errs.length, "no page errors", x.errs);
  done("goals");
})();
