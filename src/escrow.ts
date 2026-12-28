import mission from './mission.json'

export const LIMIT = 8192
export const DAY = 86_400
export const { employer, worker, arbiter, title } = mission
export type Phase = 'pending' | 'locked' | 'proven' | 'disputed' | 'released' | 'refunded'
export type Mode = 'sandbox' | 'testnet'
export type Action = 'create' | 'prove' | 'release' | 'advance' | 'refund' | 'dispute' | 'award' | 'return' | 'friendbot' | 'open' | 'lock'
export type Role = 'employer' | 'worker' | 'arbiter' | 'clock'
export type Milestone = {
  id: number
  title: string
  amount: number
  commitment: string
  deadline: number
  state: Phase
  proof?: string
  txHash?: string
  balanceId?: string
}
export type AuditEntry = {
  kind: Action
  actor: string
  at: number
  amount?: number
  id?: number
  digest?: string
  hash?: string
  ledger?: number
}
export type Escrow = {
  mode: Mode
  now: number
  milestones: Milestone[]
  events: AuditEntry[]
}
export type Command =
  | { kind: 'prove', role: 'worker', bytes: Uint8Array }
  | { kind: 'release', role: 'employer' }
  | { kind: 'refund' | 'advance', role: 'clock' }
  | { kind: 'dispute', role: 'employer' | 'worker' }
  | { kind: 'award' | 'return', role: 'arbiter' }

export const eventTitle: Record<Action, string> = {
  create: 'Escrow funded', prove: 'Delivery verified', release: 'Funds released', refund: 'Expired funds returned',
  advance: 'Simulation clock advanced', dispute: 'Dispute raised', award: 'Dispute resolved · worker paid',
  return: 'Dispute resolved · employer refunded', friendbot: 'Friendbot funding', open: 'Agent accounts created',
  lock: 'Commitments locked',
}
export const textBytes = (text: string) => new TextEncoder().encode(text)
export const sampleFor = (id: number) => mission.milestones.find(m => m.id === id)!.sample
export async function sha256(bytes: Uint8Array) {
  if (!bytes.byteLength || bytes.byteLength > LIMIT) throw new Error('Use a file or text between 1 and 8,192 bytes.')
  const copy = Uint8Array.from(bytes)
  const digest = await crypto.subtle.digest('SHA-256', copy)
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

export function totals(s: Escrow) {
  const aggregate = { budget: 0, locked: 0, released: 0, refunded: 0, pending: 0 }
  for (const m of s.milestones) {
    if (!Number.isSafeInteger(m.amount) || m.amount <= 0) throw new Error('Invalid XLM allocation')
    aggregate.budget += m.amount
    if (!Number.isSafeInteger(aggregate.budget)) throw new Error('Unsafe XLM total')
    const key = m.state === 'proven' || m.state === 'disputed' ? 'locked' : m.state
    aggregate[key] += m.amount
  }
  return aggregate
}

export async function sandbox(epoch = Math.floor(Date.now() / 1000)): Promise<Escrow> {
  const milestones = await Promise.all(mission.milestones.map(async ({ id, title, amount, sample }) => ({
    id, title, amount, commitment: await sha256(textBytes(sample)), deadline: epoch + id * DAY, state: 'locked' as const,
  })))
  const fresh: Escrow = { mode: 'sandbox', now: epoch, milestones, events: [] }
  fresh.events.push({ kind: 'create', at: epoch, actor: employer, amount: totals(fresh).budget })
  const proven = await transition(fresh, 1, { kind: 'prove', role: 'worker', bytes: textBytes(sampleFor(1)) })
  return transition(proven, 1, { kind: 'release', role: 'employer' })
}

const requireRule = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message)
}

// Immutable transitions. Checking exact bytes again at submission prevents a
// stale on-screen "match" from approving a changed delivery.
export async function transition(s: Escrow, id: number, c: Command): Promise<Escrow> {
  if (s.mode !== 'sandbox') throw new Error('Recorded transactions are read-only.')
  const m = s.milestones.find(item => item.id === id)
  if (!m) throw new Error('Unknown milestone')
  const next = { ...m }
  let now = s.now
  const entry: AuditEntry = { kind: c.kind, id, at: now, actor: c.role === 'clock' ? 'Sandbox clock' : mission[c.role] }
  switch (c.kind) {
    case 'prove': {
      requireRule(c.role === 'worker' && m.state === 'locked', 'Only the worker can prove a locked milestone.')
      requireRule(now < m.deadline, 'This milestone has expired.')
      const digest = await sha256(c.bytes)
      requireRule(digest === m.commitment, 'The delivery does not match the commitment.')
      next.proof = entry.digest = digest
      next.state = 'proven'
      break
    }
    case 'release':
      requireRule(c.role === 'employer' && m.state === 'proven' && m.proof === m.commitment, 'Proof and employer approval required.')
      next.state = 'released'
      break
    case 'advance':
      requireRule(c.role === 'clock' && m.state === 'locked' && now < m.deadline, 'Only unexpired locked milestones can be advanced.')
      now = entry.at = m.deadline
      break
    case 'refund':
      requireRule(c.role === 'clock' && m.state === 'locked' && now >= m.deadline, 'Only expired, undelivered milestones can be refunded.')
      next.state = 'refunded'
      break
    case 'dispute':
      requireRule((c.role === 'employer' || c.role === 'worker') && m.state === 'proven', 'Only a verified delivery may be disputed by either agent.')
      next.state = 'disputed'
      break
    case 'award':
    case 'return':
      requireRule(c.role === 'arbiter' && m.state === 'disputed', 'An open dispute and arbiter decision are required.')
      next.state = c.kind === 'award' ? 'released' : 'refunded'
      break
    default: throw new Error('Unknown transition')
  }
  if (next.state === 'released' || next.state === 'refunded') entry.amount = m.amount
  const result = { ...s, now, milestones: s.milestones.map(item => item.id === id ? next : item), events: [...s.events, entry] }
  const balance = totals(result)
  if (balance.budget !== balance.released + balance.locked + balance.refunded) throw new Error('Unbalanced escrow')
  return result
}
