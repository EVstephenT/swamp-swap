// Trade log (Dec 26): log a trade in P/L (values at trade time, P/L rows, physical counts, wallet moves marked as a
// trade), delete it as one, and "Log this trade" from an Ask answer. Real store code in memory; Claude faked.
const { sleep, nftsFrom, loadFixture, fakeFetch, fakeStore, fakePasskey, open, check, done } = require("./lib");

const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY";
const [inv] = loadFixture();
const wa = nftsFrom(inv);
const prices = {}, items = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = n / 1000; prices[n + "|Foil"] = n / 100; }
const usd = base => async (u, o) => u.includes("coingecko") ? { ok: true, status: 200, json: async () => ({ solana: { usd: 50 } }) } : base(u, o);

(async () => {
  const st = await fakeStore("https://store.test");
  const physCards = {}; for (let n = 1; n <= 120; n++) { physCards[n + "|Base"] = { v: 2, low: 3, venue: "grimys" }; physCards[n + "|Foil"] = { v: null, low: 25, venue: "ebay" }; }
  physCards["60|Base"] = { v: 73.41, low: 84.99, venue: "ebay" }; physCards["82|Base"] = { v: 60, low: 60, venue: "grimys" };
  const physical = { updated: new Date().toISOString(), cards: physCards, urls: {}, promos: { "prm-02": { name: "The Joyride", v: 159.5, low: 160.59, venue: "p2p" } }, sealed: {} };
  const fetch = st.wrap(usd(fakeFetch({ wallets: { [ME]: wa }, prices, items, physical })));
  const claude = [];
  const nodeFetch = globalThis.fetch;
  globalThis.fetch = async (u, o) => {
    if (String(u).startsWith("https://api.anthropic.com/")) { claude.push(1); return { ok: true, status: 200, json: async () => ({ model: "claude-sonnet-5-6", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ verdict: "I read this as their offer: take it.", tone: "good", table: { columns: [], rows: [] }, notes: [], trade: { gave: [{ num: "60", finish: "Base", kind: "physical", qty: 1 }, { num: "82", finish: "Base", kind: "physical", qty: 1 }], got: [{ num: "prm-02", finish: "Base", kind: "physical", qty: 1 }] } }) }], usage: { input_tokens: 1, output_tokens: 1 } }) }; }
    return nodeFetch(u, o);
  };
  st.env.ANTHROPIC_API_KEY = "sk-test";

  const pk = fakePasskey();
  const p = await open(`https://x.test/swap/?signin&c=${ME}`, { fetch, store: st.url, passkey: pk }).ready(1300);
  const G = () => p.d.querySelector("#goals");
  const click = sel => { const e = p.d.querySelector(sel); if (!e) throw new Error("missing " + sel); e.click(); };
  const setv = (sel, v) => { const e = p.d.querySelector(sel); e.value = v; e.dispatchEvent(new p.w.Event("change", { bubbles: true })); };
  p.d.querySelector("#ctab-goals").click();
  click("#gSignIn"); await sleep(200);
  p.d.querySelector("#gSetupIn").value = await st.setupCode(); click("#gSetupGo"); await sleep(600);
  p.w.eval(`setPhys(60, "b", 1); setPhys(82, "b", 2); setPromo("prm-02", 1, "b")`);
  // A digital card that left the wallet (looks like a redemption until marked)
  const id = k => ("Xtm" + k).padEnd(43, "a");
  await st.logMove({ to: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin", time: 1798300000, items: [{ id: id(1), name: "Dead Calm", num: 5, finish: "Foil" }] });
  p.w.eval("movesLoad()"); await sleep(500);

  console.log("log a trade");
  click('[data-gview="pl"]'); await sleep(400);
  click("#trNew"); await sleep(100);
  check(p.d.querySelector(".trform") && p.d.querySelector("#trPhys").checked, "Log a trade: form opens, 'update my physical cards' ticked");
  setv('[data-tr="gave:0:num"]', "elevator ride"); await sleep(50);
  check(/#60 Elevator Ride/.test(G().textContent) && p.d.querySelector('[data-tr="gave:0:val"]').value === "73.41", "name matched (\"elevator ride\" → #60); physical Base value filled in ($73.41, MudwaterCards value)");
  click('[data-tradd="gave"]'); setv('[data-tr="gave:1:num"]', "82"); await sleep(50);
  click('[data-tradd="gave"]'); setv('[data-tr="gave:2:num"]', "5"); setv('[data-tr="gave:2:kind"]', "digital"); setv('[data-tr="gave:2:finish"]', "Foil"); await sleep(50);
  check(p.d.querySelector('[data-tr="gave:2:val"]').value === "2.50", "digital Foil: OpenSea floor × SOL rate (0.05 SOL × $50 = $2.50)", p.d.querySelector('[data-tr="gave:2:val"]').value);
  setv('[data-tr="got:0:num"]', "PRM-02"); await sleep(50);
  check(p.d.querySelector('[data-tr="got:0:val"]').value === "159.50" && p.d.querySelector('[data-tr="got:0:kind"]').disabled, "promo: physical only, value $159.50");
  const f1 = p.d.querySelector('[data-tr="gave:1:val"]'); f1.value = "55"; setv('[data-tr="gave:1:val"]', "55"); await sleep(50);
  check(p.d.querySelector('[data-tr="gave:1:val"]').value === "55", "a value typed by hand stays");
  check(/You gave \$130\.91 · you got \$159\.50 · \+\$28\.59/.test(G().textContent), "totals and the result at today's values", p.d.querySelector(".trsum").textContent);
  p.d.querySelector("#trWho").value = "@chatbuddy";
  click("#trSave"); await sleep(1500);
  const L = st.ledger().manual.filter(m => m.trade);
  const sells = L.filter(m => m.type === "sell"), buys = L.filter(m => m.type === "buy");
  check(sells.length === 3 && buys.length === 1 && new Set(L.map(m => m.trade)).size === 1 && L.every(m => m.who === "@chatbuddy" && m.market === "Trade"), "saved as 3 'gave' + 1 'got' P/L rows, one trade id, with who");
  const s60 = sells.find(m => m.num === 60);
  check(Math.abs(sells.reduce((t, m) => t + m.usd, 0) - 159.5) < 0.02 && Math.abs(s60.usd - 159.5 * 73.41 / 130.91) < 0.01 && s60.val === 73.41, "what you gave brings in the Joyride's value, split by each card's value", sells.map(m => [m.num, m.usd, m.val]));
  check(buys[0].num === "prm-02" && buys[0].usd === 159.5 && buys[0].finish === "Base", "what you got is bought at its value (so a later sale shows real profit)");
  check(p.w.eval("physOf(60).b") === 0 && p.w.eval("physOf(82).b") === 1 && p.w.eval('promoCount("prm-02", "b")') === 2, "physical cards updated: −1 #60, −1 #82, +1 Joyride");
  check(st.moves()[0].status === "traded", "the digital card's wallet move is marked as a trade, not a redemption");
  check(/Trade saved: you gave \$130\.91 and got \$159\.50 \(\+\$28\.59/.test(G().textContent) && /Trade · gave/.test(G().textContent) && /Trade · got/.test(G().textContent) && /with @chatbuddy/.test(G().textContent), "saved message; rows tagged Trade · gave / got");

  console.log("delete a trade");
  const del = () => p.d.querySelector(`[data-pldel="${s60.id}"]`);
  del().click(); check(/Delete the whole trade\?/.test(del().textContent), "asks to delete the whole trade"); del().click(); await sleep(1500);
  check(!st.ledger().manual.some(m => m.trade), "all of the trade's rows removed");

  console.log("checks");
  click("#trNew"); setv('[data-tr="gave:0:num"]', "zzz"); click("#trSave"); await sleep(100);
  check(/Add at least one card on each side|needs a matched card/.test(G().textContent), "unmatched card or empty side: explains, nothing saved");
  click("#trCancel");

  console.log("from an Ask answer");
  p.w.eval('state.g.view = "ask"; renderGoals()'); await sleep(200);
  p.d.querySelector("#askQ").value = "trade the joyride for elevator ride and neon cowboy?"; click("#askGo"); await sleep(900);
  click("#askLogTrade"); await sleep(400);
  check(p.d.querySelector(".trform") && p.d.querySelector('[data-tr="gave:0:num"]').value === "60" && p.d.querySelector('[data-tr="gave:1:num"]').value === "82" && p.d.querySelector('[data-tr="got:0:num"]').value === "PRM-02", "Log this trade: opens in P/L, filled in from the answer");
  done("trade");
})();
