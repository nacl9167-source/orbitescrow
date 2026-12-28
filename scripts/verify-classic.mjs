import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { network, confirmed, records } from './horizon.mjs'
import { balanceIds, ACCOUNT, BALANCE, HASH, EXPERT, NETWORK, budget, entries, funding, receipt } from './protocol.mjs'

export function checkShape(proof) {
  assert.equal(proof.schema, 'orbitescrow.testnet.v1')
  assert.equal(proof.network, 'Stellar Testnet')
  assert.equal(proof.protocol, 'Stellar Classic')
  assert.equal(proof.networkPassphrase, NETWORK)
  assert.equal(proof.contractId, null)
  assert.equal(proof.budgetXlm, budget)
  assert.deepEqual(proof.openingXlm, funding)
  assert.deepEqual(Object.keys(proof.accounts).sort(), ['employer', 'escrow', 'worker'])
  const ids = Object.values(proof.accounts)
  assert.equal(new Set(ids).size, 3)
  for (const id of ids) assert.match(id, ACCOUNT)
  const rows = proof.transactions
  assert.equal(rows.length, 3 + entries.length)
  assert.deepEqual(rows.map(t => t.kind), ['friendbot', 'open', 'lock', 'release', 'release', 'release', 'refund'])
  assert.equal(new Set(rows.map(t => t.hash)).size, rows.length)
  assert.equal(proof.completedAt, rows.at(-1).at)
  let previous = 0
  for (const row of rows) {
    assert.match(row.hash, HASH)
    assert.equal(row.expertUrl, EXPERT + row.hash)
    assert.match(row.source, ACCOUNT)
    assert.ok(Number.isSafeInteger(row.ledger) && row.ledger >= previous)
    previous = row.ledger
    assert.ok(Number.isSafeInteger(row.feeStroops) && row.feeStroops >= 0)
  }
  assert.equal(proof.milestones.length, entries.length)
  assert.equal(new Set(proof.milestones.map(m => m.balanceId)).size, entries.length)
  for (const [i, expected] of entries.entries()) {
    const m = proof.milestones[i]
    const row = rows[3 + i]
    const { id, title, amount, sha256 } = m
    assert.deepEqual({ id, title, amount, sha256 }, expected)
    assert.match(m.balanceId, BALANCE)
    assert.equal(m.txHash, row.hash)
    assert.equal(m.id, row.milestoneId)
    assert.ok(Number.isSafeInteger(m.deadline) && m.deadline * 1000 > Date.parse(rows[2].at))
    if (i > 0) assert.ok(m.deadline > proof.milestones[i - 1].deadline)
    const refund = row.kind === 'refund'
    assert.equal(m.state, refund ? 'refunded' : 'released')
    assert.equal(Date.parse(row.at) >= m.deadline * 1000, refund)
    assert.equal(row.source, refund ? proof.accounts.employer : proof.accounts.worker)
  }
}

function checkData(op, key, value) {
  assert.equal(op.type, 'manage_data')
  assert.equal(op.name, key)
  assert.equal(op.value, Buffer.from(value, 'hex').toString('base64'))
}

export function checkOperations(proof, row, ops, effects) {
  const a = proof.accounts
  assert.equal(ops.length, row.operationCount)
  for (const op of ops) {
    assert.equal(op.transaction_hash, row.hash)
    assert.equal(op.transaction_successful, true)
    if (row.kind !== 'friendbot') assert.equal(op.source_account, row.source)
  }
  if (row.kind === 'friendbot') {
    assert.ok(ops.some(o => o.type === 'create_account' && o.account === a.employer && Number(o.starting_balance) > budget))
    return
  }
  if (row.kind === 'open') {
    assert.equal(row.source, a.employer)
    assert.equal(ops.length, 2)
    for (const [role, amount] of Object.entries(funding)) {
      assert.ok(ops.some(o => o.type === 'create_account' && o.account === a[role] && Number(o.starting_balance) === amount))
    }
    return
  }
  if (row.kind === 'lock') {
    assert.equal(row.source, a.escrow)
    assert.equal(ops.length, 2 * entries.length)
    assert.deepEqual(balanceIds(proof.milestones, ops, effects), proof.milestones.map(m => m.balanceId))
    for (const [i, m] of proof.milestones.entries()) {
      checkData(ops[i * 2], 'orbit:commit:' + m.id, m.sha256)
      const b = ops[i * 2 + 1]
      assert.equal(b.type, 'create_claimable_balance')
      assert.equal(b.asset, 'native')
      assert.equal(Number(b.amount), m.amount)
      assert.equal(b.claimants.length, 2)
      const [w, e] = b.claimants
      assert.equal(w.destination, a.worker)
      assert.equal(e.destination, a.employer)
      assert.equal(Number(w.predicate.abs_before_epoch), m.deadline)
      assert.equal(Number(e.predicate.not.abs_before_epoch), m.deadline)
    }
    return
  }
  const m = proof.milestones.find(m => m.id === row.milestoneId)
  const recipient = row.kind === 'refund' ? a.employer : a.worker
  assert.equal(ops.length, row.kind === 'refund' ? 1 : 2)
  if (row.kind === 'release') checkData(ops[0], 'orbit:proof:' + m.id, m.sha256)
  const claim = ops.at(-1)
  assert.equal(claim.type, 'claim_claimable_balance')
  assert.equal(claim.balance_id, m.balanceId)
  assert.equal(claim.claimant, recipient)
  assert.ok(effects.some(x => x.type === 'claimable_balance_claimed' && x.asset === 'native' && x.balance_id === m.balanceId &&
    x.account === recipient && Number(x.amount) === m.amount))
  assert.ok(effects.some(x => x.type === 'account_credited' && x.asset_type === 'native' &&
    x.account === recipient && Number(x.amount) === m.amount))
}

const pick = (x, keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(x, k)).map(k => [k, x[k]]))
const txFields = ['hash', 'successful', 'source_account', 'ledger', 'created_at', 'fee_charged', 'operation_count']
const opFields = ['id', 'transaction_hash', 'transaction_successful', 'source_account', 'type', 'account', 'starting_balance',
  'name', 'value', 'claimants', 'asset', 'amount', 'balance_id', 'claimant']
const effectFields = ['id', 'type', 'account', 'asset', 'asset_type', 'amount', 'balance_id']
const effectsToKeep = ['claimable_balance_created', 'claimable_balance_claimed', 'account_credited']

function checkRow(proof, row, record) {
  assert.ok(record?.tx, 'Transaction missing from evidence')
  assert.deepEqual(receipt(record.tx, row.kind, row.milestoneId), row)
  checkOperations(proof, row, record.ops, record.effects)
}

export function checkArchive(proof, archive) {
  checkShape(proof)
  assert.equal(archive.schema, 'orbitescrow.horizon.v1')
  assert.equal(archive.network, NETWORK)
  assert.equal(archive.records.length, proof.transactions.length)
  for (const [i, row] of proof.transactions.entries()) checkRow(proof, row, archive.records[i])
}

export async function verify(proof) {
  checkShape(proof)
  await network()
  const archive = { schema: 'orbitescrow.horizon.v1', network: NETWORK, records: [] }
  for (const row of proof.transactions) {
    const [tx, ops, effects] = await Promise.all([confirmed(row.hash, 2), records(row.hash, 'operations'),
    ['friendbot', 'open'].includes(row.kind) ? [] : records(row.hash, 'effects')])
    assert.ok(tx, 'Transaction not visible on Testnet')
    const item = {
      tx: pick(tx, txFields), ops: ops.map(o => pick(o, opFields)),
      effects: effects.filter(e => effectsToKeep.includes(e.type)).map(e => pick(e, effectFields))
    }
    checkRow(proof, row, item)
    archive.records.push(item)
    console.log('PASS', row.kind, row.milestoneId ?? '', tx.hash, 'ledger', row.ledger, ops.length, 'ops')
  }
  checkArchive(proof, archive)
  const refunded = proof.milestones.filter(m => m.state === 'refunded').reduce((s, m) => s + m.amount, 0)
  console.log('Verified', budget - refunded, 'XLM released and', refunded, 'XLM refunded on Testnet.')
  return archive
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const proof = JSON.parse(await readFile(new URL('../docs/CLASSIC_TESTNET_PROOF.json', import.meta.url), 'utf8'))
  const file = new URL('../docs/CLASSIC_TESTNET_OPERATIONS.json', import.meta.url)
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length === 1 && !['--offline', '--archive'].includes(args[0]))) throw new Error('Use --offline or --archive')
  if (args[0] === '--offline') {
    const archive = JSON.parse(await readFile(file, 'utf8'))
    checkArchive(proof, archive)
    console.log('PASS saved Horizon records agree with the proof. No network request was made.')
  } else {
    const archive = await verify(proof)
    if (args[0] === '--archive') await writeFile(file, JSON.stringify(archive, null, 2) + '\n')
  }
}
