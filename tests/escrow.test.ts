import { describe, expect, it } from 'vitest'
import { sandbox, totals, transition, sha256, sampleFor, textBytes, LIMIT, type Command, type Escrow } from '../src/escrow'

const start = 1700000000
const initial = () => sandbox(start)
const deliver = (s: Escrow, id = 2) => transition(s, id, { kind: 'prove', role: 'worker', bytes: textBytes(sampleFor(id)) })
const award = { kind: 'release', role: 'employer' } as const
const refund = { kind: 'refund', role: 'clock' } as const
const expire = { kind: 'advance', role: 'clock' } as const
const dispute = { kind: 'dispute', role: 'worker' } as const

describe('Offline SDK', () => {
  it('hashes actual UTF-8 and binary bytes and rejects empty or oversized payloads', async () => {
    expect(await sha256(textBytes('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(await sha256(Uint8Array.from([97, 98, 99]))).toBe(await sha256(textBytes('abc')))
    expect(await sha256(textBytes('🌌'))).not.toBe(await sha256(textBytes('🛰️')))
    await expect(sha256(new Uint8Array(0))).rejects.toThrow()
    await expect(sha256(new Uint8Array(LIMIT + 1))).rejects.toThrow()
    await expect(sha256(new Uint8Array(LIMIT))).resolves.toHaveLength(64)
  })
  it('keeps the original state immutable and conserves committed funds', async () => {
    const s = await initial()
    expect(totals(s)).toEqual({ budget: 7500, locked: 6300, released: 1200, refunded: 0, pending: 0 })
    const proven = await deliver(s)
    const settled = await transition(proven, 2, award)
    expect(s.milestones[1]?.state).toBe('locked')
    expect(proven.milestones[1]?.state).toBe('proven')
    expect(totals(proven)).toEqual(totals(s))
    expect(totals(settled)).toMatchObject({ released: 3600, locked: 3900 })
    expect(settled.events.at(-1)).toMatchObject({ kind: 'release', actor: 'Atlas', amount: 2400 })
  })
  it('rejects an extra newline, another milestone, bypassed roles and unproven release', async () => {
    const s = await initial()
    for (const text of [sampleFor(2) + '\n', sampleFor(1)]) {
      await expect(transition(s, 2, { kind: 'prove', role: 'worker', bytes: textBytes(text) })).rejects.toThrow(/match/)
    }
    await expect(transition(s, 2, award)).rejects.toThrow()
    await expect(transition(s, 9, award)).rejects.toThrow()
    await expect(transition(await deliver(s), 2, { ...award, role: 'worker' } as unknown as Command)).rejects.toThrow()
    expect(s.events).toHaveLength(3)
  })
  it('enforces deadline equality, rejects early refunds and terminal-state replays', async () => {
    const s = await initial()
    await expect(transition(s, 2, refund)).rejects.toThrow()
    const due = await transition(s, 2, expire)
    expect(due.now).toBe(due.milestones[1]?.deadline)
    await expect(deliver(due)).rejects.toThrow(/expired/)
    const paid = await transition(due, 2, refund)
    expect(totals(paid)).toMatchObject({ refunded: 2400, locked: 3900 })
    for (const id of [1, 2]) {
      await expect(transition(paid, id, refund)).rejects.toThrow()
      await expect(transition(paid, id, award)).rejects.toThrow()
      await expect(deliver(paid, id)).rejects.toThrow()
      await expect(transition(paid, id, dispute)).rejects.toThrow()
    }
  })
  it('freezes a disputed payout and permits either binding arbiter verdict once', async () => {
    const proven = await deliver(await initial())
    const late = await transition(proven, 3, expire)
    await expect(transition(late, 2, refund)).rejects.toThrow()
    const frozen = await transition(late, 2, dispute)
    await expect(transition(frozen, 2, award)).rejects.toThrow()
    await expect(transition(frozen, 2, refund)).rejects.toThrow()
    for (const kind of ['award', 'return'] as const) {
      const decision = { kind, role: 'arbiter' } as const
      const done = await transition(frozen, 2, decision)
      expect(done.milestones[1]?.state).toBe(kind === 'award' ? 'released' : 'refunded')
      await expect(transition(done, 2, decision)).rejects.toThrow()
    }
  })
  it('rejects invalid totals and a forged proof state', async () => {
    const forged = await deliver(await initial())
    forged.milestones[1]!.proof = '0'.repeat(64)
    await expect(transition(forged, 2, award)).rejects.toThrow()
    for (const amount of [Infinity, -1, 0, 0.1, Number.MAX_SAFE_INTEGER]) {
      forged.milestones[1]!.amount = amount
      expect(() => totals(forged)).toThrow()
    }
  })
})
