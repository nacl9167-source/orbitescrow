import { Account, Keypair, Operation, TransactionBuilder, hash, type xdr } from '@stellar/stellar-sdk/base'
import { Api, Server, assembleTransaction } from '@stellar/stellar-sdk/rpc'
import { RPC, NETWORK, NATIVE, hex, native, invoke, orderKey, type ChainOrder } from './wire.ts'

export const server = () => new Server(RPC, { timeout: 25000 })
export const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
export async function retry<T>(run: () => Promise<T>, rounds = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try { return await run() } catch (err) {
      if (i >= rounds) throw err
      await wait(i * 900)
    }
  }
}
export async function testnet(rpc: Server) {
  const network = await retry(() => rpc.getNetwork())
  if (network.passphrase !== NETWORK || Number(network.protocolVersion) !== 30)
    throw Error('This demo requires Stellar Testnet protocol 30')
}
export async function checkWasm(rpc: Server, contract: string, expected: string) {
  const bytes = await retry(() => rpc.getContractWasmByContractId(contract))
  if (hex(hash(bytes)) !== expected) throw Error('Deployed WASM does not match receipt')
}
export async function orderState(rpc: Server, contract: string, id: string) {
  const entry = await retry(() => rpc.getContractData(contract, orderKey(id)))
  if (entry.val.type !== 'contractData') throw Error('Unexpected ledger entry type')
  const order = native(entry.val.contractData.val) as ChainOrder
  if (order.terms.id !== id) throw Error('Unexpected order ID')
  return order
}

export const build = (account: Account, ops: xdr.Operation[]) => {
  const builder = new TransactionBuilder(account, { networkPassphrase: NETWORK, fee: '1000' })
  ops.forEach(op => builder.addOperation(op))
  return builder.setTimeout(180).build()
}

export async function view(rpc: Server, source: string, contract: string, name: string, ...args: xdr.ScVal[]) {
  const tx = build(new Account(source,'0'), [invoke(contract, name, ...args)])
  const sim = await retry(() => rpc.simulateTransaction(tx))
  if (!Api.isSimulationSuccess(sim) || !sim.result) throw Error('Cannot read ' + name)
  return native(sim.result.retval)
}

export async function checkAsset(rpc: Server, source: string, contract: string) {
  if (await view(rpc, source, contract, 'asset') !== NATIVE) throw Error('Wrong native SAC')
}

export function rolesOp(worker: string, arbiter: string) {
  return [worker,arbiter].map(destination => Operation.createAccount({destination,startingBalance:'10'}))
}

export async function getSuccess(rpc: Server, txHash: string) {
  for (let i = 0; i < 55; i++) {
    const tx = await retry(() => rpc.getTransaction(txHash))
    if (tx.status === Api.GetTransactionStatus.SUCCESS) return tx
    if (tx.status === Api.GetTransactionStatus.FAILED) throw Error('Failed Testnet transaction ' + txHash)
    await wait(1500)
  }
  throw Error('No confirmation yet. Check Testnet hash ' + txHash)
}

// Only ever retry the identical signed envelope. Never regenerate a sequence number
// or a new payment after a transport ambiguity.
export async function send(rpc: Server, key: Keypair, op: xdr.Operation | xdr.Operation[], pending?: (hash: string) => void) {
  const source = await retry(() => rpc.getAccount(key.publicKey()))
  const draft = build(source, Array.isArray(op) ? op : [op])
  let tx = draft
  if (!Array.isArray(op)) {
    const sim = await retry(() => rpc.simulateTransaction(draft))
    if (!Api.isSimulationSuccess(sim))
      throw Error(Api.isSimulationError(sim) ? sim.error.slice(0,700) : 'Restore archived data before submitting')
    tx = assembleTransaction(draft, sim).build()
  }
  if (BigInt(tx.fee) > 100_000_000n) throw Error('Testnet fee exceeds 10 XLM per transaction. Requested stroops ' + tx.fee)
  tx.sign(key)
  const expected = hex(tx.hash())
  pending?.(expected)
  const result = await retry(() => rpc.sendTransaction(tx))
  if (result.hash !== expected) throw Error('Unexpected transaction hash')
  if (result.status !== 'PENDING' && result.status !== 'DUPLICATE') {
    const known = await retry(() => rpc.getTransaction(expected))
    if (known.status !== Api.GetTransactionStatus.SUCCESS) throw Error('Testnet submit ' + result.status + ' ' + expected)
  }
  return getSuccess(rpc, expected)
}
