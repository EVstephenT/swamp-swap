// Bad Friends (Dec 29, 2026): its own set in My Collection, never mixed with Swamp Origins #1 to #18. OpenSea faked.
const { nftsFrom, loadFixture, fakeFetch, open, sleep, check, done } = require("./lib");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY";
const [inv] = loadFixture(), wa = nftsFrom(inv);
const idx = { "Base": 0, "Foil": 18, "Special Foil": 36 };
const bf = (n, fin, no) => ({ identifier: `b${n}${fin}${no}`, collection: "bad-friends-cards", name: "x", metadata_url: `https://assets.mudwater.bayc.com/bf/m/c/${idx[fin] + n - 1}-${no}`,
  traits: [["Set", "Bad Friends"], ["Card Number", n], ["Finish", fin]].map(([trait_type, value]) => ({ trait_type, value })) });
const mine = [...Array(17)].map((_, i) => bf(i + 1, "Base", 5)).concat([bf(5, "Base", 1056), bf(5, "Base", 578), bf(7, "Foil", 0), bf(4, "Special Foil", 3)]);
const prices = {}; for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = n / 1000; prices[n + "|Foil"] = n / 100; }

(async () => {
  let down = false; const asked = [];
  const base = fakeFetch({ wallets: { [ME]: wa }, prices });
  const fetch = async (u, o) => { const m = String(u).match(/collection=(bad-friends-\w+)/); if (!m) return base(u, o); asked.push(m[1]); if (down) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ nfts: m[1] === "bad-friends-cards" ? mine : [{ identifier: "p", collection: "bad-friends-packs" }], next: null }) }; };
  const p = await open(`https://x.test/swap/?c=${ME}`, { fetch }).ready(1300), $ = s => p.d.querySelector(s), $$ = s => [...p.d.querySelectorAll(s)], click = s => { const e = $(s); if (!e) throw new Error("missing " + s); e.click(); };
  const T = s => $(s).textContent.replace(/\s+/g, " ");

  console.log("two sets, kept apart");
  const soSummary = T("#cSummary"), total = p.w.eval("state.C.total");
  check($('[data-cset="so"]').getAttribute("aria-pressed") === "true" && /Bad Friends 17\/18/.test(T(".csets")), "opens on Swamp Origins, with Bad Friends' progress on the switch", T(".csets"));
  check(total === wa.length && p.w.eval("[...state.C.cards.values()].every(o => !o['Special Foil'])"), "Bad Friends cards aren't counted as Swamp Origins cards");
  check(p.w.eval("BF.reduce((t, c) => t + c.run.Base + c.run.Foil + c.run['Special Foil'], 0)") === 33333, "print runs add up to BAYC's 33,333 packs");
  check(!p.w.eval("BF.some(c => DATA.cards.some(x => askKey(x.name) === askKey(c.name)))"), "no name is in both sets");

  console.log("the Bad Friends view");
  click('[data-cset="bf"]');
  check($("#collection").classList.contains("set-bf") && /17\/18 ?designs/.test(T("#cSummary")) && /1\/18 ?in Foil/.test(T("#cSummary")) && /1\/18 ?in Special Foil/.test(T("#cSummary")) && /21 ?cards/.test(T("#cSummary")) && /1 ?sealed packs/.test(T("#cSummary")), "summary counts designs, finishes, cards and packs", T("#cSummary"));
  const tile = n => $$("#bfview .tile").find(t => t.querySelector(".no").textContent === "#" + n);
  check($$("#bfview .tile").length === 18 && $$("#bfview .tile img").every(i => /mudwater\.bayc\.com\/art\/badfriends\/\d\d-base-thumb\.webp$/.test(i.src)), "18 tiles with card art");
  check(/B×3/.test(tile(5).textContent) && /No\. 5, 578, 1056/.test(tile(5).textContent), "copies and their numbers, in order", tile(5).textContent);
  check(/F No\. 0/.test(tile(7).textContent.replace(/\s+/g, " ")), "copy number 0 shows (BAYC counts from 0)", tile(7).textContent);
  check(tile(18).classList.contains("unowned") && /not collected/.test(tile(18).textContent), "the missing one is greyed out");
  check(/[?&]set=bf/.test(p.w.location.search), "the address remembers the set", p.w.location.search);
  check(!/SOL|\$/.test(T("#bfview")) && /not on OpenSea/.test(T("#bfview")), "no prices, and it says where they trade");
  click('[data-bfv="show|missing"]'); check($$("#bfview .tile").length === 1 && tile(18), "Missing");
  click('[data-bfv="show|extra"]'); check($$("#bfview .tile").length === 1 && tile(5), "Duplicates: two or more of the same card and finish");
  click('[data-bfv="show|all"]'); click('[data-bfv="track|Special Foil"]');
  check($$("#bfview .tile:not(.unowned)").length === 1 && /04-special-foil-thumb/.test(tile(4).querySelector("img").src), "tracking one finish shows its art and what's owned");
  click('[data-bfv="track|any"]'); click('[data-bfv="tribe|Secret"]'); check($$("#bfview .tile").length === 5, "tribe filter");
  click('[data-bfv="rar|Prestige"]'); check($$("#bfview .tile").length === 3, "rarity filter"); click('[data-bfv="tribe|all"]'); click('[data-bfv="rar|all"]');
  const link = tile(4).querySelector(".cardname"); check(/card=bf-4/.test(link.href) && /f=base/.test(link.href) && link.target === "_blank", "a card opens its own page in a new tab", link.href);

  console.log("reading problems");
  down = true; click("#bfRefresh"); await sleep(200);
  check(/last reading/.test(T("#bfview")) && $$("#bfview .tile").length === 18, "a failed refresh keeps the last reading and says so"); down = false; click("#bfRefresh"); await sleep(200);
  check(!/Couldn't read/.test(T("#bfview")), "and recovers");
  click('[data-cset="so"]'); check(!$("#collection").classList.contains("set-bf") && T("#cSummary") === soSummary && !/set=bf/.test(p.w.location.search), "back to Swamp Origins, unchanged");
  check(!p.errs.length, "no page errors", p.errs);

  console.log("typed names");
  const N = t => p.w.eval(`trNum(${JSON.stringify(t)})`), B = t => p.w.eval(`(c => c && c.n)(bfNamed(${JSON.stringify(t)}))`), M = t => p.w.eval(`JSON.stringify(askMentions(${JSON.stringify(t)}))`);
  for (const [t, n] of [["bad friends #4", 4], ["Bad Friends 4", 4], ["bf 4", 4], ["Extra Dirty", 6], ["High Roller", 9], ["Swamp FM", 14], ["bait and switch", 11], ["The Gathering", 1], ["Bad Friends: House Rules", 2]])
    check(N(t) == null && B(t) === n, `"${t}" isn't matched to a Swamp Origins card`, [N(t), B(t)]);
  check(N("4") === 4 && N("#61") === 61 && N("The Boathouse") === 4 && N("boathouse") === 4 && B("4") == null && B("The Boathouse") == null, "Swamp Origins numbers and names still work");
  const m = JSON.parse(M("trade my bad friends #4 and swamp fm for #61?"));
  check(JSON.parse(M("bad friends #4, 7 for #61, 84?")).flatMap(x => x.ids).join() === "61,84", "a list of Bad Friends numbers isn't read as Swamp Origins cards", JSON.parse(M("bad friends #4, 7 for #61, 84?")));
  check(m.length === 3 && m.filter(x => !x.ids.length && /Bad Friends #(4|14)/.test(x.as[0])).length === 2 && m.some(x => x.ids[0] === 61), "Ask knows which are Bad Friends and which are Swamp Origins", m);
  check(p.w.eval('orFindHtml({ find: "extra dirty", cards: [] })').includes("different set") && !p.w.eval('orFindHtml({ find: "boathouse", cards: [] })').includes("different set"), "the order form says so too");

  console.log("card page and links");
  const c = await open(`https://x.test/swap/?card=bf-5&f=foil&c=${ME}`, { fetch }).ready(700), CT = c.d.querySelector("#cardpage").textContent.replace(/\s+/g, " ");
  check(/Bad Friends #5/.test(CT) && /Sound Check/.test(CT) && /3,335 made/.test(CT) && /353 made/.test(CT) && /3, 2, 3, 2/.test(CT) && /Chomps/.test(CT), "facts for the design", CT.slice(0, 500));
  check(/Base ?3 ?No\. 5, 578, 1056/.test(CT) && /05-foil\.webp$/.test(c.d.querySelector(".cpart img").src), "what the wallet holds, and the chosen finish's art", CT.slice(0, 500));
  check(!/\$|SOL|OpenSea ↗/.test(CT) && !/custom set/i.test(CT) && !c.errs.length, "no prices, nothing private", c.errs);
  const bad = await open("https://x.test/swap/?card=bf-19", { fetch }).ready(300); check(/No such card/.test(bad.d.querySelector("#cardpage").textContent), "no card #19");
  const so = await open("https://x.test/swap/?card=4&f=base", { fetch }).ready(400); check(/The Boathouse/.test(so.d.querySelector("#cardpage").textContent), "?card=4 is still The Boathouse");
  const direct = await open(`https://x.test/swap/?c=${ME}&set=bf`, { fetch }).ready(1300); check(direct.d.querySelector("#collection").classList.contains("set-bf") && direct.d.querySelectorAll("#bfview .tile").length === 18, "a link can open straight on Bad Friends");
  [p, c, bad, so, direct].forEach(x => x.w.close()); done("bad friends");
})();
