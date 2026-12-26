// My Collection: cost to complete (Any finish / Base / Foil) in SOL and USD, Primary/Secondary/… collections,
// the collection Binder, physical cards, and switching between Compare and My Collection.
// Uses a real collection (wallet A in tests/fixtures/holdings.txt); expected values are worked out here independently.
const { A, B, sleep, nftsFrom, loadFixture, fakeFetch, open, check, done } = require("./lib");

const [inv] = loadFixture();
const wa = nftsFrom(inv);
const prices = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = n === 22 ? null : n / 1000; prices[n + "|Foil"] = n === 84 ? null : n / 100; prices[n + "|Serialized"] = n === 50 ? 0.2 : null; }
const items = {};   // OpenSea item IDs for the listed cards, as the snapshot stores them
for (const [k, v] of Object.entries(prices)) if (v != null) items[k] = "Mint" + k.replace("|", "x");

// SOL → USD: CoinGecko answers unless told to fail, then Coinbase.
function withUsd(base, { gecko = 50, coinbase = 40 } = {}) {
  const calls = { gecko: 0, coinbase: 0 };
  const f = async url => {
    const json = b => ({ ok: true, status: 200, json: async () => b });
    if (url.includes("coingecko")) { calls.gecko++; return gecko ? json({ solana: { usd: gecko } }) : { ok: false, status: 500, json: async () => ({}) }; }
    if (url.includes("coinbase")) { calls.coinbase++; return coinbase ? json({ data: { amount: String(coinbase), base: "SOL", currency: "USD" } }) : { ok: false, status: 500, json: async () => ({}) }; }
    return base(url);
  };
  f.calls = calls; return f;
}

// ---- independent expectations ----
const solStr = v => v.toFixed(v < 1 ? 4 : 2) + " SOL";
const usdStr = d => "$" + d.toLocaleString("en-US", { minimumFractionDigits: d >= 100 ? 0 : 2, maximumFractionDigits: d >= 100 ? 0 : 2 });
const ALL = [...Array(120)].map((_, i) => i + 1);
// phys: { num: { b, f } } physical copies
function count(n, track, phys = {}) {
  const f = inv.get(n) || {}, p = phys[n] || {};
  const b = (f.Base || 0) + (p.b || 0);
  const fo = Object.entries(f).reduce((t, [k, c]) => t + (k !== "Base" ? c : 0), 0) + (p.f || 0);
  return track === "base" ? b : track === "foil" ? fo : b + fo;
}
function floor(n, track) {
  const fins = track === "base" ? ["Base"] : track === "foil" ? ["Foil", "Serialized"] : ["Base", "Foil", "Serialized"];
  const vals = fins.map(f => prices[n + "|" + f]).filter(v => v != null);
  return vals.length ? Math.min(...vals) : null;
}
function expect(track, k = 1, phys) {
  const need = ALL.filter(n => count(n, track, phys) < k);
  let sum = 0, unlisted = 0;
  for (const n of need) { const v = floor(n, track); if (v == null) unlisted++; else sum += v; }
  return { n: need.length, sum, unlisted, have: 120 - need.length };
}
const maxTier = (track, phys) => Math.max(1, ...ALL.map(n => count(n, track, phys)));

async function costAndCollections() {
  const fetch = withUsd(fakeFetch({ wallets: { [A]: wa }, prices, items }));
  const p = await open(`https://x.test/swap/?c=${A}&cn=Stitches`, { fetch }).ready(1200);
  const { d, w } = p;
  check(d.body.classList.contains("mode-c") && !d.querySelector("#collection").hidden, "a ?c= link opens My Collection");
  check(d.querySelector('[data-mode="c"]').getAttribute("aria-pressed") === "true" && d.querySelector("#go").textContent === "Show my collection", "mode switch and button show My Collection");
  check(/Stitches/.test(d.querySelector("#cSummary h2").textContent), "summary shows the name");
  check(fetch.calls.gecko === 1 && /1 SOL ≈ \$50\.00 \(CoinGecko\)/.test(d.querySelector("#cNote").textContent), "USD rate from CoinGecko is shown", d.querySelector("#cNote").textContent);

  // Goals: Any finish, Base, Foil
  for (const t of ["any", "base", "foil"]) {
    const e = expect(t), g = d.querySelector(`[data-goal="${t}"]`);
    const sol = g.querySelector(".gsol").textContent, usd = g.querySelector(".gusd").textContent, meta = g.querySelector(".gmeta").textContent;
    if (!e.n) { check(sol === "Complete ✓", `${t}: complete`, sol); continue; }
    check(sol === solStr(e.sum), `${t}: total ${solStr(e.sum)}`, sol);
    check(usd === "≈ " + usdStr(e.sum * 50), `${t}: USD ${usdStr(e.sum * 50)}`, usd);
    check(meta === `${e.n} card${e.n === 1 ? "" : "s"} to buy` + (e.unlisted ? ` · ${e.unlisted} with no listing` : ""), `${t}: ${e.n} to buy, ${e.unlisted} unlisted`, meta);
    check(g.querySelector(".gprog .num").textContent === `${e.have}/120`, `${t}: ${e.have}/120 collected`);
  }
  // Shopping list (Foil goal): sorted by price, no-listing last, rows match the goal
  d.querySelector('[data-goal="foil"]').click();
  const ef = expect("foil"), rows = [...d.querySelectorAll("#cost .crow")];
  check(rows.length === ef.n, `Foil list has ${ef.n} rows`, rows.length);
  const vals = rows.map(r => r.querySelector(".cprice").classList.contains("na") ? null : parseFloat(r.querySelector(".cprice span").textContent));
  const listed = vals.filter(v => v != null);
  check(listed.every((v, i) => !i || v >= listed[i - 1]) && vals.indexOf(null) === -1 || vals.slice(vals.indexOf(null)).every(v => v == null), "list is cheapest first, no-listing cards last", vals);
  const r50 = rows.find(r => /#50 /.test(r.textContent));
  if (r50) check(/Serialized/.test(r50.querySelector(".fin").textContent) && /0\.2000 SOL/.test(r50.textContent), "#50 priced at its cheaper Serialized listing");
  // OpenSea link under each price, to the exact listing the price comes from
  const linkOk = rows.every(r => {
    const a = r.querySelector(".cprice a.oslink"), na = r.querySelector(".cprice").classList.contains("na");
    if (na) return !a;
    const n = +r.querySelector(".nm").textContent.match(/#(\d+)/)[1], fin = r.querySelector(".fin").textContent.trim();
    const id = items[n + "|" + (/serial/i.test(fin) ? "Serialized" : /foil/i.test(fin) ? "Foil" : "Base")];
    return a && a.getAttribute("href") === `https://opensea.io/assets/solana/${id}/${id}` && a.target === "_blank" && /noopener/.test(a.rel) && a.textContent === "OpenSea ↗";
  });
  check(linkOk, "each listed card links to its listing on OpenSea (new tab); no link for no-listing cards");
  if (r50) check(r50.querySelector("a.oslink").getAttribute("href").endsWith("/Mint50xSerialized/Mint50xSerialized"), "#50 links to the Serialized listing it's priced at");
  d.querySelector('[data-csort="num"]').click();
  const nums = [...d.querySelectorAll("#cost .crow .nm")].map(e => +e.textContent.match(/#(\d+)/)[1]);
  check(nums.every((v, i) => !i || v > nums[i - 1]), "Card # sort");
  d.querySelector("#copyList").click(); await sleep(50);
  check(p.clip().startsWith(`Mudwater: ${ef.n} card`) && p.clip().includes(`Total at floor: ${solStr(ef.sum)}, ≈ ${usdStr(ef.sum * 50)}`), "Copy list text has the cards and total", p.clip().slice(0, 200));

  // Collections tab
  d.querySelector("#ctab-runs").click();
  check(!d.querySelector("#runs").hidden && d.querySelector("#cost").hidden, "Collections tab shows");
  check(d.querySelectorAll('[data-tier^="base|"]').length === Math.min(4, maxTier("base")), "first 4 collections shown, the rest behind a link");
  const order = [...d.querySelectorAll("#runs .track")].map(t => t.querySelector("[data-tier]").dataset.tier.split("|")[0]).join(",");
  check(order === "any,base,foil", "Collections has Any finish, Base and Foil tracks, in that order", order);
  if (maxTier("base") > 4) d.querySelector("[data-runsall]").click();
  for (const t of ["any", "base", "foil"]) {
    const tiers = [...d.querySelectorAll(`[data-tier^="${t}|"]`)];
    check(tiers.length === maxTier(t), `${t}: ${maxTier(t)} collections listed`, tiers.length);
    for (const [i, el] of tiers.entries()) {
      const e = expect(t, i + 1), txt = el.querySelector(".num").textContent;
      if (!(txt.startsWith(`${e.have}/120`))) { check(false, `${t} collection ${i + 1}: ${e.have}/120`, txt); break; }
      if (e.n && !el.querySelector(".tcost").textContent.includes(solStr(e.sum))) { check(false, `${t} collection ${i + 1} cost ${solStr(e.sum)}`, el.querySelector(".tcost").textContent); break; }
      if (i === tiers.length - 1) check(true, `${t}: every collection's count and cost match`);
    }
  }
  check(d.querySelector('[data-tier="base|1"] .tname').textContent.startsWith("Primary") && d.querySelector('[data-tier="base|2"] .tname').textContent.startsWith("Secondary"), "collections are named Primary, Secondary…");
  // Tap Secondary Base → Binder, Missing filter
  d.querySelector('[data-tier="base|2"]').click();
  const e2 = expect("base", 2);
  check(!d.querySelector("#cbinder").hidden && d.querySelector('[data-ctier="2"]').getAttribute("aria-pressed") === "true" && d.querySelector('[data-cfilter="missing"]').getAttribute("aria-pressed") === "true", "tapping a collection opens it in the Binder, showing missing cards");
  check(d.querySelectorAll("#cbinder .tile:not(.promo)").length === e2.n, `Binder shows the ${e2.n} cards missing from Secondary Base`, d.querySelectorAll("#cbinder .tile:not(.promo)").length);
  d.querySelector('[data-ctrack="foil"]').click(); d.querySelector('[data-ctier="1"]').click(); d.querySelector('[data-cfilter="all"]').click();
  const tiles = d.querySelectorAll("#cbinder .tile:not(.promo)"), greyed = d.querySelectorAll("#cbinder .tile.unowned:not(.promo)");
  check(tiles.length === 120 && greyed.length === expect("foil").n, "Foil Primary binder: all 120, missing ones greyed", [tiles.length, greyed.length]);
  check([...tiles].every(t => /\/w\/512\//.test(t.querySelector("img").src)), "binder uses official art");
  // Any finish track in the Binder
  d.querySelector('[data-ctrack="any"]').click(); d.querySelector('[data-ctier="2"]').click(); d.querySelector('[data-cfilter="missing"]').click();
  check(d.querySelectorAll("#cbinder .tile:not(.promo)").length === expect("any", 2).n, `Any finish Secondary: ${expect("any", 2).n} missing`, d.querySelectorAll("#cbinder .tile:not(.promo)").length);
  check(!p.errs.length, "no script errors", p.errs);
  return p;
}

async function physical() {
  const fetch = withUsd(fakeFetch({ wallets: { [A]: wa }, prices }), { gecko: 0, coinbase: 40 });
  const p = await open(`https://x.test/swap/?c=${A}`, { fetch }).ready(1200);
  const { d, w } = p;
  check(fetch.calls.coinbase === 1 && /\(Coinbase\)/.test(d.querySelector("#cNote").textContent), "falls back to Coinbase when CoinGecko fails");
  check(d.querySelectorAll("#cost a.oslink").length === 0 && d.querySelectorAll("#cost .crow").length > 0, "older snapshot without item IDs: prices show, no OpenSea links");
  const src = (dd = d) => dd.querySelector('[data-src][aria-pressed="true"]').dataset.src;
  check(src() === "digital", "Count starts on Digital");
  const missBase = ALL.filter(n => count(n, "base") === 0), missFoil = ALL.filter(n => count(n, "foil") === 0);
  const nb = missBase[0], nf = missFoil[0];
  d.querySelector("#ctab-cbinder").click(); d.querySelector('[data-ctrack="base"]').click();
  d.querySelector("#physEdit").click();
  const step = sel => { const b = d.querySelector(`button[data-pstep="${sel}"]`); if (!b) throw new Error("no stepper " + sel); b.click(); };
  check(d.querySelectorAll("#cbinder .tile:not(.promo) .pstep").length === 2 * d.querySelectorAll("#cbinder .tile:not(.promo)").length, "marking: a Base and a Foil counter on every tile");
  check(d.querySelector(`button[data-pstep="${nb}|b|-1"]`).disabled, "− is off at 0");
  step(nb + "|b|1"); step(nb + "|b|1"); step(nb + "|b|1"); step(nb + "|b|-1"); step(nf + "|f|1");
  const phys = { [nb]: { b: 2 } }; phys[nf] = Object.assign(phys[nf] || {}, { f: 1 });
  check(src() === "both", "marking a physical card switches Count to Digital + physical");
  check(d.querySelector(`[data-pstep="${nb}|b|1"]`).parentNode.querySelector("b").textContent === "2", "counter shows 2 after + + + −");
  check(d.activeElement && d.activeElement.dataset.pstep === `${nf}|f|1`, "focus stays on the button you pressed");
  const saved = JSON.parse(w.localStorage.getItem("swampswap.physical") || "{}")[A] || {};
  check(JSON.stringify(saved) === JSON.stringify(phys), "physical counts saved in this browser, per wallet (no online save in this test)", saved);
  check(/saved in this browser/.test(d.querySelector("#physCount").textContent) && /saved in this browser only/.test(d.querySelector("#cbinder").textContent), "says they're kept in this browser only", d.querySelector("#physCount").textContent);
  const gb = d.querySelector('[data-goal="base"] .gmeta').textContent, eb = expect("base", 1, phys);
  check(gb.startsWith(`${eb.n} card`), `Base goal counts the physical card (${eb.n} to buy)`, gb);
  const tileOf = n => [...d.querySelectorAll("#cbinder .tile:not(.promo)")].find(t => t.querySelector(".no").textContent === "#" + n);
  check(tileOf(nb).querySelector(".cnt.phys").textContent === "PB×2", "physical Base badge on the tile shows the count (PB×2)");
  d.querySelector('[data-ctrack="any"]').click();
  const tf = tileOf(nf), pf = tf.querySelector(".cnt.phys.pfoil");
  check(pf && /^PF/.test(pf.textContent) && tf.classList.contains("hasfoil") && tileOf(nb).querySelector(".cnt.phys").textContent === "PB×2", "Any finish: a physical foil gets the foil-look PF badge and the foil frame; Base stays PB", tf.innerHTML.slice(0, 300));
  const digFoilOnly = [...d.querySelectorAll("#cbinder .tile:not(.promo)")].find(t => t.querySelector(".cnt.foil") && !t.querySelector(".pfoil"));
  check(!digFoilOnly || !digFoilOnly.classList.contains("hasfoil"), "a digital foil alone gets no frame (physical foils only)");
  d.querySelector('[data-ctrack="base"]').click();
  check(!tileOf(nf).querySelector(".pfoil") && !tileOf(nf).classList.contains("hasfoil"), "Base track: foil badge and frame hidden");
  const eb2 = expect("base", 2, phys);
  d.querySelector("#ctab-runs").click();
  check(d.querySelector('[data-tier="base|2"]').textContent.includes(`${eb2.have}/120`), `2 physical copies count toward the Secondary collection too (${eb2.have}/120)`, d.querySelector('[data-tier="base|2"]').textContent);
  d.querySelector("#ctab-cbinder").click();
  // Physical only: just the marked cards count
  d.querySelector('[data-src="physical"]').click();
  const physOnly = { base: ALL.filter(n => phys[n] && phys[n].b).length, foil: ALL.filter(n => phys[n] && phys[n].f).length, any: Object.keys(phys).length };
  for (const t of ["any", "base", "foil"]) check(d.querySelector(`[data-goal="${t}"] .gprog .num`).textContent === `${physOnly[t]}/120`, `Physical only: ${t} ${physOnly[t]}/120`, d.querySelector(`[data-goal="${t}"] .gprog .num`).textContent);
  check(!/digital cards/.test(d.querySelector("#cSummary").textContent) && /Physical only: prices for physical cards are coming soon/.test(d.querySelector("#cNote").textContent), "Physical only summary and note");
  // Costs are greyed out as "Coming soon" (OpenSea floors are for digital cards)
  check(["any", "base", "foil"].every(t => { const g = d.querySelector(`[data-goal="${t}"]`); return g.classList.contains("soon") && g.querySelector(".gsol").textContent === "Coming soon" && /to collect$/.test(g.querySelector(".gmeta").textContent); }), "Physical only: cost cards show Coming soon");
  check(!d.querySelector("#cost a.oslink"), "Physical only: no OpenSea links (those listings are digital)");
  check(!/SOL|\$/.test(d.querySelector("#cost").textContent) && /coming soon/.test(d.querySelector("#cost .clist").textContent), "Physical only: no SOL or $ on the Cost tab, coming-soon note shown");
  check(d.querySelectorAll("#cost [data-csort]").length === 2 && !d.querySelector('#cost [data-csort="asc"]') && d.querySelector('#cost [data-csort="num"]').getAttribute("aria-pressed") === "true", "Physical only: list sorted by card #, no price sorts (Card # and Rarity only)");
  check(!/SOL|\$/.test(d.querySelector("#runs").textContent) && /prices coming soon/.test(d.querySelector("#runs").textContent), "Physical only: Collections show prices coming soon");
  check(!d.querySelector("#cbinder .tcp"), "Physical only: no prices on binder tiles");
  d.querySelector('[data-goal="base"]').click(); d.querySelector("#copyList").click(); await sleep(50);
  check(!/SOL|Total at floor/.test(p.clip()) && /physical\)/.test(p.clip()), "Physical only: copied list has cards, no prices", p.clip().slice(0, 120));
  check([...d.querySelectorAll("#cbinder .tile:not(.promo)")].every(t => !t.querySelector(".cnt:not(.phys)")), "Physical only binder shows no digital chips");
  d.querySelector('[data-src="digital"]').click();
  check(d.querySelector('[data-goal="base"] .gmeta').textContent.startsWith(`${expect("base").n} card`), "Digital leaves physical cards out");
  check(d.querySelector('#cost [data-csort="asc"]').getAttribute("aria-pressed") === "true" && /SOL/.test(d.querySelector('[data-goal="base"] .gsol').textContent), "back on Digital: prices and price sort return");
  // Reopen: still marked, Count back to Digital
  const q = await open(`https://x.test/swap/?c=${A}`, { fetch, storage: p.storage() }).ready(1200);
  check(src(q.d) === "digital" && /3 physical cards marked/.test(q.d.querySelector("#physCount").textContent), "after reopening: 3 copies marked, Count starts on Digital", q.d.querySelector("#physCount").textContent);
  // Saves from before counts ("b" | "f" | "bf") still read correctly
  const old = await open(`https://x.test/swap/?c=${A}`, { fetch, storage: { "swampswap.physical": JSON.stringify({ [A]: { [nb]: "bf", [nf]: "f" } }) } }).ready(1200);
  check(/3 physical cards marked/.test(old.d.querySelector("#physCount").textContent), "old-style browser saves are read as counts", old.d.querySelector("#physCount").textContent);
  check(!old.errs.length, "no script errors (old saves)", old.errs);
  check(!p.errs.length && !q.errs.length, "no script errors", p.errs.concat(q.errs));
}

async function modesAndWallets() {
  const fetch = withUsd(fakeFetch({ wallets: { [A]: wa, [B]: wa.slice(0, 50) }, prices }));
  // Typed in: becomes "me"; switching modes keeps the wallet and URL tidy
  const p = await open("https://x.test/swap/", { fetch }).ready();
  const { d, w } = p;
  d.querySelector('[data-mode="c"]').click();
  check(d.body.classList.contains("mode-c") && /Enter your wallet/.test(d.querySelector("#status").textContent), "switching to My Collection asks for a wallet");
  d.querySelector("#addrA").value = A; d.querySelector("#nameA").value = "Stitches";
  d.querySelector("#go").click(); await sleep(900);
  check(JSON.parse(w.localStorage.getItem("swampswap.me")).addr === A && w.location.search === `?c=${A}&cn=Stitches`, "typed wallet is remembered, link updates", w.location.search);
  d.querySelector('[data-mode="t"]').click();
  check(!d.body.classList.contains("mode-c") && d.querySelector("#go").textContent === "Compare" && w.location.search === "", "back to Compare");
  d.querySelector("#addrB").value = B; d.querySelector("#go").click(); await sleep(900);
  check(!d.querySelector("#tabs").hidden && /&b=/.test(w.location.search), "Compare still works after visiting My Collection");
  d.querySelector('[data-mode="c"]').click();
  check(!d.querySelector("#collection").hidden && w.location.search.startsWith("?c="), "My Collection keeps its loaded wallet");
  // Someone else's collection link doesn't replace "me"
  const q = await open(`https://x.test/swap/?c=${B}`, { fetch, storage: { "swampswap.me": JSON.stringify({ name: "Stitches", addr: A }) } }).ready(1200);
  check(JSON.parse(q.w.localStorage.getItem("swampswap.me")).addr === A, "someone else's ?c= link doesn't replace your saved wallet");
  check(!p.errs.length && !q.errs.length, "no script errors", p.errs.concat(q.errs));
}

async function duplicates() {
  // Independent expectations: per track, copies beyond 1; the rarest finish is kept; extras valued at their finish floor.
  const RANK = { Base: 0, Foil: 1, Serialized: 2 };
  const expectD = (track, phys = {}, src = "digital") => {
    const out = [];
    for (const n of ALL) {
      const fins = {}, d = src === "physical" ? {} : inv.get(n) || {}, p = src === "digital" ? {} : phys[n] || {};
      for (const [f, k] of Object.entries(d)) if (track === "any" || (track === "base") === (f === "Base")) fins[f] = (fins[f] || 0) + k;
      if (p.b && track !== "foil") fins.Base = (fins.Base || 0) + p.b;
      if (p.f && track !== "base") fins.Foil = (fins.Foil || 0) + p.f;
      const tot = Object.values(fins).reduce((a, b) => a + b, 0); if (tot < 2) continue;
      const keep = Object.keys(fins).sort((a, b) => RANK[b] - RANK[a])[0]; fins[keep]--;
      let v = 0, unl = 0; for (const [f, k] of Object.entries(fins)) { const pr = prices[n + "|" + f]; if (pr == null) unl += k; else v += pr * k; }
      out.push({ n, extra: tot - 1, v, unl });
    }
    return out;
  };
  const fetch = withUsd(fakeFetch({ wallets: { [A]: wa }, prices, items }));
  const p = await open(`https://x.test/swap/?c=${A}`, { fetch }).ready(1200);
  const { d, w } = p;
  d.querySelector("#ctab-dupes").click();
  check(!d.querySelector("#dupes").hidden && d.querySelector("#cost").hidden, "Duplicates tab opens");
  const head = () => d.querySelector("#dupes .set-head h4").textContent;
  const rows = () => [...d.querySelectorAll("#dupes .crow")];
  const nums = () => rows().map(r => +r.querySelector(".nm").textContent.match(/#(\d+)/)[1]);
  for (const t of ["any", "base", "foil"]) {
    d.querySelector(`[data-dtrack="${t}"]`).click();
    const e = expectD(t), copies = e.reduce((a, x) => a + x.extra, 0), sum = e.reduce((a, x) => a + x.v, 0);
    check(head().startsWith(`${copies} duplicate${copies === 1 ? "" : "s"} of ${e.length} card`), `${t}: ${copies} duplicates of ${e.length} cards`, head());
    check(JSON.stringify(nums()) === JSON.stringify(e.map(x => x.n)), `${t}: same cards, by card #`);
    check(d.querySelector("#dupes .ctotal").textContent.includes(solStr(sum)), `${t}: total at floor ${solStr(sum)}`, d.querySelector("#dupes .ctotal") && d.querySelector("#dupes .ctotal").textContent);
  }
  // Sorts
  d.querySelector('[data-dtrack="base"]').click();
  const eb = expectD("base");
  d.querySelector('[data-dsort="desc"]').click();
  const desc = eb.filter(x => x.v).sort((a, b) => b.v - a.v || a.n - b.n).map(x => x.n);
  check(JSON.stringify(nums().slice(0, desc.length)) === JSON.stringify(desc), "Price ↓: most valuable duplicates first");
  d.querySelector('[data-dsort="asc"]').click();
  const asc = eb.filter(x => x.v).sort((a, b) => a.v - b.v || a.n - b.n).map(x => x.n);
  check(JSON.stringify(nums().slice(0, asc.length)) === JSON.stringify(asc), "Price ↑: cheapest first");
  const top = eb.find(x => x.n === nums()[0]), r0 = rows()[0];
  check(r0.querySelector(".cprice").textContent.includes(solStr(top.v)) && /≈ \$/.test(r0.querySelector(".cprice").textContent) && r0.querySelector(".dcount").textContent === "+" + top.extra, "row: +N badge, SOL and ≈ $ value");
  d.querySelector('[data-dsort="num"]').click();
  check(JSON.stringify(nums()) === JSON.stringify(eb.map(x => x.n)), "Card #: back to card order");
  const RR = { Legendary: 0, Prestige: 1, Rare: 2, Uncommon: 3, Common: 4 };
  const rarOf = () => Object.fromEntries(rows().map(r => [+r.querySelector(".nm").textContent.match(/#(\d+)/)[1], RR[r.querySelector(".rar").textContent]]));
  d.querySelector('[data-dsort="rarity"]').click();
  const rm = rarOf(), byR = eb.map(x => x.n).sort((a, b) => rm[a] - rm[b] || a - b);
  check(JSON.stringify(nums()) === JSON.stringify(byR) && new Set(Object.values(rm)).size > 1, "Duplicates: Rarity sort, rarest first then card #");
  // Tribe and Rarity filters (their own, not the Binder's)
  d.querySelector('[data-dsort="num"]').click();
  const tribeOf = n => w.eval(`CARD[${n}].tribe`), rarityOf = n => w.eval(`CARD[${n}].rarity`);
  d.querySelector('#dupes [data-dtribe="Club"]').click();
  const ec = eb.filter(x => tribeOf(x.n) === "Club"), cc = ec.reduce((a, x) => a + x.extra, 0);
  check(JSON.stringify(nums()) === JSON.stringify(ec.map(x => x.n)) && head().startsWith(`${cc} duplicate`) && /· Club/.test(head()), `Tribe Club: only Club duplicates (${ec.length} cards, ${cc} copies)`, head());
  d.querySelector('#dupes [data-drar="Common"]').click();
  const ecr = ec.filter(x => rarityOf(x.n) === "Common");
  check(JSON.stringify(nums()) === JSON.stringify(ecr.map(x => x.n)) && /Club, Common/.test(head()), `+ Rarity Common: ${ecr.length} cards`, head());
  check(d.querySelector("#dupes .ctotal").textContent.includes(solStr(ecr.reduce((a, x) => a + x.v, 0))), "total follows the filters");
  d.querySelector('#dupes [data-dtribe="all"]').click(); d.querySelector('#dupes [data-drar="all"]').click();
  check(JSON.stringify(nums()) === JSON.stringify(eb.map(x => x.n)) && w.eval("state.ctribe") === "all", "All / All: back to every duplicate; the Binder's filters untouched");
  // Count: Both / Physical only follow the same rules
  const pick = ALL.find(n => !(inv.get(n) || {}).Base) || 120;   // a card with no digital Base
  const phys = { [pick]: { b: 2 } };
  w.localStorage.setItem("swampswap.physical", JSON.stringify({ [A]: phys }));
  const q = await open(`https://x.test/swap/?c=${A}`, { fetch, storage: { "swampswap.physical": JSON.stringify({ [A]: { [pick]: { b: 2 } } }) } }).ready(1200);
  q.d.querySelector("#ctab-dupes").click(); q.d.querySelector('[data-dtrack="base"]').click();
  const numsQ = () => [...q.d.querySelectorAll("#dupes .crow")].map(r => +r.querySelector(".nm").textContent.match(/#(\d+)/)[1]);
  check(!numsQ().includes(pick), "Count Digital: physical copies not counted");
  q.d.querySelector('[data-src="both"]').click();
  check(JSON.stringify(numsQ()) === JSON.stringify(expectD("base", phys, "both").map(x => x.n)) && numsQ().includes(pick), `Count Both: #${pick} (2 physical Base) is a duplicate`);
  const rp = [...q.d.querySelectorAll("#dupes .crow")].find(r => r.textContent.includes("#" + pick + " "));
  check(/incl\. 2 physical/.test(rp.textContent) && /digital floor \(est\.\)/.test(q.d.querySelector("#dupes .pnote").textContent), "…shows incl. 2 physical; note says physical copies use the digital floor (est.)");
  q.d.querySelector('[data-src="physical"]').click();
  check(JSON.stringify(numsQ()) === JSON.stringify(expectD("base", phys, "physical").map(x => x.n)) && !q.d.querySelector("#dupes .ctotal") && !q.d.querySelector('[data-dsort="asc"]') && /coming soon/.test(q.d.querySelector("#dupes").textContent), "Physical only: physical duplicates, no prices or price sorts");
  // Copy list
  q.d.querySelector('[data-src="digital"]').click();
  q.d.querySelector("#copyDupes").click(); await sleep(50);
  check(/^Mudwater duplicates \(Base\): \d+ copies of \d+ cards/.test(q.clip()) && /Total at floor: /.test(q.clip()), "Copy list", q.clip().slice(0, 80));
  check(!p.errs.length && !q.errs.length, "no script errors", p.errs.concat(q.errs));
}

async function picks() {
  const fetch = withUsd(fakeFetch({ wallets: { [A]: wa }, prices, items }));
  const p = await open(`https://x.test/swap/?c=${A}`, { fetch }).ready(1200);
  const { d } = p;
  d.querySelector('[data-goal="base"]').click();
  const boxes = () => [...d.querySelectorAll("#cost input[data-cpick]")];
  const bar = () => d.querySelector("#cpickBar");
  const eb = { need: ALL.filter(n => count(n, "base") < 1) };   // independent: cards missing for Primary Base
  check(boxes().length === eb.need.length, "a checkbox on every card in the list", boxes().length);
  check(bar().hidden, "no selection bar until something is ticked");
  const unl = boxes().filter(b => b.disabled).map(b => +b.dataset.cpick);
  check(JSON.stringify(unl) === JSON.stringify(eb.need.filter(n => prices[n + "|Base"] == null).sort((a, b) => a - b)) , "cards with no listing can't be ticked", unl);
  const pick = boxes().filter(b => !b.disabled).slice(0, 3);
  pick.forEach(b => { b.checked = true; b.dispatchEvent(new p.w.Event("change", { bubbles: true })); });
  const sum = pick.reduce((t, b) => t + prices[b.dataset.cpick + "|Base"], 0);
  check(!bar().hidden && /3 cards selected/.test(bar().textContent) && bar().textContent.includes(solStr(sum)), `3 ticked: total ${solStr(sum)}`, bar().textContent);
  check(bar().textContent.includes("≈ " + usdStr(sum * 50)), "…and in dollars", bar().textContent);
  check(d.querySelector("#copyList").textContent === "Copy selected", "Copy list becomes Copy selected");
  d.querySelector("#copyList").click(); await sleep(50);
  check(/3 cards I'm buying/.test(p.clip()) && p.clip().includes("Total at floor: " + solStr(sum)) && pick.every(b => p.clip().includes("#" + b.dataset.cpick + " ")), "copied text has just the selected cards and their total", p.clip().slice(0, 120));
  d.querySelector('[data-csort="desc"]').click();
  check(boxes().filter(b => b.checked).length === 3 && bar().textContent.includes(solStr(sum)), "re-sorting keeps the ticks");
  d.querySelector('[data-csort="rarity"]').click();
  const RR = { Legendary: 0, Prestige: 1, Rare: 2, Uncommon: 3, Common: 4 };
  const rm = Object.fromEntries([...d.querySelectorAll("#cost .crow")].map(r => [+r.querySelector("input[data-cpick]").dataset.cpick, RR[r.querySelector(".rar").textContent]]));
  const order = boxes().map(b => +b.dataset.cpick);
  check(new Set(Object.values(rm)).size > 1 && JSON.stringify(order) === JSON.stringify(eb.need.slice().sort((a, b) => rm[a] - rm[b] || a - b)) && boxes().filter(b => b.checked).length === 3, "Cost to complete: Rarity sort, rarest first then card #; ticks kept");
  d.querySelector('[data-goal="foil"]').click();
  check(boxes().every(b => !b.checked) && bar().hidden, "another track has its own selection");
  d.querySelector('[data-goal="base"]').click();
  check(boxes().filter(b => b.checked).length === 3, "back on Base: the 3 ticks are still there");
  d.querySelector("#cpickAll").click();
  const all = eb.need.filter(n => prices[n + "|Base"] != null), sumAll = all.reduce((t, n) => t + prices[n + "|Base"], 0);
  check(new RegExp(`${all.length} cards selected`).test(bar().textContent) && bar().textContent.includes(solStr(sumAll)) && d.querySelector("#cpickAll").textContent === "Select none", "Select all: every listed card, same as the full total", bar().textContent);
  d.querySelector("#cpickClear").click();
  check(bar().hidden && boxes().every(b => !b.checked) && d.querySelector("#copyList").textContent === "Copy list", "Clear unticks everything");
  d.querySelector('[data-src="physical"]').click();
  check(!boxes().length && !d.querySelector("#cpickBar"), "Physical only: no checkboxes (no prices yet)");
  check(!!d.querySelector('#cost [data-csort="rarity"]') && !d.querySelector('#cost [data-csort="asc"]'), "Physical only: Card # and Rarity sorts are still offered");
  check(!p.errs.length, "no script errors", p.errs);
}

async function binderFilters() {
  const fetch = withUsd(fakeFetch({ wallets: { [A]: wa }, prices, items }));
  const p = await open(`https://x.test/swap/?c=${A}`, { fetch }).ready(1200);
  const { d } = p;
  d.querySelector("#ctab-cbinder").click(); d.querySelector('[data-cfilter="all"]').click();
  const tiles = () => [...d.querySelectorAll("#cbinder .tile:not(.promo)")].map(t => +t.querySelector(".no").textContent.slice(1));
  const tribes = () => [...d.querySelectorAll("#cbinder .tribe:not(.promos) h3")].map(h => h.firstChild.textContent.trim());
  check(tiles().length === 120 && tribes().length === 4, "starts with all 120 cards, 4 tribes");
  const RANGE = { Club: [1, 62], Mutant: [63, 84], Cosmic: [85, 100], Arcana: [101, 120] };   // from the official set list
  for (const [tr, [a, b]] of Object.entries(RANGE)) {
    d.querySelector(`[data-ctribe="${tr}"]`).click();
    check(JSON.stringify(tribes()) === JSON.stringify([tr]) && tiles().length === b - a + 1 && tiles().every(n => n >= a && n <= b), `Tribe ${tr}: only its ${b - a + 1} cards`);
  }
  d.querySelector('[data-ctribe="all"]').click();
  const RAR = { Common: 55, Uncommon: 30, Rare: 13, Prestige: 14, Legendary: 8 };   // official counts
  for (const [r, n] of Object.entries(RAR)) {
    d.querySelector(`[data-crar="${r}"]`).click();
    check(tiles().length === n, `Rarity ${r}: ${n} cards`, tiles().length);
  }
  d.querySelector('[data-ctribe="Cosmic"]').click();   // Legendary + Cosmic
  check(tiles().length >= 1 && tiles().every(n => n >= 85 && n <= 100) && tiles().length < 8, "Tribe and Rarity combine (Cosmic Legendaries)", tiles());
  d.querySelector('[data-cfilter="have"]').click(); d.querySelector('[data-crar="Common"]').click(); d.querySelector('[data-ctribe="Club"]').click();
  const commonsHave = tiles();
  check(commonsHave.every(n => n <= 62) && commonsHave.every(n => count(n, "any") >= 1), "…and with Show: Collected Club Commons");
  d.querySelector('[data-ctrack="foil"]').click(); d.querySelector('[data-crar="Legendary"]').click(); d.querySelector('[data-cfilter="have"]').click();
  const none = tiles().length === 0;
  check(!none || /No cards match/.test(d.querySelector("#cbinder").textContent), "an empty filter says No cards match");
  check(d.querySelector('[data-ctribe="Club"]').getAttribute("aria-pressed") === "true" && d.querySelector('[data-crar="Legendary"]').getAttribute("aria-pressed") === "true", "chosen filters stay highlighted");
  check(!p.errs.length, "no script errors", p.errs);
}

(async () => {
  console.log("binder filters"); await binderFilters();
  console.log("picks"); await picks();
  console.log("duplicates"); await duplicates();
  console.log("cost and collections"); await costAndCollections();
  console.log("physical cards"); await physical();
  console.log("modes and wallets"); await modesAndWallets();
  done("my-collection");
})();
