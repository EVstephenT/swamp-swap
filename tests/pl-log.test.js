// Logging and editing P/L entries (Stephen, Dec 28): "I bought it" from a set or card page, tax / shipping / notes, editing any
// entry (also automatic OpenSea buys and wallet moves), physical counts kept right, and two tabs not undoing each other.
const { open, fakeFetch, fakeStore, fakePasskey, nftsFrom, parseHoldings, sleep, check, done } = require("./lib");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY";
(async () => {
  const J = b => ({ ok: true, status: 200, json: async () => b }), wa = nftsFrom(parseHoldings("110=B2F1;84=F1;60=B1"));
  const physical = { updated: new Date().toISOString(), cards: { "110|Foil": { v: 19, low: 21, venue: "ebay" } }, urls: {}, promos: { "prm-07": { v: 300, low: 280, venue: "ebay", url: "https://mudwatercards.com/apefest-2026/prm-07-x", thumb: "https://img.test/7.webp" } }, sealed: {} };
  const base = fakeFetch({ wallets: { [ME]: wa }, prices: { "110|Foil": 0.5, "84|Foil": 0.3 }, physical });
  const net = async (u, o) => typeof u === "string" && u.includes("coingecko") ? J({ solana: { usd: 50 } }) : typeof u === "string" && u.includes("/best") ? J({ listings: [] }) : typeof u === "string" && u.includes("event_type=sale") ? J({ asset_events: [], next: null }) : base(u, o);
  const st = await fakeStore("https://store.test"), pk = fakePasskey(), T = e => e ? e.textContent.replace(/\s+/g, " ").trim() : "";
  const p = await open(`https://x.test/swap/?signin&c=${ME}`, { fetch: st.wrap(net), store: st.url, passkey: pk }).ready(1300);
  const kit = p => { const $ = s => p.d.querySelector(s); return { $, click: s => { const e = $(s); if (!e) throw new Error("nothing to click: " + s); e.click(); }, set: (id, v) => { const e = $("#" + id); if (!e) throw new Error("no field " + id); if (e.type === "checkbox") e.checked = v; else e.value = v; e.dispatchEvent(new p.w.Event("input", { bubbles: true })); e.dispatchEvent(new p.w.Event("change", { bubbles: true })); }, box: () => T($("#plBox")) }; };
  const { $, click, set, box } = kit(p), man = () => st.ledger().manual, phys = (id, k) => p.w.eval(`isPromoNum(${JSON.stringify(id)}) ? promoCount(${JSON.stringify(id)}, "${k}") : physOf(${JSON.stringify(id)}).${k}`);
  click("#ctab-goals"); click("#gSignIn"); await sleep(200); $("#gSetupIn").value = await st.setupCode(); click("#gSetupGo"); await sleep(600);
  p.w.eval(`{ const g = { id: "promos1", alerts: true, name: "All Promo Base", cards: [{ num: "prm-07", finish: "Base", target: null }, { num: 110, finish: "any", target: null }] }; gCopiesOf(g); state.g.list.push(g); state.g.open = g.id; renderGoals(); gSyncMissing(); }`); await sleep(1000);
  const row = n => [...p.d.querySelectorAll("#goals .crow")].find(r => T(r).includes(n)), setLeft = () => JSON.stringify(st.goals().find(g => g.id === "promos1").left);

  console.log("I bought it: PRM-07 on eBay, $220 + tax");
  row("PRM-07").querySelector("[data-bought]").click();
  check(/^I bought itPRM-07 .*\(ApeFest promo\)/.test(box()) && $("#plFin").value === "Base" && $("#plWhere").value === "eBay" && !$("#plKind") && $("#plBox img").src === "https://img.test/7.webp" && $("#plDate").value === p.w.eval("today()"), "opens with the card, its art, Base (what the set wants), eBay and today filled in", box());
  check($("#plMkt").value === "280" && $("#plGoal").value === "~base" && /goes to your Main Collection – Promo Base.*All Promo Base will still need one/.test(box()) && $("#plWay").checked && $("#plCount").checked, "market price filled in; the first Base goes to the Main Collection, said plainly; on the way and counted", [box(), $("#plMkt").value, $("#plGoal").value]);
  set("plPrice", "220"); set("plTax", "18.43");
  check(/Total cost \$238\.43 · before tax, 21% under the cheapest listed then \(\$280\.00\)/.test(T($("#plTotal"))), "live total, and the deal before tax", T($("#plTotal")));
  set("plRef", "https://www.ebay.com/itm/123"); set("plNote", "Offer accepted"); click("#plSaveEntry"); await sleep(1300);
  let e = man()[0];
  check(e && e.num === "prm-07" && e.finish === "Base" && e.usd === 220 && e.fees === 18.43 && e.tax === 18.43 && e.mkt === 280 && e.base && e.phys && e.way && e.market === "eBay" && e.note === "Offer accepted" && e.goal === null, "saved with everything", e);
  check(!$("#plBox") && phys("prm-07", "b") === 1 && st.marks(ME)["prm-07"].b === 1 && /Logged: PRM-07 .* Base, \$238\.43\. Added to your physical cards\. It's under On the way\./.test(T($("#goals"))), "closed; counted as physical (also online); says what it did", T($("#goals")).slice(0, 300));
  row("PRM-07").querySelector("[data-bought]").click();
  check($("#plGoal").value === "promos1" && !/still need one/.test(box()), "the next one goes to the set"); set("plPrice", "250"); set("plWhere", "In person");
  check(!$("#plWay").checked, "in person: already here"); click("#plSaveEntry"); await sleep(1300);
  check(phys("prm-07", "b") === 2 && !/prm-07/.test(setLeft()), "the set has it now, so alerts for it stop", setLeft());

  console.log("on the way");
  p.w.eval("state.g.open = null; renderGoals()");
  check(/Purchases on the way 1.*PRM-07.*Bought .* on eBay · \$238\.43 · ebay\.com ↗ · Offer accepted/.test(T($("#goals .gmoves"))), "listed on the Custom sets page with its order link and note", T($("#goals .gmoves")));
  click("#goals [data-plway]"); await sleep(300);
  check(!man().some(m => m.way) && !/Purchases on the way/.test(T($("#goals"))) && phys("prm-07", "b") === 2, "Arrived: off the list, counts unchanged");

  // Left out of the counts until it's here: Arrived offers to add it
  for (const [btn, n] of [['data-add="1"', 3], [null, 3]]) {
    p.w.eval(`state.g.ledger.manual.push({ id: "mway", date: today(), type: "buy", kind: "physical", num: "prm-07", finish: "Base", qty: 1, price: 5, cur: "USD", usd: 5, fees: 0, goal: null, copy: null, sets: 0, item: "", market: "eBay", note: "", way: true }); renderGoals()`);
    check(/Arrived, add to my cards Arrived, already counted/.test(T($(".gmoves"))), "not counted yet: asks whether to add it", T($(".gmoves"))); if (btn) click(`#goals [${btn}]`); else click('#goals [data-plway="mway"]:not([data-add])'); await sleep(1100);
    const m = man().find(m => m.id === "mway"); check(m && !m.way && !!m.phys === !!btn && phys("prm-07", "b") === (btn ? n : 2), btn ? "added on arrival" : "already counted: left alone", [m, phys("prm-07", "b")]);
    if (btn) p.w.eval(`physAdd("prm-07", "Base", -1)`); p.w.eval(`state.g.ledger.manual = state.g.ledger.manual.filter(m => m.id !== "mway"); plSave(true)`); await sleep(900);
  }
  console.log("editing");
  click('[data-gview="pl"]'); await sleep(400);
  const plRow = t => [...p.d.querySelectorAll("#goals .plrow")].find(r => T(r).includes(t));
  check(/tax \$18\.43/.test(T(plRow("Offer accepted"))) && /21% under/.test(T(plRow("Offer accepted"))) && /Main Collection – Promo Base/.test(T(plRow("Offer accepted"))), "P/L row: tax, the deal, note", T(plRow("Offer accepted")));
  plRow("Offer accepted").querySelector("[data-pledit]").click();
  check(/^Edit this buy/.test(box()) && $("#plPrice").value === "220" && $("#plTax").value === "18.43" && $("#plNote").value === "Offer accepted" && $("#plGoal").value === "~base", "Edit shows what was saved");
  set("plTax", "19.1"); set("plShip", "4"); set("plNote", "Offer accepted, mint"); set("plFin", "Foil"); click("#plSaveEntry"); await sleep(1300);
  e = man().find(m => m.note === "Offer accepted, mint");
  check(man().length === 2 && e.fees === 23.1 && e.ship === 4 && e.finish === "Foil" && phys("prm-07", "b") === 1 && phys("prm-07", "f") === 1, "changed in place; the physical count moves from Base to Foil", [e, phys("prm-07", "b"), phys("prm-07", "f")]);
  const delB = () => $(`[data-pldel="${e.id}"]`); delB().click(); check(/take it off your physical cards\? Tap again/.test(T(delB())), "Delete asks first"); delB().click(); await sleep(1300);
  check(man().length === 1 && phys("prm-07", "f") === 0 && phys("prm-07", "b") === 1, "Delete says so, then takes the copy off the physical cards too");
  click("#plAddSell"); set("plNum", "110"); set("plKind", "physical"); set("plPrice", "30"); check($("#plMFees").value !== "", "sale: fees fill in by themselves"); click("#plCancel"); check(!$("#plBox") && man().length === 1, "Cancel saves nothing");
  click("#plAddBuy"); set("plNum", "110"); set("plFin", "Foil"); set("plPrice", "10"); set("plTax", "-1"); click("#plSaveEntry"); check(/can't be negative/.test(box()), "a negative tax is refused"); p.d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); check(!$("#plBox"), "Escape closes it");

  console.log("automatic OpenSea buys");
  await st.logBuy({ tx: "TxAuto1", num: 84, finish: "Foil", sol: 0.4, usd: 20, time: 1798400000 });
  click('[data-gview="goals"]'); click('[data-gview="pl"]'); await sleep(500);
  const auto = JSON.parse(st.kv.get("owner:ledger:auto")).auto[0];
  $(`[data-pledit="${auto.id}"]`).click();
  check(/Edit this OpenSea buy/.test(box()) && /stays on record/.test(box()) && !$("#plPrice") && $("#plUsdNew").value === "", "opens with only what can be changed", box());
  set("plNote", "For Sam"); set("plUsdNew", "21.5"); set("plFees", "0.5"); click("#plSaveEntry"); await sleep(400);
  const a = st.ledger().assign[auto.id], r84 = T(plRow("For Sam"));
  check(a.note === "For Sam" && a.usd === 21.5 && a.fees === 0.5 && !("goal" in a) && JSON.parse(st.kv.get("owner:ledger:auto")).auto[0].usd === 20 && /\$21\.50/.test(r84) && /edited, logged as \$20\.00/.test(r84), "his note and cost beside it; the logged purchase is untouched", [a, r84]);
  $(`[data-plhide="${auto.id}"]`).click(); await sleep(900); check(st.ledger().assign[auto.id].note === "For Sam" && st.ledger().assign[auto.id].hidden, "hiding it keeps the note"); click("#plToggleHidden"); $(`[data-plhide="${auto.id}"]`).click(); await sleep(900);
  $(`[data-pledit="${auto.id}"]`).click(); set("plUsdNew", ""); set("plFees", ""); set("plNote", ""); click("#plSaveEntry"); await sleep(400);
  check(!st.ledger().assign[auto.id] && /\$20\.00/.test(T(plRow("The ") || plRow("OpenSea (auto"))), "clearing them goes back to what was logged", st.ledger().assign);

  console.log("two tabs");
  const stor = {}; for (let i = 0; i < p.w.localStorage.length; i++) { const k = p.w.localStorage.key(i); stor[k] = p.w.localStorage.getItem(k); }
  const c = await open(`https://x.test/swap/?card=110&f=foil&c=${ME}`, { fetch: st.wrap(net), store: st.url, storage: stor }).ready(1500), K = kit(c), yours = () => T([...c.d.querySelectorAll("#cardpage .cpx")].find(x => /^Yours/.test(T(x))));
  p.w.eval(`state.g.ledger.manual[0].note = "changed in the first tab"; plSave(true)`); await sleep(200);
  K.click("#cardpage [data-bought]");
  check(K.$("#plFin").value === "Foil" && /Foil/.test(K.$("#plBox img").src + K.box()) && K.$("#plGoal").value === "promos1", "I bought it on the card page: this finish, and the set that needs it", K.box());
  K.set("plKind", "physical"); K.set("plWhere", "BAYC P2P"); K.set("plPrice", "15"); K.click("#plSaveEntry"); await sleep(1500);
  check(man().length === 2 && man().some(m => m.note === "changed in the first tab") && man().some(m => m.num === 110 && m.market === "BAYC P2P" && m.goal === "promos1"), "both tabs' changes are kept", man());
  check(setLeft() === '{"prm-07":1}' && c.w.eval("physOf(110).f") === 1 && /Your records.*Bought .* · BAYC P2P · \$15\.00/.test(yours()) && /Physical Foil1/.test(yours()), "the set stops asking for it (alerts too); shown under Your records", [setLeft(), yours()]);
  for (const k of ["swampswap.physical", "swampswap.plsaved"]) { p.w.localStorage.setItem(k, c.w.localStorage.getItem(k)); p.w.dispatchEvent(new p.w.StorageEvent("storage", { key: k })); } await sleep(400);
  check(p.w.eval("physOf(110).f") === 1 && p.w.eval("state.g.ledger.manual.length") === 2, "the first tab picks both up by itself");
  // Merge rules, directly
  const mg = p.w.eval(`(() => { const E = (id, note) => ({ id, note }), S = L => ({ manual: L, assign: {}, rates: {} }); return plMerge(S([E("a"), E("b"), E("c"), E("d")]), S([E("a", "mine"), E("b"), E("d", "mine"), E("x")]), S([E("a"), E("b", "theirs"), E("c"), E("y")])).manual.map(e => e.id + ":" + (e.note || "")).join(); })()`);
  check(mg === "a:mine,b:theirs,y:,d:mine,x:", "merge: mine where I changed it, theirs where they did, my deletes and both sides' new ones", mg);
  const late = p.w.eval(`(() => { const now = plCopy(state.g.ledger.manual); plTake({ auto: [], manual: [], assign: {}, rates: {}, updated: "2020-01-01T00:00:00.000Z" }); return state.g.ledger.manual.length === now.length; })()`); check(late, "an old answer from the store never replaces a newer one");

  console.log("notes on wallet moves");
  await st.logMove({ to: "9".repeat(44), time: 1798400000, items: [{ pack: false, id: "Dddddddddddddddddddddddddddddddddddddddddd1", num: 60, finish: "Base", name: "x" }] });
  p.w.eval(`state.g.view = "goals"; state.g.open = null; movesLoad()`); await sleep(300);
  const mvr = () => $("[data-mvnote]").closest(".mvrow");
  click("[data-mvnote]"); $("#mvNoteIn").value = "Gift for <b>Ray</b>"; click("[data-mvnsave]"); await sleep(300);
  check(st.moves()[0].note === "Gift for <b>Ray</b>" && /Gift for <b>Ray<\/b>/.test(T(mvr())) && !mvr().querySelector(".plnote b") && st.moves()[0].status === "new", "saved and shown as text; the move's status is unchanged", st.moves()[0]);
  // A redemption's entry keeps the start of its note, which Undo needs
  check(p.w.eval(`plRecord(Object.assign(plBlank("cost"), { id: "z", price: "9", note: "cheap" }), { id: "z", note: "Redemption Dec 26 · 9999…9999", goal: null }).note`) === "Redemption Dec 26 · 9999…9999 · cheap", "a redemption's fee keeps its tag when its note is changed");
  check(p.errs.length === 0 && c.errs.length === 0, "no page errors", [p.errs, c.errs]);
  done("pl-log");
})().catch(e => { console.log("  FAIL crashed:", e); process.exit(1); });
