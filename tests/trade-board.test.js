// Offer links, Copy link / Copy as text, Swap sides and sorting "Other spares", using small made-up wallets.
const { A, B, sleep, nft, fakeFetch, open, check, done } = require("./lib");

const base = (from, to, skip = []) => { const o = []; for (let i = from; i <= to; i++) if (!skip.includes(i)) o.push(nft(i, "Base")); return o; };
const ids = (d, sel) => [...d.querySelectorAll(sel)].map(i => i.dataset.sel);

async function offerLinks() {
  // A owns 1–80 plus a spare #62 and #10; B owns everything but #62, plus spares #81, #12 and 2 Foil #95.
  const wa = base(1, 80).concat(nft(62, "Base"), nft(10, "Base"));
  const wb = base(1, 120, [62]).concat(nft(81, "Base"), nft(95, "Foil"), nft(95, "Foil"), nft(12, "Base"));
  const fetch = fakeFetch({ wallets: { [A]: wa, [B]: wb }, prices: { "81|Base": 0.05 } });
  const p = await open(`https://x.test/swap/?a=${A}&b=${B}&an=Alex&bn=Blake`, { fetch }).ready();
  const { d } = p;
  d.querySelector("#copyOffer").click(); await sleep(50);
  check(d.querySelector("#copyOffer").textContent === "Link copied", "Copy link with nothing ticked", d.querySelector("#copyOffer").textContent);
  check(!/[?&]o=/.test(p.clip()), "plain link has no offer", p.clip());
  p.tick("get:81|Base"); p.tick("get:95|Foil"); p.tick("give:62|Base");
  d.querySelector('[data-more="get"]').click(); p.tick("get:12|Base"); d.querySelector('[data-more="get"]').click();
  check(p.w.location.search.endsWith("&o=g81b.g95f.v62b.g12b"), "address bar carries the offer", p.w.location.search);
  await sleep(1700);
  d.querySelector("#copyOffer").click(); await sleep(50);
  const link = p.clip();
  check(d.querySelector("#copyOffer").textContent === "Offer link copied" && link.includes("o=g81b.g95f.v62b.g12b"), "Copy offer link", link);
  d.querySelector("#copyText").click(); await sleep(50);
  const text = p.clip();
  check(text.startsWith("Mudwater trade offer") && text.includes("Alex sends:\n#62 The Founder (Base)") && text.includes("#95 Moon Dust (Foil)") && text.endsWith(link), "Copy as text lists both sides and the link", text);
  check(!p.errs.length, "no script errors (sender)", p.errs);

  // The partner opens the link; an extra valid token (#5, not spare) and a junk token are ignored.
  const q = await open(link.replace(/o=([^&]+)/, (m, o) => "o=" + o + ".g5b.zz9"), { fetch }).ready();
  const ticked = ids(q.d, "input[data-sel]:checked").sort();
  check(JSON.stringify(ticked) === JSON.stringify(["get:12|Base", "get:81|Base", "get:95|Foil", "give:62|Base"]), "offer link re-opens with the same picks ticked", ticked);
  check(q.d.querySelector("#tray").classList.contains("open"), "tray opens for a received offer");
  check(q.w.location.search.endsWith("&o=g81b.g95f.v62b.g12b"), "unknown tokens are dropped from the link", q.w.location.search);
  check(!q.errs.length, "no script errors (partner)", q.errs);
}

async function swapSides() {
  const wa = base(1, 80).concat(nft(62, "Base"));
  const wb = base(1, 120, [62]).concat(nft(81, "Base"), nft(12, "Base"));
  const calls = {};
  const p = await open(`https://x.test/?a=${A}&b=${B}&an=Alex&bn=Blake&o=g81b.v62b`, { fetch: fakeFetch({ wallets: { [A]: wa, [B]: wb }, calls }) }).ready();
  const { d, w } = p;
  const snap = () => ({ names: [d.querySelector("#nameA").value, d.querySelector("#nameB").value].join("|"),
    lanes: [...d.querySelectorAll(".lane > h3")].map(h => h.textContent).join(" ; "), ticked: ids(d, "input[data-sel]:checked").sort().join(","),
    o: (w.location.search.match(/o=([^&]*)/) || [])[1] });
  const before = snap(), walletCalls = calls.account;
  d.querySelector("#tab-binder").click(); d.querySelector('[data-filter="canGet"]').click();
  d.querySelector("#swap").click();
  const after = snap();
  check(after.names === "Blake|Alex" && after.lanes === "Alex → Blake ; Blake → Alex", "Swap sides flips names and lanes", after);
  check(after.ticked === "get:62|Base,give:81|Base" && after.o === "v81b.g62b", "ticked cards follow the swap", after);
  check(d.querySelector('[data-filter][aria-pressed="true"]').dataset.filter === "canGet", "binder filter is kept");
  check(calls.account === walletCalls, "no wallets reloaded");
  d.querySelector("#swap").click();
  check(JSON.stringify(snap()) === JSON.stringify(before), "swapping twice returns to the start");
  check(!p.errs.length, "no script errors", p.errs);
}

async function sortOtherSpares() {
  // B's other spares (A owns all of these in Base): #5, #7, #12, #30, #50 Base, plus a Foil #12 (A has no Foil #12,
  // so with "Include spare foils" off it also sits in Other spares).
  const wa = base(1, 80);
  const wb = base(1, 120).concat([30, 5, 12, 50, 7].map(n => nft(n, "Base")), nft(12, "Foil"), nft(12, "Foil"));
  const prices = { "5|Base": 0.02, "7|Base": null, "12|Base": 0.5, "30|Base": 0.005, "50|Base": 0.2 };
  const calls = {};
  const p = await open(`https://x.test/?a=${A}&b=${B}&an=Alex&bn=Blake`, { fetch: fakeFetch({ wallets: { [A]: wa, [B]: wb }, prices, finishes: ["Base", "Foil"], calls }) }).ready();
  const { d } = p;
  const rest = () => [...[...d.querySelectorAll("#laneGet .group")][2].querySelectorAll("input[data-sel]")].map(i => i.dataset.sel.split(":")[1]).join(",");
  const bar = () => !![...d.querySelectorAll("#laneGet .group")][2].querySelector(".sorts");
  d.querySelector('[data-more="get"]').click();
  check(!bar() && rest() === "5|Base,7|Base,12|Base,12|Foil,30|Base,50|Base", "values off: no sort bar, card # order", rest());
  d.querySelector("#vswitch").click(); await sleep(100);
  check(bar() && d.querySelector('[data-sort="get|num"]').getAttribute("aria-pressed") === "true", "values on: sort bar, card # by default");
  const b0 = calls.best || 0;
  d.querySelector('[data-sort="get|desc"]').click();
  check(rest() === "12|Base,50|Base,5|Base,30|Base,7|Base,12|Foil", "Price ↓ (no listing last)", rest());
  d.querySelector('[data-sort="get|asc"]').click();
  check(rest() === "30|Base,5|Base,50|Base,12|Base,7|Base,12|Foil", "Price ↑ (no listing last)", rest());
  check((calls.best || 0) === b0, "sorting makes no new price lookups");
  d.querySelector("#vswitch").click();
  check(!bar() && rest() === "5|Base,7|Base,12|Base,12|Foil,30|Base,50|Base", "values off again: back to card # order", rest());
  check(!p.errs.length, "no script errors", p.errs);
}

async function dollarPrices() {
  // Floor values on the trade board show ≈ $ under each SOL price, and in the tray totals, verdict and copied text.
  const wa = base(1, 80);
  const wb = base(1, 120).concat([5, 12].map(n => nft(n, "Base")));
  const prices = { "5|Base": 0.02, "12|Base": 0.5 };
  const calls = {};
  const ff = fakeFetch({ wallets: { [A]: wa, [B]: wb }, prices, finishes: ["Base", "Foil"], calls });
  const fetch = async (u, o) => { if (String(u).includes("coingecko")) { calls.usd = (calls.usd || 0) + 1; return { ok: true, status: 200, json: async () => ({ solana: { usd: 120 } }) }; } return ff(u, o); };
  fetch.calls = ff.calls;
  const p = await open(`https://x.test/?a=${A}&b=${B}&an=Alex&bn=Blake`, { fetch }).ready();
  const { d } = p;
  check(!calls.usd, "values off: no dollar lookup");
  d.querySelector('[data-more="get"]').click();
  d.querySelector("#vswitch").click(); await sleep(200);
  check(calls.usd === 1, "turning floor values on looks up the SOL price once", calls.usd);
  const row = n => [...d.querySelectorAll("#laneGet .item")].find(r => r.querySelector(`input[data-sel="get:${n}|Base"]`)).querySelector(".price");
  check(row(12).textContent === "0.5000 SOL≈ $60.00" && row(12).querySelector("small").textContent === "≈ $60.00", "a trade-board price shows SOL with ≈ $ underneath", row(12).textContent);
  check(row(5).querySelector("small").textContent === "≈ $2.40", "small prices too (0.02 SOL ≈ $2.40)", row(5).textContent);
  p.tick("get:12|Base"); p.tick("get:5|Base"); await sleep(1700);
  check(/Blake gives 2 cards: 0\.5200 SOL ≈ \$62\.40/.test(d.querySelector("#trayGet").textContent), "tray total shows dollars", d.querySelector("#trayGet").textContent);
  check(/giving 0\.5200 SOL \(≈ \$62\.40\) more at floor/.test(d.querySelector("#verdict").textContent), "verdict shows the dollar gap", d.querySelector("#verdict").textContent);
  check(/1 SOL ≈ \$120 \(CoinGecko\)/.test(d.querySelector("#asOf").textContent), "note under the switch gives the rate and source", d.querySelector("#asOf").textContent);
  d.querySelector("#copyText").click(); await sleep(50);
  check(/Floor value: 0\.0000 SOL \(≈ \$0\.00\) for 0\.5200 SOL \(≈ \$62\.40\)/.test(p.clip()), "copied text has the dollar totals", p.clip());
  d.querySelector("#vswitch").click(); d.querySelector("#vswitch").click(); await sleep(100);
  check(calls.usd === 1, "toggling again doesn't look the price up again");
  check(!p.errs.length, "no script errors", p.errs);
}

async function binderTribeRarity() {
  // Compare Binders and Foil Binder: Tribe and Rarity filters, shared by both tabs
  const wa = base(1, 120), wb = base(1, 60).concat([90, 119].map(n => nft(n, "Foil")));
  const p = await open(`https://x.test/?a=${A}&b=${B}&an=Alex&bn=Blake`, { fetch: fakeFetch({ wallets: { [A]: wa, [B]: wb }, prices: {} }) }).ready();
  const { d } = p;
  d.querySelector("#tab-binder").click();
  const tiles = sel => [...d.querySelectorAll(`${sel} .tile`)].map(t => +t.querySelector(".no").textContent.slice(1));
  check(tiles("#tribes").length === 120, "Binders: all 120 to start");
  d.querySelector('#binderTR [data-btribe="Arcana"]').click();
  check(tiles("#tribes").length === 20 && tiles("#tribes").every(n => n >= 101), "Binders: Tribe Arcana → its 20 cards");
  d.querySelector('#binderTR [data-brar="Legendary"]').click();
  const leg = tiles("#tribes");
  check(leg.length >= 1 && leg.length < 8 && leg.every(n => n >= 101), "Binders: + Legendary → Arcana Legendaries only", leg);
  d.querySelector("#tab-foil").click();
  check(d.querySelector('#foilTR [data-btribe="Arcana"]').getAttribute("aria-pressed") === "true" && d.querySelector('#foilTR [data-brar="Legendary"]').getAttribute("aria-pressed") === "true", "Foil Binder: same filters already applied");
  check(JSON.stringify(tiles("#foilTribes")) === JSON.stringify(leg), "Foil Binder shows the same cards");
  d.querySelector('#foilTR [data-btribe="all"]').click(); d.querySelector('#foilTR [data-brar="Common"]').click();
  check(tiles("#foilTribes").length === 55, "Foil Binder: Rarity Common → 55 cards");
  d.querySelector("#tab-binder").click();
  check(tiles("#tribes").length === 55, "…and the Binders follow");
  d.querySelector('[data-filter="themMissing"], [data-filter="bMissing"], #filters [data-filter]:not([data-filter="all"])') && d.querySelector('#filters [data-filter]:not([data-filter="all"])').click();
  check(tiles("#tribes").length <= 55, "combines with the existing filters");
  check(!p.errs.length, "no script errors", p.errs);
}

(async () => {
  console.log("trade-board");
  await binderTribeRarity();
  await offerLinks();
  await swapSides();
  await sortOtherSpares();
  await dollarPrices();
  done("trade-board");
})();
