// Per-finish spare rule, trade-board groups, the "Include spare foils" switch and the Foil Binder,
// using two real collections (tests/fixtures/holdings.txt). Expected values are worked out here independently.
const { A, B, html, sleep, nft, nftsFrom, loadFixture, fakeFetch, open, check, done } = require("./lib");

const [invA, invB] = loadFixture();
const wa = nftsFrom(invA), wb = nftsFrom(invB);
// Add 2 Serialized copies of #98 to B, to exercise rarer finishes.
wb.push(nft(98, "Serialized", "2/5"), nft(98, "Serialized", "4/5"));
invB.set(98, { ...(invB.get(98) || {}), Serialized: 2 });

const prices = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = n / 1000; prices[n + "|Foil"] = n === 84 ? null : n / 100; prices[n + "|Serialized"] = n === 98 ? 9 : null; }

// ---- independent expectations ----
const spare = f => Object.fromEntries(Object.entries(f).map(([k, n]) => [k, n - 1]));
const prem = f => !!f && Object.entries(f).some(([k, n]) => k !== "Base" && n > 0);
const spareFoil = f => !!f && Object.entries(f).some(([k, n]) => k !== "Base" && n > 1);
const spareTotal = inv => [...inv.values()].reduce((t, f) => t + Object.values(spare(f)).reduce((a, b) => a + b, 0), 0);
function expectOffers(from, to, extra) {
  const gaps = [], foils = [], rest = [];
  for (const [n, f] of [...from].sort((a, b) => a[0] - b[0])) for (const [fin, k] of Object.entries(spare(f))) {
    if (k < 1) continue;
    const t = to.get(n), id = n + "|" + fin;
    if (!t) (fin === "Base" ? gaps : foils).push(id);
    else if (fin !== "Base" && !t[fin] && extra) foils.push(id);
    else rest.push(id);
  }
  return { gaps, foils, rest };
}
const ALL = [...Array(120)].map((_, i) => i + 1);

(async () => {
  console.log("foil-and-spares");
  const p = await open(`https://x.test/?a=${A}&b=${B}&an=Alex&bn=Blake`, { fetch: fakeFetch({ wallets: { [A]: wa, [B]: wb }, prices }) }).ready();
  const { d, w } = p;
  const laneIds = sel => [...d.querySelectorAll(sel + " .group")].map(g => [...g.querySelectorAll("input[data-sel]")].map(i => i.dataset.sel.split(":")[1]));
  const counts = sel => [...d.querySelectorAll(sel + " .group h4")].map(h => +h.lastElementChild.textContent);

  // Summary
  const stats = [...d.querySelectorAll(".who")].map(e => [...e.querySelectorAll(".stat")].map(s => s.textContent.trim()));
  check(stats[0].includes(spareTotal(invA) + "spare copies"), `A spare total ${spareTotal(invA)}`, stats[0]);
  check(stats[1].includes(spareTotal(invB) + "spare copies"), `B spare total ${spareTotal(invB)}`, stats[1]);

  // Trade board, switch off
  const titles = [...d.querySelectorAll("#laneGet .group h4")].map(h => h.firstElementChild.firstChild.textContent.trim());
  check(JSON.stringify(titles) === JSON.stringify(["Fills a gap", "✦ Foil fills a gap", "Other spares"]), "group titles", titles);
  for (const [lane, from, to] of [["#laneGet", invB, invA], ["#laneGive", invA, invB]]) {
    const e = expectOffers(from, to, false), [g, f] = laneIds(lane);
    check(JSON.stringify(g) === JSON.stringify(e.gaps), `${lane} Fills a gap (${e.gaps.length})`, { g, e: e.gaps });
    check(JSON.stringify(f) === JSON.stringify(e.foils), `${lane} Foil fills a gap, switch off (${e.foils.length})`, { f, e: e.foils });
    check(counts(lane)[2] === e.rest.length, `${lane} Other spares count ${e.rest.length}`, counts(lane));
  }
  // 1 Base + 1 Foil = no spare
  const onePlusOne = [...invB].filter(([, f]) => f.Base === 1 && f.Foil === 1).map(([n]) => n);
  const getIds = [...d.querySelectorAll("#laneGet input[data-sel]")].map(i => i.dataset.sel);
  check(onePlusOne.length > 0 && !getIds.some(x => onePlusOne.includes(+x.split(":")[1].split("|")[0])), `1 Base + 1 Foil offers nothing (#${onePlusOne.join(", #")})`);

  // Switch on
  d.querySelector("#laneGet [data-foilx]").click(); await sleep(50);
  check(d.querySelectorAll('[data-foilx][aria-checked="true"]').length === 2, "switch flips in both lanes");
  for (const [lane, from, to] of [["#laneGet", invB, invA], ["#laneGive", invA, invB]]) {
    const e = expectOffers(from, to, true), [, f] = laneIds(lane);
    check(JSON.stringify(f) === JSON.stringify(e.foils), `${lane} Foil fills a gap, switch on (${e.foils.join(", ")})`, { f, e: e.foils });
    check(counts(lane)[2] === e.rest.length, `${lane} Other spares shrinks to ${e.rest.length}`, counts(lane));
  }
  // Tick a card that only shows with the switch on, then turn it off: it stays visible and ticked
  const extraOnly = expectOffers(invB, invA, true).foils.find(id => invA.get(+id.split("|")[0]));
  check(!!extraOnly, "fixture has a switch-only foil");
  if (extraOnly) {
    p.tick("get:" + extraOnly);
    d.querySelector("#laneGet [data-foilx]").click(); await sleep(50);
    check(!!d.querySelector(`#laneGet input[data-sel="get:${extraOnly}"]:checked`), `ticked ${extraOnly} stays visible after switch off`);
    check(d.querySelector("#offerCount").textContent.includes("Blake gives 1 card"), "tray counts it", d.querySelector("#offerCount").textContent);
    check(w.location.search.includes("o=g" + extraOnly.split("|")[0] + "f"), "offer link encodes it", w.location.search);
  }
  const OFF = n => html.match(/const OFFICIAL_ART = "([^"]+)"/)[1].split(";")[n - 1].split("|");
  for (const row of d.querySelectorAll("#laneGet .foilgroup .item")) {
    const num = +row.querySelector(".nm").textContent.match(/#(\d+)/)[1], r = OFF(num);
    const id = /Foil/.test(row.querySelector(".sub").textContent) ? r[1] : (r[2] || r[1]);
    check(row.querySelector("img").src === `https://assets.mudwater.bayc.com/art/w/256/bafkrei${id}.webp`, `#${num} foil row uses that finish's official art`, row.querySelector("img").src);
  }
  const baseRow = [...d.querySelectorAll("#laneGet .item")].find(i => !i.closest(".foilgroup"));
  check(!baseRow || /^https:\/\/assets\.mudwater\.bayc\.com\/art\/w\/256\/bafkrei\w+\.webp$/.test(baseRow.querySelector("img").src), "trade rows use official art", baseRow && baseRow.querySelector("img").src);

  // Foil Binder
  d.querySelector("#tab-foil").click();
  check(!d.querySelector("#foil").hidden && d.querySelector("#trade").hidden && d.querySelector("#binder").hidden, "Foil tab shows only the foil panel");
  const premA = [...invA].filter(([, f]) => prem(f)).length, premB = [...invB].filter(([, f]) => prem(f)).length;
  const sum = d.querySelector("#foilSummary").textContent.replace(/\s+/g, " ");
  check(sum.includes(premA + "/120") && sum.includes(premB + "/120"), `foil progress ${premA} / ${premB}`, sum);
  const tiles = () => [...d.querySelectorAll("#foilTribes .tile")];
  const tile = n => tiles().find(t => t.querySelector(".no").textContent === "#" + n);
  check(tiles().length === 120, "120 foil tiles");
  for (const n of [1, 84, 106]) check(tile(n).querySelector("img").src === `https://assets.mudwater.bayc.com/art/w/512/bafkrei${OFF(n)[1]}.webp`, `#${n} uses official foil art`, tile(n).querySelector("img").src);
  check(!d.querySelector(".shimmer"), "no sheen stand-ins left");
  const filt = async k => { d.querySelector(`[data-ffilter="${k}"]`).click(); await sleep(20); return tiles().map(t => +t.querySelector(".no").textContent.slice(1)); };
  const exp = {
    needYou: ALL.filter(n => !prem(invA.get(n))),
    needThem: ALL.filter(n => !prem(invB.get(n))),
    canGet: ALL.filter(n => !prem(invA.get(n)) && spareFoil(invB.get(n))),
    canGive: ALL.filter(n => !prem(invB.get(n)) && spareFoil(invA.get(n))),
  };
  for (const k of Object.keys(exp)) { const got = await filt(k); check(JSON.stringify(got) === JSON.stringify(exp[k]), `foil filter ${k}: ${exp[k].length} cards`, { got, exp: exp[k] }); }

  // Floor values in the Foil Binder
  d.querySelector("#vswitch").click(); await sleep(400);
  await filt("needYou");
  const priced = tiles().map(t => t.querySelector(".tprices") && t.querySelector(".tprices").textContent.replace(/\s+/g, " ").trim());
  check(priced.every(x => x && /^F(\d|no listing)/.test(x) && !/B\d/.test(x)), "missing-foil tiles show Foil floors, no Base", priced.slice(0, 4));
  const t98 = tile(98);
  check(!t98 || /S9\.00 SOL/.test(t98.querySelector(".tprices").textContent), "#98 shows its listed Serialized floor", t98 && t98.querySelector(".tprices").textContent);
  await filt("canGet");
  check(tiles().every(t => !/B\d/.test(t.querySelector(".tprices").textContent)), "canGet prices are premium only");

  // Regular binder uses the same spare rule
  d.querySelector("#tab-binder").click();
  d.querySelector('[data-filter="canGet"]').click(); await sleep(20);
  const reg = [...d.querySelectorAll("#tribes .tile")].map(t => +t.querySelector(".no").textContent.slice(1));
  const expReg = ALL.filter(n => !invA.get(n) && invB.get(n) && Object.values(spare(invB.get(n))).some(c => c > 0));
  check(JSON.stringify(reg) === JSON.stringify(expReg), `Binders "You can get" uses the per-finish rule (${expReg.join(",") || "none"})`, { reg, expReg });

  // Swap sides re-renders the Foil Binder
  d.querySelector("#swap").click(); await sleep(50);
  const sum2 = d.querySelector("#foilSummary").textContent.replace(/\s+/g, " ");
  check(sum2.indexOf("Blake") < sum2.indexOf("Alex"), "Swap sides re-renders the foil summary", sum2);
  check(!p.errs.length, "no script errors", p.errs);
  done("foil-and-spares");
})();
