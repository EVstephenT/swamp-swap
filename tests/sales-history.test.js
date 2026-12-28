// Sales history for the card pages (snapshot-sales.mjs): full run against a pretend OpenSea, interrupted runs, active wallets.
const { check, done } = require("./lib"), fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
(async () => {
  const M = await import("../snapshot-sales.mjs"), now = Math.floor(Date.now() / 1000), day = 86400;
  const R = (key, t, v, s, b) => ({ key, t, v, s, b });
  const rows = [R("110|Foil", 100, 0.2, "A", "B"), R("110|Foil", 100, 0.2, "A", "B"), R("110|Base", 90, 0.01, "C", "A"), R("5|Foil", 80, 1, "B", "C")];
  check(JSON.stringify(M.unpack(M.pack(rows)).sort((a, b) => b.t - a.t)) === JSON.stringify(rows), "packing keeps every sale, also two copies sold together at one price");
  check(M.mergeNew(rows, [R("110|Foil", 100, 0.2, "A", "B"), R("110|Foil", 100, 0.2, "A", "B"), R("1|Foil", 120, 3, "X", "Y")], 95).length === 5, "re-reading the last hour doesn't double anything");
  const many = Array.from({ length: 100 }, (_, i) => R("1|Foil", now - i * 60, 1, i < 10 ? "BIG" : "s" + i, i >= 90 ? "BIG" : i < 9 ? "NINE" : "b" + i)).concat(R("2|Foil", now - 40 * day, 1, "OLD", "OLD2"));
  check(JSON.stringify(M.activeWallets(many, now)) === '{"Foil":["BIG"]}', "very active = in 10% or more of a finish's trades in 30 days (20% yes, 9% no)", M.activeWallets(many, now));
  check(M.activeWallets(many.slice(0, 40), now).Foil.length === 0, "too few trades to judge: nobody is marked");

  // The typical sale is worked out here for every card at once, and on a card's own page: both must give the same answer
  const { open, fakeFetch } = require("./lib"), site = await open("https://x.test/swap/", { fetch: fakeFetch({ wallets: {}, prices: {} }) }).ready(300);
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, some = Array.from({ length: 900 }, () => R(1 + Math.floor(rnd() * 60) + "|" + (rnd() < .3 ? "Base" : "Foil"), now - Math.floor(rnd() * 75 * day), Math.round(rnd() * 1e6) / 1e6, rnd() < .15 ? "BIG" : "s" + Math.floor(rnd() * 200), "b" + Math.floor(rnd() * 200)));
  const act = M.activeWallets(some, now), typ = M.typicals(some, act, now), keys = [...new Set(some.map(r => r.key))], bad = keys.filter(k => { const [n, f] = k.split("|"), o = JSON.parse(site.w.eval(`JSON.stringify(cpTypical(${JSON.stringify(some.filter(r => r.key === k))}, new Set(${JSON.stringify(act[f])}), ${now}))`)), t = typ[k] || [null, 0, 30, 0]; return !(t[1] === o.n && t[2] === o.days && t[3] === o.out && (t[0] == null) === (o.v == null) && (o.v == null || Math.abs(t[0] - o.v) < 1e-6)); });
  check(!bad.length && act.Foil.includes("BIG") && Object.values(typ).some(t => t[2] === 60) && Object.values(typ).some(t => t[0] == null) && Object.values(typ).some(t => t[3] > 0), `typical sale: same as the card pages for all ${keys.length} test cards (30 days, 60 days, too few, active wallets)`, bad.slice(0, 3).map(k => [k, typ[k]]));

  // Real runs of the script; the pretend feed has 1,000 sales, 200 a page, two of them in one second across a page edge
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sales-")), mock = path.join(dir, "mock.mjs"), T = now - 7200;
  fs.writeFileSync(mock, `let n = 0; const all = Array.from({ length: 1000 }, (_, i) => ({ event_timestamp: ${T} - 600 * (i - (i % 2)), seller: "S" + (i % 40), buyer: "B" + (i % 50), nft: { traits: [{ trait_type: "Card Number", value: String(i % 120 + 1) }, { trait_type: "Finish", value: i % 3 ? "Base" : "Foil" }] }, payment: { quantity: String((i + 1) * 1e6), decimals: 9, symbol: "SOL" } }));
    for (let i = 0; i < +(process.env.EXTRA || 0); i++) all.unshift({ ...all[0], event_timestamp: ${T} + 60 * (i + 1) });
    const late = +(process.env.LATE || 0), d0 = Date.now; let skip = 0; Date.now = () => d0() + skip;
    globalThis.fetch = async u => { n++; if (process.env.DOWN) return { ok: false, status: 400 }; if (late && n >= late) skip = 1e6; const q = new URL(u).searchParams, L = all.filter(e => (!q.get("after") || e.event_timestamp > +q.get("after")) && (!q.get("before") || e.event_timestamp < +q.get("before"))), o = +(q.get("next") || 0); return { ok: true, status: 200, json: async () => ({ asset_events: L.slice(o, o + 200), next: o + 200 < L.length ? String(o + 200) : null }) }; };`);
  const f = n => path.join(dir, n), run = env => { try { return execFileSync(process.execPath, ["--import", mock, path.join(__dirname, "..", "snapshot-sales.mjs"), f("sales.json"), f("sales"), f("last-sales.json")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, OPENSEA_API_KEY: "x", ...env } }); } catch (e) { return "EXIT" + e.stdout + e.stderr; } };
  const read = n => JSON.parse(fs.readFileSync(f(n), "utf8")), count = a => Object.values(a.s).reduce((t, L) => t + L.length, 0);
  run({ LATE: 3 }); let a = read("sales.json");
  check(!a.done && count(a) === 600, "out of time: keeps what it read, says it isn't done", count(a));
  run({ LATE: 2 }); check(!read("sales.json").done, "still going");
  run({}); a = read("sales.json");
  check(a.done && count(a) === 1000, "later runs carry on to the first sale, none lost or doubled at the seams", count(a));
  run({ EXTRA: 3 }); a = read("sales.json"); check(count(a) === 1003 && a.through === T + 180, "then only new sales are added", count(a));
  const c1 = read("sales/1.json"), l = read("last-sales.json");
  check(c1.s.Foil && c1.s.Foil[0][0] === T + 180 && c1.w.length && c1.done && l.last["1|Foil"][0] === T + 180 && l.done && l.typ["1|Foil"], "a file per card, and last-sales.json with the newest sale", c1.s.Foil && c1.s.Foil.slice(0, 2));
  fs.rmSync(f("sales"), { recursive: true }); const out = run({ DOWN: 1 });
  check(/^EXIT/.test(out) && fs.existsSync(f("sales/1.json")) && count(read("sales.json")) === 1003, "OpenSea down: the card files are still published from what's kept");
  fs.rmSync(dir, { recursive: true }); done("sales-history");
})().catch(e => { console.log("  FAIL crashed:", e); process.exit(1); });
