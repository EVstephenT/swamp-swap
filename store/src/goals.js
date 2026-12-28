// Private goals for Swamp Swap's owner (Stephen, Dec 24, 2026): passkey sign-in and his mini collections.
//
// Sign-in (WebAuthn passkeys, via @simplewebauthn/server):
//   POST /auth/options   { purpose: "register", setup }  -> registration options (needs the one-time setup code, or a session)
//                        { purpose: "login" }            -> sign-in options
//   POST /auth/register  { challenge, response, setup }  -> { token }   saves the passkey
//   POST /auth/login     { challenge, response }         -> { token }
//   POST /auth/backup    (signed in)                     -> { key }     new backup key (replaces the old one)
//   POST /auth/key       { key }                         -> { token }   sign in with the backup key
//   GET  /auth/me        (signed in)                     -> { ok, passkeys, backup }
// Goals:
//   GET  /goals          (signed in)                     -> { goals, updated }
//   PUT  /goals          (signed in) { goals }           -> { updated }
// For Swamp Watch only (Cloudflare service binding, not reachable from the internet; see worker.js):
//   makeSetupCode(env) -> one-time setup code for saving a passkey, good for 10 minutes (Stephen sends /setup to the bot)
//   watchCards(env)    -> [{ num, finish, target, goal, left }] missing cards of goals with Telegram alerts on (left =
//                         copies the goal still needs)
//
// Challenges and sessions are signed (HMAC) with a random key the store makes for itself the first time and keeps in KV
// (owner:signkey), so they need no storage. Sessions last 30 days. No secrets to set by hand (Stephen, Dec 24, 2026).
// Vars (wrangler.toml): RP_ID, ORIGIN.
import { mergeBuys } from "./ledger.js";
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";

const SESSION_DAYS = 30, CHALLENGE_SECONDS = 300, MAX_BODY = 65536, MAX_GOALS = 30, FINISHES = ["any", "Serialized", "Ice"];
const enc = new TextEncoder();
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const strB64u = s => b64u(enc.encode(s));
const b64uStr = s => new TextDecoder().decode(unb64u(s));

let signKey = null;   // cached for this Worker instance
async function signingKey(env) {
  if (signKey && signKey.kv === env.PHYS) return signKey.v;
  let v = await env.PHYS.get("owner:signkey");
  if (!v) { v = b64u(crypto.getRandomValues(new Uint8Array(32))); await env.PHYS.put("owner:signkey", v); }
  signKey = { kv: env.PHYS, v }; return v;
}
async function hmac(env, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(await signingKey(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))));
}
const sha256 = async text => b64u(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));
function same(a, b) { if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

// Signed, expiring tokens: "<kind>.<expiry>.<nonce>.<hmac>"
async function makeToken(env, kind, seconds) {
  const body = `${kind}.${Math.floor(Date.now() / 1000) + seconds}.${b64u(crypto.getRandomValues(new Uint8Array(16)))}`;
  return `${body}.${await hmac(env, body)}`;
}
async function checkToken(env, token, kind) {
  if (typeof token !== "string") return false;
  const parts = token.split("."); if (parts.length !== 4 || parts[0] !== kind) return false;
  if (!(+parts[1] > Date.now() / 1000)) return false;
  return same(parts[3], await hmac(env, parts.slice(0, 3).join(".")));
}
const bearer = req => (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
export const signedIn = (env, req) => checkToken(env, bearer(req), "s");

async function creds(env) { return (await env.PHYS.get("owner:creds", "json")) || []; }

// Goals: [{ id, name, alerts, cards: [{ num, finish, target }], missing: [num] }]
const PROMO_NUM = /^prm-0[1-8]$/;
export function cleanGoals(goals) {
  if (!Array.isArray(goals) || goals.length > MAX_GOALS) return null;
  const out = [], ids = new Set();
  for (const g of goals) {
    if (!g || typeof g !== "object") return null;
    const id = String(g.id || ""), name = String(g.name || "").trim();
    if (!/^[a-z0-9]{1,20}$/.test(id) || ids.has(id) || !name || name.length > 60) return null;
    ids.add(id);
    if (!Array.isArray(g.cards) || g.cards.length > 120) return null;
    const nums = new Set(), cards = [];
    for (const c of g.cards) {
      // ApeFest promos (Dec 25): num "prm-01".."prm-08" with finish "Base" or "Foil" (PRM-08 Foil only)
      const promo = PROMO_NUM.test(String(c && c.num)), num = promo ? String(c.num) : Number(c && c.num);
      if (promo ? (nums.has(num) || !["Base", "Foil"].includes(c.finish) || (num === "prm-08" && c.finish !== "Foil")) : (!Number.isInteger(num) || num < 1 || num > 120 || nums.has(num) || !FINISHES.includes(c.finish))) return null;
      const target = c.target == null || c.target === "" ? null : Number(c.target);
      if (target !== null && !(Number.isFinite(target) && target > 0 && target < 100000)) return null;
      // src (Dec 25): price this card as "digital" or "physical" when estimating; null = the custom set's choice
      const src = ["digital", "physical"].includes(c.src) ? c.src : null;
      nums.add(num); cards.push(src ? { num, finish: c.finish, target, src } : { num, finish: c.finish, target });
    }
    const missing = Array.isArray(g.missing) ? [...new Set(g.missing.map(n => PROMO_NUM.test(String(n)) ? String(n) : Number(n)))].filter(n => nums.has(n)) : [];
    // sets: target number of sets (null = open-ended); left: copies each missing card still needs (default 1)
    const sets = g.sets == null || g.sets === "" ? null : Number(g.sets);
    if (sets !== null && !(Number.isInteger(sets) && sets >= 1 && sets <= 20)) return null;
    const left = {};
    for (const n of missing) { const v = Number(g.left && g.left[n]); left[n] = Number.isInteger(v) && v >= 1 && v <= 60 ? v : 1; }
    // copies (Dec 25): each copy of the custom set Stephen collects to sell, in the order started.
    // { id, status "active"|"listed"|"sold", created "YYYY-MM-DD", listed {date, where, price}|null, sale (P/L entry id)|null }
    let copies = null;
    if (g.copies != null) {
      if (!Array.isArray(g.copies) || g.copies.length > 50) return null;
      copies = []; const cids = new Set();
      for (const c of g.copies) {
        const cid = String((c && c.id) || "");
        if (!/^c[a-z0-9]{1,15}$/.test(cid) || cids.has(cid) || !["active", "listed", "sold"].includes(c.status) || !/^\d{4}-\d{2}-\d{2}$/.test(String(c.created || ""))) return null;
        cids.add(cid);
        let listed = null;
        if (c.listed) {
          const price = c.listed.price == null || c.listed.price === "" ? null : Number(c.listed.price);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(String(c.listed.date || "")) || (price !== null && !(Number.isFinite(price) && price >= 0 && price < 1e7))) return null;
          listed = { date: c.listed.date, where: String(c.listed.where || "").trim().slice(0, 40), price };
        }
        const sale = c.sale == null || c.sale === "" ? null : String(c.sale);
        if (sale !== null && !/^[a-z0-9-]{1,100}$/i.test(sale)) return null;
        copies.push({ id: cid, status: c.status, created: c.created, listed, sale });
      }
    }
    // est (Dec 25): how cost estimates price cards: "digital" (OpenSea), "physical" (cheapest printed copy), "cheapest"
    const est = ["digital", "physical", "cheapest"].includes(g.est) ? g.est : "digital";
    // physAlerts (Dec 25): Telegram alerts for physical copies (cheapest printed copy from MudwaterCards), off by default
    out.push({ id, name, alerts: !!g.alerts, physAlerts: !!g.physAlerts, sets, cards, missing, left, copies, est });
  }
  return out;
}

// One-time setup codes, asked for from Telegram (/setup). Only a hash is kept; it expires after 10 minutes or once used.
const SETUP_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ", SETUP_SECONDS = 600;
const normCode = c => String(c || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
export async function makeSetupCode(env) {
  await signingKey(env);   // make the signing key now, before any sign-in needs it
  const r = crypto.getRandomValues(new Uint8Array(12));
  const code = Array.from(r, x => SETUP_ALPHABET[x % 32]).join("").replace(/(.{4})(?!$)/g, "$1-");
  await env.PHYS.put("owner:setup", JSON.stringify({ hash: await sha256(normCode(code)), exp: Math.floor(Date.now() / 1000) + SETUP_SECONDS }), { expirationTtl: SETUP_SECONDS });
  return code;
}
async function setupValid(env, code) {
  const s = await env.PHYS.get("owner:setup", "json");
  return !!(s && s.hash && s.exp > Date.now() / 1000 && normCode(code) && same(await sha256(normCode(code)), s.hash));
}
export async function watchCards(env) {
  const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] }, cards = [];
  for (const goal of g.goals) if (goal.alerts) for (const c of goal.cards) if (typeof c.num === "number" && goal.missing.includes(c.num)) cards.push({ num: c.num, finish: c.finish, target: c.target, goal: goal.name, left: (goal.left && goal.left[c.num]) || 1 });
  return cards;
}

// Physical alerts for Swamp Watch (Dec 25): "any foil" cards of custom sets with physical alerts on that a copy in progress
// still needs (physical prices exist only for Base and Foil, so Serialized / Cracked Ice cards are left out), and whether
// the ApeFest promos are watched.
export async function physWatch(env) {
  const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] }, cards = [], promoCards = [];
  for (const goal of g.goals) if (goal.physAlerts) for (const c of goal.cards) if (goal.missing.includes(c.num)) {
    if (PROMO_NUM.test(String(c.num))) promoCards.push({ id: c.num, goal: goal.name });   // promos in a custom set
    else if (c.finish === "any") cards.push({ num: c.num, goal: goal.name });
  }
  return { cards, promoCards, promos: !!g.promoAlerts };
}

// Big-move alerts (Dec 26): the site sends which digital card/finishes Stephen needs (Main Collection gaps) and holds spares of
// (beyond the Main Collection), as "num|Base" / "num|Foil". Sorted and de-duplicated so an unchanged list never costs a write.
const CARE_KEY = /^([1-9]\d{0,2})\|(Base|Foil)$/;
export function cleanCares(c) {
  if (!c || typeof c !== "object") return null;
  const list = a => Array.isArray(a) && a.length <= 240 && a.every(k => CARE_KEY.test(String(k)) && Number(String(k).split("|")[0]) <= 120)
    ? [...new Set(a.map(String))].sort((x, y) => parseInt(x) - parseInt(y) || x.localeCompare(y)) : null;
  const need = list(c.need), spare = list(c.spare);
  return need && spare ? { need, spare } : null;
}
// Daily report (Dec 26): Stephen's holdings as his Swamp Swap page counts them, so the 6:30 am report knows his cards
// without reading his wallet (too heavy for a Worker run). Sent with the goals save, written only when it changes.
//   inv = { cards: [[num, [digital B, F, S, Ice], [physical B, F], [spare B, F, S, Ice]]…], promos: [[id, B, F]…],
//           sealed: [[id, count]…] }
const n99 = v => Number.isInteger(v) && v >= 0 && v <= 999;
export function cleanInv(v) {
  if (!v || typeof v !== "object" || !Array.isArray(v.cards) || v.cards.length > 120) return null;
  const cards = [];
  for (const r of v.cards) {
    if (!Array.isArray(r) || !Number.isInteger(r[0]) || r[0] < 1 || r[0] > 120) return null;
    const [d, p, s] = [r[1], r[2], r[3]];
    if (!Array.isArray(d) || d.length !== 4 || !d.every(n99) || !Array.isArray(p) || p.length !== 2 || !p.every(n99) || !Array.isArray(s) || s.length !== 4 || !s.every(n99)) return null;
    cards.push([r[0], d, p, s]);
  }
  const promos = Array.isArray(v.promos) ? v.promos.filter(r => Array.isArray(r) && PROMO_NUM.test(String(r[0])) && n99(r[1]) && n99(r[2])).map(r => [r[0], r[1], r[2]]) : [];
  const sealed = Array.isArray(v.sealed) ? v.sealed.filter(r => Array.isArray(r) && /^(booster-pack|booster-box|sealed-case|first-pull-pack)$/.test(String(r[0])) && n99(r[1])).map(r => [r[0], r[1]]) : [];
  return { cards, promos, sealed };
}

// For Swamp Watch: is the switch on, and which "num|Finish" keys to watch for floor drops (needed: Main Collection gaps plus
// custom set cards a copy still needs, "any foil" → Foil) and floor jumps (spares).
export async function bigWatch(env) {
  const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] };
  if (!g.bigAlerts) return { on: false, need: [], spare: [] };
  const need = new Map((g.cares && g.cares.need || []).map(k => [k, ["Main Collection – " + k.split("|")[1]]]));
  for (const goal of g.goals) for (const c of goal.cards) if (typeof c.num === "number" && goal.missing.includes(c.num) && c.finish === "any") {
    const k = c.num + "|Foil"; if (!need.has(k)) need.set(k, []); need.get(k).push(goal.name);
  }
  return { on: true, need: [...need].map(([key, why]) => ({ key, why })), spare: (g.cares && g.cares.spare) || [] };
}

// Auto agent, practice run (Dec 27): what the agent would be allowed to buy, for Swamp Watch. A card is on the list only if a
// custom set still needs it AND it has a Target (= his max price, in SOL); no Target = never bought. "Any foil" = Foil only:
// a first Serialized would go to the Main Collection (as every first copy does) without helping the set.
//   { on, since, needs: [{ key "num|Finish", gap (his first copy would go to the Main Collection), got (copies bought since the page
//     last counted his cards), sets: [{ goal, max, left }] }] }
const INV_FINS = ["Base", "Foil", "Serialized", "Cracked Ice 1/1"];
export async function practiceWatch(env) {
  const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] };
  if (!g.practice) return { on: false };
  const needs = new Map();
  for (const goal of g.goals) for (const c of goal.cards) {
    if (typeof c.num !== "number" || c.target == null || !goal.missing.includes(c.num)) continue;
    const fin = c.finish === "any" ? "Foil" : c.finish === "Ice" ? "Cracked Ice 1/1" : c.finish, key = c.num + "|" + fin;
    if (!needs.has(key)) needs.set(key, { key, gap: false, got: 0, sets: [] });
    needs.get(key).sets.push({ goal: goal.name, max: c.target, left: (goal.left && goal.left[c.num]) || 1 });
  }
  if (needs.size) {
    const rows = new Map(((g.inv && g.inv.cards) || []).map(r => [r[0], r]));
    const buys = mergeBuys(((await env.PHYS.get("owner:ledger:auto", "json")) || { auto: [] }).auto, ((await env.PHYS.get("owner:ledger:page", "json")) || { auto: [] }).auto).filter(e => g.invAt && e.date > g.invAt);
    for (const n of needs.values()) {
      const [num, fin] = n.key.split("|"), k = INV_FINS.indexOf(fin), r = rows.get(Number(num));
      n.gap = !!g.inv && !(r && ((r[1][k] || 0) + (k < 2 ? r[2][k] || 0 : 0)) > 0);
      n.got = buys.filter(e => e.num === Number(num) && e.finish === fin).length;
    }
  }
  return { on: true, since: g.practice, needs: [...needs.values()] };
}

export async function handleGoals(req, env, url, json, readBody) {
  const path = url.pathname;
  const setupOk = b => setupValid(env, b && b.setup);

  if (path === "/auth/options" && req.method === "POST") {
    const b = await readBody(req); if (!b) return json({ error: "bad body" }, 400);
    const challenge = await makeToken(env, b.purpose === "register" ? "r" : "l", CHALLENGE_SECONDS);
    const list = await creds(env);
    if (b.purpose === "register") {
      if (!(await setupOk(b)) && !(await signedIn(env, req))) return json({ error: "setup code" }, 403);
      const options = await generateRegistrationOptions({
        rpName: "Swamp Swap", rpID: env.RP_ID, userName: "Stitches", userDisplayName: "Stitches",
        userID: enc.encode("swamp-owner"), challenge, attestationType: "none",
        excludeCredentials: list.map(c => ({ id: c.id, transports: c.transports })),
        authenticatorSelection: { residentKey: "required", userVerification: "preferred" }
      });
      return json({ options, challenge });
    }
    if (!list.length) return json({ error: "no passkeys yet" }, 404);
    const options = await generateAuthenticationOptions({ rpID: env.RP_ID, challenge, userVerification: "preferred", allowCredentials: list.map(c => ({ id: c.id, transports: c.transports })) });
    return json({ options, challenge });
  }

  if ((path === "/auth/register" || path === "/auth/login") && req.method === "POST") {
    const b = await readBody(req); if (!b || !b.response || !b.challenge) return json({ error: "bad body" }, 400);
    const kind = path === "/auth/register" ? "r" : "l";
    // The browser returns our challenge base64url-encoded; it must be one we signed, unexpired, for this step
    const expectedChallenge = async ch => { try { return b64uStr(ch) === b.challenge && await checkToken(env, b.challenge, kind); } catch { return false; } };
    if (kind === "r") {
      if (!(await setupOk(b)) && !(await signedIn(env, req))) return json({ error: "setup code" }, 403);
      let v; try { v = await verifyRegistrationResponse({ response: b.response, expectedChallenge, expectedOrigin: env.ORIGIN, expectedRPID: env.RP_ID, requireUserVerification: false }); } catch (e) { return json({ error: "not verified" }, 400); }
      if (!v.verified) return json({ error: "not verified" }, 400);
      const c = v.registrationInfo.credential, list = await creds(env);
      if (!list.some(x => x.id === c.id)) list.push({ id: c.id, publicKey: b64u(c.publicKey), counter: c.counter, transports: c.transports || [], added: new Date().toISOString() });
      await env.PHYS.put("owner:creds", JSON.stringify(list));
      if (await setupOk(b)) await env.PHYS.put("owner:setup", "{}", { expirationTtl: 60 });   // the code is used up
      return json({ token: await makeToken(env, "s", SESSION_DAYS * 86400) });
    }
    const list = await creds(env), cred = list.find(x => x.id === b.response.id);
    if (!cred) return json({ error: "unknown passkey" }, 403);
    let v; try { v = await verifyAuthenticationResponse({ response: b.response, expectedChallenge, expectedOrigin: env.ORIGIN, expectedRPID: env.RP_ID, requireUserVerification: false, credential: { id: cred.id, publicKey: unb64u(cred.publicKey), counter: cred.counter, transports: cred.transports } }); } catch (e) { return json({ error: "not verified" }, 403); }
    if (!v.verified) return json({ error: "not verified" }, 403);
    if (v.authenticationInfo.newCounter > cred.counter) { cred.counter = v.authenticationInfo.newCounter; await env.PHYS.put("owner:creds", JSON.stringify(list)); }   // synced passkeys report 0: no write
    return json({ token: await makeToken(env, "s", SESSION_DAYS * 86400) });
  }

  if (path === "/auth/backup" && req.method === "POST") {
    if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
    const key = b64u(crypto.getRandomValues(new Uint8Array(24)));
    await env.PHYS.put("owner:backup", await sha256(key));
    return json({ key });
  }
  if (path === "/auth/key" && req.method === "POST") {
    const b = await readBody(req), saved = await env.PHYS.get("owner:backup");
    if (!b || !saved || !same(await sha256(String(b.key || "")), saved)) return json({ error: "wrong key" }, 403);
    return json({ token: await makeToken(env, "s", SESSION_DAYS * 86400) });
  }
  if (path === "/auth/me" && req.method === "GET") {
    if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
    return json({ ok: true, passkeys: (await creds(env)).length, backup: !!(await env.PHYS.get("owner:backup")) });
  }

  if (path === "/goals") {
    if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
    if (req.method === "GET") { const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [], updated: null }; return json(g, 200, { "Cache-Control": "no-store" }); }
    if (req.method === "PUT") {
      const b = await readBody(req, MAX_BODY); if (!b) return json({ error: "bad body" }, 400);
      const goals = cleanGoals(b.goals); if (!goals) return json({ error: "bad goals" }, 400);
      const prev = await env.PHYS.get("owner:goals", "json");
      const promoAlerts = typeof b.promoAlerts === "boolean" ? b.promoAlerts : !!(prev && prev.promoAlerts);   // ApeFest promo alerts (Dec 25)
      const bigAlerts = typeof b.bigAlerts === "boolean" ? b.bigAlerts : !!(prev && prev.bigAlerts);       // big-move alerts (Dec 26)
      const practice = typeof b.practice === "boolean" ? (b.practice ? (prev && prev.practice) || new Date().toISOString() : null) : (prev && prev.practice) || null;   // practice run: when it was switched on (Dec 27)
      const cares = b.cares === undefined ? (prev && prev.cares) || null : cleanCares(b.cares);
      if (b.cares !== undefined && !cares) return json({ error: "bad cares" }, 400);
      const inv = b.inv === undefined ? (prev && prev.inv) || null : cleanInv(b.inv);   // daily report (Dec 26)
      if (b.inv !== undefined && !inv) return json({ error: "bad inv" }, 400);
      const invChanged = JSON.stringify((prev && prev.inv) || null) !== JSON.stringify(inv);
      if (prev && JSON.stringify(prev.goals) === JSON.stringify(goals) && !!prev.promoAlerts === promoAlerts && !!prev.bigAlerts === bigAlerts && (prev.practice || null) === practice
        && JSON.stringify(prev.cares || null) === JSON.stringify(cares) && !invChanged) return json({ updated: prev.updated });   // unchanged: save a write
      const updated = new Date().toISOString(), invAt = invChanged ? updated : (prev && prev.invAt) || null;
      await env.PHYS.put("owner:goals", JSON.stringify({ goals, promoAlerts, bigAlerts, practice, cares, inv, invAt, updated }));
      return json({ updated });
    }
    return json({ error: "method" }, 405);
  }

  return null;
}
