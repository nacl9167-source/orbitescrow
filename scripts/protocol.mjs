import { createHash } from 'node:crypto'
import mission from '../src/mission.json' with { type: 'json' }

export const NETWORK = 'Test SDF Network ; September 2015'
export const HORIZON = 'https://horizon-testnet.stellar.org'
export const FRIEND = 'https://friendbot.stellar.org/'
export const EXPERT = 'https://stellar.expert/explorer/testnet/tx/'
export const HASH = /^[a-f0-9]{64}$/
export const ACCOUNT = /^G[A-Z2-7]{55}$/
export const BALANCE = /^00000000[a-f0-9]{64}$/
export const sha = (data) => createHash('sha256').update(data).digest()
export const digest = (data) => sha(data).toString('hex')
export const budget = mission.milestones.reduce((total, item) => total + item.amount, 0)
export const funding = { worker: 6, escrow: budget + 12 }
export const fee = 1000
export const entries = mission.milestones.map(({ sample, ...item }) => ({ ...item, sha256: digest(sample) }))

export function requireTestnet(root) {
  if (root.network_passphrase !== NETWORK ||
    root._links?.friendbot?.href?.split('{')[0] !== FRIEND ||
    !Number.isSafeInteger(root.history_latest_ledger)) {
    throw new Error('Unexpected Horizon network identity. Stopping before funding or signing.')
  }
}

export function plan(accounts, base) {
  if (new Set(Object.values(accounts)).size !== 3 ||
    !['employer', 'worker', 'escrow'].every(k => ACCOUNT.test(accounts[k])) ||
    !Number.isSafeInteger(base) || base < 1) throw new Error('Invalid demo inputs')
  const items = entries.map(m => ({ ...m, deadline: base + 85 + 12 * m.id }))
  const open = ['worker', 'escrow'].map(role => ({
    kind: 'account', to: accounts[role], amount: funding[role],
  }))
  const lock = items.flatMap(item => ([
    { kind: 'data', name: 'orbit:commit:' + item.id, digest: item.sha256 },
    { kind: 'balance', amount: item.amount, worker: accounts.worker, employer: accounts.employer, deadline: item.deadline },
  ]))
  return { items, open, lock }
}

export function settlement(item, balanceId, refund = false) {
  if (!BALANCE.test(balanceId)) throw new Error('Invalid balance ID')
  const claim = { kind: 'claim', balanceId }
  if (refund) return [claim]
  const artifact = mission.milestones.find(m => m.id === item.id)?.sample
  if (!artifact || digest(artifact) !== item.sha256) throw new Error('Delivery digest mismatch')
  return [{ kind: 'data', name: 'orbit:proof:' + item.id, digest: item.sha256 }, claim]
}

export function receipt(tx, kind, milestoneId) {
  if (!tx?.successful || !HASH.test(tx.hash) || !ACCOUNT.test(tx.source_account) ||
    !Number.isSafeInteger(tx.ledger) || !Number.isFinite(Date.parse(tx.created_at))) {
    throw new Error('Unconfirmed transaction: ' + kind)
  }
  return {
    kind, ...(milestoneId ? { milestoneId } : {}), hash: tx.hash, ledger: tx.ledger,
    at: tx.created_at, source: tx.source_account, feeStroops: Number(tx.fee_charged),
    operationCount: tx.operation_count, expertUrl: EXPERT + tx.hash,
  }
}

// Each Classic balance effect carries its operation ID before the hyphen.
// Amount alone cannot identify a milestone, even in this historical control.
export function balanceIds(items, operations, effects) {
  const creations = operations.filter(o => o.type === 'create_claimable_balance')
  const matches = effects.filter(e => e.type === 'claimable_balance_created')
  if (creations.length !== items.length || matches.length !== items.length) throw Error('Incomplete balance evidence')
  const byOperation = new Map()
  const seen = new Set()
  for (const effect of matches) {
    const parts = /^(\d+)-\d+$/.exec(effect.id)
    if (!parts || !BALANCE.test(effect.balance_id)) throw Error('Malformed balance effect')
    const id = BigInt(parts[1])
    if (seen.has(effect.balance_id) || byOperation.has(id)) throw Error('Duplicate balance or operation')
    byOperation.set(id, effect)
    seen.add(effect.balance_id)
  }
  return items.map((item, index) => {
    const op = creations[index]
    const match = byOperation.get(BigInt(op.id))
    if (!match || match.asset !== 'native' || op.asset !== 'native' ||
        Number(match.amount) !== item.amount || Number(op.amount) !== item.amount)
      throw Error('Balance does not match its creation operation')
    byOperation.delete(BigInt(op.id))
    return match.balance_id
  })
}
