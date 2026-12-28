import { Account, Asset, Claimant, Keypair, Memo, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk'
import { fee, NETWORK } from '../protocol.mjs'

export const driverName = '@stellar/stellar-sdk'
export function fresh() {
  if (Networks.TESTNET !== NETWORK) throw new Error('Unexpected Testnet passphrase')
  const key = Keypair.random()
  return { publicKey: key.publicKey(), key }
}

export function build(source, sequence, ops, memo, expires) {
  if (Networks.TESTNET !== NETWORK) throw new Error('Unexpected Testnet passphrase')
  const tx = new TransactionBuilder(new Account(source, sequence), {
    fee: String(fee), networkPassphrase: Networks.TESTNET,
    timebounds: { minTime: 0, maxTime: expires },
  })
  for (const op of ops) {
    switch (op.kind) {
      case 'account':
        tx.addOperation(Operation.createAccount({ destination: op.to, startingBalance: String(op.amount) }))
        break
      case 'data':
        tx.addOperation(Operation.manageData({ name: op.name, value: Buffer.from(op.digest, 'hex') }))
        break
      case 'balance': {
        const before = Claimant.predicateBeforeAbsoluteTime(String(op.deadline))
        tx.addOperation(Operation.createClaimableBalance({
          asset: Asset.native(), amount: String(op.amount),
          claimants: [new Claimant(op.worker, before), new Claimant(op.employer, Claimant.predicateNot(before))],
        }))
        break
      }
      case 'claim':
        tx.addOperation(Operation.claimClaimableBalance({ balanceId: op.balanceId }))
        break
      default: throw new Error('Unknown Testnet operation')
    }
  }
  tx.addMemo(Memo.text(memo))
  return tx.build()
}

export function sign(key, sequence, ops, memo, expires) {
  const built = build(key.publicKey, sequence, ops, memo, expires)
  built.sign(key.key)
  return { xdr: built.toXDR(), hash: Buffer.from(built.hash()).toString('hex') }
}
