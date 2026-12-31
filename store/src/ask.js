// Ask Swamp Swap (Dec 26, 2026): Stephen types a question in the private area; the site sends it with a compact summary
// of his collection and prices (built in his browser, so this Worker stays light on CPU); this passes both to Claude and
// returns a structured answer. Nothing is saved (no KV writes). Signed-in owner only.
//
//   POST /ask  body { question, context }  -> 200 { answer: { verdict, tone, table, notes }, usage, model }
//                                          -> 401 sign in · 400 bad body · 503 not set up · 502 Claude error
//
// Claude API (checked Dec 26, 2026 on platform.claude.com/docs): POST https://api.anthropic.com/v1/messages,
// Authorization: Bearer <Developer API key>, anthropic-version: 2026-10-21; JSON output via output_config.format
// (json_schema), returned in the text content block. The key is the Cloudflare secret ANTHROPIC_API_KEY, set by Stephen.
// Model: Sonnet (Stephen's choice).
import { signedIn } from "./goals.js";

export const ASK_MODEL = "claude-sonnet-5-6";
const API = "https://api.anthropic.com/v1/messages", VERSION = "2026-10-21";
const MAX_QUESTION = 2000, MAX_CONTEXT = 150000, MAX_TOKENS = 8000;   // thinking counts toward this: at 2000 a wide question ("propose some spares to add") was cut off (Dec 31)

const SYSTEM = `You answer questions for Stephen ("Stitches"), a collector of BAYC Mudwater cards (120 cards, numbered #1-#120,
in Base, Foil and Serialized finishes, plus 8 Cracked Ice 1/1s; digital on Solana, many also as physical cards) and the
8 ApeFest 2026 promo cards (PRM-01..PRM-08, physical only, Base and Foil; PRM-08 Foil only).

His rules:
- Main Collections: he keeps one full set of each: Main Collection – Base and – Foil (every card, digital OR physical counts),
  – Serialized (every card, digital), – Cracked Ice (the 8), – Promo Base and – Promo Foil (the ApeFest promos). Use these names.
- The goal is one full set of each; he trades or sells the rest. Only copies beyond the Main Collections are spares he can trade or sell ("spare" fields in the data already apply this rule).
- He builds custom sets from spares and sells copies (mostly physical, on Whatnot).

Data you get (JSON, built from his live Swamp Swap page): every card with his digital and physical counts, spares,
OpenSea floor in SOL (cheapest digital listing), and MudwaterCards.com physical values in USD; promos and sealed products;
his custom sets; the SOL to USD rate; and "mentions": card names found in his question with how they were matched.

How to answer:
- Use only the data given. Never invent a price, count or card. If something needed is missing, say so in a note.
- Card names in his question may be shortened, nicknamed, misspelled or missing "The" (e.g. "lowrider" = #61 The
  Lowrider). Use the mentions list and the card list. If a name could be two things (e.g. "Away Game" is card #37 and
  promo PRM-01), say which one you used and why, or ask. Never say a card doesn't exist without checking the full list.
- Trade offers are often pasted from a chat and written by the OTHER person: "I'm looking to trade X for Y" there
  means they give X and want Y from Stephen. Unless the question says Stephen wrote it, read it that way. If the
  direction is still unclear, start the verdict with which way you read it.
- For trades: check he has spares of what he'd give, compare values (physical USD values for physical trades, OpenSea
  floors for digital; say which you used), and give a clear verdict. Mention thin data (values from few sales).
- Show money as $12.34 and SOL as 0.54 SOL. Keep notes short and practical. This isn't financial advice; don't lecture.
- verdict: one or two sentences, the direct answer. tone: good / bad / mixed / info.
- table: the key numbers as columns + rows of short strings (empty columns and rows if a table doesn't help). At most 12
  rows: pick the ones that matter most and sum up the rest in a note.
- When he asks what to offer, propose spares that no custom set needs first, and say so if you suggest one that a set uses.
- notes: up to 6 short caveats or next steps.
- trade: for a trade question, the cards in the deal you recommend or that were asked about, from Stephen's side:
  gave = what Stephen gives, got = what he gets. num = card number as text ("60") or promo id ("prm-02"); finish =
  "Base", "Foil", "Serialized" or "Cracked Ice 1/1"; kind = "physical" or "digital" (promos are physical); qty. Empty
  arrays when it isn't a trade.`;

const TRADE_ITEM = { type: "object", properties: { num: { type: "string" }, finish: { type: "string" }, kind: { type: "string", enum: ["digital", "physical"] }, qty: { type: "integer" } }, required: ["num", "finish", "kind", "qty"], additionalProperties: false };
const SCHEMA = {
  type: "object",
  properties: {
    verdict: { type: "string" },
    tone: { type: "string", enum: ["good", "bad", "mixed", "info"] },
    table: {
      type: "object",
      properties: { columns: { type: "array", items: { type: "string" } }, rows: { type: "array", items: { type: "array", items: { type: "string" } } } },
      required: ["columns", "rows"], additionalProperties: false
    },
    notes: { type: "array", items: { type: "string" } },
    // Trade questions (Dec 26): the cards on each side, so Swamp Swap can pre-fill "Log this trade"
    trade: { type: "object", properties: { gave: { type: "array", items: TRADE_ITEM }, got: { type: "array", items: TRADE_ITEM } }, required: ["gave", "got"], additionalProperties: false }
  },
  required: ["verdict", "tone", "table", "notes", "trade"],
  additionalProperties: false
};

export async function handleAsk(req, env, json) {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!(await signedIn(env, req))) return json({ error: "sign in" }, 401);
  if (!env.ANTHROPIC_API_KEY) return json({ error: "not set up" }, 503);
  const t = await req.text();
  if (t.length > MAX_CONTEXT + MAX_QUESTION + 1000) return json({ error: "too big" }, 400);
  let b; try { b = JSON.parse(t); } catch { return json({ error: "bad body" }, 400); }
  const question = String((b && b.question) || "").trim();
  if (!question || question.length > MAX_QUESTION || !b.context || typeof b.context !== "object") return json({ error: "bad body" }, 400);
  let r;
  try {
    r = await fetch(API, {
      method: "POST",
      headers: { authorization: "Bearer " + env.ANTHROPIC_API_KEY, "anthropic-version": VERSION, "content-type": "application/json" },
      body: JSON.stringify({
        model: ASK_MODEL, max_tokens: MAX_TOKENS, system: SYSTEM,
        messages: [{ role: "user", content: `Data:\n${JSON.stringify(b.context)}\n\nQuestion:\n${question}` }],
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } }
      })
    });
  } catch (e) { return json({ error: "claude unreachable" }, 502); }
  let j; try { j = await r.json(); } catch { j = null; }
  if (!r.ok) {
    const type = j && j.error && j.error.type;
    return json({ error: r.status === 402 || type === "billing_error" ? "out of credits" : r.status === 429 ? "busy" : "claude error", status: r.status, type: type || null }, 502);
  }
  if (!j || j.stop_reason === "refusal") return json({ error: "no answer" }, 502);
  const text = (j.content || []).filter(c => c && c.type === "text").map(c => c.text).pop();
  let answer; try { answer = JSON.parse(text); } catch { return json({ error: j.stop_reason === "max_tokens" ? "answer too long" : "bad answer" }, 502); }
  const u = j.usage || {};
  return json({ answer, model: j.model || ASK_MODEL, usage: { input: u.input_tokens || 0, output: u.output_tokens || 0 } }, 200, { "Cache-Control": "no-store" });
}
