// Tests for the physical-card store, with an in-memory stand-in for Cloudflare KV. Run: npm test (in store/).
import { handle, cleanMarks } from "../src/index.js";

let fails = 0;
const check = (ok, msg, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) { fails++; if (detail !== undefined) console.log("       ", JSON.stringify(detail).slice(0, 300)); } };
const kv = () => { const m = new Map(); let writes = 0; return { m, get writes() { return writes; }, async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { writes++; m.set(k, v); } }; };
const W = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY", W2 = "4snSL9umPrhUo4HTtEvRRBCm6zqC2bSuk2JiErUCm98A";
const env = { PHYS: kv() };
const call = async (method, path, body, headers = {}) => {
  const r = await handle(new Request("https://swamp-store.example.workers.dev" + path, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }), env);
  return { status: r.status, body: r.status === 204 ? null : await r.json(), headers: r.headers };
};

// Reading and the first save
let r = await call("GET", `/p/${W}`);
check(r.status === 404 && r.body.error === "none", "a wallet with nothing saved: 404");
check(r.headers.get("Access-Control-Allow-Origin") === "*", "CORS header on every answer");
r = await call("OPTIONS", `/p/${W}`);
check(r.status === 204 && /X-Edit-Code/.test(r.headers.get("Access-Control-Allow-Headers")) && /PUT/.test(r.headers.get("Access-Control-Allow-Methods")), "browser preflight allowed (PUT + X-Edit-Code)");
r = await call("PUT", `/p/${W}`, { marks: { "82": { b: 1 }, "90": { b: 2, f: 1 }, "119": { f: 1 } } });
check(r.status === 201 && /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(r.body.code), "first save creates the record and returns an edit code like K7QF-2MXD-9PAT", r.body);
const code = r.body.code;
const stored = JSON.parse(env.PHYS.m.get("p:" + W));
check(!JSON.stringify(stored).includes(code.replace(/-/g, "")) && !JSON.stringify(stored).includes(code) && /^[0-9a-f]{64}$/.test(stored.hash), "only a hash of the code is stored, never the code");
r = await call("GET", `/p/${W}`);
check(r.status === 200 && JSON.stringify(r.body.marks) === JSON.stringify({ "82": { b: 1 }, "90": { b: 2, f: 1 }, "119": { f: 1 } }) && !("hash" in r.body), "anyone can read the marks (no hash in the answer)", r.body);

// Saving changes needs the code
r = await call("PUT", `/p/${W}`, { marks: { "82": { b: 3 } } });
check(r.status === 403, "a later save without the code is refused");
r = await call("PUT", `/p/${W}`, { marks: { "82": { b: 3 } } }, { "X-Edit-Code": "AAAA-BBBB-CCCC" });
check(r.status === 403, "a later save with the wrong code is refused");
r = await call("PUT", `/p/${W}`, { marks: { "82": { b: 3 }, "90": { b: 2, f: 1 } } }, { "X-Edit-Code": code.toLowerCase().replace(/-/g, " ") });
check(r.status === 200, "the code works in lower case and with spaces instead of dashes");
r = await call("GET", `/p/${W}`);
check(JSON.stringify(r.body.marks) === JSON.stringify({ "82": { b: 3 }, "90": { b: 2, f: 1 } }), "the change is saved");
const writes = env.PHYS.writes;
r = await call("PUT", `/p/${W}`, { marks: { "90": { f: 1, b: 2 }, "82": { b: 3 } } }, { "X-Edit-Code": code });
check(r.status === 200 && env.PHYS.writes === writes, "saving the same marks again doesn't use a storage write");
r = await call("PUT", `/p/${W2}`, { marks: { "1": { b: 1 } } }, { "X-Edit-Code": code });
check(r.status === 201 && r.body.code !== code, "each wallet gets its own code");
r = await call("PUT", `/p/${W2}`, { marks: {} }, { "X-Edit-Code": code });
check(r.status === 403, "one wallet's code can't change another wallet");

// Verify (entering the code in a new browser)
r = await call("POST", `/p/${W}/verify`, { code });
check(r.status === 200 && r.body.ok, "verify: right code");
r = await call("POST", `/p/${W}/verify`, { code: "AAAA-BBBB-CCCC" });
check(r.status === 403, "verify: wrong code");
r = await call("POST", `/p/${W}/verify`, { code: "" });
check(r.status === 403, "verify: empty code");
r = await call("POST", `/p/4snSL9umPrhUo4HTtEvRRBCm6zqC2bSuk2JiErUCm9ZZ/verify`, { code });
check(r.status === 404, "verify: wallet with nothing saved");

// Bad input
r = await call("GET", `/p/not-a-wallet`);
check(r.status === 400, "bad wallet address refused");
r = await call("GET", `/nothing`);
check(r.status === 404, "unknown path: 404");
for (const [bad, why] of [[{ "0": { b: 1 } }, "card 0"], [{ "121": { b: 1 } }, "card 121"], [{ "5": { b: 100 } }, "100 copies"], [{ "5": { b: -1 } }, "negative"], [{ "5": { b: 1.5 } }, "fraction"], [{ "05": { b: 1 } }, "\"05\""], [{ "5": "b" }, "old string format"], [[1, 2], "a list"]])
  check(cleanMarks(bad) === null, `marks refused: ${why}`);
check(JSON.stringify(cleanMarks({ "9": { b: 0, f: 2 }, "3": { b: 1, f: 0 }, "7": { b: 0 } })) === JSON.stringify({ "3": { b: 1 }, "9": { f: 2 } }), "zero counts dropped, sorted by card number");
check(JSON.stringify(cleanMarks({ "prm-03": { a: 2 }, "9": { f: 1 }, "prm-01": { a: 1 }, "prm-02": { a: 0 } })) === JSON.stringify({ "9": { f: 1 }, "prm-01": { a: 1 }, "prm-03": { a: 2 } }), "ApeFest promos (prm-01..08, count a): kept after the cards, zero dropped");
check(JSON.stringify(cleanMarks({ "sl-first-pull-pack": { a: 1 }, "sl-booster-box": { a: 2 }, "prm-02": { a: 1 } })) === JSON.stringify({ "prm-02": { a: 1 }, "sl-booster-box": { a: 2 }, "sl-first-pull-pack": { a: 1 } }) && cleanMarks({ "sl-mystery": { a: 1 } }) === null, "sealed products (sl-…) kept after the promos; unknown ones refused");
check(JSON.stringify(cleanMarks({ "prm-01": { b: 1, f: 2 }, "prm-08": { f: 1 } })) === JSON.stringify({ "prm-01": { b: 1, f: 2 }, "prm-08": { f: 1 } }) && JSON.stringify(cleanMarks({ "sl-booster-box": { b: 2 } })) === "{}", "promos keep Base and Foil counts; sealed only a count");
check(cleanMarks({ "prm-09": { a: 1 } }) === null && cleanMarks({ "prm-01": { a: 100 } }) === null && true, "bad promos refused (prm-09, over 99)");
r = await call("PUT", `/p/${W}`, "{not json", { "X-Edit-Code": code });
check(r.status === 400, "broken JSON refused");
r = await call("PUT", `/p/${W}`, JSON.stringify({ marks: {}, pad: "x".repeat(9000) }), { "X-Edit-Code": code });
check(r.status === 400, "oversized body refused");
r = await call("DELETE", `/p/${W}`);
check(r.status === 405, "other methods refused");

console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
