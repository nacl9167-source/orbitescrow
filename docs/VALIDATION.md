# Verification report

**26 December 2026 · Windows · Stellar Testnet only**

Use [the proof file](TESTNET_PROOF.json) for public IDs and ledger times, [the archive](TESTNET_OPERATIONS.json) for raw signed envelopes and [the protocol notes](PROTOCOL.md) for the encoding, authorization and timeout rules.

## Review-period update

The original measurements below describe the filmed build. The updated console now checks the latest ledger and history boundary, the WASM, native asset, SAC balance, locked total, six orders and all retained order events. Local signature checks cover all 25 transactions. No new transactions were submitted for this update.

- The read-only live check at ledger 6,449,792 matched all 25 transactions and 19 events. Both current balances were zero.
- One additional regression test brings the Node suite to 32. It advances the history boundary beyond all 25 transactions and checks both CLI and browser behavior, including a NOT_FOUND race at the inclusive boundary.
- Chrome checks covered the [desktop site](snapshots/M3/desktop.png) and [mobile portable file](snapshots/M3/mobile.png). Additional checks simulated only the RPC retention cutoff. With ten transactions outside the window, 15 events were still verified live. With all 25 outside, the console skipped historical event requests and retained live state checks. No horizontal overflow, console errors or page exceptions were observed.

## Testnet run

The client used Stellar JS SDK 17.4.0 with fresh keypairs, Friendbot and the public Testnet RPC. The CLI built the WASM locally. The deployment and all financial transitions used the SDK. An initial local fee ceiling stopped the deployment session before the first order was signed. The second session checked the same deployment and used new parties. The archived ledger span is 6,448,355–6,448,449.

| Order | Confirmed final invocation | Evidence |
|---|---|---|
| A | 226/240, pay 1,200 XLM | [6,448,386](https://stellar.expert/explorer/testnet/tx/1851c6d9201b82903e5fb45f61cf71f7d45afd39eded1a12a9f1646a26c76ed2) |
| B | 225/240, refund 1,200 XLM | [6,448,387](https://stellar.expert/explorer/testnet/tx/6e884737cf10dc9199ce968bdfa284a65f2d50fab07f8f18d1c6fe2c2a35c8a2) |
| C | No submission, refund | [6,448,422](https://stellar.expert/explorer/testnet/tx/fc6e6b7287d3bbb9162d9b91799aac3369d44b81a06265dca69b99db3f19f1b9) |
| D | No reveal, default worker payment | [6,448,448](https://stellar.expert/explorer/testnet/tx/1a4f5d740970b013d73fe2e5184d6829040ea502fb612a5bdf66674d3d239767) |
| E | Dispute, silent arbiter, default worker payment | [6,448,449](https://stellar.expert/explorer/testnet/tx/df2db16a2f2677e5de622141fe11454ae35f1769c1f79911157dea2373d6fc93) |
| F | Dispute, arbiter orders refund | [6,448,429](https://stellar.expert/explorer/testnet/tx/01fba249cbf0370e100854122d4358caa8c68070976fa5a1f2e0338b3298f9e8) |

At the read-only RPC check starting at ledger **6,449,032**, the deployed WASM matched the local 14,074-byte artifact. All **25 signed transactions**, **six orders** and **19 contract events** matched the archive. The contract reported zero locked stroops and the native SAC reported a zero balance. The two simultaneous 1,200 XLM stakes in A and B had distinct W routes and `to_muxed_id` values. The only prediction that changed was Q073.

The original simulations returned **BadCommitment #2** for an edited key at ledger 6,448,384 and **BadState #1** for replay at 6,448,386. The live verifier repeats the terminal replay. The pre-settlement refusal remains an archived RPC diagnostic. Both simulations had unsigned input and no transaction hash.

Two [additional Chrome orders](BROWSER_TESTNET.json) used **12 XLM each** and are outside those totals. The [separate XDR archive](BROWSER_TESTNET_OPERATIONS.json) matched 10/10 RPC transactions, 2/2 persisted orders and six contract events. See the [desktop payment](../artifacts/browser-paid.png) and [portable mobile refund](../artifacts/browser-refunded.png). Only public records and post-reveal data were retained.

The original [Classic control](CLASSIC_TESTNET_PROOF.json) and [Horizon operations](CLASSIC_TESTNET_OPERATIONS.json) match the historical tag byte-for-byte. Seven confirmed transactions across ledgers 6,445,483–6,445,512 were checked against Horizon. Time-based claims paid 6,600 XLM and returned 900 XLM. This control does not establish Soroban enforcement.

## Build and test results

| Command | Observed result |
|---|---|
| `cargo test --locked` | 24/24, including 13 Soroban host tests and all 11 historical Rust tests |
| `npm run build:contract` | Optimized WASM from Rust 1.100.1, wasm32v1-none, Stellar CLI 30.1.0, Soroban SDK 30.1.0. SHA-256 matches deployment |
| `npm run typecheck` and `npm run build` | Passed on Node.js 24.22.1, producing the static site and portable file |
| `npm test` | 31/31 across five files, including model, XDR, metadata, receipt mutations and equal Classic deposits in reordered effects |
| `npm run test:stellar-sdk` | 2/2 signing and encoder interoperability checks |
| `node scripts/verify-proof.mjs --offline` and `--live` | Signed XDR and RPC checks passed |
| `node scripts/verify-browser.mjs --live` | Independent browser archive and live checks passed |
| `node scripts/verify-classic.mjs --offline` | Saved Horizon operations and effects agree |
| `npm run check:proof` | README, submission text and copy tool agree with verified data |

The Soroban host tests use signed Ed25519 AddressV2 authorization trees including the nested SAC transfer. Cases include absent signatures, a modified nonce, a replayed nonce, incomplete authorization, a changed salt or answer, bad routing, equal stakes, missed deadlines, timed arbitration, TTL refresh and conservation across terminal paths. A failed SAC transfer leaves no liability.

## Chrome review

Tests used the installed Google Chrome 159.0.8154.113 executable in headless mode. Mobile means a touch-enabled Chrome viewport. No physical phone or Safari testing is claimed.

- The [desktop](snapshots/M2/desktop.png) and [mobile](snapshots/M2/mobile.png) captures are 2× pixel-density screenshots of 1440×900 and 390×844 CSS viewports. Both web and portable versions completed the read-only walkthrough with 11 RPC reads per entry, zero console errors, zero page exceptions and no horizontal overflow. The ledger indicator, guided tour, live-order button and both scores are visible before scrolling.
- Two review passes brought the phone actions forward, adjusted label contrast and spacing, and removed clipping around the illustration. `npm run test:ui` checks the live state, question grid, keyboard navigation, flip/restore, manual stages, proof filters, links, copy controls and JSON downloads. The [settlement step](snapshots/M2/walkthrough.png) separates confirmed results from simulations.
- `npm run test:walkthrough` lets both viewports play all four stages automatically. It checks 10 linked operations and the seven sequential Classic highlights with network access disabled. `node tests/proof-ui.mjs offline --offline` checks fallback. The responsive sweep covered 32 widths across three offline screens, plus 104 Classic viewport checks. The offline lab and saved replay made zero RPC requests.
- `npm run test:submission` checks 9 copy actions, the permission-denied selection fallback, all 25 explorer links and the four local file links at widths 1440, 390 and 320. It isolates clipboard writes. It never reads the system clipboard.
- The [film](../release/ORBITESCROW_Demo.webm) combines real Chrome recordings and high-resolution frames, two Stellar Expert transaction views, the browser receipts and actual verifier output. Titles, camera moves, pointer emphasis, English captions and a quiet synthetic soundtrack were added in post-production. The on-screen interactions are an edited walkthrough of confirmed evidence.
- `npm run test:media` verified a 105-second 1920×1080 VP9/Opus stream, 2,520 frames at 24 fps, 26 aligned SRT cues and a 1920×1080 cover. Final continuous playback reported zero dropped frames, no sampled black frames and 12 successful seeks. Forty-eight decoded stills were reviewed across the film.

## Recheck the ZIP

Extract the complete archive into an empty directory. From its ORBITESCROW folder, run `node scripts/check-delivery.mjs` before installing packages. The checker compares the entire file list and each digest to the internal manifest, checks documentation references, distinct transaction hashes and media dimensions, and scans for sensitive key markers. The external ZIP digest is listed in `release/SHA256SUMS.txt` in the build workspace. Checksums detect differences against a trusted copy and do not authenticate the publisher.

All demonstrations used free Testnet assets. The synthetic benchmark measures protocol behavior at a threshold. No outside audit, production safety, persistent Testnet history, public hosting, official submission or acceptance result is claimed.
