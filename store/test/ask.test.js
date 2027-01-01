// Tests for POST /ask (Ask Swamp Swap) with a fake Claude API. Run: npm test (in store/).
import { handle } from "../src/index.js";
import { ASK_MODEL } from "../src/ask.js";
import { webcrypto as wc } from "node:crypto";

let fails = 0;
const check = (ok, msg, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) { fails++; if (detail !== undefined) console.log("       ", JSON.stringify(detail).slice(0, 400)); } };
const kv = () => { const m = new Map(); let writes = 0; return { m, get writes() { return writes; }, async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { writes++; m.set(k, v); } }; };
const env = { PHYS: kv(), RP_ID: "onehundred8.com", ORIGIN: "https://swamp.onehundred8.com" };
const call = async (method, path, body, token) => {
  const r = await handle(new Request("https://store.example" + path, { method, headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json().catch(() => null) };
};
const b64u = bytes => Buffer.from(bytes).toString("base64url");
async function session() {
  await call("POST", "/auth/options", { purpose: "login" });
  const key = await wc.subtle.importKey("raw", new TextEncoder().encode(env.PHYS.m.get("owner:signkey")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const body = `s.${Math.floor(Date.now() / 1000) + 3600}.${b64u(wc.getRandomValues(new Uint8Array(16)))}`;
  return body + "." + b64u(new Uint8Array(await wc.subtle.sign("HMAC", key, new TextEncoder().encode(body))));
}

const sent = [];
let reply = () => ({ status: 200, body: { model: ASK_MODEL, stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ verdict: "Yes.", tone: "good", table: { columns: ["A"], rows: [["1"]] }, notes: ["n"] }) }], usage: { input_tokens: 18000, output_tokens: 700 } } });
globalThis.fetch = async (url, opts) => {
  sent.push({ url: String(url), opts, body: JSON.parse(opts.body) });
  const r = reply(); return { ok: r.status < 400, status: r.status, json: async () => r.body };
};

const token = await session();
const ctx = { cards: [[61, "The Lowrider"]], mentions: [{ text: "lowrider", nums: [61], how: "name" }] };
console.log("Mudvisor (POST /ask)");
check((await call("POST", "/ask", { question: "q", context: ctx })).status === 401, "not signed in: 401");
let r = await call("POST", "/ask", { question: "q", context: ctx }, token);
check(r.status === 503 && r.body.error === "not set up" && sent.length === 0, "no key set yet: 503, Claude not called");
env.ANTHROPIC_API_KEY = "sk-test";
const w0 = env.PHYS.writes;
r = await call("POST", "/ask", { question: "Can I trade the Joyride for a lowrider?", context: ctx }, token);
const s = sent[0];
check(r.status === 200 && r.body.answer.verdict === "Yes." && r.body.usage.input === 18000 && r.body.usage.output === 700, "answer and token use come back", r.body);
check(s.url === "https://api.anthropic.com/v1/messages" && s.opts.headers.authorization === "Bearer sk-test" && s.opts.headers["anthropic-version"] === "2026-10-21", "Claude API: endpoint, Bearer key, version header");
check(s.body.model === "claude-sonnet-5-6" && s.body.output_config.format.type === "json_schema" && s.body.max_tokens === 8000 && s.body.output_config.effort === "low" && /lowrider/.test(s.body.messages[0].content) && /"The Lowrider"/.test(s.body.messages[0].content), "Sonnet, JSON schema output, question and data sent", s.body.model);
check(/never say a card doesn't exist/i.test(s.body.system) && /digital OR physical/.test(s.body.system) && /written by the OTHER person/.test(s.body.system), "instructions cover name matching, the Main Collection rule and pasted offers (who gives what)");
check(/You are Mudvisor/.test(s.body.system) && /Never call an asking price fair market value/.test(s.body.system) && /never add sold and asking prices into one total/.test(s.body.system) && /Give a range, not one number/.test(s.body.system), "pricing rules: sold and asking kept apart, a range, no asking price called FMV");
check(env.PHYS.writes === w0, "nothing saved");
check((await call("POST", "/ask", { question: "", context: ctx }, token)).status === 400 && (await call("POST", "/ask", { question: "x".repeat(2001), context: ctx }, token)).status === 400 && (await call("POST", "/ask", { question: "q" }, token)).status === 400 && (await call("POST", "/ask", "nope", token)).status === 400, "empty / too long question, no data, junk: 400");
check((await call("GET", "/ask", undefined, token)).status === 405, "GET: 405");
reply = () => ({ status: 400, body: { type: "error", error: { type: "billing_error", message: "credit balance too low" } } });
r = await call("POST", "/ask", { question: "q", context: ctx }, token);
check(r.status === 502 && r.body.error === "out of credits", "no credits left: clear error", r.body);
reply = () => ({ status: 200, body: { stop_reason: "max_tokens", content: [{ type: "text", text: '{"verdict": "Ye' }], usage: {} } });
check((await call("POST", "/ask", { question: "q", context: ctx }, token)).body.error === "answer too long", "cut-off answer: clear error");
reply = () => ({ status: 200, body: { stop_reason: "refusal", content: [], usage: {} } });
check((await call("POST", "/ask", { question: "q", context: ctx }, token)).status === 502, "refusal: 502");
console.log(fails ? `${fails} FAILED` : "all passed");
if (fails) process.exitCode = 1;
