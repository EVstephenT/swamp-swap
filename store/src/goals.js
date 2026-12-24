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
//   GET  /watch          header X-Watch-Key              -> { cards: [{ num, finish, target, goal }] } for Swamp Watch
//
// Challenges and sessions are signed with SIGNING_KEY (HMAC), so they need no storage. Sessions last 30 days.
// Secrets (Cloudflare → swamp-store → Settings → Variables and Secrets): OWNER_SETUP, SIGNING_KEY, WATCH_KEY.
// Vars (wrangler.toml): RP_ID, ORIGIN.
import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from "@simplewebauthn/server";

const SESSION_DAYS = 30, CHALLENGE_SECONDS = 300, MAX_BODY = 65536, MAX_GOALS = 30, FINISHES = ["any", "Serialized", "Ice"];
const enc = new TextEncoder();
const b64u = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const strB64u = s => b64u(enc.encode(s));
const b64uStr = s => new TextDecoder().decode(unb64u(s));

async function hmac(env, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(env.SIGNING_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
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
      const num = Number(c && c.num);
      if (!Number.isInteger(num) || num < 1 || num > 120 || nums.has(num) || !FINISHES.includes(c.finish)) return null;
      const target = c.target == null || c.target === "" ? null : Number(c.target);
      if (target !== null && !(Number.isFinite(target) && target > 0 && target < 100000)) return null;
      nums.add(num); cards.push({ num, finish: c.finish, target });
    }
    const missing = Array.isArray(g.missing) ? [...new Set(g.missing.map(Number))].filter(n => nums.has(n)) : [];
    out.push({ id, name, alerts: !!g.alerts, cards, missing });
  }
  return out;
}

export async function handleGoals(req, env, url, json, readBody) {
  const path = url.pathname;
  const setupOk = async b => !!env.OWNER_SETUP && same(String((b && b.setup) || ""), env.OWNER_SETUP);
  if (!env.SIGNING_KEY) return json({ error: "not set up" }, 503);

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
      if (prev && JSON.stringify(prev.goals) === JSON.stringify(goals)) return json({ updated: prev.updated });   // unchanged: save a write
      const updated = new Date().toISOString();
      await env.PHYS.put("owner:goals", JSON.stringify({ goals, updated }));
      return json({ updated });
    }
    return json({ error: "method" }, 405);
  }

  if (path === "/watch" && req.method === "GET") {
    if (!env.WATCH_KEY || !same(req.headers.get("X-Watch-Key") || "", env.WATCH_KEY)) return json({ error: "no" }, 403);
    const g = (await env.PHYS.get("owner:goals", "json")) || { goals: [] }, cards = [];
    for (const goal of g.goals) if (goal.alerts) for (const c of goal.cards) if (goal.missing.includes(c.num)) cards.push({ num: c.num, finish: c.finish, target: c.target, goal: goal.name });
    return json({ cards, updated: g.updated || null }, 200, { "Cache-Control": "no-store" });
  }
  return null;
}
