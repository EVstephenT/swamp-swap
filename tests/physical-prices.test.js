// Physical prices from MudwaterCards.com (physical.json, made by the price workflow): shown under card prices, the worth
// of the marked physical cards, and missing gracefully when the file isn't there.
const { A, sleep, nft, nftsFrom, loadFixture, fakeFetch, open, check, done } = require("./lib");

const [inv] = loadFixture();
const wa = nftsFrom(inv);
const prices = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = n / 1000; prices[n + "|Foil"] = n / 100; }
const cards = {}, urls = {};
for (let n = 1; n <= 120; n++) {
  cards[n + "|Base"] = { v: 5 + n / 100, low: 5 + n / 100, venue: "grimys", basis: "lowest_listing", sold: null };
  cards[n + "|Foil"] = n % 2 ? { v: 20, low: 22, venue: "ebay", basis: "few_sales", sold: 19 } : null;
  urls[n] = `https://mudwatercards.com/swamp-origins/${String(n).padStart(3, "0")}-card`;
}
const promos = { "prm-01": { name: "Away Game", rarity: "Uncommon", v: 165.9, low: 186.99, venue: "ebay", basis: "median_90d", url: "https://mudwatercards.com/apefest-2026/prm-01-away-game", thumb: "https://mudwatercards.com/img/prm-01.webp" }, "prm-04": { name: "Signal Rift", rarity: "Prestige", v: null, low: null, venue: null, basis: null, url: null, thumb: null } };
const physical = { updated: new Date().toISOString(), currency: "USD", source: "Prices by MudwaterCards.com", cards, urls, promos, sealed: { "booster-pack": { name: "Booster Pack", v: 55.99, low: 55.99, venue: "grimys", url: null } } };

(async () => {
  console.log("physical-prices");
  const phys = { 1: { b: 2 }, 3: { f: 1 }, 2: { f: 1 } };   // #1 ×2 base ($5.01), #3 foil ($20), #2 foil (not priced)
  const p = await open(`https://x.test/swap/?c=${A}`, { fetch: fakeFetch({ wallets: { [A]: wa }, prices, physical }), storage: { "swampswap.physical": JSON.stringify({ [A]: phys }) } }).ready(1500);
  const d = p.d;
  const pc = d.querySelector("#physCount").textContent;
  check(/worth ≈ \$30\.02 \(\+ 1 not priced\)/.test(pc) && /Physical prices by MudwaterCards\.com/.test(pc), "physical cards: worth ≈ $30.02 (2 × $5.01 + $20), 1 not priced, with the credit", pc);
  const rows = [...d.querySelectorAll("#cost .crow")];
  const withPhys = rows.filter(r => r.querySelector(".phv"));
  check(rows.length > 0 && withPhys.length === rows.length, "Collections rows show a physical price line", [rows.length, withPhys.length]);
  const link = d.querySelector("#cost a.phv");
  check(link && /^physical \$\d+\.\d\d ↗$/.test(link.textContent) && /^https:\/\/mudwatercards\.com\/swamp-origins\//.test(link.href) && /cheapest copy/.test(link.title), "the physical price links to the card on MudwaterCards.com, with the cheapest copy in its tooltip", link && [link.textContent, link.title]);
  check(!p.errs.length, "no script errors", p.errs);

  console.log("ApeFest promos");
  d.querySelector("#ctab-cbinder").click(); await sleep(200);
  const promoTiles = () => [...d.querySelectorAll("#cbinder .tile.promo:not(.sealed)")];
  const firstSec = d.querySelector("#cbinder section.tribe");
  check(firstSec && firstSec.classList.contains("promos") && !firstSec.classList.contains("sealedsec"), "promos are the first section of the Binder, above the 120 cards");
  check(promoTiles().length === 8 && promoTiles().every(t => t.classList.contains("unowned")) && /0\/8 marked/.test(d.querySelector("#cbinder .promos h3").textContent), "Binder starts with the 8 ApeFest promos, all greyed until marked", promoTiles().length);
  const away = promoTiles()[0];
  check(/PRM-01/.test(away.textContent) && /Away Game/.test(away.textContent) && /\$165\.90/.test(away.textContent) && away.querySelector("img").src === "https://mudwatercards.com/img/prm-01.webp" && /not priced/.test(promoTiles()[3].textContent), "promo tile: label, name, MudwaterCards picture and value ($165.90); Signal Rift not priced");
  d.querySelector("#physEdit").click(); await sleep(100);
  const plus = (id, k) => d.querySelector(`[data-promostep="${id}|1|${k}"]`);
  check(plus("prm-01", "b") && plus("prm-01", "f") && !plus("prm-08", "b") && plus("prm-08", "f") && /Foil only/.test(promoTiles()[7].textContent), "promos have Base and Foil counters; PRM-08 Foil only");
  plus("prm-01", "b").click(); plus("prm-01", "f").click(); plus("prm-04", "b").click(); await sleep(200);
  const saved = JSON.parse(p.w.localStorage.getItem("swampswap.physical"))[A];
  check(saved["prm-01"].b === 1 && saved["prm-01"].f === 1 && saved["prm-04"].b === 1 && !promoTiles()[0].classList.contains("unowned") && /B×1/.test(promoTiles()[0].textContent) && /F×1/.test(promoTiles()[0].textContent), "marking: 1 Base + 1 Foil Away Game, 1 Base Signal Rift; saved; tile shows B×1 F×1", saved);
  d.querySelector(`[data-promostep="prm-04|-1|b"]`).click(); await sleep(100);
  check(!JSON.parse(p.w.localStorage.getItem("swampswap.physical"))[A]["prm-04"], "− back to 0 removes it");
  check(/6 physical cards marked/.test(d.querySelector("#physCount").textContent) && /worth ≈ \$361\.82/.test(d.querySelector("#physCount").textContent), "promos count in the physical total (4 + 2) and worth ($30.02 + 2 × $165.90)", d.querySelector("#physCount").textContent);
  const old = await open(`https://x.test/swap/?c=${A}`, { fetch: fakeFetch({ wallets: { [A]: wa }, prices, physical }), storage: { "swampswap.physical": JSON.stringify({ [A]: { "prm-01": { a: 2 }, "prm-08": { a: 2 } } }) } }).ready(1500);
  const om = old.w.eval("JSON.stringify(state.phys)");
  check(om === JSON.stringify({ "prm-01": { b: 2 }, "prm-08": { f: 2 } }), "older single counts: read as Base (PRM-08 as Foil)", om);
  console.log("sealed");
  const sealedTiles = () => [...d.querySelectorAll("#cbinder .tile.sealed")];
  check(sealedTiles().length === 4 && /Booster Pack/.test(sealedTiles()[0].textContent) && /\$55\.99/.test(sealedTiles()[0].textContent) && /ApeFest First Pull Pack/.test(sealedTiles()[3].textContent), "Sealed section: Booster Pack ($55.99), Box, Case, ApeFest First Pull Pack", sealedTiles().map(t => t.textContent.replace(/\s+/g, " ").trim()));
  d.querySelector('[data-promostep="sl-booster-pack|1"]').click(); d.querySelector('[data-promostep="sl-booster-pack|1"]').click(); await sleep(200);
  const pcs = d.querySelector("#physCount").textContent;
  check(JSON.parse(p.w.localStorage.getItem("swampswap.physical"))[A]["sl-booster-pack"].a === 2 && /6 physical cards marked/.test(pcs) && /worth ≈ \$473\.80 incl\. \$111\.98 sealed/.test(pcs), "2 booster packs: saved, not counted as cards, worth includes $111.98 sealed", pcs);
  d.querySelector("#physEdit").click();
  [...d.querySelectorAll("#cbinder [data-cfilter]")].find(b => b.dataset.cfilter === "have").click(); await sleep(100);
  check(promoTiles().length === 1, "Show Collected: only the marked promo");
  check(!p.errs.length, "no script errors (promos)", p.errs);

  console.log("Refresh");
  const wallet = { [A]: wa.slice() }, rf = await open(`https://x.test/swap/?c=${A}`, { fetch: fakeFetch({ wallets: wallet, prices, physical }) }).ready(1500);
  const before = rf.w.eval("state.C.total");
  wallet[A].push(nft(50, "Foil"), nft(51, "Foil"), nft(52, "Foil"));   // bought 3 cards while the page was open
  rf.d.querySelector("#cRefresh").click(); await sleep(1500);
  check(rf.w.eval("state.C.total") === before + 3 && /Updated .* · \+3 cards in your wallet/.test(rf.d.querySelector("#cRefreshNote").textContent) && !rf.d.querySelector("#cRefresh").disabled, "Refresh re-reads the wallet: +3 cards, page not reloaded", rf.d.querySelector("#cRefreshNote").textContent);
  check(rf.w.eval("prices.size") > 0 && rf.w.eval("physP.size") === 240 && !rf.errs.length, "prices and physical prices reloaded, no script errors", rf.errs);

  const q = await open(`https://x.test/swap/?c=${A}`, { fetch: fakeFetch({ wallets: { [A]: wa }, prices }), storage: { "swampswap.physical": JSON.stringify({ [A]: phys }) } }).ready(1500);
  check(!q.d.querySelector("#cost .phv") && !/worth/.test(q.d.querySelector("#physCount").textContent) && q.d.querySelectorAll("#cost .crow").length > 0, "no physical.json: no physical prices, everything else works");
  check(!q.errs.length, "no script errors without physical prices", q.errs);
  done("physical-prices");
})();
