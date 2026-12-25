// Swamp Swap physical-price snapshot (Dec 25, 2026).
// Runs on GitHub Actions with the floor-price snapshot. Reads MudwaterCards.com's free public price API (no key; "free
// with attribution", 200 requests an hour per IP; data "for showing to people: not for training AI models, and not for
// reselling as a feed") and writes physical.json next to index.html: each Swamp Origins card's physical value for Base
// and Foil (their value: median of 3+ printed sales, else blends, never above the cheapest copy across eBay US, BAYC P2P
// and Grimy's), the 8 ApeFest promos (with their pictures) and sealed products. About 10 requests per run, twice an hour;
// a failure keeps the previously published file.

import { writeFile } from "node:fs/promises";

const API = "https://mudwatercards.com/api/v1";
const OUT = process.argv[2] || "physical.json";
const UA = { "user-agent": "SwampSwap/1.0 (+https://swamp.onehundred8.com)", accept: "application/json" };

async function get(path) {
  const r = await fetch(`${API}${path}${path.includes("?") ? "&" : "?"}app=swamp-swap`, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} on ${path}`);
  return r.json();
}
const money = v => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null);
const FIN = { base: "Base", foil: "Foil" };

const p = await get("/prices");
const rows = (p.data || []).filter(r => r.set === "swamp-origins" && FIN[r.finish] && Number.isInteger(r.number) && r.number >= 1 && r.number <= 120);
if (rows.length < 200) { console.error(`Only ${rows.length} rows; keeping the previous physical.json.`); process.exit(1); }
const cards = {};
for (const r of rows) {
  const v = money(r.physical_value), low = money(r.physical_low);
  cards[`${r.number}|${FIN[r.finish]}`] = v == null && low == null ? null : { v, low, venue: r.physical_venue || null, basis: r.physical_basis || null, sold: money(r.physical_last_sold) };
}
const urls = Object.fromEntries(rows.filter(r => r.finish === "base" && typeof r.url === "string" && r.url.startsWith("https://mudwatercards.com/")).map(r => [r.number, r.url]));

// ApeFest 2026 promos (physical only, handed out at ApeFest; Dec 25, 2026): value per promo ("any" finish) and the
// small card picture MudwaterCards' API gives for it (there's no OpenSea art for these).
const promos = {};
for (const r of (p.data || []).filter(r => r.set === "apefest-2026")) {
  const id = String(r.id || "").split(":").pop(); if (!/^prm-0[1-8]$/.test(id)) continue;
  promos[id] = { name: String(r.name || "").slice(0, 60), rarity: r.rarity || null, v: money(r.physical_value), low: money(r.physical_low), venue: r.physical_venue || null, basis: r.physical_basis || null,
    url: typeof r.url === "string" && r.url.startsWith("https://mudwatercards.com/") ? r.url : null, thumb: null };
}
for (const id of Object.keys(promos)) {
  try { const c0 = await get(`/cards/${id}`), c = c0.data || c0, t = c.finishes && c.finishes.any && (c.finishes.any.thumb || c.finishes.any.image); if (typeof t === "string" && t.startsWith("https://mudwatercards.com/")) promos[id].thumb = t; }
  catch (e) { console.error(`${id} picture:`, e.message); }
}

let sealed = {};
try {
  const s = await get("/sealed");
  for (const x of s.data || []) {
    const ph = x.physical || {}, id = String(x.id || "").split(":").pop();
    if (!/^[a-z0-9-]{1,40}$/.test(id)) continue;
    const thumb = [x.thumb, x.image].find(t => typeof t === "string" && t.startsWith("https://mudwatercards.com/")) || null;
    sealed[id] = { name: String(x.name || id).slice(0, 60), v: money(ph.value && ph.value.usd), low: money(ph.lowest && ph.lowest.usd), venue: (ph.lowest && ph.lowest.venue) || null, url: typeof x.url === "string" && x.url.startsWith("https://mudwatercards.com/") ? x.url : null, thumb };
  }
} catch (e) { console.error("Sealed prices:", e.message); }

const priced = Object.values(cards).filter(c => c && c.v != null).length;
await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), as_of: (p.as_of && p.as_of.physical) || null, currency: "USD",
  source: "Prices by MudwaterCards.com", source_url: "https://mudwatercards.com/", cards, urls, promos, sealed }, null, 1) + "\n");
console.log(`Wrote ${OUT}: ${rows.length} card/finish rows, ${priced} with a physical value, ${Object.keys(promos).length} promos, ${Object.keys(sealed).length} sealed products.`);
