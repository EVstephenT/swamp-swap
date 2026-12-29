// Card pages (Stephen, Dec 27-28): ?card=110&f=foil in its own tab, card art everywhere, small MudwaterCards link, very active wallets left out.
const { open, fakeFetch, fakeStore, fakePasskey, nftsFrom, parseHoldings, sleep, check, done } = require("./lib");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY", day = 86400, now = Math.floor(Date.now() / 1000);
(async () => {
  const J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b }), wa = nftsFrom(parseHoldings("110=B9F1;84=F1;60=B1"));
  const ev = (num, fin, v, t, s, b) => ({ event_type: "sale", event_timestamp: t, seller: s, buyer: b, payment: { symbol: "SOL", decimals: 9, quantity: String(Math.round(v * 1e9)) }, nft: { traits: [{ trait_type: "Card Number", value: String(num) }, { trait_type: "Finish", value: fin }] } });
  const L = v => ({ status: "ACTIVE", asset: { identifier: "id" + v }, svm_order: { id: "o" + v, maker: "x" }, price: { current: { currency: "SOL", decimals: 9, value: String(Math.round(v * 1e9)) } } });
  const through = now - 3 * 3600, W = ["Aaaa1", "Bbbb1", "BIGw1", "Cccc1"];
  const file = { updated: "x", through, from: now - 60 * day, done: true, w: W, active: { Foil: ["BIGw1"], Base: [] }, s: {
    Foil: [[through, 0.9, 2, 1], [now - 5 * day, 0.2, 0, 1], [now - 6 * day, 0.22, 0, 1], [now - 6 * day, 0.18, 0, 1], [now - 9 * day, 0.19, 3, 2], ...Array.from({ length: 12 }, (_, i) => [now - (35 + i) * day, 0.1 + i / 100, 0, 3])], Base: [[now - 40 * day, 0.01, 0, 1]] } };
  const last = { updated: "x", through, from: now - 60 * day, done: true, last: { "110|Foil": [through, 0.9] } };
  const facts = n => ({ id: "x", number: n, level: 1, artist: "BAYC <b>", edges: { top: 2, right: 3, bottom: 4, left: 5 }, url: `https://mudwatercards.com/swamp-origins/${n}-x`, finishes: { base: { printed: 21877, on_chain: 1406, holders: 748 }, foil: { printed: 2352, on_chain: 258, holders: 197 }, serialized: { printed: 99, on_chain: 0, holders: 0 } } });
  const pr = { finishes: { foil: { physical: { listed: 2, lowest: { usd: 21, shipping: 4, venue: "ebay", condition: "Near Mint", url: "https://mudwatercards.com/?go=1" }, last_sold: { usd: 18.5, at: "2026-12-20" }, value: { usd: 19, basis: "median_30d" } } }, base: { physical: { listed: 0, lowest: null, last_sold: null, value: null } }, any: { physical: { listed: 3, lowest: { usd: 95, shipping: 0, venue: "p2p" } } } } };
  const physical = { updated: new Date().toISOString(), cards: { "110|Foil": { v: 19, low: 21, venue: "ebay" }, "110|Base": null }, urls: { 110: "https://mudwatercards.com/swamp-origins/110-still-here" }, promos: { "prm-06": { v: 99, low: 95, venue: "p2p", url: "https://mudwatercards.com/apefest-2026/prm-06-still-here", thumb: "https://mudwatercards.com/t6.webp" }, "prm-05": { thumb: "https://mudwatercards.com/t5.webp" } }, sealed: {} };
  const seen = []; let down = false;
  const base = fakeFetch({ wallets: { [ME]: wa }, prices: { "110|Foil": 0.5, "110|Base": 0.0109, "111|Foil": 0.47, "109|Foil": null }, physical });
  const net = async (u, o) => {
    if (typeof u !== "string") return base(u, o); seen.push(u);
    if (u === "last-sales.json") return down ? J({}, 404) : J(last);
    if (/^sales\//.test(u)) return down ? J({}, 404) : J(file);
    if (u.includes("mudwatercards.com/api")) return down ? J({}, 503) : u.includes("/prices") ? J(pr) : J(facts(110));
    if (u.includes("coingecko")) return J({ solana: { usd: 50 } });
    if (u.includes("/best")) { const t = JSON.parse(new URL(u).searchParams.get("traits")); return J({ listings: t[1].value === "Foil" ? [0.4499, 0.45, 0.47, 0.57, 0.9, 10.7, 28].map(L) : [] }); }
    if (u.includes("event_type=sale")) return J({ asset_events: [ev(110, "Foil", 0.21, now - 600, "Aaaa1", ME), ev(110, "Foil", 0.9, through, "BIGw1", "Bbbb1"), ev(5, "Foil", 9, now - 60, "Aaaa1", "Bbbb1")], next: null });
    return base(u, o);
  };
  const url = q => "https://x.test/swap/?" + q, T = e => e ? e.textContent.replace(/\s+/g, " ").trim() : "", sec = (p, h) => [...p.d.querySelectorAll("#cardpage .cpx")].find(x => T(x.querySelector("h2")).includes(h));

  console.log("a visitor");
  const p = await open(url("card=110&f=foil"), { fetch: net }).ready(700), $ = s => p.d.querySelector(s);
  check(T($("#cardpage h1")) === "Still Here" && p.d.title === "#110 Still Here Foil · Swamp Swap" && p.d.body.classList.contains("mode-card") && !$("#cardpage").hidden, "opens as the card's own page", p.d.title);
  const art = $(".cpart img"); check(art && art.src === p.w.eval(`artFor(110, "Foil", 1024)`) && /Still Here, Foil card art/.test(art.alt), "with its Foil card art");
  const tiles = [...p.d.querySelectorAll(".cptile")]; check(tiles.length === p.w.eval(`DATA.sets.find(s => s.cards.includes(110)).cards.length - 1`) && tiles.every(t => t.querySelector("img").src.includes("/art/w/256/")) && tiles.every(t => /card=\d+&f=foil/.test(t.href)), "every other card of the set shows its art and links to its page", tiles.length);
  check([...p.d.querySelectorAll(".cptop nav img")].length === 2 && /#109/.test(T($(".cptop nav a"))), "previous and next card, with their art");
  check($(".cpmwc").href === "https://mudwatercards.com/swamp-origins/110-still-here?f=foil" && T($(".cpmwc")) === "#110 on MudwaterCards.com ↗", "small link to the same card on MudwaterCards.com", $(".cpmwc") && $(".cpmwc").href);
  const g = T(sec(p, "At a glance"));
  check(/Floor on OpenSea0\.4499 SOL≈ \$22\.50? · 7 for sale|Floor on OpenSea0\.4499 SOL.*7 for sale/.test(g), "floor: read live, not the older price file", g);
  // 30 days without BIGw1: 0.21, 0.2, 0.22, 0.18 → 0.205
  check(/Typical sale, 30 days0\.205 SOL/.test(g) && /4 sales/.test(g) && /2\.2 times/.test(g) && /2 trades by very active wallets left out/.test(g), "typical sale: the median, without the very active wallet's 2 trades; floor compared with it", g);
  check(/Cheapest physical\$21\.00on eBay · 2 for sale/.test(g), "cheapest physical copy", g);
  const s = sec(p, "Foil sales"), tr = [...s.querySelectorAll("tbody tr")].map(T);
  check(tr.length === 8 && /0\.21/.test(tr[0]) && /0\.90/.test(tr[1]) && /Active wallet/.test(tr[1]) && !/Active/.test(tr[2]), "sales: newest first, the live one on top, none doubled, active wallets marked", tr.slice(0, 4));
  check(/2 at once/.test(tr[3]) && s.querySelectorAll(".cpchart > i").length === 18 && s.querySelectorAll(".cpchart > i.act").length === 2, "copies bought together, and a dot per sale", [tr[3], s.querySelectorAll(".cpchart > i").length]);
  $("#cpAll").click(); check(sec(p, "Foil sales").querySelectorAll("tbody tr").length === 18 && /Show fewer/.test(T($("#cpAll"))), "show all sales");
  check(sec(p, "for sale on OpenSea").querySelectorAll("a.dp").length === 7, "every listed copy, up to 12, each linked");
  const all = T($("#cardpage")); check(/2,352/.test(all) && /197/.test(all) && /BAYC <b>/.test(all) && !$(".cpside b b") && /2 3 4 5/.test(all) && /Supply and physical prices by MudwaterCards\.com/.test(all), "print run, holders, artist (as text), edges, and the credit");
  check(/\$21\.00 on eBay.*including \$4\.00 shipping · Near Mint/.test(T(sec(p, "Physical Foil"))) && /Dec 20/.test(T(sec(p, "Physical Foil"))), "physical: price, shipping, condition, last sale on the right day", T(sec(p, "Physical Foil")));
  check(!sec(p, "Yours") && !/In .*wallet/.test(all) && !seen.some(u => /account|\/goals|\/ledger/.test(u)), "no wallet given: nothing about any wallet, and nothing asked for");
  check(/fl"/.test(s.innerHTML) && /ty lo/.test(s.innerHTML) && /fl lo/.test(p.w.eval(`cpChart(Array.from({ length: 5 }, (_, i) => ({ t: ${now} - i * 9e4, v: 3.6 + i / 10, s: "a", b: "b" })), new Set(), 3.5, 3.665)`)), "chart: the lower line's label goes under it, so the two never overlap");
  $('[data-cpfin="base"]').click(); await sleep(150);
  check(/f=base/.test(p.w.location.search) && $(".cpart img").src === p.w.eval(`artFor(110, "Base", 1024)`) && /None for sale/.test(T(sec(p, "At a glance"))) && /Too few sales/.test(T(sec(p, "At a glance"))), "switching finish changes the art, prices and address", T(sec(p, "At a glance")));
  check(![...p.d.querySelectorAll("[data-cpfin]")].some(b => /Cracked/.test(T(b))), "Cracked Ice only on the 8 cards that have one");
  check(p.errs.length === 0, "no page errors", p.errs);

  console.log("someone's wallet, signed out");
  const st = await fakeStore("https://store.test"), v = await open(url(`card=110&f=foil&c=${ME}&cn=stitches`), { fetch: st.wrap(net), store: st.url }).ready(900);
  const y = T([...v.d.querySelectorAll("#cardpage .cpx")].find(x => /wallet/.test(T(x.querySelector("h2")))));
  check(/In stitches' wallet/.test(y) && /Digital Foil1/.test(y) && !/Target|You paid|Only you|Review and buy|Main Collection/.test(y), "a wallet link shows counts only: no sets, Target, cost or Buy", y);
  check(!v.d.querySelector("#cpBuy, [data-cptarget]"), "no private controls in the page");
  const gm = await open(url(`card=110&f=foil&c=${ME}`), { fetch: st.wrap(net), store: st.url, storage: { "swampswap.me": JSON.stringify({ name: "x", addr: ME }) } }).ready(900);
  check(!/custom sets?/i.test(T(gm.d.querySelector("#cardpage"))), "a visitor who saved Stephen's wallet as theirs isn't told about custom sets either", T(gm.d.querySelector("#cardpage")).slice(0, 300));

  console.log("Stephen, signed in");
  const pk = fakePasskey(), m = await open(url(`signin&c=${ME}`), { fetch: st.wrap(net), store: st.url, passkey: pk }).ready(1300), M = q => m.d.querySelector(q);
  M("#ctab-goals").click(); M("#gSignIn").click(); await sleep(200); M("#gSetupIn").value = await st.setupCode(); M("#gSetupGo").click(); await sleep(600);
  m.w.eval(`{ const g = { id: "skulls1", alerts: false, name: "All Skulls", cards: [{ num: 110, finish: "any", target: null }, { num: 109, finish: "any", target: 0.4 }] }; gCopiesOf(g); state.g.list.push(g); state.g.open = g.id; gSave(true); renderGoals(); }`); await sleep(300);
  const nm = M("#goals .crow .cardname"), pic = M("#goals .crow .cardpic");
  check(nm && nm.target === "_blank" && /card=1(09|10)&f=foil&c=/.test(nm.href) && pic.href === nm.href && pic.querySelector("img"), "in a custom set, a card's name and picture open its page in a new tab", nm && nm.href);
  const stor = {}; for (let i = 0; i < m.w.localStorage.length; i++) { const k = m.w.localStorage.key(i); stor[k] = m.w.localStorage.getItem(k); }
  const c = await open(url(`card=110&f=foil&c=${ME}`), { fetch: st.wrap(net), store: st.url, storage: stor }).ready(1200), C = q => c.d.querySelector(q), yours = () => T(sec(c, "Yours"));
  check(/Only you see/.test(yours()) && /Digital Foil1 kept for your Main Collection/.test(yours()) && /Spare0/.test(yours()) && /All Skulls needs 1/.test(yours()) && /Your next Foil goes to All Skulls/.test(yours()) && /Not recorded/.test(yours()), "your copies, spares, the set that needs it, cost", yours());
  check(/→ you/.test(T(sec(c, "Foil sales"))), "your own purchase says 'you'");
  // The main tab changes something first; then a Target is typed on the card page
  m.w.eval(`state.g.list.find(g => g.id === "skulls1").cards[1].target = 0.33; gSave(true)`); await sleep(200);
  const ti = C("[data-cptarget]"); ti.value = "0.41"; ti.dispatchEvent(new c.w.Event("change", { bubbles: true })); await sleep(400);
  const saved = async () => (await (await st.wrap(net)(st.url + "/goals", { headers: { Authorization: "Bearer " + JSON.parse(stor["swampswap.gtoken"]) } })).json()).goals.find(g => g.id === "skulls1").cards.map(x => x.target).join();
  check(await saved() === "0.41,0.33" && /Target saved/.test(yours()), "a Target typed here is saved without undoing a change from the other tab", await saved());
  m.w.dispatchEvent(new m.w.StorageEvent("storage", { key: "swampswap.gsaved" })); await sleep(300);
  check(m.w.eval(`state.g.list.find(g => g.id === "skulls1").cards[0].target`) === 0.41, "and the main tab picks it up by itself");
  C("#cpBuy").click(); for (let i = 0; i < 80 && c.w.eval("!!(state.buy && state.buy.phase === 'loading')"); i++) await sleep(100); check(/#110 Still Here/.test(T(C("#buyBox"))), "Review and buy opens the usual review", T(C("#buyBox")).slice(0, 200));

  console.log("promos, bad links, and no network");
  const q1 = await open(url("card=prm-06"), { fetch: net }).ready(500);
  check(T(q1.d.querySelector("h1")) !== "" && q1.d.querySelector("#cardpage h1").textContent === "Still Here" && q1.d.querySelector(".cpart img").src.endsWith("t6.webp") && /\$95\.00/.test(T(q1.d.querySelector("#cardpage"))) && !/OpenSea/.test(T(q1.d.querySelector("#cardpage"))), "a promo page: its picture and physical price, nothing about OpenSea");
  const q2 = await open(url("card=999"), { fetch: net }).ready(200); check(/No such card/.test(T(q2.d.querySelector("#cardpage"))), "a wrong number says so");
  down = true; const q3 = await open(url("card=110&f=foil"), { fetch: net }).ready(700), t3 = T(q3.d.querySelector("#cardpage"));
  check(/0\.4499 SOL/.test(t3) && /latest sales only/.test(t3) && /Couldn't load this just now/.test(t3) && q3.d.querySelector(".cpart img") && !q3.errs.length, "files or MudwaterCards down: the rest still shows, and it says what's missing", t3.slice(0, 400));
  done("card-page");
})().catch(e => { console.log("  FAIL crashed:", e); process.exit(1); });
