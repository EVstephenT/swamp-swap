// Swamp Swap physical-card store (Cloudflare Worker + KV).
//
//   GET  /p/<wallet>         -> 200 { marks, updated } | 404 { error: "none" }      anyone can read (Stephen, Dec 12, 2026)
//   PUT  /p/<wallet>         body { marks }, header X-Edit-Code (not needed for the first save)
//                            -> 201 { code, updated } on the first save (the new edit code; shown once to the browser)
//                            -> 200 { updated } after that, only with the right edit code, else 403
//   POST /p/<wallet>/verify  body { code } -> 200 { ok: true } | 403
//   /auth/*, /goals          -> the owner's private goals and passkey sign-in (see goals.js)
//   /ledger                  -> the owner's private profit & loss ledger (see ledger.js)
//   /history                 -> his wallet history: packs, rips, sends and receives, signed in only (see history.js)
//   /moves                   -> cards that left the owner's wallet (redemptions; see moves.js)
//   GET /report, POST /report/run -> the daily market report (report.js; written by the 6:30 am Pacific cron)
//   POST /ask                -> Ask Swamp Swap: the owner's question + data to Claude, answer back, nothing saved (ask.js)
//
// marks = { "<card number 1-120>": { "b": physical Base copies, "f": physical Foil copies },
//           "prm-01".."prm-08": { "b": Base, "f": Foil } (ApeFest 2026 promo cards, physical only; Dec 25, 2026;
//                                 saves from the first hours have a single count "a", read as Base, PRM-08 as Foil),
//           "sl-booster-pack" | "sl-booster-box" | "sl-sealed-case" | "sl-first-pull-pack": { "a": count } (sealed products) },
//           counts 0-99.
// Only a SHA-256 hash of each edit code is stored. Nobody can recover a lost code, including us.

import { handleGoals } from "./goals.js";
import { handleLedger } from "./ledger.js";
import { handleHistory } from "./history.js";
import { handleMoves } from "./moves.js";
import { handleAsk } from "./ask.js";
import { handleReport } from "./report.js";

const WALLET = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";   // no 0/O/1/I, so codes are easy to read and type
const MAX_BODY = 8192, MAX_COPIES = 99, CARDS = 120, PROMO = /^(prm-0[1-8]|sl-(booster-pack|booster-box|sealed-case|first-pull-pack))$/;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Edit-Code, Authorization",
  "Access-Control-Max-Age": "86400"
};

export default {
  async fetch(req, env) {
    try { return await handle(req, env); }
    catch (e) { return json({ error: "server" }, 500); }
  }
};

export async function handle(req, env) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  if (url.pathname === "/ledger" || url.pathname === "/ledger/buys") return handleLedger(req, env, json, readBody);
  if (url.pathname === "/history") return handleHistory(req, env, json, readBody);
  if (url.pathname === "/moves") return handleMoves(req, env, json, readBody);
  if (url.pathname === "/ask") return handleAsk(req, env, json);
  if (url.pathname === "/report" || url.pathname === "/report/run") return handleReport(req, env, url, json);
  if (/^\/(auth\/|goals$)/.test(url.pathname)) { const r = await handleGoals(req, env, url, json, readBody); if (r) return r; return json({ error: "not found" }, 404); }
  const m = url.pathname.match(/^\/p\/([^/]+)(\/verify)?\/?$/);
  if (!m) return json({ error: "not found" }, 404);
  const wallet = m[1];
  if (!WALLET.test(wallet)) return json({ error: "bad wallet" }, 400);
  const key = "p:" + wallet, rec = await env.PHYS.get(key, "json");

  if (m[2]) {   // /verify
    if (req.method !== "POST") return json({ error: "method" }, 405);
    const body = await readBody(req); if (!body) return json({ error: "bad body" }, 400);
    if (!rec) return json({ error: "none" }, 404);
    return (await codeOk(wallet, body.code, rec)) ? json({ ok: true }) : json({ error: "wrong code" }, 403);
  }
  if (req.method === "GET") {
    if (!rec) return json({ error: "none" }, 404, { "Cache-Control": "no-store" });
    return json({ marks: rec.marks, updated: rec.updated }, 200, { "Cache-Control": "no-store" });
  }
  if (req.method === "PUT") {
    const body = await readBody(req); if (!body) return json({ error: "bad body" }, 400);
    const marks = cleanMarks(body.marks); if (!marks) return json({ error: "bad marks" }, 400);
    const updated = new Date().toISOString();
    if (!rec) {
      const code = newCode();
      await env.PHYS.put(key, JSON.stringify({ marks, hash: await hashCode(wallet, code), created: updated, updated }));
      return json({ code, updated }, 201);
    }
    if (!(await codeOk(wallet, req.headers.get("X-Edit-Code"), rec))) return json({ error: "wrong code" }, 403);
    if (JSON.stringify(marks) === JSON.stringify(rec.marks)) return json({ updated: rec.updated });   // nothing changed: save a write
    await env.PHYS.put(key, JSON.stringify({ ...rec, marks, updated }));
    return json({ updated });
  }
  return json({ error: "method" }, 405);
}

// Keep only valid card numbers and whole-number counts 1-99, sorted by card number, so the same marks always look the same.
export function cleanMarks(marks) {
  if (!marks || typeof marks !== "object" || Array.isArray(marks)) return null;
  const out = {};
  for (const [k, v] of Object.entries(marks)) {
    const n = Number(k), promo = PROMO.test(k);
    if (!promo && (!Number.isInteger(n) || n < 1 || n > CARDS || String(n) !== k)) return null;
    if (!v || typeof v !== "object") return null;
    const e = {};
    for (const f of !promo ? ["b", "f"] : k.startsWith("sl-") ? ["a"] : ["b", "f", "a"]) {   // promos: Base/Foil ("a" = older single count)
      const c = v[f] ?? 0;
      if (!Number.isInteger(c) || c < 0 || c > MAX_COPIES) return null;
      if (c) e[f] = c;
    }
    if (Object.keys(e).length) out[promo ? k : n] = e;
  }
  const SL = ["sl-booster-pack", "sl-booster-box", "sl-sealed-case", "sl-first-pull-pack"];
  const key = k => k.startsWith("sl-") ? 2000 + SL.indexOf(k) : PROMO.test(k) ? 1000 + Number(k.slice(4)) : Number(k);   // cards, promos, sealed
  return Object.fromEntries(Object.entries(out).sort((a, b) => key(a[0]) - key(b[0])));
}

export const normCode = c => String(c || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  const s = [...bytes].map(b => CODE_ALPHABET[b % 32]).join("");   // 256 is a multiple of 32, so every character is equally likely
  return s.slice(0, 4) + "-" + s.slice(4, 8) + "-" + s.slice(8);
}
async function hashCode(wallet, code) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(wallet + ":" + normCode(code)));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}
async function codeOk(wallet, code, rec) {
  if (!normCode(code)) return false;
  return (await hashCode(wallet, code)) === rec.hash;
}
async function readBody(req, max = MAX_BODY) {
  const t = await req.text();
  if (t.length > max) return null;
  try { const j = JSON.parse(t); return j && typeof j === "object" ? j : null; } catch { return null; }
}
function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...CORS, ...extra } });
}
