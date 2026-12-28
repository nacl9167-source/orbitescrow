import proof from '../docs/CLASSIC_TESTNET_PROOF.json'
import { type Escrow, type AuditEntry, type Milestone, totals } from './escrow.ts'

export const evidence = proof
export const HORIZON = 'https://horizon-testnet.stellar.org'
export const expertTx = (hash: string) => {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid transaction ID')
  return 'https://stellar.expert/explorer/testnet/tx/' + hash
}
export const stepCount = evidence.transactions.length
export const short = (value: string, n = 7) => value.length > n * 2 + 1 ? value.slice(0, n) + '…' + value.slice(-n) : value

export function replay(count = stepCount): Escrow {
  if (!Number.isInteger(count) || count < 0 || count > stepCount) throw new Error('Invalid replay cursor')
  const rows = evidence.transactions.slice(0, count)
  const locked = rows.some(r => r.kind === 'lock')
  const milestones: Milestone[] = evidence.milestones.map(m => {
    const tx = rows.find(t => t.hash === m.txHash)
    return {
      id: m.id, title: m.title, amount: m.amount, deadline: m.deadline, commitment: m.sha256,
      ...(locked ? { balanceId: m.balanceId } : {}),
      state: !locked ? 'pending' : !tx ? 'locked' : tx.kind === 'release' ? 'released' : 'refunded',
      ...(tx?.kind === 'release' ? { proof: m.sha256 } : {}),
      ...(tx ? { txHash: tx.hash } : {}),
    }
  })
  const events: AuditEntry[] = rows.map(row => {
    const item = milestones.find(m => m.txHash === row.hash)
    return {
      kind: row.kind as AuditEntry['kind'], at: Date.parse(row.at) / 1000, actor: row.source,
      hash: row.hash, ledger: row.ledger,
      ...(item ? { id: item.id, amount: item.amount } : {}),
      ...(item?.proof ? { digest: item.proof } : {}),
      ...(row.kind === 'lock' ? { amount: evidence.budgetXlm } : {}),
    }
  })
  return { mode: 'testnet', milestones, events, now: events.at(-1)?.at ?? Date.parse(evidence.transactions[0]!.at) / 1000 }
}

export function audit(s: Escrow) {
  const recorded = s.mode === 'testnet'
  return {
    schema: 'orbitescrow.audit.v1', exportedAt: new Date().toISOString(),
    mode: recorded ? 'stellar-testnet-replay' : 'offline-simulation',
    submittedFromBrowser: false,
    ...(recorded ? {
      network: evidence.network, protocol: evidence.protocol, accounts: evidence.accounts,
      contractId: evidence.contractId,
      replayedTransactions: evidence.transactions.slice(0, s.events.length),
    } : { network: null, simulatedTime: new Date(s.now * 1000).toISOString() }),
    ...{ totalsXlm: totals(s), milestones: s.milestones, events: s.events },
  }
}

// Live verification is opt-in. In addition to the transaction headers, check
// the exact ManageData bytes, the time bounds and the balance each agent claimed.
// The CLI also checks both account creations and each account_credited effect.
export async function checkHorizon(signal: AbortSignal) {
  async function get(path: string) {
    const res = await fetch(HORIZON + path, { signal, redirect: 'error', cache: 'no-store', credentials: 'omit' })
    if (!res.ok) throw new Error('Horizon returned HTTP ' + res.status)
    return res.json()
  }
  const id = await get('/')
  if (id.network_passphrase !== evidence.networkPassphrase) throw new Error('Unexpected network')
  await Promise.all(evidence.transactions.map(async row => {
    expertTx(row.hash)
    const tx = await get('/transactions/' + row.hash)
    if (tx.successful !== true || tx.hash !== row.hash || tx.ledger !== row.ledger ||
      tx.source_account !== row.source || tx.operation_count !== row.operationCount ||
      tx.created_at !== row.at) throw new Error('Receipt mismatch')
    if (row.kind === 'open' || row.kind === 'friendbot') return
    const { _embedded: { records: ops } } = await get('/transactions/' + row.hash + '/operations?order=asc&limit=200')
    if (!Array.isArray(ops) || ops.length !== row.operationCount ||
      ops.some(op => op.transaction_hash !== row.hash || op.source_account !== row.source || !op.transaction_successful)) {
      throw new Error('Operation mismatch')
    }
    const matches = (index: number, name: string, digest: string) => {
      const op = ops[index]
      if (op?.type !== 'manage_data' || op.name !== name || typeof op.value !== 'string') return false
      const actual = Array.from(atob(op.value), c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')
      return actual === digest
    }
    if (row.kind === 'lock') {
      for (const [index, item] of evidence.milestones.entries()) {
        const balance = ops[index * 2 + 1]
        const [w, e] = balance?.claimants ?? []
        if (!matches(index * 2, 'orbit:commit:' + item.id, item.sha256) ||
          balance?.type !== 'create_claimable_balance' || balance.asset !== 'native' || Number(balance.amount) !== item.amount ||
          w?.destination !== evidence.accounts.worker || Number(w?.predicate?.abs_before_epoch) !== item.deadline ||
          e?.destination !== evidence.accounts.employer || Number(e?.predicate?.not?.abs_before_epoch) !== item.deadline)
          throw new Error('Commitment mismatch')
      }
    } else {
      const item = evidence.milestones.find(m => m.id === row.milestoneId)
      const claim = ops.at(-1)
      if (!item || claim?.type !== 'claim_claimable_balance' || claim.claimant !== row.source || claim.balance_id !== item.balanceId ||
        (row.kind === 'release' && !matches(0, 'orbit:proof:' + item.id, item.sha256))) throw new Error('Settlement mismatch')
    }
  }))
  return evidence.transactions.length
}
