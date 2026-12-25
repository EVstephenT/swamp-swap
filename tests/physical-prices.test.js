// Physical prices from MudwaterCards.com (physical.json, made by the price workflow): shown under card prices, the worth
// of the marked physical cards, and missing gracefully when the file isn't there.
const { A, sleep, nftsFrom, loadFixture, fakeFetch, open, check, done } = require("./lib");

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
const physical = { updated: new Date().toISOString(), currency: "USD", source: "Prices by MudwaterCards.com", cards, urls, sealed: { "booster-pack": { name: "Booster Pack", v: 55.99, low: 55.99, venue: "grimys", url: null } } };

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

  const q = await open(`https://x.test/swap/?c=${A}`, { fetch: fakeFetch({ wallets: { [A]: wa }, prices }), storage: { "swampswap.physical": JSON.stringify({ [A]: phys }) } }).ready(1500);
  check(!q.d.querySelector("#cost .phv") && !/worth/.test(q.d.querySelector("#physCount").textContent) && q.d.querySelectorAll("#cost .crow").length > 0, "no physical.json: no physical prices, everything else works");
  check(!q.errs.length, "no script errors without physical prices", q.errs);
  done("physical-prices");
})();
