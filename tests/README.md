# Swamp Swap tests

Automated checks for `index.html`, run before every change goes live. None of this is published: the GitHub Pages
workflow only copies `index.html` and the images.

## Running them

```
cd tests
npm install        # once, installs jsdom
npm test           # runs every *.test.js and prints ok / FAIL for each check
npm run screenshots   # optional: desktop, iPhone 13 and 320px screenshots in tests/out/
```

The screenshots script needs Playwright with Chromium, which comes preinstalled in Claude's workspace. To use the real
fonts, set `FONTS` to a folder of `@fontsource` packages; without it, the page falls back to system fonts.

To test another copy of the page, set `PAGE`: `PAGE=/path/to/index.html npm test`.

## How they work

- The page loads in jsdom, a browser simulation, with a fake OpenSea. No network is needed. Wallets, listings and
  `prices.json` all come from the test itself.
- `fixtures/holdings.txt` holds two real collections, captured Nov 21, 2026, with no wallet addresses or names, so the
  checks run on realistic data. The tests use made-up addresses (`lib.js`) and the names Alex and Blake.
- Expected results are worked out separately in each test from the holdings, then compared with what the page shows.

## What's covered

| File | Checks |
|---|---|
| `foil-and-spares.test.js` | Per-finish spare rule; trade-board groups; "Include spare foils" switch; Foil Binder progress, filters, official foil art and foil prices; official art on the trade board; Binders "You can get"; Swap sides on the foil view |
| `trade-board.test.js` | Copy link / Copy offer link / Copy as text; offer links re-opening with picks ticked; Swap sides; sorting Other spares by price |
| `my-collection.test.js` | My Collection: cost to complete (Any finish, Base, Foil) in SOL and USD with CoinGecko → Coinbase fallback; Primary/Secondary/… collections and their costs; the collection Binder; physical cards; switching between Compare and My Collection, the Duplicates tab (per track, Count rules, sorts, Copy list) |
| `trade-physical.test.js` | "Include physical cards" on the trade board: both sides' physical cards (from the store) change gaps and spares, Physical / Digital or physical labels, digital-floor estimates, Copy as text, offer links with `p=1`, switching off |
| `physical-sync.test.js` | Physical cards saved online (uses the real `store/` code in memory): old browser marks moved online, the edit code, other browsers (read-only until the code is entered), wrong codes, an unreachable store, Try again, and edit links + the QR code (decoded with jsQR to check it scans) |
| `buy.test.js` | Buy on OpenSea: live prices in the review, limits, wrong wallet, altered or failed purchases refused, cancel, double tap, missed / not confirmed, groups of 10 (pretend OpenSea, Solana and Phantom; the real `solana-web3.js`) |
| `recent-wallets.test.js` | Remembering my wallet and the last 5 trade partners; what gets saved when someone opens a shared link |

When a feature changes on purpose, update the matching check in the same commit.
