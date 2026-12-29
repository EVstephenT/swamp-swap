// Buy on OpenSea (Dec 27, 2026): Buy button on selected cards → live prices → approve in Phantom. Everything is pretend: a
// fake OpenSea, a fake Solana network and a fake Phantom. The purchase itself is built by the real solana-web3.js the site
// ships, and the test reads it back byte by byte: right card, right price, only his signature.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const { sleep, nftsFrom, loadFixture, fakeFetch, fakeStore, fakePasskey, open, html, check, done } = require("./lib");
const LIB = fs.readFileSync(path.join(__dirname, "..", "solana-web3.js"), "utf8");
const ME = "jEBVh4phvLa13TZJorPaBdCEVeZR3F59eqaoVu5GrmY", OTHER = "6tDSef8wGWnjepqtAcP7QtCSYTRtKmggsJ1Hm4tfwdXY", MARKET = "7Aru291A64wrTkUDaRv6HqxVBre6ivXWL94cUoCtQF9V", CB = "ComputeBudget111111111111111111111111111111";
const wa = nftsFrom(loadFixture()[0]), prices = {}, items = {};
for (let n = 1; n <= 120; n++) { prices[n + "|Base"] = 0.02; prices[n + "|Foil"] = 0.4; }
const A58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const dec = s => { let n = 0n; for (const c of s) n = n * 58n + BigInt(A58.indexOf(c)); return Buffer.from(n.toString(16).padStart(64, "0"), "hex"); };
const enc = b => { let n = BigInt("0x" + Buffer.from(b).toString("hex")), s = ""; while (n) { s = A58[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = "1" + s; } return s; };
const addr = seed => enc(crypto.createHash("sha256").update(seed).digest());
const le = v => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(v)); return b.toString("hex"); };

(async () => {
  check(html.includes('libHash: "sha384-' + crypto.createHash("sha384").update(LIB).digest("base64") + '"'), "the purchase code file matches the fingerprint in the page");
  check(/cp index\.html qrcode\.js solana-web3\.js /.test(fs.readFileSync(path.join(__dirname, "..", ".github/workflows/update-prices.yml"), "utf8")), "it's published with the site");

  // The pretend world. listings: "num|Finish" → [{ price (SOL), asset, maker, … }]
  const world = { listings: {}, owner: {}, balance: 5e9, tamper: null, rpc: [], steps: 0, gone: new Set(), simExtra: 15000 };
  const byAsset = {};
  const list = (num, fin, ...ls) => { world.listings[num + "|" + fin] = ls.map((l, i) => { const o = { asset: addr(`${num}${fin}${i}`), id: `order${num}${fin}${i}`, maker: OTHER, ...l }; world.owner[o.asset] = OTHER; byAsset[o.asset] = o; return o; }); };
  const base = fakeFetch({ wallets: { [ME]: wa }, prices, items }), J = (b, status = 200) => ({ ok: status < 300, status, json: async () => b });
  const acct = a => ({ data: [Buffer.concat([Buffer.from([1]), dec(world.owner[a]), Buffer.alloc(10)]).toString("base64"), "base64"], lamports: 1 });
  const parse = b64 => { const r = Buffer.from(b64, "base64"); let o = 1 + 64 * r[0]; const nSig = r[o], nK = r[o + 3]; o += 4; const keys = []; for (let i = 0; i < nK; i++, o += 32) keys.push(enc(r.subarray(o, o + 32))); o += 32; const n = r[o++], ins = []; for (let i = 0; i < n; i++) { const prog = keys[r[o++]], k = r[o++], ks = []; for (let j = 0; j < k; j++) ks.push(keys[r[o++]]); const len = r[o++]; ins.push({ prog, keys: ks, data: r.subarray(o, o + len).toString("hex") }); o += len; } return { sigs: r[0], signers: keys.slice(0, nSig), ins, asset: ins[2].keys[3], price: Number(Buffer.from(ins[2].data, "hex").readBigUInt64LE(8)) }; };
  const net = async (u, o = {}) => {
    if (typeof u === "string" && u.includes("coingecko")) return J({ solana: { usd: 50 } });
    if (typeof u === "string" && u.includes("publicnode")) {
      const { method, params: p } = JSON.parse(o.body); world.rpc.push(method); const R = value => J({ result: { value } });
      if (method === "getBalance") return R(world.balance);
      if (method === "getLatestBlockhash") return R({ blockhash: addr("block") });
      if (method === "getMultipleAccounts") return R(p[0].map(acct));
      if (method === "getSignatureStatuses") return R(p[0].map(s => (world.status || {})[s] || null));
      if (method === "simulateTransaction") { const t = parse(p[0]); if (world.gone.has(t.asset)) return R({ err: { InstructionError: [2, { Custom: 6105 }] }, accounts: null }); const a = acct(t.asset); if (!world.noDeliver) a.data[0] = Buffer.concat([Buffer.from([1]), dec(ME), Buffer.alloc(10)]).toString("base64"); return R({ err: null, accounts: [{ lamports: world.balance - t.price - world.simExtra }, a] }); }
      throw new Error("unexpected " + method);
    }
    if (typeof u === "string" && u.includes("/fulfillment/actions")) {
      world.steps++; const b = JSON.parse(o.body), l = Object.values(byAsset).find(x => x.id === b.listing.hash), k = (pubkey, isSigner, isWritable) => ({ pubkey, ...(isSigner ? { isSigner } : {}), ...(isWritable ? { isWritable } : {}) });
      const j = { steps: [{ svmBuyItemsAction: { transaction: { from: { value: b.fulfiller.address }, instructions: [{ programId: CB, data: "0350c3000000000000" }, { programId: CB, data: "02400d030000000000" },
        { programId: MARKET, data: "a9e357ff4c56ff19" + le(Math.round(l.price * 1e9)), keys: [k(addr("s")), k(addr("fee"), 0, true), k(addr("ls"), 0, true), k(l.asset, 0, true), k(addr("col")), k(ME), k(ME, true, true), k(l.maker, 0, true)] }] } } }] };
      if (world.tamper) world.tamper(j.steps[0].svmBuyItemsAction, j); return J(j);
    }
    if (typeof u === "string" && u.includes("/best")) { const t = JSON.parse(new URL(u).searchParams.get("traits")), ls = world.listings[t[0].value + "|" + t[1].value];
      if (ls) return J({ listings: ls.map(l => ({ protocol_address: MARKET, status: "ACTIVE", asset: { identifier: l.asset }, svm_order: { id: l.id, maker: l.maker }, price: { current: { currency: "SOL", decimals: 9, value: String(Math.round(l.price * 1e9)) } } })) }); }
    return base(u, o);
  };
  const ph = { isPhantom: true, on: ME, calls: [], mode: "ok", async connect() { if (ph.mode === "noconnect") throw Object.assign(new Error("x"), { code: 4001 }); return { publicKey: { toString: () => ph.on } }; },
    async signAndSendAllTransactions(txs) { const ts = txs.map(t => parse(Buffer.from(t.serialize({ requireAllSignatures: false, verifySignatures: false })).toString("base64"))); ph.calls.push(ts);
      if (ph.mode === "reject") throw Object.assign(new Error("x"), { code: 4001 }); if (ph.mode === "crash") throw new Error("popup closed");
      ts.forEach(t => { if (!(ph.miss || []).includes(t.asset)) world.owner[t.asset] = ME; }); return { signatures: ts.map(t => "sig" + t.asset) }; } };

  const st = await fakeStore("https://store.test"), pk = fakePasskey();
  const p = await open(`https://x.test/swap/?signin&c=${ME}`, { fetch: st.wrap(net), store: st.url, passkey: pk }).ready(1300);
  const $ = s => p.d.querySelector(s), ev = x => JSON.parse(p.w.eval(`JSON.stringify(${x})`)), click = s => { const e = $(s); if (!e) throw new Error("missing " + s); e.click(); }, txt = e => e ? e.textContent.replace(/\s+/g, " ").trim() : "";
  p.w.TextEncoder = p.w.TextEncoder || TextEncoder; p.w.TextDecoder = p.w.TextDecoder || TextDecoder; p.w.eval(LIB + ";window.solanaWeb3 = solanaWeb3;"); p.w.eval("BUY.wait = 600; BUY.poll = 60;");
  check(!$("#gBuy") && !$("#repBuy"), "not signed in: no Buy button anywhere");
  click("#ctab-goals"); click("#gSignIn"); await sleep(200); $("#gSetupIn").value = await st.setupCode(); click("#gSetupGo"); await sleep(600);
  const [a, b, c, d2, e2] = ev(`DATA.cards.map(c => c.number).filter(n => gOwned({ num: n, finish: "any" }) === 0)`);
  p.w.eval(`{ const g = { id: gNewId(), alerts: false, name: "Skulls", cards: ${JSON.stringify([a, b, c, d2, e2])}.map(num => ({ num, finish: "any", target: null })) }; gCopiesOf(g); state.g.list.push(g); state.g.open = g.id; renderGoals(); }`); await sleep(100);
  const tick = (...n) => n.forEach(x => { const el = $(`[data-gpick="${x}"]`); if (!el.checked) el.click(); }), box = () => $("#buyBox"), row = n => [...p.d.querySelectorAll(".buyrow")].find(r => txt(r).includes(`#${n} `));
  const openBuy = async () => { click("#gBuy"); await sleep(250); }, until = async f => { for (let i = 0; i < 60 && !f(); i++) await sleep(50); }, settled = () => until(() => !ev("!!(state.buy && state.buy.busy)"));

  console.log("review with live prices");
  list(a, "Foil", { price: 0.39, maker: ME }, { price: 0.4 }); list(b, "Foil", { price: 0.5 }); list(c, "Foil"); list(d2, "Foil", { price: 0.3 }); list(e2, "Foil", { price: 0.4 });
  p.w.eval(`[${[a, b, c, d2, e2]}].forEach(n => { if (buyGap(n, "Foil")) state.C.cards.get(n) ? state.C.cards.get(n).Foil = 1 : state.C.cards.set(n, { Foil: 1 }); })`);   // Main Collection covered for these; the gap case has its own part below
  tick(a, b, c, d2);
  check(txt($("#gBuy")) === "Buy 4 on OpenSea", "selected 4 cards: Buy 4 on OpenSea", txt($("#gPickBar")));
  await openBuy();
  check(row(a).querySelector("input").checked && /0\.4000 SOL/.test(txt(row(a))), "his own cheaper listing is skipped; the next one is used", txt(row(a)));
  check(!row(b).querySelector("input").checked && /Went up from 0\.4000/.test(txt(row(b))), "price went up: shown and unticked");
  check(row(c).querySelector("input").disabled && /No longer listed/.test(txt(row(c))), "no longer listed: can't be ticked");
  check(row(d2).querySelector("input").checked && /Down from/.test(txt(row(d2))), "price went down: ticked, shown");
  check(/0\.7000 SOL ≈ \$35/.test(txt($(".buytot"))), "total 0.70 SOL ≈ $35 for the two ticked", txt($(".buytot")));
  check($("#buyGo").disabled && /Phantom isn't in this browser/.test(txt($("#buyWhy"))), "no Phantom here: says so, button off");
  p.w.phantom = { solana: ph };

  check(/Your wallet: 5\.00 SOL ≈ \$250/.test(txt($("#gPickBar"))), "total bar shows his SOL balance", txt($("#gPickBar")));
  check(/In your wallet5\.00 SOL ≈ \$250/.test(txt($(".buybal"))), "so does the review", txt($(".buybal")));

  console.log("limits");
  const max = v => { $("#buyMax").value = v; $("#buyMax").dispatchEvent(new p.w.Event("input", { bubbles: true })); };
  max("30"); check($("#buyGo").disabled && /over your \$30\.00 maximum/.test(txt($("#buyWhy"))), "over his maximum: button off");
  max("40"); check(!$("#buyGo").disabled && $("#buyWhy").hidden, "under it: button on");
  p.w.eval("state.buy.balance = 1e8; renderBuy()"); check($("#buyGo").disabled && /Not enough SOL/.test(txt($("#buyWhy"))), "not enough SOL: button off"); p.w.eval("state.buy.balance = 5e9; renderBuy()");

  console.log("nothing goes out unless it's right");
  ph.on = OTHER; click("#buyGo"); await settled(); check(/Switch it to jEBV…GrmY/.test(txt($("#buyWhy"))) && !ph.calls.length && !world.steps, "wrong wallet in Phantom: stops before anything is made"); ph.on = ME;
  const T = { "a higher price": s => { s.transaction.instructions[2].data = "a9e357ff4c56ff19" + le(9e8); }, "a different card": s => { s.transaction.instructions[2].keys[3].pubkey = addr("zzz"); }, "an extra transfer": s => { s.transaction.instructions.push({ programId: "11111111111111111111111111111111", data: "02000000", keys: [] }); }, "another signer": s => { s.transaction.instructions[2].keys[7].isSigner = true; }, "another buyer": s => { s.transaction.from.value = OTHER; }, "an extra step": (s, j) => { j.steps.push({}); } };
  for (const [name, f] of Object.entries(T)) { world.tamper = f; click("#buyGo"); await settled(); check(!ph.calls.length && /didn't match what you reviewed/.test(txt(row(a))), `OpenSea sends ${name}: refused, Phantom never asked`, txt(row(a))); click("#buyClose"); await openBuy(); }
  world.tamper = null; world.simExtra = 5e7; click("#buyGo"); await settled(); check(!ph.calls.length && /rehearsal cost more/.test(txt(row(a))), "rehearsal costs more than the price: refused"); world.simExtra = 15000; click("#buyClose"); await openBuy();
  world.noDeliver = true; click("#buyGo"); await settled(); check(!ph.calls.length && /didn't reach your wallet/.test(txt(row(a))), "card wouldn't reach his wallet: refused"); world.noDeliver = false; click("#buyClose"); await openBuy();
  ph.mode = "reject"; click("#buyGo"); await settled(); check(ph.calls.length === 1 && /You cancelled in Phantom\. Nothing was bought/.test(txt($("#buyWhy"))) && $("#buyGo") && !$("#buyGo").disabled, "cancelled in Phantom: nothing bought, can try again"); ph.mode = "ok";

  console.log("buying");
  world.gone.add(world.listings[a + "|Foil"][1].asset); ph.calls.length = 0; p.w.eval("buyGo(); buyGo();"); await settled();
  check(ph.calls.length === 1 && ph.calls[0].length === 1, "double tap: asked once; the card that just sold was left out", ph.calls.map(x => x.length));
  const t = ph.calls[0][0]; check(t.asset === world.listings[d2 + "|Foil"][0].asset && t.price === 3e8 && t.signers.join() === ME && t.ins.length === 3 && t.ins[2].prog === MARKET, "Phantom got exactly the reviewed purchase: that card, 0.30 SOL, only his signature");
  check(/Bought 1 card/.test(txt($("#buyTitle"))) && /✓ Bought/.test(txt(row(d2))) && /No longer for sale/.test(txt(row(a))) && /0\.3000 SOL/.test(txt($(".buytot"))), "result: 1 bought, 1 not, spent 0.30 SOL", txt(box()));
  const left = ev("[...state.g.picks]").map(k => +k.split("|")[1]); check(!left.includes(d2) && left.includes(a), "bought card unticked in the custom set; the missed one stays ticked");
  click("#buyClose"); await sleep(400); check(!box() && !p.d.body.classList.contains("buying"), "Done closes it");

  const led = () => st.kv.get("owner:ledger:page") ? JSON.parse(st.kv.get("owner:ledger:page")).auto : [];
  check(led().length === 1 && led()[0].num === d2 && led()[0].sol === 0.3 && led()[0].usd === 15 && led()[0].base === false && led()[0].goals.length === 1, "in P/L at once: right card, 0.30 SOL, $15, for the custom set", led());

  console.log("Main Collection gap");
  p.w.eval(`state.g.picks.clear(); state.C.cards.get(${e2}).Foil = 0; renderGoals()`); list(e2, "Foil", { price: 0.4 }, { price: 0.45 }, { price: 0.5 }); await sleep(100); tick(e2); await openBuy();
  check(/Fills your Main Collection – Foil first\. Skulls will still need 1 more\./.test(txt(row(e2))) && /\+ Add another copy \(0\.4500 SOL\)/.test(txt(row(e2))), "his first Foil: says it fills the Main Collection and Skulls still needs 1; offers another", txt(row(e2)));
  click("[data-buymore]"); let two = [...p.d.querySelectorAll(".buyrow")];
  check(two.length === 2 && /Fills a gap in your Main Collection – Foil/.test(txt(two[0])) && /For Skulls/.test(txt(two[1])) && /0\.8500 SOL/.test(txt($(".buytot"))) && !$("[data-buymore]"), "second copy added at the next price: one for each, total 0.85", two.map(txt));
  two[0].querySelector("input").click(); two = [...p.d.querySelectorAll(".buyrow")];
  check(/Fills your Main Collection – Foil first/.test(txt(two[1])) && !/Main Collection/.test(txt(two[0])), "untick the first: the other one becomes the Main Collection copy", two.map(txt)); two[0].querySelector("input").click();
  check($("#buyGo").disabled && /over your \$40\.00 maximum/.test(txt($("#buyWhy"))), "adding a copy still respects his maximum ($42.50 > $40)"); max("");
  world.gone.add(world.listings[e2 + "|Foil"][0].asset); click("#buyGo"); await settled();
  check(led().length === 2 && led()[1].num === e2 && led()[1].base === true && led()[1].sol === 0.45, "first one sold meanwhile: the copy he got is logged as Main Collection", led()[1]);
  check(/Filled your Main Collection – Foil first\. Skulls still needs 1 more/.test(txt(box())) && /Already in your P\/L/.test(txt(box())) && /Left in your wallet/.test(txt(box())), "result says so, and that P/L has it", txt(box()));
  p.w.eval(`state.g.ledger = null; state.buy = null; renderBuy(); state.g.open = null; state.g.view = "pl"; renderGoals()`); await p.w.eval("plLoad()"); await sleep(150);
  const plr = [...p.d.querySelectorAll(".plrow")].find(r => txt(r).includes(`#${e2} `)), sum = [...p.d.querySelectorAll(".pltable tr")].map(txt);
  check(plr && plr.querySelector("[data-plgoal]").selectedOptions[0].textContent === "Main Collection – Foil" && sum.some(x => /^Main Collection – Foil1 bought.*\$22\.50/.test(x)) && sum.some(x => /^Skulls1 bought.*\$15\.00/.test(x)), "P/L: its own Main Collection line ($22.50); Skulls keeps only its $15.00", sum);
  world.gone.clear(); p.w.eval(`state.C.cards.get(${e2}).Foil = 1; state.g.view = "goals"; state.g.open = state.g.list[0].id; renderGoals()`); await sleep(100);

  console.log("missed and unsure");
  list(a, "Foil", { price: 0.4 }); list(e2, "Foil", { price: 0.4 }); world.gone.clear(); p.w.eval("state.g.picks.clear(); DEPTH.clear(); renderGoals()"); await sleep(150); tick(a, e2); await openBuy();
  const aa = world.listings[a + "|Foil"][0].asset, ae = world.listings[e2 + "|Foil"][0].asset; ph.miss = [aa, ae]; world.status = { ["sig" + aa]: { err: { x: 1 } } }; click("#buyGo"); await settled();
  check(/someone else got it first/.test(txt(row(a))) && /Not confirmed yet\. Check your wallet/.test(txt(row(e2))) && /Nothing bought/.test(txt($("#buyTitle"))), "failed on the network: missed; no answer in time: not confirmed, check before retrying", txt(box()));
  click("#buyClose"); ph.miss = []; world.status = {};

  console.log("many cards");
  const many = ev(`DATA.cards.map(c => c.number)`).slice(0, 23); many.forEach(n => list(n, "Foil", { price: 0.01 })); ph.calls.length = 0;
  p.w.eval(`buyOpen(${JSON.stringify(many)}.map(num => ({ x: { num, v: 0.01, est: { use: "digital" } }, key: num + "|Foil", picks: [] })))`); await until(() => $("#buyGo")); click("#buyGo"); await settled();
  check(ph.calls.map(x => x.length).join() === "10,10,3" && /Bought 23 cards/.test(txt($("#buyTitle"))), "23 cards: three approvals of 10, 10 and 3", ph.calls.map(x => x.length));
  click("#buyClose"); list(1, "Foil", { price: 0.01 }); p.w.eval(`buyOpen([1, 1].map(num => ({ x: { num, v: 0.01, est: { use: "digital" } }, key: "1|Foil", picks: [] })).concat([{ x: { num: 2, v: 0.01, est: { use: "physical" } }, key: "2|Foil", picks: [] }]))`); await until(() => $("#buyGo"));
  check(p.d.querySelectorAll(".buyrow.on").length === 1 && /1 selected card isn't included/.test(txt(box())), "one listing is never bought twice; physical picks are left out with a note", txt(box()));
  p.d.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape" })); check(!box(), "Escape closes");
  check(!p.errs.length, "no script errors", p.errs);
  done("buy");
})().catch(e => { console.log("  FAIL crashed: " + e.stack); process.exitCode = 1; });
