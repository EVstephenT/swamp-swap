// "Remember my wallet" and the last 5 trade partners (stored in this browser only).
const { A, B, sleep, nft, fakeFetch, open, check, done } = require("./lib");

const calls = {};
const fetch = fakeFetch({ wallets: {}, snapshot: false, calls });   // every wallet returns no cards; enough for these checks
const other = i => "9" + "ABCDEFGHJKLMNPQRSTUVWXYZabcdefgh".slice(i) + "zzzzzz".slice(0, i) + "1234";
const chips = p => [...p.d.querySelectorAll("#recentList [data-fill]")].map(b => b.textContent);
const compare = async p => { p.d.querySelector("#bench").dispatchEvent(new p.w.Event("submit", { cancelable: true })); await sleep(400); };
const fill = (p, nA, aA, nB, aB) => { const v = (id, x) => { if (x !== undefined) p.d.querySelector(id).value = x; }; v("#nameA", nA); v("#addrA", aA); v("#nameB", nB); v("#addrB", aB); };

(async () => {
  console.log("recent-wallets");
  // First visit
  let p = await open("https://x.test/", { fetch }).ready(600);
  check(p.d.querySelector("#addrA").value === "" && p.d.querySelector("#recent").hidden, "first visit: nothing filled in, no saved partners");
  fill(p, "Alex", A, "Blake", B); await compare(p);
  let st = p.storage();
  check(JSON.parse(st["swampswap.me"]).addr === A && JSON.parse(st["swampswap.recent"])[0].addr === B, "after Compare: my wallet and the partner are saved", st);

  // Coming back: my wallet filled in, partner on a button that fills (doesn't auto-compare)
  p = await open("https://x.test/", { fetch, storage: st }).ready(600);
  check(p.d.querySelector("#nameA").value === "Alex" && p.d.querySelector("#addrA").value === A, "return visit: my wallet is filled in");
  check(JSON.stringify(chips(p)) === '["Blake"]', "partner shown as a button", chips(p));
  const before = calls.account || 0;
  p.d.querySelector("[data-fill]").click();
  check(p.d.querySelector("#addrB").value === B && (calls.account || 0) === before, "tapping fills the partner without comparing");

  // Cap at 5, newest first, no duplicates; re-comparing an existing partner under a new name moves and renames it
  for (let i = 0; i < 6; i++) { fill(p, undefined, undefined, "P" + i, other(i)); await compare(p); }
  fill(p, undefined, undefined, "Blake (main)", B); await compare(p);
  check(JSON.stringify(chips(p)) === '["Blake (main)","P5","P4","P3","P2"]', "keeps the last 5, newest first", chips(p));
  p.d.querySelector("[data-forget]").click();
  check(JSON.stringify(chips(p)) === '["P5","P4","P3","P2"]', "a partner can be removed", chips(p));
  check(!p.errs.length, "no script errors", p.errs);

  // The partner (who saved themselves as "me") opens my link: they save me, not themselves; inputs keep the link's order
  let q = await open(`https://x.test/?a=${A}&b=${B}&an=Alex&bn=Blake&o=g1b`, { fetch, storage: { "swampswap.me": JSON.stringify({ name: "Blake", addr: B }) } }).ready(1000);
  st = q.storage();
  check(JSON.parse(st["swampswap.me"]).addr === B && JSON.parse(st["swampswap.recent"])[0].addr === A && q.d.querySelector("#addrA").value === A, "partner opening a link saves the sender", st);
  // A brand-new visitor opening a link: the sender is saved, nobody is assumed to be "me"
  q = await open(`https://x.test/?a=${A}&b=${B}&an=Alex&bn=Blake`, { fetch }).ready(1000);
  st = q.storage();
  check(!st["swampswap.me"] && JSON.parse(st["swampswap.recent"])[0].addr === A, "new visitor: sender saved, no 'me'", st);
  check(!q.errs.length, "no script errors (links)", q.errs);
  done("recent-wallets");
})();
