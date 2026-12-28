// Minimal, explicit no-download Testnet driver for a workstation without
// the npm SDK. No seed import, arbitrary destination input, or saved keys.
// Built-in Ed25519 signs one fixed set of public Stellar Classic operations.
import { generateKeyPairSync, sign as signBytes } from 'node:crypto'
import { fee, NETWORK, sha, HASH, BALANCE } from './protocol.mjs'

export const driverName = 'Node Ed25519 + Stellar Classic XDR'
const join = (...buffers) => Buffer.concat(buffers)
const u32 = value => { const b = Buffer.alloc(4); b.writeUInt32BE(value); return b }
const i64 = value => { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(value)); return b }
const amount = xlm => i64(BigInt(xlm) * 10_000_000n)
const opaque = data => {
  const bytes = Buffer.from(data)
  return join(u32(bytes.length), bytes, Buffer.alloc((4 - bytes.length % 4) % 4))
}
const keys = new Map()
function strKey(raw) {
  const body = join(Buffer.from([6 << 3]), raw)
  let crc = 0
  for (const byte of body) {
    crc ^= byte << 8
    for (let i = 0; i < 8; i++)crc = ((crc << 1) ^ ((crc & 0x8000) ? 0x1021 : 0)) & 0xffff
  }
  const bytes = join(body, Buffer.from([crc & 255, crc >>> 8]))
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let v = 0, bits = 0, result = ''
  for (const byte of bytes) {
    v = (v << 8) | byte
    bits += 8
    while (bits >= 5) { bits -= 5; result += alphabet[(v >>> bits) & 31] }
  }
  return result
}
export function fresh() {
  const pair = generateKeyPairSync('ed25519')
  const raw = pair.publicKey.export({ type: 'spki', format: 'der' }).subarray(-32)
  const publicKey = strKey(raw)
  keys.set(publicKey, raw)
  return { publicKey, key: pair.privateKey }
}
function accountId(address) {
  const raw = keys.get(address)
  if (!raw) throw new Error('Only freshly generated demo identities can participate')
  return join(u32(0), raw)
}
function operation(op) {
  // Source omitted. The transaction account is also the operation source.
  const prefix = type => join(u32(0), u32(type))
  switch (op.kind) {
    case 'account': return join(prefix(0), accountId(op.to), amount(op.amount))
    case 'data':
      if (!HASH.test(op.digest)) throw new Error('Invalid commitment')
      return join(prefix(10), opaque(op.name), u32(1), opaque(Buffer.from(op.digest, 'hex')))
    case 'balance': {
      const before = join(u32(4), i64(op.deadline))
      const after = join(u32(3), u32(1), before)
      return join(prefix(14), u32(0), amount(op.amount), u32(2),
        u32(0), accountId(op.worker), before, u32(0), accountId(op.employer), after)
    }
    case 'claim':
      if (!BALANCE.test(op.balanceId)) throw new Error('Invalid balance ID')
      return join(prefix(15), Buffer.from(op.balanceId, 'hex'))
    default: throw new Error('Unknown Testnet operation')
  }
}
export function sign(key, sequence, ops, memo, expires) {
  if (Buffer.byteLength(memo) > 28 || !ops.length || ops.length > 8) throw new Error('Invalid envelope')
  const body = join(accountId(key.publicKey), u32(fee * ops.length), i64(BigInt(sequence) + 1n),
    u32(1), i64(0), i64(expires), u32(1), opaque(memo), u32(ops.length), ...ops.map(operation), u32(0))
  const typed = join(u32(2), body)
  const hash = sha(join(sha(NETWORK), typed))
  const signature = signBytes(null, hash, key.key)
  const hint = keys.get(key.publicKey).subarray(-4)
  const envelope = join(typed, u32(1), hint, opaque(signature))
  return { xdr: envelope.toString('base64'), hash: hash.toString('hex') }
}
