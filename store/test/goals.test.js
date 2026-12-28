// Tests for passkey sign-in and private goals, with a simulated passkey (a software ES256 authenticator) and an
// in-memory stand-in for Cloudflare KV. Run: npm test (in store/).
import { handle } from "../src/index.js";
import { cleanGoals, makeSetupCode, watchCards, physWatch, bigWatch, cleanCares, practiceWatch } from "../src/goals.js";
import { encodeCBOR } from "@levischuck/tiny-cbor";
import { webcrypto as wc, createHash, generateKeyPairSync, sign as nodeSign } from "node:crypto";

let fails = 0;
const check = (ok, msg, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) { fails++; if (detail !== undefined) console.log("       ", JSON.stringify(detail).slice(0, 300)); } };
const kv = () => { const m = new Map(); let writes = 0; return { m, get writes() { return writes; }, async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { writes++; m.set(k, v); } }; };
const env = { PHYS: kv(), RP_ID: "onehundred8.com", ORIGIN: "https://swamp.onehundred8.com" };
const call = async (method, path, body, headers = {}) => {
  const r = await handle(new Request("https://swamp-store.example.workers.dev" + path, { method, headers: { "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json().catch(() => null) };
};
const b64u = buf => Buffer.from(buf).toString("base64url");

// A simulated passkey: one P-256 key, behaves like a platform authenticator (user present + verified)
function makePasskey(origin = env.ORIGIN, rpID = env.RP_ID) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const credId = wc.getRandomValues(new Uint8Array(16));
  const rpHash = createHash("sha256").update(rpID).digest();
  let counter = 0;
  const clientData = (type, challenge) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  return {
    id: b64u(credId),
    register(options) {
      const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, new Uint8Array(Buffer.from(jwk.x, "base64url"))], [-3, new Uint8Array(Buffer.from(jwk.y, "base64url"))]]);
      const coseBytes = encodeCBOR(cose);
      const authData = Buffer.concat([rpHash, Buffer.from([0x45]), Buffer.alloc(4), Buffer.alloc(16), Buffer.from([0, credId.length]), Buffer.from(credId), Buffer.from(coseBytes)]);
      const att = encodeCBOR(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", new Uint8Array(authData)]]));
      const cd = clientData("webauthn.create", options.challenge);
      return { id: b64u(credId), rawId: b64u(credId), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64u(cd), attestationObject: b64u(att), transports: ["internal", "hybrid"] } };
    },
    login(options) {
      const authData = Buffer.concat([rpHash, Buffer.from([0x05]), Buffer.from([0, 0, 0, counter])]);   // synced passkeys report counter 0
      const cd = clientData("webauthn.get", options.challenge);
      const sig = nodeSign("sha256", Buffer.concat([authData, createHash("sha256").update(cd).digest()]), privateKey);
      return { id: b64u(credId), rawId: b64u(credId), type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: b64u(cd), authenticatorData: b64u(authData), signature: b64u(sig), userHandle: b64u(Buffer.from("swamp-owner")) } };
    }
  };
}
const auth = token => ({ Authorization: "Bearer " + token });

// No secrets: the store makes its own signing key, once
check(!env.PHYS.m.get("owner:signkey"), "no signing key before first use");
let r = await call("POST", "/auth/options", { purpose: "login" });
const sk = env.PHYS.m.get("owner:signkey");
check(sk && sk.length >= 40, "first use: the store makes a random signing key and keeps it");
await call("POST", "/auth/options", { purpose: "login" });
check(env.PHYS.m.get("owner:signkey") === sk, "…and keeps using the same one");

// Registration needs a one-time setup code (from Telegram /setup)
r = await call("POST", "/auth/options", { purpose: "register" });
check(r.status === 403, "registering without the setup code is refused");
r = await call("POST", "/auth/options", { purpose: "register", setup: "wrong" });
check(r.status === 403, "…and with a wrong setup code");
r = await call("POST", "/auth/options", { purpose: "login" });
check(r.status === 404, "sign-in before any passkey exists: 404");
const SETUP = await makeSetupCode(env);
check(/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/.test(SETUP) && !env.PHYS.m.get("owner:setup").includes(SETUP.replace(/-/g, "")), "setup code: 12 easy characters; only its hash is stored", SETUP);
const pk = makePasskey();
r = await call("POST", "/auth/options", { purpose: "register", setup: SETUP.toLowerCase().replace(/-/g, " ") });
check(r.status === 200, "setup code works typed in lower case with spaces");
r = await call("POST", "/auth/options", { purpose: "register", setup: SETUP });
check(r.status === 200 && r.body.options.rp.id === "onehundred8.com" && r.body.options.authenticatorSelection.residentKey === "required", "setup code: registration options for onehundred8.com, discoverable passkey", r.body && r.body.options && r.body.options.rp);
const regOpts = r.body;
r = await call("POST", "/auth/register", { challenge: regOpts.challenge, response: pk.register(regOpts.options) });
check(r.status === 403, "finishing registration without the setup code is refused");
r = await call("POST", "/auth/register", { challenge: regOpts.challenge, setup: SETUP, response: pk.register(regOpts.options) });
check(r.status === 200 && /^s\./.test(r.body.token), "passkey registered → signed in", r.body);
let token = r.body.token;
const saved = JSON.parse(env.PHYS.m.get("owner:creds"));
check(saved.length === 1 && saved[0].id === pk.id && !JSON.stringify(saved).includes(SETUP), "the passkey's public key is saved (no secrets)");

// A passkey made for another site, or a replayed / tampered challenge, is refused
const evil = makePasskey("https://evil.example");
r = await call("POST", "/auth/options", { purpose: "register", setup: SETUP });
check(r.status === 403, "a setup code works only once");
const SETUP2 = await makeSetupCode(env);
r = await call("POST", "/auth/options", { purpose: "register", setup: SETUP2 });
r = await call("POST", "/auth/register", { challenge: r.body.challenge, setup: SETUP2, response: evil.register(r.body.options) });
check(r.status === 400, "a passkey response from another website is refused");
r = await call("POST", "/auth/options", { purpose: "login" });
const loginOpts = r.body;
check(r.status === 200 && loginOpts.options.allowCredentials.length === 1 && loginOpts.options.rpId === "onehundred8.com", "sign-in options list the saved passkey");
r = await call("POST", "/auth/login", { challenge: loginOpts.challenge, response: pk.login(loginOpts.options) });
check(r.status === 200 && /^s\./.test(r.body.token), "sign in with the passkey");
r = await call("POST", "/auth/login", { challenge: regOpts.challenge, response: pk.login(regOpts.options) });
check(r.status === 403, "a registration challenge can't be used to sign in");
const forged = loginOpts.challenge.replace(/\.[^.]+$/, ".AAAA");
r = await call("POST", "/auth/login", { challenge: forged, response: pk.login({ challenge: b64u(Buffer.from(forged)) }) });
check(r.status === 403, "a forged challenge is refused");
const other = makePasskey();
r = await call("POST", "/auth/options", { purpose: "login" });
r = await call("POST", "/auth/login", { challenge: r.body.challenge, response: other.login(r.body.options) });
check(r.status === 403, "an unknown passkey can't sign in");
// Wrong signature: same passkey id, different key
r = await call("POST", "/auth/options", { purpose: "login" });
const bad = other.login(r.body.options); bad.id = bad.rawId = pk.id;
r = await call("POST", "/auth/login", { challenge: r.body.challenge, response: bad });
check(r.status === 403, "a bad signature is refused");
// Expired challenge
const realNow = Date.now; Date.now = () => realNow() + 301000;
r = await call("POST", "/auth/login", { challenge: loginOpts.challenge, response: pk.login(loginOpts.options) });
check(r.status === 403, "a challenge older than 5 minutes is refused");
Date.now = realNow;

// Sessions
r = await call("GET", "/auth/me", undefined, auth(token));
check(r.status === 200 && r.body.passkeys === 1 && r.body.backup === false, "signed in: /auth/me");
r = await call("GET", "/goals");
check(r.status === 401, "goals without signing in: 401");
r = await call("GET", "/goals", undefined, auth(token.replace(/.$/, c => c === "A" ? "B" : "A")));
check(r.status === 401, "a tampered session token: 401");
Date.now = () => realNow() + 31 * 86400000;
r = await call("GET", "/goals", undefined, auth(token));
check(r.status === 401, "sessions expire after 30 days");
Date.now = realNow;
r = await call("GET", "/goals", undefined, auth(token));
check(r.status === 200 && Array.isArray(r.body.goals) && !r.body.goals.length, "signed in: empty goals to start");

// Goals
const goals = [{ id: "arcana", name: "Arcana foils", alerts: true, cards: [{ num: 118, finish: "any", target: 4 }, { num: 119, finish: "Serialized", target: null }, { num: 120, finish: "Ice" }], missing: [118, 120, 5] },
  { id: "quiet", name: "Quiet goal", alerts: false, cards: [{ num: 1, finish: "any" }], missing: [1] }];
r = await call("PUT", "/goals", { goals }, auth(token));
check(r.status === 200 && r.body.updated, "save goals");
r = await call("GET", "/goals", undefined, auth(token));
check(r.body.goals.length === 2 && JSON.stringify(r.body.goals[0].missing) === "[118,120]" && r.body.goals[0].cards[2].target === null, "goals come back cleaned (missing only lists goal cards)", r.body.goals[0]);
const w = env.PHYS.writes;
r = await call("PUT", "/goals", { goals }, auth(token));
check(env.PHYS.writes === w, "saving the same goals again doesn't use a storage write");
{
  console.log("physical alerts");
  const pg = [{ id: "pa", name: "Phys set", alerts: false, physAlerts: true, cards: [{ num: 7, finish: "any" }, { num: 8, finish: "Serialized" }, { num: 9, finish: "any" }], missing: [7, 8], left: { 7: 1, 8: 1 } },
    { id: "pb", name: "No phys", alerts: true, cards: [{ num: 10, finish: "any" }], missing: [10], left: { 10: 1 } }];
  let rr = await call("PUT", "/goals", { goals: pg, promoAlerts: true }, auth(token));
  const pw = await physWatch(env);
  check(rr.status === 200 && JSON.stringify(pw) === JSON.stringify({ cards: [{ num: 7, goal: "Phys set" }], promoCards: [], promos: true }), "physWatch: still-needed any-foil cards of sets with physical alerts on (not Serialized, not met), promos on", pw);
  rr = await call("PUT", "/goals", { goals: pg }, auth(token));
  check((await physWatch(env)).promos === true, "a save without promoAlerts keeps the promo setting");
  await call("PUT", "/goals", { goals: pg, promoAlerts: false }, auth(token));
  check((await physWatch(env)).promos === false && (await call("GET", "/goals", undefined, auth(token))).body.promoAlerts === false, "promo alerts off: saved and returned");
  console.log("big-move alerts");
  check((await bigWatch(env)).on === false, "big-move alerts start off");
  rr = await call("PUT", "/goals", { goals: pg, bigAlerts: true, cares: { need: ["12|Foil", "3|Base", "3|Base"], spare: ["60|Base"] } }, auth(token));
  const bw = await bigWatch(env);
  check(rr.status === 200 && bw.on && JSON.stringify(bw.need) === JSON.stringify([{ key: "3|Base", why: ["Main Collection – Base"] }, { key: "12|Foil", why: ["Main Collection – Foil"] }, { key: "7|Foil", why: ["Phys set"] }, { key: "10|Foil", why: ["No phys"] }]) && JSON.stringify(bw.spare) === '["60|Base"]', "bigWatch: Main Collection gaps (sorted, de-duplicated) + custom set any-foil cards still needed; spares", bw);
  check(!bw.need.some(x => x.key === "8|Foil"), "a Serialized custom set card isn't watched for OpenSea Foil floor moves");
  const w4 = env.PHYS.writes;
  await call("PUT", "/goals", { goals: pg, cares: { need: ["3|Base", "12|Foil"], spare: ["60|Base"] } }, auth(token));
  await call("PUT", "/goals", { goals: pg }, auth(token));
  check(env.PHYS.writes === w4 && (await bigWatch(env)).on, "same list in another order, or no list sent: no write, switch kept");
  check(cleanCares({ need: ["121|Base"], spare: [] }) === null && cleanCares({ need: ["5|Serialized"], spare: [] }) === null && cleanCares({ need: [], spare: ["x"] }) === null, "refused: card 121, Serialized keys, junk");
  check((await call("PUT", "/goals", { goals: pg, cares: { need: ["0|Base"], spare: [] } }, auth(token))).status === 400, "bad cares: 400");
  await call("PUT", "/goals", { goals: pg, bigAlerts: false }, auth(token));
  check((await bigWatch(env)).on === false && (await call("GET", "/goals", undefined, auth(token))).body.cares.spare[0] === "60|Base", "switch off: nothing watched; list kept");
  console.log("promo cards in custom sets");
  const pr = cleanGoals([{ id: "pr", name: "Promos", physAlerts: true, alerts: true, cards: [{ num: "prm-01", finish: "Foil" }, { num: "prm-08", finish: "Foil" }, { num: 5, finish: "any" }], missing: ["prm-01", 5, "prm-03"], left: { "prm-01": 2 } }]);
  check(pr && pr[0].cards[0].num === "prm-01" && pr[0].cards[0].finish === "Foil" && JSON.stringify(pr[0].missing) === JSON.stringify(["prm-01", 5]) && pr[0].left["prm-01"] === 2, "promo cards kept (num prm-0N, Base/Foil), missing and left work", pr && pr[0]);
  check(cleanGoals([{ id: "x", name: "x", cards: [{ num: "prm-08", finish: "Base" }] }]) === null && cleanGoals([{ id: "x", name: "x", cards: [{ num: "prm-02", finish: "any" }] }]) === null && cleanGoals([{ id: "x", name: "x", cards: [{ num: "prm-09", finish: "Foil" }] }]) === null, "refused: PRM-08 Base, a promo with a non-promo finish, prm-09");
  await call("PUT", "/goals", { goals: pr }, auth(token));
  const pw2 = await physWatch(env), wc3 = await watchCards(env);
  check(JSON.stringify(pw2.promoCards) === JSON.stringify([{ id: "prm-01", goal: "Promos" }]) && JSON.stringify(wc3.map(c => c.num)) === JSON.stringify([5]), "physWatch lists the promo a copy needs; digital alerts (watchCards) skip promos", [pw2, wc3]);
  await call("PUT", "/goals", { goals }, auth(token));
}
r = await call("PUT", "/goals", { goals: [{ id: "x", name: "Bad", cards: [{ num: 5, finish: "Gold" }] }] }, auth(token));
check(r.status === 400, "bad finish refused");
for (const [bad, why] of [[[{ id: "Ab", name: "x", cards: [] }], "id with capitals"], [[{ id: "a", name: "", cards: [] }], "empty name"], [[{ id: "a", name: "x", cards: [{ num: 121, finish: "any" }] }], "card 121"], [[{ id: "a", name: "x", cards: [{ num: 5, finish: "any" }, { num: 5, finish: "any" }] }], "same card twice"], [[{ id: "a", name: "x", cards: [{ num: 5, finish: "any", target: -1 }] }], "negative target"], [[{ id: "a", name: "x", cards: [] }, { id: "a", name: "y", cards: [] }], "same id twice"]])
  check(cleanGoals(bad) === null, `goals refused: ${why}`);
check(cleanGoals(Array.from({ length: 31 }, (_, i) => ({ id: "g" + i, name: "g", cards: [] }))) === null, "goals refused: more than 30");

// Swamp Watch's list (only over the service binding, never the web)
const wc2 = await watchCards(env);
check(JSON.stringify(wc2) === JSON.stringify([{ num: 118, finish: "any", target: 4, goal: "Arcana foils", left: 1 }, { num: 120, finish: "Ice", target: null, goal: "Arcana foils", left: 1 }]), "watchCards lists missing cards of goals with alerts on (with finish, target, copies left)", wc2);
// Several sets: a target and copies left per card are kept and passed on
check(JSON.stringify(cleanGoals([{ id: "a", name: "x", sets: 3, cards: [{ num: 5, finish: "any" }, { num: 6, finish: "any" }], missing: [5, 6], left: { 5: 2, 6: 3 } }])[0]) === JSON.stringify({ id: "a", name: "x", alerts: false, physAlerts: false, sets: 3, cards: [{ num: 5, finish: "any", target: null }, { num: 6, finish: "any", target: null }], missing: [5, 6], left: { 5: 2, 6: 3 }, copies: null, est: "digital" }), "goals keep a sets target and copies left");
const est = cleanGoals([{ id: "a", name: "x", est: "cheapest", cards: [{ num: 5, finish: "any", src: "physical" }, { num: 6, finish: "any", src: "gold" }] }])[0];
check(est.est === "cheapest" && est.cards[0].src === "physical" && !("src" in est.cards[1]) && cleanGoals([{ id: "b", name: "y", est: "bogus", cards: [] }])[0].est === "digital", "estimate choice kept (set: digital/physical/cheapest; card: digital/physical), anything else → default");
// Copies of a custom set
const cp = [{ id: "c1", status: "sold", created: "2026-12-25", listed: { date: "2026-12-27", where: "Whatnot", price: 50 }, sale: "m123" }, { id: "c2", status: "active", created: "2026-12-26", listed: null, sale: null }];
const withCopies = cleanGoals([{ id: "a", name: "x", cards: [{ num: 5, finish: "any" }], missing: [], copies: cp }]);
check(withCopies && JSON.stringify(withCopies[0].copies) === JSON.stringify(cp), "copies are kept (status, listed, sale)", withCopies && withCopies[0].copies);
for (const [bad, why] of [[[{ ...cp[1], status: "gone" }], "status"], [[{ ...cp[1], id: "x1" }], "id"], [[cp[1], cp[1]], "same id twice"], [[{ ...cp[1], created: "today" }], "date"], [[{ ...cp[0], listed: { date: "2026-12-27", price: -1 } }], "negative list price"], [Array.from({ length: 51 }, (_, i) => ({ ...cp[1], id: "c" + i })), "more than 50"]])
  check(cleanGoals([{ id: "a", name: "x", cards: [], copies: bad }]) === null, `copies refused: ${why}`);
check(cleanGoals([{ id: "a", name: "x", sets: 0, cards: [] }]) === null && cleanGoals([{ id: "a", name: "x", sets: 2.5, cards: [] }]) === null, "goals refused: sets 0 or not a whole number");
check(cleanGoals([{ id: "a", name: "x", cards: [{ num: 5, finish: "any" }], missing: [5] }])[0].sets === null && cleanGoals([{ id: "a", name: "x", cards: [{ num: 5, finish: "any" }], missing: [5] }])[0].left[5] === 1, "no target = open-ended; copies left defaults to 1");
r = await call("GET", "/watch");
check(r.status === 404, "there is no /watch web address");

// Backup key
r = await call("POST", "/auth/backup");
check(r.status === 401, "backup key needs signing in");
r = await call("POST", "/auth/backup", {}, auth(token));
const key = r.body.key;
check(r.status === 200 && key.length >= 30 && !env.PHYS.m.get("owner:backup").includes(key), "backup key made; only its hash is stored");
r = await call("POST", "/auth/key", { key: "nope" });
check(r.status === 403, "wrong backup key refused");
r = await call("POST", "/auth/key", { key });
check(r.status === 200 && /^s\./.test(r.body.token), "sign in with the backup key");
r = await call("POST", "/auth/backup", {}, auth(token));
const r2 = await call("POST", "/auth/key", { key });
check(r2.status === 403, "making a new backup key retires the old one");

// Signed in, a second passkey can be added without the setup code (e.g. a new phone)
const pk2 = makePasskey();
r = await call("POST", "/auth/options", { purpose: "register" }, auth(token));
r = await call("POST", "/auth/register", { challenge: r.body.challenge, response: pk2.register(r.body.options) }, auth(token));
check(r.status === 200 && JSON.parse(env.PHYS.m.get("owner:creds")).length === 2, "signed in: add another passkey without the setup code");

// Setup codes expire after 10 minutes
const SETUP3 = await makeSetupCode(env);
const rec = JSON.parse(env.PHYS.m.get("owner:setup")); rec.exp = Math.floor(Date.now() / 1000) - 1; env.PHYS.m.set("owner:setup", JSON.stringify(rec));
r = await call("POST", "/auth/options", { purpose: "register", setup: SETUP3 });
check(r.status === 403, "an expired setup code is refused");
console.log("auto agent practice run: allowed buys");
{
  const m = new Map(), e = { PHYS: { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } } };
  const card = (num, finish, target) => ({ num, finish, target }), doc = { practice: "2026-12-27T18:00:00.000Z", invAt: "2026-12-27T18:00:00.000Z",
    inv: { cards: [[50, [1, 1, 0, 0], [0, 0], [0, 0, 0, 0]], [23, [0, 0, 0, 0], [0, 1], [0, 0, 0, 0]], [116, [7, 0, 0, 0], [0, 0], [6, 0, 0, 0]]], promos: [], sealed: [] },
    goals: [{ id: "a", name: "All Skulls", cards: [card(116, "any", 0.35), card(50, "any", 0.2), card(23, "any", null), card(7, "Serialized", 2), card("prm-01", "Foil", 5)], missing: [116, 50, 23, 7, "prm-01"], left: { 116: 1, 50: 2, 23: 1, 7: 1 } },
      { id: "b", name: "Holiday", cards: [card(50, "any", 0.15), card(116, "any", 0.5)], missing: [50], left: { 50: 1 } }] };
  m.set("owner:goals", JSON.stringify(doc)); let w = await practiceWatch(e); const k = x => w.needs.find(n => n.key === x);
  check(w.on && w.since === doc.practice && w.needs.map(n => n.key).join() === "116|Foil,50|Foil,7|Serialized", "only cards still needed that have a Target; no promos", w);
  check(k("116|Foil").gap && !k("50|Foil").gap && k("7|Serialized").gap, "first copies (Main Collection gaps) are marked", w.needs);
  check(JSON.stringify(k("50|Foil").sets) === JSON.stringify([{ goal: "All Skulls", max: 0.2, left: 2 }, { goal: "Holiday", max: 0.15, left: 1 }]) && k("116|Foil").sets.length === 1, "each set's own max price and copies; a set that has the card isn't counted");
  m.set("owner:ledger:auto", JSON.stringify({ auto: [{ id: "os-1", num: 116, finish: "Foil", date: "2026-12-27T19:00:00.000Z" }, { id: "os-2", num: 50, finish: "Foil", date: "2026-12-27T10:00:00.000Z" }] }));
  w = await practiceWatch(e); check(k("116|Foil").got === 1 && k("50|Foil").got === 0, "buys since his cards were last counted are included, older ones aren't");
  delete doc.practice; m.set("owner:goals", JSON.stringify(doc)); check((await practiceWatch(e)).on === false, "off: nothing");
}
// The public physical-card API still works alongside
r = await call("GET", "/p/jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY");
check(r.status === 404 && r.body.error === "none", "physical-card API unchanged");

console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
