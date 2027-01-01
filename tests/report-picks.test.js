// Market report ↔ custom sets (Dec 27): selecting an opportunity shows its estimated cost and selects the same card in
// the custom set that needs it (both ways, D / P too); "Needed for" and Restock follow the finish (Base never counts
// for an any-foil set). Real store code in memory; the saved report is put straight into the store.
const { sleep, nftsFrom, loadFixture, fakeFetch, fakeStore, fakePasskey, open, check, done } = require("./lib");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY";
const wa = nftsFrom(loadFixture()[0]);
const prices = {}, items = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = 0.02; prices[n + "|Foil"] = 0.4; }
const usd = base => async (u, o) => u.includes("coingecko") ? { ok: true, status: 200, json: async () => ({ solana: { usd: 50 } }) } : base(u, o);

(async () => {
  const st = await fakeStore("https://store.test");
  const cards = {}; for (let n = 1; n <= 120; n++) { cards[n + "|Base"] = { v: 2, low: 3, venue: "grimys" }; cards[n + "|Foil"] = { v: 14, low: 15, venue: "ebay" }; }
  const physical = { updated: new Date().toISOString(), cards, urls: {}, promos: {}, sealed: {} };
  const pk = fakePasskey();
  const p = await open(`https://x.test/swap/?signin&c=${ME}`, { fetch: st.wrap(usd(fakeFetch({ wallets: { [ME]: wa }, prices, items, physical }))), store: st.url, passkey: pk }).ready(1300);
  const $ = s => p.d.querySelector(s), G = () => $("#goals"), ev = x => JSON.parse(p.w.eval(`JSON.stringify(${x})`));
  const click = s => { const e = $(s); if (!e) throw new Error("missing " + s); e.click(); };
  // Cards from the fixture wallet: two he has no foil of (one goes in a custom set, one is only a Main Collection gap), and one
  // he owns a Base of but no foil
  const noFoil = ev(`DATA.cards.map(c => c.number).filter(n => !digCount(n, "Foil") && !digCount(n, "Serialized") && !digCount(n, ICE))`), hasBase = noFoil.filter(n => ev(`digCount(${n}, "Base")`) > 0);
  const A = hasBase[0], B = hasBase[1], C = hasBase[2];
  const noBase = ev(`DATA.cards.map(c => c.number).find(n => !digCount(n, "Base")) || null`);
  const row = (num, finish) => ({ num: String(num), finish, card: num ? `#${num} x · ${finish}` : "Holiday, both copies", detail: "d", price: "0.4 SOL" });
  st.kv.set("owner:report", JSON.stringify({ at: "2026-12-27T14:30:46Z", day: "2026-12-27", usage: { input: 1, output: 1 }, data: {}, report: {
    headline: "h", numbers: [], opportunities: [row(A, "Foil"), row(C, "Foil")], selling: [], moves: [row(A, "Base")], trends: [], dataNotes: [],
    whatnot: { ready: [row("", "")], priceCheck: [], restock: [row("", ""), row(A, "Base"), row(B, "Foil")].concat(noBase ? [row(noBase, "Base")] : []) } } }));
  click("#ctab-goals"); click("#gSignIn"); await sleep(200);
  $("#gSetupIn").value = await st.setupCode(); click("#gSetupGo"); await sleep(600);
  p.w.eval(`{ const g = { id: gNewId(), alerts: false, name: "All Skulls", cards: [{ num: ${A}, finish: "any", target: null }, { num: ${B}, finish: "any", target: null }] }; gCopiesOf(g); Object.assign(g, gMissing(g)); state.g.list.push(g); gSave(true); renderGoals(); }`); await sleep(500);
  const gid = ev("state.g.list[0].id");
  p.w.eval('state.g.view = "ask"; renderGoals()'); await sleep(700);

  console.log("needed for / restock follow the finish");
  const tables = [...p.d.querySelectorAll(".rep table")], txt = e => e.textContent.replace(/\s+/g, " ");
  check(/Needed for: All Skulls/.test(txt($(".repopp tr:nth-child(2)"))), "Foil row: Needed for All Skulls");
  const mv = [...p.d.querySelectorAll(".rep tr")].filter(r => new RegExp(`#${A} x · Base`).test(r.textContent));
  check(mv.length === 1 && !/Needed for/.test(mv[0].textContent), "Base row of the same card: no \"Needed for\" (and it's only in Price moves, not Restock)", mv.map(txt));
  const h6 = [...p.d.querySelectorAll(".rep h6")].find(h => h.textContent === "Restock"), rs = h6 && txt(h6.nextElementSibling.nextElementSibling);   // the Select all row comes first
  check(rs && rs.includes(`#${B} x · Foil`) && !/Holiday/.test(rs) && !rs.includes(`#${A} x · Base`) && (!noBase || rs.includes(`#${noBase} x · Base`)), "Restock: the foil stays; the owned Base and the set-copy row are gone; a Base missing from the whole collection stays", rs);
  check(!/Holiday, both copies/.test(G().textContent), "no set copy shown as ready while none is complete");

  console.log("select opportunities");
  const bA = () => $(`[data-reppick="${A}|Foil"]`), bC = () => $(`[data-reppick="${C}|Foil"]`), bar = () => $("#repPickBar"), tick = b => b.click();
  check(bA() && bC() && !bA().checked && bar().hidden && $("#repPickAll").textContent === "Select all 2" && $("#repPickNone").disabled, "a checkbox per opportunity, Select all, nothing selected yet");
  tick(bA());
  check(!bar().hidden && /1 card selected/.test(txt(bar())) && /also selected in All Skulls/.test(txt(bar())) && /0\.4/.test(txt(bar())) && /20\.00/.test(txt(bar())), "one selected: 0.4 SOL ≈ $20, and it says All Skulls", txt(bar()));
  tick(bC());
  check(/2 cards selected/.test(txt(bar())) && /\$35\.00/.test(txt(bar())), "plus a Main Collection gap at its cheapest copy ($15 physical): $35.00", txt(bar()));
  click('[data-gview="goals"]'); click(`[data-gopen="${gid}"]`); await sleep(300);
  if (!$("#gPickBar")) await sleep(700);
  check($(`[data-gpick="${A}"]`).checked && !$(`[data-gpick="${B}"]`).checked && /1 card selected/.test(txt($("#gPickBar"))), "All Skulls: that card is already ticked, the other isn't");
  click(`[data-gsrc="${A}|physical"]`); await sleep(100);
  $(`[data-gpick="${B}"]`).click();
  p.w.eval('state.g.view = "ask"; renderGoals()'); await sleep(200);
  check(bA().checked && $(`[data-reppick="${B}|Foil"]`).checked && /3 cards selected/.test(txt(bar())) && /\$50\.00/.test(txt(bar())), "price switched to P in All Skulls: the report follows ($15 + $15), and its other card is ticked in Restock ($20)", txt(bar()));
  click(`[data-repsrc="${A}|Foil|digital"]`); await sleep(100);
  check(ev(`state.g.list[0].cards[0].src`) === "digital" && /\$55\.00/.test(txt(bar())), "D in the report changes it in All Skulls too");
  tick(bA());
  check(!ev(`[...state.g.picks]`).includes(`${gid}|${A}`) && ev(`[...state.g.picks]`).includes(`${gid}|${B}`), "unticked in the report: unticked in All Skulls, its other card untouched");
  click("#repPickAll"); check(bA().checked && bC().checked && $("#repPickAll").disabled, "Select all");
  click("#repPickNone"); check(!bA().checked && !bC().checked && $("#repPickNone").disabled && !$("#repPickAll").disabled, "Select none"); click("#repPickAll");
  click("#repPickClear"); check(!bA().checked && !bC().checked && bar().hidden, "Clear");
  check(ev(`askContext([]).customSets[0].cards[0]`).startsWith(`#${A} Foil (`), "Ask is told the finish too, not \"any\"");

  console.log("select Restock cards (Dec 30)");
  const bB = () => $(`[data-reppick="${B}|Foil"]`), nR = noBase ? 2 : 1, rst = [...p.d.querySelectorAll(".rep h6")].find(h => h.textContent === "Restock");
  check(bB() && bB().closest("table") === rst.nextElementSibling.nextElementSibling && bB().closest("tr").querySelector("[data-repsrc]") && $("#rstPickAll").textContent === `Select all ${nR}` && $("#rstPickNone").disabled, "a checkbox and D / P per Restock card, with its own Select all");
  tick(bB()); check(/1 card selected/.test(txt(bar())) && /also selected in All Skulls/.test(txt(bar())) && /20\.00/.test(txt(bar())) && ev(`[...state.g.picks]`).includes(`${gid}|${B}`), "ticked in Restock: same total bar, and ticked in All Skulls", txt(bar()));
  tick(bA()); check(/2 cards selected/.test(txt(bar())) && /\$40\.00/.test(txt(bar())), "one total for both lists", txt(bar())); check(ev("buyFromReport().length") === 2, "Buy takes both");
  click("#rstPickNone"); check(bA().checked && !bB().checked && /1 card selected/.test(txt(bar())), "Select none in Restock leaves Opportunities alone"); click("#rstPickAll"); check(bB().checked && !bC().checked && $("#rstPickAll").disabled && !$("#repPickAll").disabled, "Select all in Restock too");
  click("#repPickClear"); check(!bA().checked && !bB().checked && bar().hidden && $("#rstPickNone").disabled, "Clear empties both");
  p.w.eval(`state.g.report.report.opportunities.push(state.g.report.report.whatnot.restock.find(x => x.num === "${B}")); renderGoals()`); const two = () => [...p.d.querySelectorAll(`[data-reppick="${B}|Foil"]`)];
  check(two().length === 2, "the same card in both lists"); tick(two()[1]); check(two().every(x => x.checked) && /1 card selected/.test(txt(bar())), "both boxes tick, counted once", txt(bar())); click("#repPickClear"); p.w.eval(`state.g.report.report.opportunities.pop(); renderGoals()`);

  console.log("later copies (only when that copy exists)");
  // A card he has exactly one spare foil of: enough for copy #1
  const S1 = ev(`DATA.cards.map(c => c.number).find(n => gOwned({ num: n, finish: "any" }) === 1)`);
  p.w.eval(`{ const g = state.g.list[0]; g.cards.push({ num: ${S1}, finish: "any", target: null }); state.g.report.report.opportunities.push({ num: "${S1}", finish: "Foil", card: "#${S1} x · Foil", detail: "d", price: "" }); Object.assign(g, gMissing(g)); state.g.view = "goals"; state.g.open = g.id; renderGoals(); }`); await sleep(100);
  check(!$(`[data-gpick="${S1}"]`) && ev(`repLinks({ num: ${S1}, fin: "Foil" }).length`) === 0, "one copy, enough of the card: no checkbox, not tied");
  p.w.eval(`{ const g = state.g.list[0]; g.copies.push(gNewCopy()); Object.assign(g, gMissing(g)); renderGoals(); }`); await sleep(100);
  const r1 = $(`[data-gpick="${S1}"]`);
  check(r1 && /✓ #1/.test(r1.closest(".crow").textContent) && /needed for #2/.test(r1.closest(".crow").textContent) && r1.closest(".crow").querySelector("[data-gsrc]"), "copy #2 created: checkbox and price choice, \"✓ #1 · needed for #2\"", r1 && txt(r1.closest(".crow")));
  p.w.eval('state.g.view = "ask"; renderGoals()'); await sleep(100); tick($(`[data-reppick="${S1}|Foil"]`));
  check(/also selected in All Skulls/.test(txt(bar())) && ev(`[...state.g.picks]`).includes(`${gid}|${S1}`), "ticked in the report: ticked in All Skulls");
  p.w.eval(`{ const g = state.g.list[0]; g.copies.pop(); Object.assign(g, gMissing(g)); renderGoals(); }`);
  check(ev(`repLinks({ num: ${S1}, fin: "Foil" }).length`) === 0, "copy #2 removed: no longer tied");
  done("report-picks");
})();
