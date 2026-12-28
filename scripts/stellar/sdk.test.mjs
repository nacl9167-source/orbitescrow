import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk'
import { plan, settlement } from '../protocol.mjs'
import * as native from '../native-xdr.mjs'
import * as sdk from './sdk.mjs'

const proof = JSON.parse(readFileSync(new URL('../../docs/CLASSIC_TESTNET_PROOF.json', import.meta.url)))
const accounts = driver => ({ employer: driver.fresh(), worker: driver.fresh(), escrow: driver.fresh() })
const publicKeys = keys => Object.fromEntries(Object.entries(keys).map(([role, k]) => [role, k.publicKey]))

test('SDK signs a bounded transaction under the Testnet passphrase', () => {
  const keys = accounts(sdk)
  const p = plan(publicKeys(keys), 1700000000)
  const tx = sdk.sign(keys.employer, '1234', p.open, 'ORBIT open', 1700000180)
  const parsed = TransactionBuilder.fromXDR(tx.xdr, Networks.TESTNET)
  assert.equal(Buffer.from(parsed.hash()).toString('hex'), tx.hash)
  assert.equal(parsed.sequence, '1235')
  assert.equal(parsed.operations.length, 2)
  assert.equal(parsed.source, keys.employer.publicKey)
  assert.equal(parsed.timeBounds.maxTime, '1700000180')
  assert.equal(Keypair.fromPublicKey(parsed.source).verify(parsed.hash(), parsed.signatures[0].signature), true)
})

test('both encoders agree on the hash for creation, lock, proof, claim and refund', () => {
  const keys = accounts(native)
  const p = plan(publicKeys(keys), 1700000000)
  const packets = [
    ['employer', p.open, 'ORBIT open'], ['escrow', p.lock, 'ORBIT lock'],
    ['worker', settlement(p.items[0], proof.milestones[0].balanceId), 'ORBIT release M1'],
    ['employer', settlement(p.items[3], proof.milestones[3].balanceId, true), 'ORBIT refund M4'],
  ]
  for (const [role, ops, memo] of packets) {
    const source = keys[role].publicKey
    const env = native.sign(keys[role], '1234', ops, memo, 1700000180)
    const unsigned = sdk.build(source, '1234', ops, memo, 1700000180)
    assert.equal(Buffer.from(unsigned.hash()).toString('hex'), env.hash)
    const parsed = TransactionBuilder.fromXDR(env.xdr, Networks.TESTNET)
    assert.equal(Keypair.fromPublicKey(source).verify(parsed.hash(), parsed.signatures[0].signature), true)
    assert.equal(parsed.operations.length, ops.length)
  }
})
