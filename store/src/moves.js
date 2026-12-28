// Cards that left Stephen's wallet other than by an OpenSea sale (Dec 25, 2026). Swamp Watch sees them as OpenSea
// "transfer" events and sends them here with logMove (service binding only). A BAYC redemption (digital → physical)
// looks exactly like a move to another wallet, so each batch starts as "new" and Stephen marks it on the page:
//   new → redeemed ("on the way") → arrived (the page then adds the cards to his physical counts)
//   new → ignored (not a redemption) · new → traded (sent in a trade; the trade log marks it, Dec 26)
// KV owner:moves = { list: [ { id, to, time, items: [{ id, name, num|null, finish|null, pack }], status, redeemed, arrived, note } ] }
// One batch per destination address: a redemption's several lock transactions all go to the same order account.
import { signedIn } from "./goals.js";

const MAX_BATCHES = 300, MAX_ITEMS = 400;
const FIN = ["Base", "Foil", "Serialized", "Cracked Ice 1/1"];
const STATUS = ["new", "redeemed", "arrived", "ignored", "traded"];   // traded: sent in a trade (Dec 26)
const ADDR = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;   // Solana address (base58)
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function cleanItem(i) {
  if (!i || typeof i !== "object") return null;
  const id = String(i.id || ""), name = String(i.name || "").slice(0, 60), n = i.num == null ? null : Number(i.num);
  if (!ADDR.test(id) || (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 120))) return null;
  const finish = n === null ? null : FIN.includes(i.finish) ? i.finish : null;
  return { id, name, num: n, finish, pack: !!i.pack };
}

// From Swamp Watch: { to, time, items } — merged into that address's batch; returns how many items were new.
export async function logMove(env, m) {
  if (!m || typeof m !== "object" || !ADDR.test(String(m.to || "")) || !Array.isArray(m.items)) return 0;
  const time = Number(m.time); if (!Number.isInteger(time) || time < 1.7e9 || time > 4e9) return 0;
  const items = m.items.map(cleanItem); if (!items.length || items.some(i => !i)) return 0;
  const doc = (await env.PHYS.get("owner:moves", "json")) || { list: [] };
  let b = doc.list.find(x => x.to === m.to);
  if (!b) { b = { id: "r" + time.toString(36), to: m.to, time, items: [], status: "new", redeemed: null, arrived: null }; doc.list.push(b); }
  const have = new Set(b.items.map(i => i.id)); let added = 0;
  for (const i of items) {
    const old = b.items.find(x => x.id === i.id);
    if (old) { if (old.num == null && i.num != null) Object.assign(old, i); continue; }   // card details found later
    if (b.items.length >= MAX_ITEMS || have.has(i.id)) continue;
    b.items.push(i); have.add(i.id); added++;
  }
  doc.list.sort((x, y) => y.time - x.time); doc.list = doc.list.slice(0, MAX_BATCHES);
  await env.PHYS.put("owner:moves", JSON.stringify(doc));
  return added;
}

// GET /moves (signed in): the batches. PUT /moves { id, status, date }: Stephen's choice for one batch; { id, note }: his note on it.
export async function handleMoves(req, env, json, readBody) {
  if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
  const doc = (await env.PHYS.get("owner:moves", "json")) || { list: [] };
  if (req.method === "GET") return json({ list: doc.list }, 200, { "Cache-Control": "no-store" });
  if (req.method === "PUT") {
    const b = await readBody(req, 4096); if (!b) return json({ error: "bad body" }, 400);
    const x = doc.list.find(r => r.id === b.id);
    if (!x) return json({ error: "not found" }, 404);
    if (b.status === undefined && typeof b.note === "string") {
      const note = b.note.trim().slice(0, 500); if (note) x.note = note; else delete x.note;
      await env.PHYS.put("owner:moves", JSON.stringify(doc));
      return json({ ok: true, batch: x });
    }
    if (!STATUS.includes(b.status) || (b.date != null && !DAY.test(String(b.date)))) return json({ error: "bad change" }, 400);
    x.status = b.status;
    if (b.status === "new" || b.status === "ignored" || b.status === "traded") { x.redeemed = null; x.arrived = null; }
    if (b.status === "redeemed") { x.redeemed = b.date || x.redeemed || new Date(x.time * 1000).toISOString().slice(0, 10); x.arrived = null; }
    if (b.status === "arrived") { x.redeemed = x.redeemed || new Date(x.time * 1000).toISOString().slice(0, 10); x.arrived = b.date || new Date().toISOString().slice(0, 10); }
    await env.PHYS.put("owner:moves", JSON.stringify(doc));
    return json({ ok: true, batch: x });
  }
  return json({ error: "method" }, 405);
}
