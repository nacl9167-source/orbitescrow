# ORBITESCROW · Stellar Hacks: Full Orbit

**Submission deadline supplied for this project — 29 December 2026, 20:00 UTC** (30 December, 04:00 Beijing). Check the active event form before publishing. This local package does not publish or submit anything.

## Before you commit to entering

Review the [current DoraHacks event and linked SDF rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/detail) yourself. Confirm eligibility, residence restrictions, team and payee requirements, and whether you are willing and able to receive XLM and complete the applicable checks. The organizer’s current rules and written award notice control.

**Reported prize pool — US$10,000 equivalent, paid in XLM.** See the [published event breakdown](https://web3voyager.com/event/stellar-hacks-full-orbit) and confirm the valuation date and payout terms with the organizer.

| Rank | #1 | #2 | #3 | #4 | #5 | #6–10 |
|---|---:|---:|---:|---:|---:|---:|
| USD equivalent | $3,000 | $2,000 | $1,250 | $1,000 | $750 | $400 each |

- [ ] **Wallet.** Confirm your payout address under the [official rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules). A self-custodied Stellar `G…` account you control avoids exchange memo errors; if the organizer allows an eligible exchange address, include the exact required Memo and verify deposit compatibility first. Never share a private key or recovery phrase. The temporary Testnet keys in this demo cannot receive a real prize.
- [ ] **Identity and tax.** Winners must complete **Didit** identity verification (government-issued ID + live selfie) and any required tax documentation (such as [Form W-8BEN](https://www.irs.gov/instructions/iw8ben) for non-US individuals) through the official organizer channel.
- [ ] **Response time.** Per the official rules, identity verification and award steps must be completed within **14 days** of award notification (failure or late response may forfeit the prize). Confirm the exact deadline in your notice immediately.

## Give judges two verification paths

From the repository root, install dependencies once with `npm ci`. Both commands below are read-only.

| Live RPC + optional new order | Permanent signed XDR archive |
|---|---|
| `node scripts/verify-proof.mjs --live` | `node scripts/verify-proof.mjs --offline` |
| Compare the current contract code, six persistent orders, locked total and native SAC balance. Match retained transactions and events to the archive. | Check 25 transaction hashes and signatures, commitments, prediction scores, saved events and transfers in the [original XDR archive](TESTNET_OPERATIONS.json). |
| To see a new settlement, open the console, choose **Run live order** and select a budget. This separate action signs a fresh 12 XLM Testnet order. Both recorded runs took 20 seconds from funding to settlement. Allow extra time for network delays. | The archive survives public history pruning with the repository. It proves what was signed and lets judges check consistency. It cannot independently prove consensus inclusion, current balances or a live deployment. |

When the [RPC retention window](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getHealth) advances, **Live Contract + Permanent Signed XDR Archive** shows the current checks alongside archived history. The console marks each source in **Proof trail**. Explorer links depend on third-party retention. If the deployment disappears after a Testnet reset, present the offline proof and disclose the reset.

## Before opening the form

- [ ] **Required — public GitHub repository URL.** Publish the reviewed sources under your account. Include the README, MIT license, lockfiles, deployed WASM, signed XDR proof, scripts and screenshots. Exclude local tooling, caches, environments, work files and credentials. Open the repository and evidence in a signed-out window.
- [ ] **Hosted demo URL (recommended; clear run instructions may substitute per rules).** Use the included [Vercel configuration](../vercel.json) or [Netlify configuration](../netlify.toml) from the repository root with Node 24. The build runs `npm run build` and serves `dist/`. For GitHub Pages, publish the contents of `dist/` at the site root. To skip the build on a static host, upload a copy of `ORBITESCROW.html` named `index.html` as the whole site. Assets use relative paths and the console uses hash navigation. No API keys or server functions are needed.
- [ ] Check the hosted URL in an incognito window and on a phone. Confirm **Live Testnet** reports an RPC ledger, open **Proof trail**, follow both settlement links, then try `#replay` and `#lab`. If earlier history has expired, confirm that the console identifies live state and archived transactions separately. Do not label cached checks as live.
- [ ] **Video URL (optional per official rules, recommended).** Upload [the 105-second 1080p WebM](../release/ORBITESCROW_Demo.webm) to an accepted host under your account. Select [the cover](../release/ORBITESCROW_Cover.png). The English text is already burned in. Supply [the time-aligned SRT](../release/ORBITESCROW_Demo.srt) as an optional accessible track if supported. Check playback without sign-in, sound off, without double captions. Confirm the host has finished 1080p processing.
- [ ] Verify the organizer’s current eligibility, team, track, licensing and media fields yourself. Keep the public URLs, team details and submission confirmation outside the source archive.

## Fill the form

1. Extract the full package. Open **[ORBITESCROW_Submission.html](../release/ORBITESCROW_Submission.html)** in Chrome. Each Copy button copies one field. The evidence button collects all 25 links with their ledger numbers, routes and contract IDs. If clipboard access is blocked the page selects the text for manual copying.
2. On [DoraHacks](https://dorahacks.io/), sign in and open **Stellar Hacks: Full Orbit**. Use the project submission form. Enter **ORBITESCROW**, the short pitch and the public links above. Paste the prepared description and evidence below into the appropriate fields. If space is tight, put the two settlement links first and point to the repository README for the complete list.
3. Preview the submission as a judge. Confirm all links are public, both transactions show the same contract and the video plays. Submit once before the deadline and save the confirmation.

**Two decisive receipts** · [226 pays the worker](https://stellar.expert/explorer/testnet/tx/1851c6d9201b82903e5fb45f61cf71f7d45afd39eded1a12a9f1646a26c76ed2) · [225 refunds the employer](https://stellar.expert/explorer/testnet/tx/6e884737cf10dc9199ce968bdfa284a65f2d50fab07f8f18d1c6fe2c2a35c8a2)

## English copy for the form

<!-- proof:start -->
### Project name

ORBITESCROW

### One-line pitch

Model teams fund a blind test. Soroban checks the agent’s predictions against a committed answer key and settles the reward in native XLM.

### Project description

A buyer testing a quantized model knows the hidden labels but cannot know the hash of the agent’s predictions. Prepayment rewards a bad submission. Payment after delivery lets a buyer keep the results and walk away.

ORBITESCROW lets fine-tuning and quantization teams, blind benchmark bounty platforms, distributed red teams and labeling buyers commission measurable work from independent inference agents. The buyer locks XLM and commits to salted labels. The agent signs 240 predictions. On reveal, Soroban counts correct bits and transfers XLM in the same transaction.

For a marketplace charging an illustrative 15–20%, a 1,200-unit job costs 180–240 units in commission. The fee alone gives neither party a verifiable blind acceptance rule. ORBITESCROW has no percentage commission in this prototype. Stellar network and storage fees still apply.

### What makes it different

- One prediction at Q073 decides a 1,200 XLM Testnet reward. A score of 226 pays the agent. A score of 225 refunds the buyer.
- Stellar puts SHA-256, scoring and the native XLM Stellar Asset Contract transfer in one atomic invocation. No separate payout service is needed.
- CAP-84 routes identify six equal deposits under a single contract. Timed refunds, arbitration and a keeper-triggered default cover stalled orders.
- The two browser orders spent about 0.045 test XLM each on lock, prediction and settlement. Initial storage costs can be higher.
- Verify 25 signed transactions offline or run a fresh 12 XLM order with temporary Testnet keys. Both recorded browser runs took 20 seconds from funding to settlement. Timing varies.

### Technology

Stellar Testnet - Protocol 30 Bell - Soroban Rust SDK 30.1.0 - Native XLM Stellar Asset Contract - CAP-84 muxed contract addresses - Stellar JS SDK 17.4.0 - TypeScript - Vite - Logistic regression - Web Crypto - Playwright and real Chrome

### Scope and limitations

Testnet prototype with no claimed production customers. The benchmark is a reproducible synthetic fixture. Its public labels and selected training budgets demonstrate a boundary case. The contract checks the reveal and score. Label quality and model provenance remain outside its checks. Timeout settlement needs a keeper call. The two refusals are RPC simulations without transaction hashes. No independent security audit or production deployment is claimed.

### Testnet proof block

```text
ORBITESCROW · Stellar Testnet · Soroban 30
Contract       CB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEJS7
WASM SHA-256   86e0df3a4b4b204b51caac41812b060cff440ad8da7d3e0d8fda9880a72be70c
Native XLM SAC CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC
employer       GD4JM3ZESKGQEKNVHQRPSBZM3RPNFNVMVHH3GIFXJNDVQVCL7LC4DGJ5
worker         GD7PRHOLB3PX6HFBMMEOEWUR2VXUFWEJSWAYQTIQANQN6GE674QA5RVA
arbiter        GBHL4YKGZYW5RVVZRV54DOSWEGLEACA5VUUFNMGP6MIGHLHPIEM5G2JS
deployer       GBIDAEZLGN4JWJY7YAUSW3WCNUP65WWXHFYEE3RM47FDWIMBBSV2PLWU

Order ID and CAP-84 route
A  5897498327437691809  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUEDUG
B  5897498327437691810  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUJSHG
C  5897498327437691811  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUNCWG
D  5897498327437691812  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUSRBG
E  5897498327437691813  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLUWBQG
F  5897498327437691814  WB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEUOYD55YMYSLU3QDG

6 equal orders | 3,600 XLM paid | 3,600 XLM refunded | 0 outstanding
RPC simulations only | BadCommitment #2 at ledger 6448384 | BadState #1 at ledger 6448386

Fund deployer | 6448355 | https://stellar.expert/explorer/testnet/tx/2c30ea8e44c6e4bcfd393470641794108afdb195bd25c81ed23de19ca00829b5
Prepare deployment accounts | 6448356 | https://stellar.expert/explorer/testnet/tx/8a8f940575428acea20bcd1e51fd9dc0e0f6b79514af3caaaa8e9364d9a134cf
Upload WASM | 6448357 | https://stellar.expert/explorer/testnet/tx/f794b3930cf152e93d82d4b1b0d3717c49fe170c2650d61376ce562c5f6791c4
Deploy contract | 6448358 | https://stellar.expert/explorer/testnet/tx/fc8187b4c2ce1ab390effcb74ddb208a3653a8bef012d3626bb0ce9c41f30e09
Fund employer | 6448378 | https://stellar.expert/explorer/testnet/tx/1259c7d11c5700e1ce9938fd3612ef499a6e104bd57a75f5525ad68fcef35d06
Create worker and arbiter | 6448380 | https://stellar.expert/explorer/testnet/tx/2b1e6469b9be71294b27a01f4e9d033ef840733a2140789c308d9e5278eff6fd
A · Lock 1,200 XLM | 6448381 | https://stellar.expert/explorer/testnet/tx/9f49fa8962edbccd1e039028e879cd0d64c05ad07711c228a7aeca982df57629
B · Lock 1,200 XLM | 6448382 | https://stellar.expert/explorer/testnet/tx/3b5a1359c92b07017a4c64e6a827782bcedf54ebb096cc3e16ba5eee7637fe36
A · Submit prediction | 6448383 | https://stellar.expert/explorer/testnet/tx/daaaee1cf8e28a733d83e58e96c5a12a1646f256f31775ee79dac997e82bf515
B · Submit prediction | 6448384 | https://stellar.expert/explorer/testnet/tx/ad81c218f76dc3be9db29b4cc32d440ddbcc7c0a70221c3571119972ec2ceff8
A · Reveal and score · 226/240 | 6448386 | https://stellar.expert/explorer/testnet/tx/1851c6d9201b82903e5fb45f61cf71f7d45afd39eded1a12a9f1646a26c76ed2
B · Reveal and score · 225/240 | 6448387 | https://stellar.expert/explorer/testnet/tx/6e884737cf10dc9199ce968bdfa284a65f2d50fab07f8f18d1c6fe2c2a35c8a2
C · Lock 1,200 XLM | 6448388 | https://stellar.expert/explorer/testnet/tx/7bd59894f5fcde640f0c371f97d302c27287fc3af07d5f46271818d9cb6ff817
D · Lock 1,200 XLM | 6448389 | https://stellar.expert/explorer/testnet/tx/96de4a2de63fb9669ca1962c8ca86238fe436079a81363f34f794c4d251d8b2c
E · Lock 1,200 XLM | 6448390 | https://stellar.expert/explorer/testnet/tx/2918fd68f04cd418d04eca08683b7d193220e006c5c0059ba5ed11a77f8511df
F · Lock 1,200 XLM | 6448391 | https://stellar.expert/explorer/testnet/tx/4881517f5781e14dc4485f1ab27cef5b410320b1ba51c3bc2ce05c11c780f21b
D · Submit prediction | 6448392 | https://stellar.expert/explorer/testnet/tx/94a985c714e27714e68519f0c797d788001ea1f7987840813542d5d95cd2d4a8
E · Submit prediction | 6448393 | https://stellar.expert/explorer/testnet/tx/b32f33b5ab2bae422b18591ce347deec0aaba8b0e735667cab4d7aec41578f2c
F · Submit prediction | 6448394 | https://stellar.expert/explorer/testnet/tx/0de175c0d01b85297576b575516dc83e3760f6eab0ccb5f497af502904d73685
C · Missed delivery refund | 6448422 | https://stellar.expert/explorer/testnet/tx/fc6e6b7287d3bbb9162d9b91799aac3369d44b81a06265dca69b99db3f19f1b9
E · Open dispute | 6448427 | https://stellar.expert/explorer/testnet/tx/4c8d74ade6cc60bd6c1d89438168db3aacbd0472d6d843e27fe39b2dd9c0726b
F · Open dispute | 6448428 | https://stellar.expert/explorer/testnet/tx/4dd02289e87886af178351d0213c85875d85a7c4310504901464d60eb8419d79
F · Arbiter refund | 6448429 | https://stellar.expert/explorer/testnet/tx/01fba249cbf0370e100854122d4358caa8c68070976fa5a1f2e0338b3298f9e8
D · Default payment | 6448448 | https://stellar.expert/explorer/testnet/tx/1a4f5d740970b013d73fe2e5184d6829040ea502fb612a5bdf66674d3d239767
E · Default payment | 6448449 | https://stellar.expert/explorer/testnet/tx/df2db16a2f2677e5de622141fe11454ae35f1769c1f79911157dea2373d6fc93
```
<!-- proof:end -->

## 105-second walkthrough

| Film time | Presenter cue |
|---|---|
| 00:00–00:07 | How do you pay an agent for work you cannot predict? How can the agent trust the grading? |
| 00:07–00:22 | Open the live console. Atlas commits to a salted key. Show the two W routes and equal stakes under one contract. |
| 00:22–00:29 | Nova trains on the labeled examples and signs 30 bytes of predictions. |
| 00:29–00:42 | Soroban checks the key and settles in one invocation. Missed delivery and a silent arbiter have timed exits. |
| 00:42–00:56 | Switch A to B. The threshold is 226. Only Q073 differs, moving 1,200 test XLM in the opposite direction. |
| 00:56–01:06 | Flip one answer locally. Point out the archived RPC simulation errors for tampering and replay. |
| 01:06–01:22 | Filter the proof trail. Open both Stellar Expert receipts and compare return values and adjacent ledgers. |
| 01:22–01:29 | Show the two additional 12 XLM browser receipts from desktop and mobile viewports. |
| 01:29–01:38 | Run the read-only verifier. Point to 25 transactions, 19 contract events and 0 outstanding XLM. |
| 01:38–01:45 | Commit the key. Score the work. Settle on Stellar. |

For a live presentation, preflight with `node scripts/verify-proof.mjs --live`. Use the four-step walkthrough on the homepage to stay within time. A fresh **Run live order** takes extra ledgers and uses temporary Testnet keys. If offline, open `ORBITESCROW.html#replay` and use `node scripts/verify-proof.mjs --offline`. The older seven-transaction Classic control is historical, and its time predicates never scored predictions.
