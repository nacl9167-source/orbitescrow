# Commit, predict, settle

## What is being bought?

Atlas has a labeled evaluation set and wants Nova to classify a set of unseen inputs. Atlas knows the labels. It has no need to know Nova’s predictions in advance. Both parties choose the public data digest, the passing count, the amount, the deadlines and a neutral arbiter. Atlas commits to the labels before Nova signs the predictions.

A signed submission fixes one 240-bit response. The employer cannot change the committed key after seeing that response. Successful scoring, the order’s final state and the native XLM transfer share one Soroban transaction.

## Data and wire format

The [public fixture](../src/protocol/telemetry.json) contains 128 training rows with labels and 240 inference rows with five telemetry features each. The dataset digest covers the UTF-8 bytes of the parsed fixture serialized with JavaScript `JSON.stringify`, preserving the published property and row order, without a trailing newline.

```text
dataset SHA-256 = 9b2701b6b3a1be8a0027f3c0e9ae0278223799e2017914309021925b8987b6c2
network_id      = SHA256(UTF8(Stellar Testnet passphrase))
domain_binding  = XDR(ScVal::Vec[
                    Symbol("orbit_commit_v1"), Bytes(network_id),
                    Address(current_contract), Map(terms)
                  ])
commitment      = SHA256(answer_bitmap[30] || random_salt[32] || domain_binding)
correct         = 240 - sum(popcount(answer_byte XOR prediction_byte))
```

Bit zero is the high bit of byte zero, so Q001 uses mask 128 and Q240 uses mask 1 of the last byte. The threshold is an inclusive integer from 1 to 240. No floating-point rounding participates in settlement.

The terms map uses sorted symbol keys. Set `amount` as positive i128 stroops bounded by i64::MAX. Encode the order `id`, `submit_by`, `reveal_by` and `arbitrate_by` as u64, `threshold` as u32, `default_worker` as true, `dataset` as 32 bytes, and `employer`, `worker`, `arbiter` as three distinct existing G addresses. Use decimal strings for large integers at JSON boundaries. The contract enforces a nonzero ID, digest and dataset, increasing deadlines and at most seven days to the arbitration cutoff. The Rust and TypeScript tests share a known-answer XDR vector.

[The worker](../scripts/worker.mjs) computes the digest, checks the on-chain worker address and trains a batch logistic classifier with zero initial weights, an intercept and five normalized features. A nonnegative logit maps to 1. The CLI worker owns a separate key and receives the order reference and training budget over IPC. The two calibrated budgets produce a single changed inference at Q073. The client’s [reference label function](../src/protocol/employer.ts) is public to make the demonstration reproducible. Never treat this fixture as a blind benchmark or reuse its labels as a private key.

## One asset, many orders

The constructor checks the Testnet network ID and derives the native SAC from the native asset XDR. There is no asset switch or upgrade key. At lock, the contract requires a [CAP-84](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0084.md) muxed destination whose base is the current contract and whose unsigned ID equals the order ID. The SAC transfer event includes `to_muxed_id`. Reconcile the inbound event against the order’s ID, sender, recipient and amount.

All W routes share the same underlying C balance. A W address is a routing identifier. The persistent order ledger enforces isolation and prevents ID reuse after closure. Sending a direct transfer to a W or C address bypasses order creation and cannot establish an escrow claim. Use `create_escrow` exclusively.

## Clock and authorization

Time is the ledger close timestamp in UTC seconds. The intervals are half-open. No external oracle or trusted web service supplies the score or clock.

| From | Call | Authorization and window | Result |
|---|---|---|---|
| Unused ID | `create_escrow` | Employer, before submit cutoff | Lock XLM and enter Locked |
| Locked | `submit_prediction` | Worker, before submit cutoff | Save bitmap and timestamp, enter Submitted |
| Locked | `refund_expired` | Anyone from submit cutoff | Refund employer |
| Submitted | `reveal_and_settle` | Employer, before reveal cutoff | Verify key and pay worker at or above threshold, otherwise refund employer |
| Submitted | `raise_dispute` | Either named party from reveal cutoff until arbitration cutoff | Enter Disputed |
| Disputed | `resolve_dispute` | Arbiter before arbitration cutoff | Pay or refund as ruled |
| Submitted or Disputed | `settle_timeout` | Anyone from arbitration cutoff | Pay worker per the agreed default |
| Paid or Refunded | Any further financial transition | Closed | Reject with BadState, repeated creation uses AlreadyUsed |

A bad opening raises `BadCommitment` before scoring. The prediction remains immutable. Timeouts set eligibility and **a caller still has to submit a transaction**. The worker-favoring default removes an employer’s incentive to get a refund by simply withholding an answer. The trade-off is that an unresponsive employer and arbiter can allow a low-quality response to be paid. Arbitration trusts the selected arbiter and does not compute a score. The contract has no subjective appeal after a valid scored reveal.

## Conservation and recovery

Every order write emits an `orbit` event with ID, action, phase, amount, optional correct count, ledger time and the updated locked total. State updates precede the fixed SAC call. A failed transfer rolls the transaction back, including the event. The only permitted principals are ordinary accounts. State transitions accept no caller-selected token contracts or payout destinations.

At every committed step the locked total equals the sum of nonterminal stakes. The underlying SAC balance must cover this amount and can exceed it after unsolicited deposits. The archived six-order run ended with both values at zero. Future users can independently open other orders on the same deployment.

Order writes extend the instance, code and persistent order TTL toward 518,400 ledgers, capped by the host maximum, when below half that target. Anyone may call `keep_alive(id)`. A keeper should monitor deadlines, resource fees and TTL. Restore archived entries if required before invoking. Liveness assumes available ledgers, usable recipient accounts and a caller willing to pay the Testnet fee. A removed recipient account, network reset or lack of callers can still prevent completion. Demo keys are temporary and never exported.

## Inspecting the evidence

[Signed transactions and result metadata](TESTNET_OPERATIONS.json) retain the raw records for [the primary run](TESTNET_PROOF.json). The offline verifier recomputes transaction hashes, signatures, invocation arguments, W routes, score, state transitions, SAC transfers and balances. The two unsigned refusal simulations carry captured diagnostics. Simulations do not enter ledger history. An offline file alone cannot establish consensus inclusion or authenticate an RPC response.

The live verifier reads the code and state, compares confirmed transactions and contract events, checks pool coverage and replays the terminal invocation in simulation. It canonicalizes the ordering of ledger change records and ignores only the host-local diagnostic metric `core_metrics.invoke_time_nsecs`. The submitted envelope, transaction result, ledger entries, event order, return values and fees remain checked. As RPC history rolls off, the verifier retains the live contract checks and uses signed XDR for records older than the node’s [inclusive history boundary](https://developers.stellar.org/docs/data/apis/rpc/api-reference/methods/getHealth). It retries a missing retained transaction and only treats it as archived if the boundary has advanced past its ledger. A mismatch inside the window still fails verification. The Testnet deployment and explorer history can be reset.

The older [Classic receipts](CLASSIC_TESTNET_PROOF.json) remain an engineering control. Time predicates governed those claims. The deployed [Soroban code](../contracts/orbit_escrow/soroban/src/lib.rs) governs all six evaluation orders and both separate browser orders.
