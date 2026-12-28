import { describe, expect, it, vi, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { balanceIds, plan, settlement, requireTestnet, NETWORK, FRIEND, receipt, funding, entries } from '../scripts/protocol.mjs'
import { checkArchive, checkOperations, checkShape } from '../scripts/verify-classic.mjs'
import { request, submit } from '../scripts/horizon.mjs'
import { sign, fresh } from '../scripts/native-xdr.mjs'

const proof = JSON.parse(readFileSync(new URL('../docs/CLASSIC_TESTNET_PROOF.json', import.meta.url)))
describe('Testnet guards and settlement protocol', () => {
  it('revalidates the actual saved Horizon operations and effects with no network', () => {
    const archive = JSON.parse(readFileSync(new URL('../docs/CLASSIC_TESTNET_OPERATIONS.json', import.meta.url)))
    expect(() => checkArchive(proof, archive)).not.toThrow()
    expect(archive.records.flatMap(r => r.ops)).toHaveLength(18)
    const balance = archive.records[2].ops[1]
    balance.claimants[0].predicate.abs_before_epoch = '0'
    expect(() => checkArchive(proof, archive)).toThrow()
  })
  it('joins equal 1200/1200 Classic deposits by operation ID despite reordered effects', () => {
    const original = JSON.parse(readFileSync(new URL('../docs/CLASSIC_TESTNET_OPERATIONS.json', import.meta.url)))
    const { ops, effects } = original.records[2]
    const balances = effects.filter(e => e.type === 'claimable_balance_created').slice(0, 2)
    const ids = balances.map(x => x.balance_id)
    const items = [{ amount: 1200 }, { amount: 1200 }]
    const operations = ops.filter(o => o.type === 'create_claimable_balance').slice(0, 2)
    operations[1].amount = balances[1].amount = '1200.0000000'
    expect(balanceIds(items, operations, balances.reverse())).toEqual(ids)
    expect(new Set(ids).size).toBe(2)
    const saved = balances[0].id
    balances[0].id = balances[1].id
    expect(() => balanceIds(items, operations, balances)).toThrow()
    balances[0].id = saved
    balances[0].balance_id = balances[1].balance_id
    expect(() => balanceIds(items, operations, balances)).toThrow()
  })
  afterEach(() => vi.unstubAllGlobals())
  it('rejects all endpoint overrides and unexpected networks before signing', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    for (const path of ['https://example.invalid', '//example.invalid/', 'http://horizon-testnet.stellar.org', 'https://friendbot.stellar.org/?addr=invalid']) {
      await expect(request(path)).rejects.toThrow(/Testnet/)
    }
    await expect(request('/accounts', { method: 'POST' })).rejects.toThrow()
    expect(f).not.toHaveBeenCalled()
    const root = { network_passphrase: NETWORK, history_latest_ledger: 123, _links: { friendbot: { href: FRIEND + '{?addr}' } } }
    expect(() => requireTestnet(root)).not.toThrow()
    expect(() => requireTestnet({ ...root, network_passphrase: 'different network' })).toThrow()
    expect(() => receipt({ successful: false }, 'lock')).toThrow()
  })
  it('builds four complementary time predicates with raw commitments and rejects tampered delivery', () => {
    const p = plan(proof.accounts, 1000)
    expect(p.open.map(a => a.amount)).toEqual([funding.worker, funding.escrow])
    expect(p.lock).toHaveLength(8)
    for (const [i, m] of p.items.entries()) {
      expect(p.lock[2 * i]).toMatchObject({ kind: 'data', digest: m.sha256 })
      expect(p.lock[2 * i + 1]).toEqual({ kind: 'balance', amount: m.amount, deadline: m.deadline, worker: proof.accounts.worker, employer: proof.accounts.employer })
      const id = proof.milestones[i].balanceId
      expect(settlement(m, id).map(x => x.kind)).toEqual(['data', 'claim'])
      expect(settlement(m, id, true)).toEqual([{ kind: 'claim', balanceId: id }])
      expect(() => settlement({ ...m, sha256: '0'.repeat(64) }, id)).toThrow(/mismatch/)
      expect(() => settlement(m, 'invalid')).toThrow()
    }
  })
  it('signs deterministic bounded envelopes only for fresh keys', () => {
    const [employer, worker, escrow] = [fresh(), fresh(), fresh()]
    const p = plan({ employer: employer.publicKey, worker: worker.publicKey, escrow: escrow.publicKey }, 1000)
    const build = (sequence) => sign(escrow, sequence, p.lock, 'ORBIT lock', 1180)
    expect(build('30')).toEqual(build('30'))
    expect(build('30').hash).not.toEqual(build('31').hash)
    expect(() => sign(escrow, '30', plan(proof.accounts, 1000).lock, 'ORBIT lock', 1180)).toThrow(/fresh/)
  })
  it('reconciles a timed-out submission by its existing transaction hash without repeating the POST', async () => {
    const hash = proof.transactions[3].hash
    const f = vi.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce(Response.json({ successful: true, hash }))
    vi.stubGlobal('fetch', f)
    expect((await submit({ hash, xdr: 'local-test-only' })).hash).toBe(hash)
    expect(f).toHaveBeenCalledTimes(2)
    expect(f.mock.calls.map(c => c[1].method)).toEqual(['POST', 'GET'])
  })
  it('detects a damaged proof record, wrong payment, missing credit and altered hash', () => {
    checkShape(proof)
    for (const edit of [
      p => p.milestones[0].sha256 = '0'.repeat(64),
      p => p.transactions[4].hash = p.transactions[3].hash,
      p => p.milestones[3].deadline += 2000,
      p => p.accounts.escrow = p.accounts.employer,
      p => p.budgetXlm += 1,
      p => p.transactions[1].expertUrl = 'https://example.invalid',
    ]) {
      const p = structuredClone(proof); edit(p)
      expect(() => checkShape(p)).toThrow()
    }
    const row = proof.transactions[3]
    const recipient = proof.accounts.worker
    const m = proof.milestones[0]
    const common = { transaction_hash: row.hash, transaction_successful: true, source_account: recipient }
    const ops = [
      { ...common, type: 'manage_data', name: 'orbit:proof:1', value: Buffer.from(entries[0].sha256, 'hex').toString('base64') },
      { ...common, type: 'claim_claimable_balance', claimant: recipient, balance_id: m.balanceId },
    ]
    const effects = [
      { type: 'claimable_balance_claimed', asset: 'native', balance_id: m.balanceId, account: recipient, amount: m.amount },
      { type: 'account_credited', asset_type: 'native', account: recipient, amount: m.amount },
    ]
    const check = () => checkOperations(proof, row, ops, effects)
    expect(check).not.toThrow()
    ops[1].claimant = proof.accounts.employer
    expect(check).toThrow()
    ops[1].claimant = recipient
    effects[1].amount++
    expect(check).toThrow()
    effects[1].amount--
    ops[0].value = 'different'
    expect(check).toThrow()
  })
})
