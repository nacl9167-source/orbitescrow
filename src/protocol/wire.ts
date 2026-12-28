import { Address, Asset, Contract, Networks, StrKey, hash, nativeToScVal, scValToNative, xdr } from '@stellar/stellar-sdk/base'
import type { Benchmark } from './model.ts'

export const RPC = 'https://soroban-testnet.stellar.org'
export const EXPLORER = 'https://stellar.expert/explorer/testnet'
export const NATIVE = Asset.native().contractId(Networks.TESTNET)
export const NETWORK = Networks.TESTNET
export const utf8 = (s: string) => new TextEncoder().encode(s)
export const hex = (v: Uint8Array) => Array.from(v, n => n.toString(16).padStart(2, '0')).join('')
export function unhex(s: string, size: number) {
  if (s.length !== 2 * size || !/^[0-9a-f]+$/.test(s)) throw Error('Unexpected byte string')
  return Uint8Array.from(s.match(/../g)!, byte => Number.parseInt(byte, 16))
}
export const digestDataset = (data: Benchmark) => hex(hash(utf8(JSON.stringify(data))))
export const uint = (v: string) => nativeToScVal(BigInt(v), { type: 'u64' })
export const bytes = (data: Uint8Array) => xdr.ScVal.scvBytes(data)
export const addr = (s: string) => new Address(s).toScVal()
const symbol = (s: string) => xdr.ScVal.scvSymbol(s)
export const orderKey = (id: string) => xdr.ScVal.scvVec([symbol('Order'), uint(id)])
export const invoke = (contract: string, method: string, ...args: xdr.ScVal[]) => new Contract(contract).call(method, ...args)

export interface Roles { employer: string, worker: string, arbiter: string }
export interface Terms extends Roles {
  id: string, amount: string, dataset: string, threshold: number, default_worker: boolean,
  submit_by: string, reveal_by: string, arbitrate_by: string,
}
export interface ChainOrder {
  terms: Terms, commitment: string, phase: string[], decision: string | null,
  prediction: string | null, answer: string | null, salt: string | null,
  created_at: string, submitted_at: string | null, settled_at: string | null, correct: number | null,
}
export interface ReceiptEvent {
  contract: string, topics: string[], data: Record<string, unknown> | string | null
}

export function route(contract: string, id: string) {
  const value = BigInt(id)
  if (value < 1n || value > 0xffffffffffffffffn || String(value) !== id) throw Error('Invalid order ID')
  const encoded = new Uint8Array(40)
  encoded.set(StrKey.decodeContract(contract))
  new DataView(encoded.buffer).setBigUint64(32, value, false)
  return Address.muxedContract(encoded).toString()
}

export function termsScVal(t: Terms) {
  const fields: Record<string, xdr.ScVal> = {
    employer: addr(t.employer), worker: addr(t.worker), arbiter: addr(t.arbiter),
    id: uint(t.id), amount: nativeToScVal(BigInt(t.amount), { type: 'i128' }),
    threshold: nativeToScVal(t.threshold, { type: 'u32' }), dataset: bytes(unhex(t.dataset, 32)),
    submit_by: uint(t.submit_by), reveal_by: uint(t.reveal_by), arbitrate_by: uint(t.arbitrate_by),
    default_worker: xdr.ScVal.scvBool(t.default_worker),
  }
  return xdr.ScVal.scvMap(Object.keys(fields).sort().map(k => new xdr.ScMapEntry({ key: symbol(k), val: fields[k]! })))
}

export function commitment(contract: string, t: Terms, answer: Uint8Array, salt: Uint8Array) {
  if (answer.length !== 30 || salt.length !== 32) throw Error('Invalid answer or salt length')
  const domain = xdr.ScVal.scvVec([
    symbol('orbit_commit_v1'), bytes(hash(utf8(NETWORK))), addr(contract), termsScVal(t),
  ]).toXDR()
  return hash(new Uint8Array([...answer, ...salt, ...domain]))
}

export const createOp = (contract: string, t: Terms, digest: Uint8Array) =>
  invoke(contract, 'create_escrow', termsScVal(t), bytes(digest), addr(route(contract, t.id)))
export const predictOp = (contract: string, id: string, prediction: Uint8Array) =>
  invoke(contract, 'submit_prediction', uint(id), bytes(prediction))
export const settleOp = (contract: string, id: string, answer: Uint8Array, salt: Uint8Array) =>
  invoke(contract, 'reveal_and_settle', uint(id), bytes(answer), bytes(salt))

// Persist large integers as decimal strings, including the full unsigned route ID.
export function plain(value: unknown): unknown {
  if (value == null) return null
  if (typeof value === 'bigint') return String(value)
  if (value instanceof Uint8Array) return hex(value)
  if (Array.isArray(value)) return value.map(plain)
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k,v]) => [k,plain(v)]))
  return value
}
export const native = (v: xdr.ScVal) => plain(scValToNative(v))
export function readEvents(meta: xdr.TransactionMeta): ReceiptEvent[] {
  if (meta.type !== 'v4') throw Error('Expected transaction metadata v4')
  return meta.v4.operations.flatMap(op => op.events.map(e => ({
    contract: e.contractId ? StrKey.encodeContract(e.contractId.value) : '',
    topics: e.body.v0.topics.map(v => String(native(v))),
    data: native(e.body.v0.data) as ReceiptEvent['data'],
  })))
}
