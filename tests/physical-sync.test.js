// Physical cards saved online: moving old browser marks online, the edit code, other browsers (read-only until the code
// is entered), wrong codes, and an unreachable store. Uses the real store code (store/src/index.js) in memory.
const { A, sleep, nftsFrom, loadFixture, fakeFetch, fakeStore, open, check, done } = require("./lib");

const [inv] = loadFixture();
const wa = nftsFrom(inv);
const prices = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = n / 1000; prices[n + "|Foil"] = n / 100; }
const usd = base => async (u, o) => u.includes("coingecko") ? { ok: true, status: 200, json: async () => ({ solana: { usd: 50 } }) } : base(u, o);
const SAVE_WAIT = 1300;   // the page waits 0.8 s after the last change before saving

(async () => {
  const st = await fakeStore("https://store.test");
  const fetch = st.wrap(usd(fakeFetch({ wallets: { [A]: wa }, prices })));
  const page = (storage, url = `https://x.test/swap/?c=${A}`) => open(url, { fetch, storage, store: st.url, qr: true }).ready(1300);
  const pc = p => p.d.querySelector("#physCount").textContent;

  console.log("first browser: old marks move online");
  const p = await page({ "swampswap.physical": JSON.stringify({ [A]: { "82": "b", "90": "bf" } }) });
  check(JSON.stringify(st.marks(A)) === JSON.stringify({ "82": { b: 1 }, "90": { b: 1, f: 1 } }), "marks saved only in this browser are moved online on first visit", st.marks(A));
  const code = JSON.parse(p.w.localStorage.getItem("swampswap.physcodes") || "{}")[A];
  check(/^[2-9A-HJ-NP-Z]{4}(-[2-9A-HJ-NP-Z]{4}){2}$/.test(code || ""), "this browser keeps the wallet's new edit code", code);
  const box = p.d.querySelector("#physSync .codebox");
  check(box && /saved online/.test(box.textContent) && /nothing to save or remember/.test(box.textContent) && !box.querySelector(".code") && !/can't be recovered/.test(box.textContent), "first save: a calm 'saved online' note, no code to copy", box && box.textContent);
  box.querySelector("#openShare").click();
  const sh = p.d.querySelector("#physSync .phonecard");
  check(sh && /Open on your phone/.test(sh.textContent) && sh.querySelector(".code").textContent === code, "Open on your phone: QR card opens at the top, with the code as a fallback");
  const svg = sh.querySelector(".qr svg"), vb = svg && svg.getAttribute("viewBox").split(" ").map(Number);
  check(svg && (vb[2] - 8 - 21) % 4 === 0 && vb[2] > 29 && svg.querySelector("path").getAttribute("d").length > 500, "…with a QR code (valid QR size, dark squares on white)", vb);
  // Decode the drawn QR code like a phone would: read the squares from the SVG, scale up, run a QR reader
  const size = vb[2], px = 8, grid = new Uint8Array(size * size);
  for (const [, x, y] of svg.querySelector("path").getAttribute("d").matchAll(/M(\d+) (\d+)h1v1h-1z/g)) grid[+y * size + +x] = 1;
  const W = size * px, img = new Uint8ClampedArray(W * W * 4);
  for (let i = 0; i < W * W; i++) { const v = grid[Math.floor(i / W / px) * size + Math.floor((i % W) / px)] ? 0 : 255; img.set([v, v, v, 255], i * 4); }
  const decoded = require("jsqr")(img, W, W);
  check(decoded && decoded.data === `https://x.test/swap/?c=${A}&k=${code}`, "the QR code scans to the edit link", decoded && decoded.data);
  sh.querySelector("#copyEditLink").click(); await sleep(50);
  const link = p.clip();
  check(link === `https://x.test/swap/?c=${A}&k=${code}`, "Copy link copies the edit link", link);
  check(/Keep it private: anyone with this code or link can change your physical cards/.test(sh.textContent), "warns to keep the link private");
  sh.querySelector("#shareDone").click();
  check(!p.d.querySelector("#physSync .phonecard"), "Hide closes it");
  check(!/k=/.test(p.w.location.href) && !/k=/.test(p.d.querySelector("#cShare") ? p.d.querySelector("#cShare").href || "" : ""), "the page's own address never has the code in it");
  check(/3 physical cards marked · saved online/.test(pc(p)), "count line says saved online", pc(p));

  console.log("changing counts saves online");
  p.d.querySelector("#ctab-cbinder").click(); p.d.querySelector("#physEdit").click();
  check(!!p.d.querySelector("#cbinder .pstep"), "this browser can mark cards straight away (it has the code)");
  const ins = p.d.querySelector("#cbinder .pinstr");
  check(ins && /^Use \+ and − to set how many physical copies/.test(ins.textContent) && ins.nextElementSibling.classList.contains("pnote") && /Changes save online on their own/.test(ins.nextElementSibling.textContent), "marking: the + / − instruction stands out (own line), notes just below");
  check(!p.d.querySelector("#cbinder .phonecard"), "no QR card while marking");
  p.d.querySelector('[data-pstep="82|b|1"]').click(); p.d.querySelector('[data-pstep="82|b|1"]').click(); p.d.querySelector('[data-pstep="100|f|1"]').click();
  check(/saving…/.test(pc(p)), "shows saving… while waiting", pc(p));
  const puts = () => st.calls.filter(c => c.method === "PUT").length, before = puts();
  await sleep(SAVE_WAIT);
  check(puts() === before + 1, "three quick clicks make one save", puts() - before);
  check(JSON.stringify(st.marks(A)) === JSON.stringify({ "82": { b: 3 }, "90": { b: 1, f: 1 }, "100": { f: 1 } }), "online save has the new counts", st.marks(A));
  check(st.calls.filter(c => c.method === "PUT").pop().code === code, "saves send the edit code");
  check(/6 physical cards marked · saved online/.test(pc(p)), "count line updated", pc(p));
  p.d.querySelector("#physEdit").click();   // Done marking
  const card = p.d.querySelector("#cbinder .phonecard");
  check(card && card.querySelector(".qr svg") && /Scan this with your phone's camera/.test(card.textContent) && !p.d.querySelector("#cbinder .pstep"), "Done marking: counters close and the phone QR card appears beside its note");
  check(!p.d.querySelectorAll("#qrBox")[1], "only one QR card on the page");
  card.querySelector("#shareDone").click();
  check(!p.d.querySelector("#cbinder .phonecard"), "Hide removes it");
  p.d.querySelector("#physEdit").click(); p.d.querySelector("#physEdit").click();
  check(!!p.d.querySelector("#cbinder .phonecard"), "it comes back after the next Done marking");

  console.log("edit link on another device");
  const L = await page({}, link);
  check(!/k=/.test(L.w.location.href) && L.w.location.search === `?c=${A}`, "the code is taken out of the address bar right away", L.w.location.href);
  check(JSON.parse(L.w.localStorage.getItem("swampswap.physcodes") || "{}")[A] === code, "that browser now has the code");
  check(/can now change this wallet's physical cards/.test(L.d.querySelector("#physSync").textContent), "and says so", L.d.querySelector("#physSync").textContent);
  L.d.querySelector("#ctab-cbinder").click(); L.d.querySelector("#physEdit").click();
  check(!!L.d.querySelector("#cbinder .pstep"), "Mark physical cards opens the counters there, no typing");
  // On a phone: no QR code (laptops can't scan a phone); Share link opens the share sheet with the edit link
  L.d.querySelector("#physEdit").click();   // Done marking
  const pcd = L.d.querySelector("#cbinder .phonecard");
  check(pcd && !!pcd.querySelector(".qr svg") && /Open on your phone/.test(pcd.textContent) && !pcd.querySelector("#shareEditLink"), "computer: QR card ('Open on your phone'), no Share button");
  const T = await open(`https://x.test/swap/?c=${A}&k=${code}`, { fetch, store: st.url, qr: true, touch: true }).ready(1300);
  T.d.querySelector("#ctab-cbinder").click(); T.d.querySelector("#physEdit").click(); T.d.querySelector("#physEdit").click();
  const tc = T.d.querySelector("#cbinder .phonecard");
  check(tc && /Open on another device/.test(tc.textContent) && /AirDrop, Messages or email/.test(tc.textContent) && !tc.querySelector(".qr, svg"), "phone: 'Open on another device', send-yourself wording, no QR code");
  tc.querySelector("#shareEditLink").click(); await sleep(50);
  check(T.w.__shared.length === 1 && T.w.__shared[0].url === `https://x.test/swap/?c=${A}&k=${code}`, "phone: Share link opens the share sheet with the edit link", T.w.__shared);
  check(!!tc.querySelector("#copyEditLink") && tc.querySelector(".code").textContent === code, "phone: Copy link and the code are there too");
  const bad = await page({}, `https://x.test/swap/?c=${A}&k=AAAA-BBBB-CCCC`);
  check(/doesn't work for this wallet/.test(bad.d.querySelector("#physSync").textContent) && !JSON.parse(bad.w.localStorage.getItem("swampswap.physcodes") || "{}")[A] && !/k=/.test(bad.w.location.href), "a wrong edit link: explains, gives no access, still removes it from the address bar");

  console.log("another browser (nothing saved in it)");
  const q = await page({});
  check(/6 physical cards marked · saved online/.test(pc(q)), "a new browser shows the same physical cards", pc(q));
  q.d.querySelector('[data-src="both"]').click();
  const tile82 = () => { q.d.querySelector("#ctab-cbinder").click(); q.d.querySelector('[data-ctrack="base"]').click(); return [...q.d.querySelectorAll("#cbinder .tile")].find(t => t.textContent.includes("#82")); };
  check(tile82().querySelector(".cnt.phys").textContent === "PB×3", "…and counts them (PB×3 on #82 Base)");
  q.d.querySelector("#physEdit").click();
  check(!q.d.querySelector("#cbinder .pstep") && !!q.d.querySelector("#physCodeIn"), "without the code it asks for it instead of opening the counters");
  q.d.querySelector("#physCodeIn").value = "AAAA-BBBB-CCCC"; q.d.querySelector("#physUnlockBtn").click(); await sleep(100);
  check(/doesn't match/.test(q.d.querySelector("#cbinder").textContent) && !q.d.querySelector("#cbinder .pstep"), "wrong code: says so, stays locked");
  q.d.querySelector("#physCodeIn").value = code.toLowerCase(); q.d.querySelector("#physUnlockBtn").click(); await sleep(100);
  check(!!q.d.querySelector("#cbinder .pstep") && JSON.parse(q.w.localStorage.getItem("swampswap.physcodes"))[A] === code, "right code (any letter case): counters open, browser remembers the code");
  q.d.querySelector('[data-pstep="82|b|-1"]').click(); await sleep(SAVE_WAIT);
  check(st.marks(A)["82"].b === 2, "the second browser's change is saved online");
  const r = await page({});
  check(/5 physical cards marked/.test(pc(r)), "a third browser sees that change", pc(r));

  console.log("problems");
  // Code no longer valid (e.g. the record was replaced): the save is refused, editing stops, the browser forgets the code
  const rec = JSON.parse(st.kv.get("p:" + A)); rec.hash = "0".repeat(64); st.kv.set("p:" + A, JSON.stringify(rec));
  q.d.querySelector('[data-pstep="82|b|1"]').click(); await sleep(SAVE_WAIT);
  check(/doesn't work for this wallet any more/.test(q.d.querySelector("#physSync").textContent) && !q.d.querySelector("#cbinder .pstep"), "refused save: explains, closes the counters");
  check(!JSON.parse(q.w.localStorage.getItem("swampswap.physcodes"))[A], "…and forgets the bad code");
  // Store unreachable: shows this browser's copy, can't change marks
  st.down = true;
  const o = await page({ "swampswap.physical": JSON.stringify({ [A]: { "5": { b: 1 } } }) });
  check(/1 physical card marked · showing this browser's copy/.test(pc(o)), "store unreachable: shows this browser's copy and says so", pc(o));
  o.d.querySelector("#ctab-cbinder").click(); o.d.querySelector("#physEdit").click();
  check(!o.d.querySelector("#cbinder .pstep") && /Can't reach the online save/.test(o.d.querySelector("#physSync").textContent), "…and can't change them until it's back");
  st.down = false;
  // A save that fails partway: kept in this browser, Try again works
  const fresh = "8dHEsKMgHNcBkjHyy1ihyhBSYrK8EFHxtsQhJJTgQKsT";
  const st2 = await fakeStore("https://store2.test");
  const f2 = st2.wrap(usd(fakeFetch({ wallets: { [fresh]: wa.slice(0, 20) }, prices })));
  const n = await open(`https://x.test/swap/?c=${fresh}`, { fetch: f2, store: st2.url }).ready(1300);
  check(/No physical cards marked yet/.test(pc(n)) && !n.d.querySelector("#physSync .codebox"), "a wallet with nothing saved: nothing created until the first mark");
  n.d.querySelector("#ctab-cbinder").click(); n.d.querySelector("#physEdit").click();
  st2.down = true; n.d.querySelector('[data-pstep="1|b|1"]').click(); await sleep(SAVE_WAIT);
  check(/Couldn't save online/.test(n.d.querySelector("#physSync").textContent) && JSON.parse(n.w.localStorage.getItem("swampswap.physical"))[fresh]["1"].b === 1, "failed save: says so, kept in this browser");
  st2.down = false; n.d.querySelector("#physRetry").click(); await sleep(300);
  check(JSON.stringify(st2.marks(fresh)) === JSON.stringify({ "1": { b: 1 } }) && !!n.d.querySelector("#physSync .codebox"), "Try again saves it and shows the saved-online note");

  const errs = [p, q, r, o, n, L, T, bad].flatMap(x => x.errs);
  check(!errs.length, "no script errors", errs);
  done("physical-sync");
})();
