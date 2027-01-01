// Mudvisor's own window (Dec 31): ?page=mudvisor shows only the questions and the report; the link opens it beside the
// main window once; selected cards, a trade, buying and signing in or out pass between the two; the last answer is kept.
const { sleep, nftsFrom, parseHoldings, fakeFetch, fakeStore, fakePasskey, open, check, done } = require("./lib");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY";
(async () => {
  const now = Math.floor(Date.now() / 1000);
  const physical = { updated: new Date().toISOString(), urls: {}, sealed: {}, cards: { "84|Base": { v: 451.86, low: null, venue: null, basis: "few_sales" }, "21|Foil": { v: 788, low: 788, venue: "ebay", basis: "lowest_listing" }, "120|Base": { v: 237.9, low: 475.8, venue: "ebay", basis: "lowest_listing" } },
    promos: { "prm-01": { name: "Away Game", v: 165.9, low: 186.99, venue: "ebay", basis: "median_90d" }, "prm-04": { name: "Signal Rift", v: null, low: null, basis: null } } };
  const base = fakeFetch({ wallets: { [ME]: nftsFrom(parseHoldings("84=B2;21=F3;120=B2;1=B1F1")) }, prices: { "21|Foil": 3.5, "84|Base": 2.5 }, physical });
  let sol = 100;
  const net = async (u, o) => typeof u !== "string" ? base(u, o) : u === "last-sales.json" ? { ok: true, status: 200, json: async () => ({ updated: "x", through: now - 600, from: 0, done: true, last: { "21|Foil": [now - 2 * 86400, 2.4] }, typ: { "21|Foil": [2.5, 7, 30, 0] } }) }
    : u.includes("coingecko") ? { ok: true, status: 200, json: async () => ({ solana: { usd: sol } }) } : u.includes("/best") || u.includes("/events/") ? { ok: true, status: 200, json: async () => ({ listings: [], asset_events: [], next: null }) } : base(u, o);
  const st = await fakeStore("https://store.test", { ANTHROPIC_API_KEY: "sk-test" }), fetch = st.wrap(net), nodeFetch = globalThis.fetch, asked = [];
  const answer = { verdict: "Take it.", tone: "good", table: { columns: [], rows: [] }, notes: [], trade: { gave: [{ num: "21", finish: "Foil", kind: "physical", qty: 1 }], got: [{ num: "prm-04", finish: "Base", kind: "physical", qty: 1 }] } };
  globalThis.fetch = async (u, o) => String(u).startsWith("https://api.anthropic.com/") ? (asked.push(JSON.parse(o.body)), { ok: true, status: 200, json: async () => ({ model: "m", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 1, output_tokens: 1 } }) }) : nodeFetch(u, o);
  const H = p => ({ $: s => p.d.querySelector(s), ev: s => p.w.eval(s), G: () => p.d.querySelector("#goals").textContent.replace(/\s+/g, " ") });
  // two windows of one browser: what one saves, the other hears about
  const link = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) { const set = x.w.Storage.prototype.setItem, del = x.w.Storage.prototype.removeItem, tell = (k, v) => y.w.dispatchEvent(new y.w.StorageEvent("storage", { key: k, newValue: v }));
    x.w.Storage.prototype.setItem = function (k, v) { const was = this.getItem(k); set.call(this, k, v); if (was !== String(v)) { y.raw.set(k, v); setTimeout(() => tell(k, String(v)), 5); } };
    x.w.Storage.prototype.removeItem = function (k) { del.call(this, k); y.raw.del(k); setTimeout(() => tell(k, null), 5); };
    x.raw = { set: (k, v) => set.call(x.w.localStorage, k, v), del: k => del.call(x.w.localStorage, k) }; } };

  console.log("visitors");
  const v = await open("https://x.test/swap/?page=mudvisor&c=" + ME, { fetch, store: st.url }).ready(1300);
  check(!v.d.body.classList.contains("mode-mv") && !/Mudvisor/.test(v.d.querySelector("#goals").textContent) && v.d.querySelector("#ctab-goals").hidden && !/mudvisor/.test(v.w.location.href) && v.errs.length === 0, "someone else's browser: the address does nothing special", v.w.location.href);

  console.log("the link");
  const pk = fakePasskey(), m = await open("https://x.test/swap/?signin&c=" + ME, { fetch, store: st.url, passkey: pk }).ready(1300), M = H(m);
  M.$("#ctab-goals").click(); M.$("#gSignIn").click(); await sleep(200); M.$("#gSetupIn").value = await st.setupCode(); M.$("#gSetupGo").click(); await sleep(700);
  check(M.$("#mvLink") && /^Mudvisor/.test(M.$("#mvLink").textContent) && M.$("#mvLink").getAttribute("href") === `/swap/?c=${ME}&page=mudvisor` && !M.$('[data-gview="ask"]'), "a Mudvisor link instead of the Market & Ask tab", M.$("#mvLink") && M.$("#mvLink").outerHTML);
  const opened = []; let focused = 0; const win = { closed: false, focus: () => focused++, location: { href: "about:blank" } };
  m.w.open = (...a) => { opened.push(a); return win; };
  const press = (o = {}) => { const e = new m.w.MouseEvent("click", { bubbles: true, cancelable: true, ...o }); m.w.addEventListener("click", x => x.stopPropagation(), { once: true }); M.$("#mvLink").dispatchEvent(e); return e.defaultPrevented; };
  check(press() && opened.length === 1 && opened[0][1] === "mudvisor" && /^popup,width=/.test(opened[0][2]) && win.location.href === `https://x.test/swap/?c=${ME}&page=mudvisor` && focused === 1, "click: opens its own window", [opened, win.location.href]);
  win.location.href = "https://x.test/now"; check(press() && opened.length === 1 && focused === 2 && win.location.href === "https://x.test/now", "click again: the same window comes forward and isn't reloaded");
  check(!press({ metaKey: true }), "cmd-click: an ordinary new tab");
  win.closed = true; m.w.open = () => null; check(!press(), "pop-ups blocked: the link opens a tab instead");
  check(M.ev("state.g.view") === "goals", "the main window stays where it was");

  console.log("the window");
  const storage = m.storage(); const b = await open(`https://x.test/swap/?c=${ME}&page=mudvisor`, { fetch, store: st.url, passkey: pk, storage }).ready(1800), B = H(b);
  check(b.d.title === "Mudvisor · Swamp Swap" && b.d.body.classList.contains("mode-mv") && /Ask Mudvisor/.test(B.G()) && /Daily market report/.test(B.G()) && !B.$("#goals .gviews"), "only the questions and the report, signed in already", B.G().slice(0, 200));
  check(B.$(".mvhead h1").textContent === "Mudvisor" && B.$(".mvhead #cRefresh") && /page=mudvisor/.test(b.w.location.href), "its own header with Refresh; the address survives a reload", b.w.location.href);
  link(m, b);

  console.log("prices: sold and asking kept apart");
  B.$("#askQ").value = "what are #84 base and #21 foil worth?"; B.$("#askGo").click(); await sleep(1200);
  const ctx = asked[0] && JSON.parse(asked[0].messages[0].content.split("\n")[1]), row = n => ctx.cards.find(c => c[0] === n);
  check(row(84)[8].B.sold === 451.86 && row(84)[8].B.basis === "few printed sales" && row(84)[8].B.ask === undefined, "#84 Base: a printed sale, no asking price", row(84)[8]);
  check(row(21)[8].F.sold === undefined && row(21)[8].F.ask === 788, "#21 Foil $788: asking only", row(21)[8]);
  check(row(120)[8].B.sold === undefined && row(120)[8].B.ask === 475.8, "#120 Base: the real listing ($475.80), not half of it", row(120)[8]);
  check(row(21)[9].F.sold === 250 && row(21)[9].F.sales === 7 && row(21)[9].F.ask === 350 && row(21)[9].F.last.join() === "240,2", "digital: typical sale, number of sales, floor, latest sale, in USD", row(21)[9]);
  const p4 = ctx.promos.find(x => x.id === "PRM-04"), p1 = ctx.promos[0];
  check(p4.made.B === 52 && p4.printed === undefined && p1.printed.sold === 165.9 && p1.printed.ask === 186.99, "promos: how many exist, sold and asking; no price stays no price", [p4, p1]);
  check(JSON.stringify(ctx).length < 90000, "data sent stays small", JSON.stringify(ctx).length);

  console.log("between the windows");
  B.$("#askLogTrade").click(); await sleep(1700);
  check(M.ev("state.g.view") === "pl" && M.ev("state.g.trForm && state.g.trForm.gave[0].num") === "21" && M.ev("state.g.trForm.got[0].num") === "PRM-04" && B.ev("state.g.view") === "ask" && /open in your main window/.test(B.G()), "Log this trade: the form opens in the main window, Mudvisor stays put", [M.ev("state.g.view"), B.G().slice(0, 600)]);
  M.ev('state.g.trForm.who = "someone"'); B.$("#askLogTrade").click(); await sleep(1700);
  check(M.ev("state.g.trForm.who") === "someone" && /already has a form open/.test(B.G()), "a form he's filling in is never overwritten");
  M.ev("state.g.trForm = null; state.g.view = 'goals'; renderGoals()");
  B.ev('state.g.repPicks.add("21|Foil"); state.g.repSrc["21|Foil"] = "digital"; renderRepPick()'); await sleep(100);
  check(M.ev('state.g.repPicks.has("21|Foil") && state.g.repSrc["21|Foil"] === "digital"'), "a card selected in Mudvisor is selected in the main window");
  M.ev('state.g.repPicks.clear(); state.g.picks.add("x|1"); renderGoalPick()'); await sleep(100);
  check(B.ev('state.g.repPicks.size === 0 && state.g.picks.has("x|1")'), "and back: cleared and picked there, same here");
  let reads = B.ev("state.C.at"); M.ev('store.set("bought", Date.now())'); await sleep(700);
  check(B.ev("state.C.at") > reads, "bought in one window: the other reads the wallet again");

  console.log("last answer, sign out");
  const c = await open(`https://x.test/swap/?c=${ME}&page=mudvisor`, { fetch, store: st.url, passkey: pk, storage: b.storage() }).ready(1800), C = H(c);
  check(/Take it\./.test(C.G()) && /^what are #84/.test(C.$("#askQ").value) && /Asked /.test(C.G()) && asked.length === 1, "closed and opened again: the last question and answer are there, nothing asked again");
  c.w.close();
  M.$("#gOut").click(); await sleep(200);
  check(!B.ev("state.g.token") && !/Take it\./.test(B.G()) && !m.storage()["swampswap.mudvisor"] && !b.storage()["swampswap.mudvisor"], "signing out in one window signs out the other and removes the saved answer", B.G().slice(0, 200));
  check(m.errs.length + b.errs.length + c.errs.length === 0, "no page errors", [m.errs, b.errs, c.errs]);
  globalThis.fetch = nodeFetch; done("mudvisor"); setTimeout(() => process.exit(process.exitCode || 0), 50);
})().catch(e => { console.error(e); process.exit(1); });
