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

(async () => {
  console.log("trade-board");
  await offerLinks();
  await swapSides();
  await sortOtherSpares();
  done("trade-board");
})();
