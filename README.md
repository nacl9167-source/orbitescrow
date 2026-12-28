# ORBITESCROW

**A single prediction decides who gets 1,200 test XLM.** A client knows the ground truth for an evaluation, yet cannot predict the work an AI agent will deliver. ORBITESCROW lets the client commit to the answer key, fund the job and agree to a passing score before seeing the predictions. Soroban verifies the reveal, scores 240 bits and moves native XLM in one transaction.

[Watch the 105-second film](release/ORBITESCROW_Demo.webm) · [Run the console](#try-the-proof) · [Protocol and assumptions](docs/PROTOCOL.md) · [Verification report](docs/VALIDATION.md) · [Submission guide](docs/SUBMISSION_GUIDE.md)

![Live Testnet console with two differently scored orders](docs/snapshots/M3/desktop.png)

## Who pays and why

A team commissioning a quantized model can ask a concrete question before paying an agent. **Does the cheaper model still classify at least 226 of these 240 hidden cases correctly?** The team can commit to the labels today. It cannot predict the exact output file. Prepayment leaves the buyer exposed to a low-quality or leaderboard-gamed submission. Grading after delivery lets the buyer keep the work and refuse payment.

| Potential buyer | Job for an independent inference or evaluation agent |
|---|---|
| Fine-tuning and quantization teams | Test candidate models on a held-out regression set before accepting a release |
| Blind benchmark bounty platforms | Post funded challenges with a fixed threshold and a verifiable key reveal |
| Distributed red teams and data-labeling buyers | Check binary safety flags or labels against adjudicated control examples |

A crowdsourcing platform charging **15–20%** would take 180–240 units on a 1,200-unit job. This is an illustrative pricing scenario. A marketplace fee by itself gives neither side an independently enforceable blind test. ORBITESCROW charges no percentage fee in this prototype.

**Why Stellar Soroban?** The client locks native XLM against a salted commitment. An agent can see the stake and rule before spending compute. On reveal the same invocation checks the key with host SHA-256, counts matching bits and transfers native XLM through the Stellar Asset Contract. A failed transfer rolls back the score and payout together. CAP-84 identifies equal deposits by order. Timed refunds, arbitration and a permissionless keeper call cover missing work, missing reveals and silent arbiters.

**Measured cost.** The lock, prediction and settlement transactions cost 0.0451351 and 0.0453031 test XLM across the two [browser runs](docs/BROWSER_TESTNET_OPERATIONS.json), excluding account setup. Storage can dominate. The first 1,200 XLM order cost 3.7504232 test XLM across those three calls. These figures come from the archived transaction results and do not predict future fees. The 240-question fixture is synthetic and public. These are proposed applications with no claim of paying customers.

## The one-bit test

The two equal stakes were held concurrently on **Stellar Testnet, Protocol 30 (Bell)**. One contract, one dataset, one threshold of **226/240**. Training for six vs five epochs changed only **Q073**. Each row links to the corresponding successful `reveal_and_settle` invocation.

| Order | Score | Native XLM result | Ledger | Evidence |
|---|---:|---|---:|---|
| A | 226/240 | 1,200 paid to Nova, the worker | 6,448,386 | [Inspect payment](https://stellar.expert/explorer/testnet/tx/1851c6d9201b82903e5fb45f61cf71f7d45afd39eded1a12a9f1646a26c76ed2) |
| B | 225/240 | 1,200 refunded to Atlas, the employer | 6,448,387 | [Inspect refund](https://stellar.expert/explorer/testnet/tx/6e884737cf10dc9199ce968bdfa284a65f2d50fab07f8f18d1c6fe2c2a35c8a2) |

Four more orders exercised missed delivery, withheld answers, a silent arbiter and an explicit ruling. **6 × 1,200 XLM locked, 3,600 paid, 3,600 refunded, 0 left in escrow** for this run. Fees and account creation are separate.

A pre-reveal RPC simulation rejected an edited key with `BadCommitment #2`. A replay returned `BadState #1`. Both were read-only simulations and have no transaction hash. The [proof record](docs/TESTNET_PROOF.json) and [XDR archive](docs/TESTNET_OPERATIONS.json) separate them from the 25 confirmed transactions.

## Try the proof

Extract the ZIP and open **[ORBITESCROW.html](ORBITESCROW.html)** locally, or double-click **start.cmd** on Windows. No server, extension or existing account is required. A repository’s HTML source viewer cannot execute the app.

1. **Live Testnet** reads the latest ledger, deployed code, six orders and available events from the public Soroban RPC. Inspect the connection indicator. The console identifies saved evidence if live checks are unavailable. A snapshot never produces a new transaction.
2. Choose **Guided walkthrough**. Advance through the two CAP-84 deposits, signed predictions, score boundary and four timed exits. Switch orders, inspect Q073, then flip an answer in **Test tampering**. The flip recomputes locally alongside the saved RPC diagnostics.
3. Open **Proof trail** to filter the 25 receipts and inspect Stellar Expert links. **Export JSON** saves a public receipt.
4. **Run live order** is optional. Confirm the **Testnet Demo Keypair** prompt to create three temporary identities, obtain free Friendbot funds and settle a new 12 XLM order. Choose six or five epochs. Keep the tab open until the receipt appears. Keys live in memory only. Closing the tab can interrupt the run and permanently lose those demo keys.
5. For zero-network use, open the file with `#replay` for saved Soroban evidence or `#lab` for local threshold experiments. `#classic` and `#sandbox` preserve the historical milestone control and simulation. Follow explorer links only when online.

[Mobile view](docs/snapshots/M3/mobile.png) · [Guided walkthrough](docs/snapshots/M2/walkthrough.png) · [English subtitles](release/ORBITESCROW_Demo.srt) · [Cover](release/ORBITESCROW_Cover.png)

## Two ways to verify

| Live RPC and a fresh order | Permanent signed XDR archive |
|---|---|
| Run `node scripts/verify-proof.mjs --live` to read the deployed code, six stored orders, current SAC balance, locked amount and retained transactions and events. | Run `node scripts/verify-proof.mjs --offline` to verify the 25 signed envelopes and inspect stored results, events, scores and transfers without network access. |
| Select **Run live order** and choose a training budget to submit a new 12 XLM Testnet order. The two recorded runs took 20 seconds each from funding to settlement. Network time varies. | Signatures authenticate transaction contents. The archive preserves evidence with this repository and cannot independently attest to present ledger state or consensus inclusion. |

**Live Contract + Permanent Signed XDR Archive** appears as older transactions leave the [RPC retention window](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getHealth). The inclusive lower bound comes from the node, so the transition is independent of the local clock. The browser checks each signature locally, reads live orders and matches available contract events. In **Proof trail**, “Live event” marks an RPC match and “Archive” identifies a transaction older than the current window. The CLI also compares retained signed envelopes and metadata. A missing transaction within the window is an error. If RPC access fails altogether, the console labels the saved proof separately.

## Reproduce

The build uses Node.js 24, npm, Rust 1.100.1, Soroban SDK 30.1.0, Stellar CLI 30.1.0, Stellar JS SDK 17.4.0 and Chrome. The packaged console, film and copy tool work without installing dependencies.

```sh
npm ci
npm run dev
```

For an independent audit, use the following commands after installation. Neither proof verification mode signs transactions.

```sh
node scripts/worker.mjs
node scripts/verify-proof.mjs --offline
node scripts/verify-proof.mjs --live
node scripts/verify-browser.mjs --offline
node scripts/verify-browser.mjs --live
node scripts/verify-classic.mjs --offline
npm run check:proof
```

Offline verification reconstructs hashes from signed envelopes, checks authorizations, reads ledger changes and transfers, repeats the model and validates the saved simulation diagnostics. This validates internal consistency. Only live verification compares the data to a current public RPC. The primary verifier handles rolling history automatically. A network reset, missing current state or conflicting evidence still prevents a live match. The archived bad reveal cannot be resimulated against an already settled order.

```sh
cargo test --locked
rustup target add wasm32v1-none
npm run build:contract
npm run typecheck
npm test
npm run test:stellar-sdk
npm run build
npm run test:ui
npm run test:walkthrough
npm run test:submission
npm run test:media
```

The CLI build produces an optimized contract in `target/wasm32v1-none/release/`. Compare its SHA-256 with the [deployed bytes](artifacts/orbit_escrow_soroban.wasm). Toolchain and optimization changes can alter the binary. The Vite build writes both `dist/` for static hosting and the self-contained HTML file. Set `CHROME_PATH` to your Chrome executable outside the default Windows location.

### Optional fresh Testnet run

```sh
node scripts/testnet.mjs
```

This command **writes to the free Stellar Testnet**. It generates ephemeral signers, funds accounts, uploads the bundled WASM, deploys a new contract, runs six orders and exercises the two RPC refusals. The worker runs as a separate signing process. Allow time for the ledger deadlines. The script saves public results under `work/testnet/<timestamp>/`, leaving the submitted evidence unchanged. A fresh run has its own IDs and may need fewer setup transactions. `--reuse` uses the recorded contract while its history is available and there is no outstanding balance. No seed, wallet import or network override is accepted.

## Architecture and scope

- [Rust contract](contracts/orbit_escrow/soroban/src/lib.rs) checks signed roles, time windows, W routes and state. The native Stellar Asset Contract (SAC) holds a pooled balance at the C address. A separate persistent order for each unsigned 64-bit ID accounts for that pool. Direct deposits outside `create_escrow` create no entitlement.
- [Worker](scripts/worker.mjs) trains [logistic regression](src/protocol/model.ts) on 128 labeled synthetic examples and predicts 240 unlabeled rows. The benchmark and training budgets were selected to demonstrate a boundary. The label generator is public for reproducibility. Real clients would keep labels and salt private until reveal.
- [Wire format](src/protocol/wire.ts), [RPC client](src/protocol/rpc.ts) and [browser orchestration](src/protocol/console.ts) share the exact XDR encodings and integer stroops. The [console](src/live.ts) exposes read-only checks separately from signing.
- This prototype checks agreement with a committed key. It cannot prove label quality, model provenance or independent effort. Timeouts require a caller. Parties must keep their accounts usable. See [the state machine, trust assumptions and recovery rules](docs/PROTOCOL.md). **Testnet only. No production deployment or independent security audit.**

## Deployed evidence

<!-- proof:start -->
[Inspect the deployed contract](https://stellar.expert/explorer/testnet/contract/CB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEJS7) · [Signed XDR and metadata](docs/TESTNET_OPERATIONS.json) · [Optimized WASM](artifacts/orbit_escrow_soroban.wasm)

```text
Contract       CB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEJS7
WASM SHA-256   86e0df3a4b4b204b51caac41812b060cff440ad8da7d3e0d8fda9880a72be70c
Native XLM SAC CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC
employer       GD4JM3ZESKGQEKNVHQRPSBZM3RPNFNVMVHH3GIFXJNDVQVCL7LC4DGJ5
worker         GD7PRHOLB3PX6HFBMMEOEWUR2VXUFWEJSWAYQTIQANQN6GE674QA5RVA
arbiter        GBHL4YKGZYW5RVVZRV54DOSWEGLEACA5VUUFNMGP6MIGHLHPIEM5G2JS
deployer       GBIDAEZLGN4JWJY7YAUSW3WCNUP65WWXHFYEE3RM47FDWIMBBSV2PLWU
```

```text
Order and unsigned 64-bit ID followed by its W address
A  5897498327437691809  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUEDUG
B  5897498327437691810  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUJSHG
C  5897498327437691811  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUNCWG
D  5897498327437691812  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUSRBG
E  5897498327437691813  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUWBQG
F  5897498327437691814  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLU3QDG
```

<details>
<summary>All 25 confirmed Testnet transactions, including deployment and account setup</summary>


| Step | Ledger | Testnet transaction on Stellar Expert |
|---|---:|---|
| Fund deployer | 6448355 | [`2c30ea8e44c6e4bcfd393470641794108afdb195bd25c81ed23de19ca00829b5`](https://stellar.expert/explorer/testnet/tx/2c30ea8e44c6e4bcfd393470641794108afdb195bd25c81ed23de19ca00829b5) |
| Prepare deployment accounts | 6448356 | [`8a8f940575428acea20bcd1e51fd9dc0e0f6b79514af3caaaa8e9364d9a134cf`](https://stellar.expert/explorer/testnet/tx/8a8f940575428acea20bcd1e51fd9dc0e0f6b79514af3caaaa8e9364d9a134cf) |
| Upload WASM | 6448357 | [`f794b3930cf152e93d82d4b1b0d3717c49fe170c2650d61376ce562c5f6791c4`](https://stellar.expert/explorer/testnet/tx/f794b3930cf152e93d82d4b1b0d3717c49fe170c2650d61376ce562c5f6791c4) |
| Deploy contract | 6448358 | [`fc8187b4c2ce1ab390effcb74ddb208a3653a8bef012d3626bb0ce9c41f30e09`](https://stellar.expert/explorer/testnet/tx/fc8187b4c2ce1ab390effcb74ddb208a3653a8bef012d3626bb0ce9c41f30e09) |
| Fund employer | 6448378 | [`1259c7d11c5700e1ce9938fd3612ef499a6e104bd57a75f5525ad68fcef35d06`](https://stellar.expert/explorer/testnet/tx/1259c7d11c5700e1ce9938fd3612ef499a6e104bd57a75f5525ad68fcef35d06) |
| Create worker and arbiter | 6448380 | [`2b1e6469b9be71294b27a01f4e9d033ef840733a2140789c308d9e5278eff6fd`](https://stellar.expert/explorer/testnet/tx/2b1e6469b9be71294b27a01f4e9d033ef840733a2140789c308d9e5278eff6fd) |
| A · Lock 1,200 XLM | 6448381 | [`9f49fa8962edbccd1e039028e879cd0d64c05ad07711c228a7aeca982df57629`](https://stellar.expert/explorer/testnet/tx/9f49fa8962edbccd1e039028e879cd0d64c05ad07711c228a7aeca982df57629) |
| B · Lock 1,200 XLM | 6448382 | [`3b5a1359c92b07017a4c64e6a827782bcedf54ebb096cc3e16ba5eee7637fe36`](https://stellar.expert/explorer/testnet/tx/3b5a1359c92b07017a4c64e6a827782bcedf54ebb096cc3e16ba5eee7637fe36) |
| A · Submit prediction | 6448383 | [`daaaee1cf8e28a733d83e58e96c5a12a1646f256f31775ee79dac997e82bf515`](https://stellar.expert/explorer/testnet/tx/daaaee1cf8e28a733d83e58e96c5a12a1646f256f31775ee79dac997e82bf515) |
| B · Submit prediction | 6448384 | [`ad81c218f76dc3be9db29b4cc32d440ddbcc7c0a70221c3571119972ec2ceff8`](https://stellar.expert/explorer/testnet/tx/ad81c218f76dc3be9db29b4cc32d440ddbcc7c0a70221c3571119972ec2ceff8) |
| A · Reveal and score · 226/240 | 6448386 | [`1851c6d9201b82903e5fb45f61cf71f7d45afd39eded1a12a9f1646a26c76ed2`](https://stellar.expert/explorer/testnet/tx/1851c6d9201b82903e5fb45f61cf71f7d45afd39eded1a12a9f1646a26c76ed2) |
| B · Reveal and score · 225/240 | 6448387 | [`6e884737cf10dc9199ce968bdfa284a65f2d50fab07f8f18d1c6fe2c2a35c8a2`](https://stellar.expert/explorer/testnet/tx/6e884737cf10dc9199ce968bdfa284a65f2d50fab07f8f18d1c6fe2c2a35c8a2) |
| C · Lock 1,200 XLM | 6448388 | [`7bd59894f5fcde640f0c371f97d302c27287fc3af07d5f46271818d9cb6ff817`](https://stellar.expert/explorer/testnet/tx/7bd59894f5fcde640f0c371f97d302c27287fc3af07d5f46271818d9cb6ff817) |
| D · Lock 1,200 XLM | 6448389 | [`96de4a2de63fb9669ca1962c8ca86238fe436079a81363f34f794c4d251d8b2c`](https://stellar.expert/explorer/testnet/tx/96de4a2de63fb9669ca1962c8ca86238fe436079a81363f34f794c4d251d8b2c) |
| E · Lock 1,200 XLM | 6448390 | [`2918fd68f04cd418d04eca08683b7d193220e006c5c0059ba5ed11a77f8511df`](https://stellar.expert/explorer/testnet/tx/2918fd68f04cd418d04eca08683b7d193220e006c5c0059ba5ed11a77f8511df) |
| F · Lock 1,200 XLM | 6448391 | [`4881517f5781e14dc4485f1ab27cef5b410320b1ba51c3bc2ce05c11c780f21b`](https://stellar.expert/explorer/testnet/tx/4881517f5781e14dc4485f1ab27cef5b410320b1ba51c3bc2ce05c11c780f21b) |
| D · Submit prediction | 6448392 | [`94a985c714e27714e68519f0c797d788001ea1f7987840813542d5d95cd2d4a8`](https://stellar.expert/explorer/testnet/tx/94a985c714e27714e68519f0c797d788001ea1f7987840813542d5d95cd2d4a8) |
| E · Submit prediction | 6448393 | [`b32f33b5ab2bae422b18591ce347deec0aaba8b0e735667cab4d7aec41578f2c`](https://stellar.expert/explorer/testnet/tx/b32f33b5ab2bae422b18591ce347deec0aaba8b0e735667cab4d7aec41578f2c) |
| F · Submit prediction | 6448394 | [`0de175c0d01b85297576b575516dc83e3760f6eab0ccb5f497af502904d73685`](https://stellar.expert/explorer/testnet/tx/0de175c0d01b85297576b575516dc83e3760f6eab0ccb5f497af502904d73685) |
| C · Missed delivery refund | 6448422 | [`fc6e6b7287d3bbb9162d9b91799aac3369d44b81a06265dca69b99db3f19f1b9`](https://stellar.expert/explorer/testnet/tx/fc6e6b7287d3bbb9162d9b91799aac3369d44b81a06265dca69b99db3f19f1b9) |
| E · Open dispute | 6448427 | [`4c8d74ade6cc60bd6c1d89438168db3aacbd0472d6d843e27fe39b2dd9c0726b`](https://stellar.expert/explorer/testnet/tx/4c8d74ade6cc60bd6c1d89438168db3aacbd0472d6d843e27fe39b2dd9c0726b) |
| F · Open dispute | 6448428 | [`4dd02289e87886af178351d0213c85875d85a7c4310504901464d60eb8419d79`](https://stellar.expert/explorer/testnet/tx/4dd02289e87886af178351d0213c85875d85a7c4310504901464d60eb8419d79) |
| F · Arbiter refund | 6448429 | [`01fba249cbf0370e100854122d4358caa8c68070976fa5a1f2e0338b3298f9e8`](https://stellar.expert/explorer/testnet/tx/01fba249cbf0370e100854122d4358caa8c68070976fa5a1f2e0338b3298f9e8) |
| D · Default payment | 6448448 | [`1a4f5d740970b013d73fe2e5184d6829040ea502fb612a5bdf66674d3d239767`](https://stellar.expert/explorer/testnet/tx/1a4f5d740970b013d73fe2e5184d6829040ea502fb612a5bdf66674d3d239767) |
| E · Default payment | 6448449 | [`df2db16a2f2677e5de622141fe11454ae35f1769c1f79911157dea2373d6fc93`](https://stellar.expert/explorer/testnet/tx/df2db16a2f2677e5de622141fe11454ae35f1769c1f79911157dea2373d6fc93) |

The first four entries belong to the deployment session. The six orders used fresh parties on that same deployed contract. The first fee guard stopped before signing any order.

</details>

<details>
<summary>Two separate Chrome acceptance orders · 12 test XLM each</summary>


[Browser receipts](docs/BROWSER_TESTNET.json) include public IDs, state, events and simulated rejection summaries. Their [signed XDR](docs/BROWSER_TESTNET_OPERATIONS.json) can be verified separately. These runs are outside the six-order totals.

| Step | Ledger | Testnet transaction on Stellar Expert |
|---|---:|---|
| Web · Friendbot funded demo | 6448592 | [`cbbf26b4e9d64436c68f0f8e9e741b7c27106043727fc7abba43804d36aad40a`](https://stellar.expert/explorer/testnet/tx/cbbf26b4e9d64436c68f0f8e9e741b7c27106043727fc7abba43804d36aad40a) |
| Web · Create worker and arbiter | 6448593 | [`1b2d61a60a5c5cd3e4104af6546e199b8640ba39180bad0d0af5188109834202`](https://stellar.expert/explorer/testnet/tx/1b2d61a60a5c5cd3e4104af6546e199b8640ba39180bad0d0af5188109834202) |
| Web · Commit and lock 12 XLM | 6448594 | [`851a063c97b7e8ee5243210e42092edeb0394ad120a6b0381d1a4d10d9be38b7`](https://stellar.expert/explorer/testnet/tx/851a063c97b7e8ee5243210e42092edeb0394ad120a6b0381d1a4d10d9be38b7) |
| Web · Submit 240 predictions | 6448595 | [`84e49c2976682a52980460b0993b8e76954a0a049812f90c706b72c6818120b3`](https://stellar.expert/explorer/testnet/tx/84e49c2976682a52980460b0993b8e76954a0a049812f90c706b72c6818120b3) |
| Web · Reveal and settle | 6448596 | [`a28a0213945f50da67a2ae5c710a635de3bacbde95ee2647eda923543469287b`](https://stellar.expert/explorer/testnet/tx/a28a0213945f50da67a2ae5c710a635de3bacbde95ee2647eda923543469287b) |
| File · Friendbot funded demo | 6448601 | [`0cba3f070e2c537e052aa4bfcc4c7d13e26223c02fc2a56e8af7b8ab052e4664`](https://stellar.expert/explorer/testnet/tx/0cba3f070e2c537e052aa4bfcc4c7d13e26223c02fc2a56e8af7b8ab052e4664) |
| File · Create worker and arbiter | 6448602 | [`d5daba4513ef7b9d396fe3ca0f917d41b33b5312e0d02906034ee16f365e06a6`](https://stellar.expert/explorer/testnet/tx/d5daba4513ef7b9d396fe3ca0f917d41b33b5312e0d02906034ee16f365e06a6) |
| File · Commit and lock 12 XLM | 6448603 | [`cb5e5c4736b9347e3e4c0914e606474be4a583219db3676b65fcc24dc5d4205d`](https://stellar.expert/explorer/testnet/tx/cb5e5c4736b9347e3e4c0914e606474be4a583219db3676b65fcc24dc5d4205d) |
| File · Submit 240 predictions | 6448604 | [`989e31fa143f2eeea346ee726ba101507981eb03cec26fc91273e3ff0b8378c8`](https://stellar.expert/explorer/testnet/tx/989e31fa143f2eeea346ee726ba101507981eb03cec26fc91273e3ff0b8378c8) |
| File · Reveal and settle | 6448605 | [`6ab69a4e418195f16bc8985f15315b6805ed051c381b4a7301afdb0d9d47f5cf`](https://stellar.expert/explorer/testnet/tx/6ab69a4e418195f16bc8985f15315b6805ed051c381b4a7301afdb0d9d47f5cf) |

</details>

<details>
<summary>Historical Stellar Classic control · 7 transactions</summary>


This earlier demonstration stored hashes with ManageData. Time predicates governed the claimable balances. It released 6,600 XLM and refunded 900 XLM. It did not enforce model scoring.

```text
employer    GDXBIWSSLVASUBPF2X4HWJJDZQKONXLO7HLF4WEEIFVJ2ROKI6ZW23LJ
worker      GAMRZ3KGC66BW7TYT3L5KRCKLDMUQKW7LGLUQXNGUPYULPH4SHHUFA5K
escrow      GD6UKL475GRPYELT7TSN37LG66CCGSTRLOC7O3DG5KOAYPYCSDB6ZSTR
```

| Step | Ledger | Testnet transaction on Stellar Expert |
|---|---:|---|
| Fund | 6445483 | [`8f07958f85775e0b9ccfd04f803f5e9047c4a26972fb9dcec153670125ec359b`](https://stellar.expert/explorer/testnet/tx/8f07958f85775e0b9ccfd04f803f5e9047c4a26972fb9dcec153670125ec359b) |
| Create accounts | 6445484 | [`715ee9b8d81d7eb383351f6839dc7bd4a40aaeba28e093c0784d8c98665efba1`](https://stellar.expert/explorer/testnet/tx/715ee9b8d81d7eb383351f6839dc7bd4a40aaeba28e093c0784d8c98665efba1) |
| Lock four balances | 6445485 | [`f80aeeb50196aca8d33b15632c8652c0d2a37a53ae6be90203b0ff540b52f158`](https://stellar.expert/explorer/testnet/tx/f80aeeb50196aca8d33b15632c8652c0d2a37a53ae6be90203b0ff540b52f158) |
| First payment | 6445486 | [`071a204850dcde927b76fdafb1233984abac0072d8c96b661adf30477a1bd251`](https://stellar.expert/explorer/testnet/tx/071a204850dcde927b76fdafb1233984abac0072d8c96b661adf30477a1bd251) |
| Second payment | 6445487 | [`5f75b7093e6a843d3a1587e9528511d206629c4f0d7b68349e7ec526c140b5cb`](https://stellar.expert/explorer/testnet/tx/5f75b7093e6a843d3a1587e9528511d206629c4f0d7b68349e7ec526c140b5cb) |
| Third payment | 6445488 | [`cf98744484c9ca65528308c3157b2893d9cb138877d47930319886af8658eaa9`](https://stellar.expert/explorer/testnet/tx/cf98744484c9ca65528308c3157b2893d9cb138877d47930319886af8658eaa9) |
| Refund | 6445512 | [`b9eea3351704ad5849b253a0277b782f072bf5628e35ed76a22e08293a002426`](https://stellar.expert/explorer/testnet/tx/b9eea3351704ad5849b253a0277b782f072bf5628e35ed76a22e08293a002426) |

</details>
<!-- proof:end -->

## Check the release

Extract the ZIP into a new folder. Before installing dependencies, run `node scripts/check-delivery.mjs` there to check every file against the internal SHA-256 manifest. `npm run package` assembles the release from the listed source files and reviews the extraction. Run `node scripts/package.mjs --check` in the build workspace to repeat extraction and compare it with the workspace. The checksums in `release/SHA256SUMS.txt` are relative to the project root.

## License

[MIT](LICENSE). [Bundled dependency notices](artifacts/THIRD_PARTY_NOTICES.txt) are included with both browser builds.
