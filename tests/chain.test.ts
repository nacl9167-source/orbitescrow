import { afterEach, describe, expect, it, vi } from 'vitest'
import archive from '../docs/CLASSIC_TESTNET_OPERATIONS.json'
import { audit, checkHorizon, evidence, expertTx, HORIZON, replay, stepCount } from '../src/chain.ts'
import { sandbox, sha256, sampleFor, textBytes, totals, transition } from '../src/escrow.ts'

describe('Testnet receipt player', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('never requests an endpoint to play back a receipt or run the sandbox', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    for (let i = 0; i <= stepCount; i++) {
      const state = replay(i)
      const { budget, released, refunded, locked, pending } = totals(state)
      expect(budget).toBe(locked + released + refunded + pending)
      const exported = audit(state)
      if (!('replayedTransactions' in exported)) throw new Error('Missing replay evidence')
      expect(exported.replayedTransactions).toHaveLength(i)
      expect(state.events).toHaveLength(i)
    }
    expect(totals(replay(3)).locked).toBe(7500)
    expect(totals(replay())).toEqual({ budget: 7500, locked: 0, released: 6600, refunded: 900, pending: 0 })
    const offline = audit(await sandbox())
    expect(offline.mode).toBe('offline-simulation')
    expect(offline.network).toBeNull()
    expect(offline).not.toHaveProperty('accounts')
    expect(offline).not.toHaveProperty('replayedTransactions')
    expect(f).not.toHaveBeenCalled()
  })
  it('keeps the recorded mode read-only and validates cursors and explorer paths', async () => {
    await expect(transition(replay(3), 1, { kind: 'advance', role: 'clock' })).rejects.toThrow(/read-only/)
    for (const n of [-1, 2.5, stepCount + 1]) expect(() => replay(n)).toThrow()
    expect(() => expertTx('../x')).toThrow()
    for (const r of evidence.transactions) expect(expertTx(r.hash)).toBe(r.expertUrl)
    for (const m of replay().milestones) expect(await sha256(textBytes(sampleFor(m.id)))).toBe(m.commitment)
  })
  it('checks the actual ledger fields, stops on network mismatch and detects a tampered result', async () => {
    const signal = new AbortController().signal
    let wrongNetwork = true
    let tampered = false
    let alterCommitment = false
    const lookup = vi.fn(async (url: string) => {
      expect(url.startsWith(HORIZON + '/')).toBeTruthy()
      if (url === HORIZON + '/') return Response.json({ network_passphrase: wrongNetwork ? 'unknown' : evidence.networkPassphrase })
      const ops = archive.records.find(record => url.includes(record.tx.hash + '/operations?'))?.ops
      if (ops) {
        const list = structuredClone(ops)
        if (alterCommitment && list.length === 8) Object.assign(list[0]!, { value: 'AA==' })
        return Response.json({ _embedded: { records: list } })
      }
      const tx = evidence.transactions.find(r => url.endsWith(r.hash))!
      return Response.json({
        hash: tx.hash, ledger: tx.ledger, source_account: tx.source, successful: !tampered,
        operation_count: tx.operationCount, created_at: tx.at
      })
    })
    vi.stubGlobal('fetch', lookup)
    await expect(checkHorizon(signal)).rejects.toThrow(/network/)
    expect(lookup).toHaveBeenCalledTimes(1)
    wrongNetwork = false
    await expect(checkHorizon(signal)).resolves.toBe(stepCount)
    alterCommitment = true
    await expect(checkHorizon(signal)).rejects.toThrow(/Commitment mismatch/)
    alterCommitment = false
    tampered = true
    await expect(checkHorizon(signal)).rejects.toThrow(/mismatch/)
  })
})
