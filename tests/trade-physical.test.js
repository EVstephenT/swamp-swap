// "Include physical cards" on the trade board: physical cards (self-reported, from the store) count for gaps and spares
// on both sides; spares are labelled Physical / Digital or physical; physical copies are valued at the digital floor.
const { A, B, sleep, nft, fakeFetch, fakeStore, open, check, done } = require("./lib");

const base = (from, to, skip = []) => { const o = []; for (let i = from; i <= to; i++) if (!skip.includes(i)) o.push(nft(i, "Base")); return o; };
const ids = (d, lane, gi) => [...[...d.querySelectorAll(`#${lane} .group`)][gi].querySelectorAll("input[data-sel]")].map(i => i.dataset.sel.split(":")[1]);
const row = (d, id) => { const i = d.querySelector(`input[data-sel="${id}"]`); return i && i.closest(".item"); };

(async () => {
  console.log("trade-physical");
  // Alex (A): digital Base 1–80, 2 extra Foil #10. Physical: Foil #90, Base #100, Base #50, 2 Base #110.
  // Blake (B): digital Base 1–120 except #10 and #50, plus a second #100 Base and 2 Foil #90. Physical: Base #10.
  const wa = base(1, 80).concat(nft(10, "Foil"), nft(10, "Foil"));
  const wb = base(1, 120, [10, 50]).concat(nft(100, "Base"), nft(90, "Foil"), nft(90, "Foil"));
  const st = await fakeStore("https://store.test");
  st.kv.set("p:" + A, JSON.stringify({ marks: { "50": { b: 1 }, "90": { f: 1 }, "100": { b: 1 }, "110": { b: 2 } }, hash: "x", updated: "2026-12-20T00:00:00Z" }));
  st.kv.set("p:" + B, JSON.stringify({ marks: { "10": { b: 1 } }, hash: "y", updated: "2026-12-20T00:00:00Z" }));
  const prices = { "50|Base": 0.03, "110|Base": 0.2, "100|Base": 0.5, "90|Foil": 1, "10|Foil": 0.4 };
  const fetch = st.wrap(fakeFetch({ wallets: { [A]: wa, [B]: wb }, prices, finishes: ["Base", "Foil"] }));
  const p = await open(`https://x.test/?a=${A}&b=${B}&an=Alex&bn=Blake`, { fetch, store: st.url }).ready();
  const { d } = p;
  const sw = () => d.querySelector("[data-physx]");

  // Off (default): digital only, nothing read from the store
  check(sw() && sw().getAttribute("aria-checked") === "false", "switch shows, off by default");
  check(!st.calls.length, "nothing read from the store while it's off");
  check(ids(d, "laneGet", 0).includes("100|Base") && ids(d, "laneGet", 1).includes("90|Foil"), "off: Blake's #100 Base and #90 Foil fill Alex's gaps (digital only)");
  check(ids(d, "laneGive", 1).includes("10|Foil"), "off: Alex's spare #10 Foil fills Blake's gap");

  // On
  sw().click(); await sleep(300);
  check(sw().getAttribute("aria-checked") === "true" && st.calls.filter(c => c.method === "GET").length === 2, "on: reads both wallets' physical cards once");
  const note = d.querySelector("#tradePhys").textContent;
  check(/Alex: 5 physical · Blake: 1 physical/.test(note) && /Self-reported, not verified/.test(note), "note says how many each has marked, and that they're self-reported", note);
  check(!ids(d, "laneGet", 0).includes("100|Base"), "Alex owns #100 physically: no longer a gap");
  check(!ids(d, "laneGet", 1).includes("90|Foil"), "Alex owns a physical #90 Foil: Foil fills a gap no longer suggests it");
  d.querySelector('[data-foilx]').click();
  check(!ids(d, "laneGet", 1).includes("90|Foil"), "…also with Include spare foils on");
  d.querySelector('[data-foilx]').click();
  check(!ids(d, "laneGive", 1).includes("10|Foil"), "Blake's physical #10 counts too: Alex's #10 Foil isn't a gap for Blake any more");
  check(ids(d, "laneGive", 0).includes("50|Base"), "Alex's #50 (1 digital + 1 physical) is a spare that fills Blake's gap");
  const r50 = row(d, "give:50|Base");
  check(/Digital or physical/.test(r50.textContent) && /incl\. 1 physical/.test(r50.textContent), "…labelled 'Digital or physical', owns line says incl. 1 physical", r50.textContent);
  d.querySelector('[data-more="give"]').click();
  const r110 = row(d, "give:110|Base");
  check(r110 && /Physical/.test(r110.querySelector(".pchip").textContent) && !/Digital or/.test(r110.querySelector(".pchip").textContent), "Alex's 2 physical #110 give a spare labelled Physical");

  // Values: physical copies at the digital floor, marked est.
  d.querySelector("#vswitch").click(); await sleep(200);
  check(/0\.2000 SOL/.test(r110.querySelector(".price") ? row(d, "give:110|Base").querySelector(".price").textContent : "") && /est\. \(digital floor\)/.test(row(d, "give:110|Base").querySelector(".price").textContent), "physical spare priced at the digital floor, marked est.", row(d, "give:110|Base").querySelector(".price").textContent);
  check(!/est\./.test(row(d, "give:50|Base").querySelector(".price").textContent), "digital-or-physical spare: no est. mark");
  p.tick("give:110|Base"); p.tick("give:50|Base"); await sleep(1700);
  check(/Alex gives 2 cards: 0\.2300 SOL/.test(d.querySelector("#trayGive").textContent), "physical card's value counts in the tray total", d.querySelector("#trayGive").textContent);
  d.querySelector("#copyText").click(); await sleep(50);
  check(/#110 .*\(Base, physical\)/.test(p.clip()) && /#50 .*\(Base, digital or physical\)/.test(p.clip()), "Copy as text says which copy", p.clip());

  // Offer link keeps the switch on
  check(/[?&]p=1/.test(p.w.location.search), "address bar / offer link carries the switch (p=1)", p.w.location.search);
  const link = p.w.location.href;
  const q = await open(link, { fetch, store: st.url }).ready(1500);
  check(q.d.querySelector("[data-physx]").getAttribute("aria-checked") === "true" && q.d.querySelector('input[data-sel="give:110|Base"]').checked, "opening that link: switch on, physical spare still ticked");

  // Off again: physical-only picks are unticked
  sw().click(); await sleep(100);
  check(!p.d.querySelector('input[data-sel="give:110|Base"]') && !/[?&]p=1/.test(p.w.location.search), "off again: the physical-only spare is gone and unticked; link drops p=1");
  check(ids(d, "laneGet", 0).includes("100|Base"), "off again: back to digital-only gaps");

  const errs = [p, q].flatMap(x => x.errs);
  check(!errs.length, "no script errors", errs);
  done("trade-physical");
})();
