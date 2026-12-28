// Tests for moves (cards leaving Stephen's wallet; redemptions): logMove from Swamp Watch, GET/PUT /moves. Run: npm test.
import { handle } from "../src/index.js";
import { logMove } from "../src/moves.js";
import { webcrypto as wc } from "node:crypto";

let fails = 0;
const check = (ok, msg, detail) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) { fails++; if (detail !== undefined) console.log("       ", JSON.stringify(detail).slice(0, 300)); } };
const kv = () => { const m = new Map(); return { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } }; };
const env = { PHYS: kv(), RP_ID: "onehundred8.com", ORIGIN: "https://swamp.onehundred8.com" };
const call = async (method, path, body, token) => {
  const r = await handle(new Request("https://store.example" + path, { method, headers: Object.assign({ "Content-Type": "application/json" }, token ? { Authorization: "Bearer " + token } : {}), body: body === undefined ? undefined : JSON.stringify(body) }), env);
  return { status: r.status, body: await r.json().catch(() => null) };
};
// A session token made the way the store makes them (it signs with its own key, kept in KV)
const b64u = bytes => Buffer.from(bytes).toString("base64url");
async function session() {
  await call("POST", "/auth/options", { purpose: "login" });   // makes the store's signing key
  const key = await wc.subtle.importKey("raw", new TextEncoder().encode(env.PHYS.m.get("owner:signkey")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const body = `s.${Math.floor(Date.now() / 1000) + 3600}.${b64u(wc.getRandomValues(new Uint8Array(16)))}`;
  return body + "." + b64u(new Uint8Array(await wc.subtle.sign("HMAC", key, new TextEncoder().encode(body))));
}


const O = "J2dAPPMJuGu1HSvyMTi2AC6eZzHNV8pgnsqFu7MKHXDF", W2 = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const it = (id, num, finish, name = "Card", pack = false) => ({ id, num, finish, name, pack });
const A = "Aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1", B = "Bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb2", C = "Cccccccccccccccccccccccccccccccccccccccccc3", P = "Pppppppppppppppppppppppppppppppppppppppppp4";
console.log("logMove (from Swamp Watch)");
check(await logMove(env, { to: O, time: 1798217982, items: [it(A, 9, "Base", "The Skipper"), it(B, 42, "Foil", "Lion Dance")] }) === 2, "logs 2 items to the order account");
check(await logMove(env, { to: O, time: 1798218002, items: [it(B, 42, "Foil"), it(P, null, null, "Mudwater Pack", true)] }) === 1, "a later lock transaction to the same address joins the batch (no duplicates)");
check(await logMove(env, { to: W2, time: 1798300000, items: [it(C, null, null, "Lion Dance")] }) === 1, "a move to another address is its own batch");
check(await logMove(env, { to: W2, time: 1798300000, items: [it(C, 42, "Base", "Lion Dance")] }) === 0, "card details found later fill in the item");
check(await logMove(env, { to: "bad", time: 1798300000, items: [it(A, 9, "Base")] }) === 0 && await logMove(env, { to: O, time: 1798300000, items: [it("x", 9, "Base")] }) === 0 && await logMove(env, { to: O, time: 1798300000, items: [it(A, 130, "Base")] }) === 0, "bad moves refused (address, item id, card)");
let doc = JSON.parse(env.PHYS.m.get("owner:moves"));
check(doc.list.length === 2 && doc.list[0].to === W2 && doc.list[1].items.length === 3 && doc.list[1].status === "new" && doc.list[0].items[0].num === 42, "2 batches, newest first; order account has 3 items, status new", doc.list);
console.log("/moves (page)");
check((await call("GET", "/moves")).status === 401, "signed out: refused");
const tok = await session();
const g = await call("GET", "/moves", undefined, tok);
check(g.status === 200 && g.body.list.length === 2, "signed in: lists the batches");
const rid = doc.list[1].id;
let r = await call("PUT", "/moves", { id: rid, status: "redeemed", date: "2026-12-25" }, tok);
check(r.status === 200 && r.body.batch.status === "redeemed" && r.body.batch.redeemed === "2026-12-25", "mark redeemed", r.body);
r = await call("PUT", "/moves", { id: rid, status: "arrived", date: "2026-12-30" }, tok);
check(r.body.batch.status === "arrived" && r.body.batch.arrived === "2026-12-30" && r.body.batch.redeemed === "2026-12-25", "mark arrived (keeps redeemed date)");
r = await call("PUT", "/moves", { id: rid, status: "redeemed" }, tok);
check(r.body.batch.status === "redeemed" && r.body.batch.arrived === null, "undo arrived");
check((await call("PUT", "/moves", { id: doc.list[0].id, status: "ignored" }, tok)).body.batch.status === "ignored", "mark not a redemption");
check((await call("PUT", "/moves", { id: doc.list[0].id, status: "traded" }, tok)).body.batch.status === "traded", "mark as sent in a trade (Dec 26)");
await call("PUT", "/moves", { id: doc.list[0].id, status: "ignored" }, tok);
check((await call("PUT", "/moves", { id: rid, status: "gone" }, tok)).status === 400 && (await call("PUT", "/moves", { id: "nope", status: "new" }, tok)).status === 404 && (await call("PUT", "/moves", { id: rid, status: "arrived", date: "soon" }, tok)).status === 400, "bad changes refused");
await logMove(env, { to: O, time: 1798400000, items: [it("Dddddddddddddddddddddddddddddddddddddddddd5", 5, "Foil")] });
doc = JSON.parse(env.PHYS.m.get("owner:moves"));
check(doc.list.find(x => x.id === rid).status === "redeemed" && doc.list.find(x => x.id === rid).items.length === 4, "new items logged later keep Stephen's choice");
{ const put = b => call("PUT", "/moves", b, tok), rec = () => JSON.parse(env.PHYS.m.get("owner:moves")).list.find(x => x.id === rid), was = rec().status;
  await put({ id: rid, note: "  for the Whatnot show " }); check(rec().note === "for the Whatnot show" && rec().status === was, "a note is saved without changing the status", rec());
  await put({ id: rid, status: was, date: "2026-12-20" }); check(rec().note === "for the Whatnot show", "changing the status keeps the note");
  await put({ id: rid, note: "" }); check(!("note" in rec()), "an empty note removes it"); }
console.log(fails ? `${fails} failed` : "all passed"); if (fails) process.exit(1);
