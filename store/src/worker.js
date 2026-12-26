// Cloudflare entry point. The public web address only reaches the default export (index.js). GoalsAPI is a named
// entrypoint: its methods can be called only by Workers on this Cloudflare account that bind to it (Swamp Watch),
// never from the internet (Cloudflare docs: Service bindings RPC). Kept apart from index.js so tests run in plain Node.
import { WorkerEntrypoint } from "cloudflare:workers";
import worker from "./index.js";
import { makeSetupCode, watchCards, physWatch, bigWatch } from "./goals.js";
import { logBuy } from "./ledger.js";
import { logMove } from "./moves.js";

export class GoalsAPI extends WorkerEntrypoint {
  async setupCode() { return makeSetupCode(this.env); }
  async watchCards() { return watchCards(this.env); }
  async physWatch() { return physWatch(this.env); }   // physical alerts: custom set cards + promos (Dec 25)
  async bigWatch() { return bigWatch(this.env); }     // big-move alerts: cards needed / held as spares (Dec 26)
  async logBuy(b) { return logBuy(this.env, b); }   // one of Stephen's OpenSea purchases, for the P/L ledger
  async logMove(m) { return logMove(this.env, m); } // cards that left his wallet (possible redemption)
}
export default worker;
