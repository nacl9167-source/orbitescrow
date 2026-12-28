import { Keypair, TransactionBuilder, xdr } from '@stellar/stellar-sdk/base'
import archive from '../../docs/TESTNET_OPERATIONS.json'
import { canonical, historyWindow } from './history.ts'
import { Api } from '@stellar/stellar-sdk/rpc'
import benchmark from './telemetry.json'
import { answerKey } from './employer.ts'
import { compare, predict } from './model.ts'
import { NETWORK, addr, NATIVE, commitment, hex, digestDataset, createOp, predictOp, settleOp, route,
  readEvents, type ChainOrder, type Terms, type ReceiptEvent, type Roles } from './wire.ts'
import { server, retry, testnet, checkWasm, orderState, rolesOp, send, wait, build, checkAsset, view } from './rpc.ts'

export type ProofRow = {
  id: string | null, action: string, hash: string, ledger: number, at: string, events: ReceiptEvent[], expertUrl: string,
}
export type Run = {id: string, scenario: string, muxedAddress: string, epochs: number | null, state: ChainOrder}
export type Proof = {
  network: string, contractId: string, wasmHash: string, nativeSac: string,
  accounts: Roles, orders: Run[], transactions: ProofRow[], completedAt: string,
  simulations: {ledger:number,code:number,error:string,diagnostic:string,id:string}[],
}

export type Feed = {
  ledger: number, checkedAt: number, orders: Run[], matched: number, archived: boolean,
  oldest: number, expired: number, balance: string, locked: string
}

// Validate the exact signed payloads once per immutable, bundled proof.
// Result metadata is checked for agreement, not treated as signed by the sender.
const verified=new WeakSet<Proof>()
function signatures(proof:Proof) {
  if(verified.has(proof))return
  if(proof.network!==NETWORK || archive.network!==NETWORK || proof.nativeSac!==NATIVE ||
    proof.transactions.length!==25 || new Set(proof.transactions.map(t=>t.hash)).size!==25)
    throw Error('Unexpected Testnet proof')
  for(const row of proof.transactions) {
    const saved=archive.transactions[row.hash as keyof typeof archive.transactions]
    if(!saved)throw Error('Missing signed XDR')
    const tx=TransactionBuilder.fromXDR(saved.envelopeXdr,NETWORK)
    if(!('source' in tx))throw Error('Unexpected fee bump')
    const digest=tx.hash()
    if(hex(digest)!==row.hash || !tx.signatures.some(s=>Keypair.fromPublicKey(tx.source).verify(digest,s.signature)))
      throw Error('Invalid Testnet signature')
    if(xdr.TransactionResult.fromXDR(saved.resultXdr,'base64').result.type!=='txSuccess' ||
      canonical(readEvents(xdr.TransactionMeta.fromXDR(saved.resultMetaXdr,'base64')))!==canonical(row.events))
      throw Error('Archive result mismatch')
  }
  verified.add(proof)
}

// Read-only. No signing identity is created while browsing proofs or playing the tour.
export async function refresh(proof: Proof, rpc=server()): Promise<Feed> {
  signatures(proof)
  const c = proof.contractId
  await testnet(rpc)
  const source=proof.accounts.employer
  const [history,locked,balance]=await Promise.all([
    historyWindow(rpc), view(rpc,source,c,'locked_total'), view(rpc,source,NATIVE,'balance',addr(c)),
    checkWasm(rpc,c,proof.wasmHash),checkAsset(rpc,source,c),
  ])
  if(typeof locked!=='string'||typeof balance!=='string'||BigInt(locked)<0n||BigInt(balance)<BigInt(locked))
    throw Error('Invalid escrow coverage')
  const orders: Run[] = []
  for (let i=0; i<proof.orders.length; i+=3) {
    orders.push(...await Promise.all(proof.orders.slice(i,i+3).map(async saved => {
      const state = await orderState(rpc,c,saved.id)
      if (canonical(state) !== canonical(saved.state)) throw Error('Order differs from the saved proof')
      return {...saved,state}
    })))
  }
  const matched=await history.events(proof.transactions,c)
  const expired=proof.transactions.filter(history.expired).length
  return {ledger:history.latest,checkedAt:Date.now(),orders,matched,archived:expired>0,
    expired,oldest:history.oldest,balance,locked}
}

export type DemoUpdate = {label: string, hash?: string, ledger?: number, pending?: boolean}
export type DemoReceipt = {
  contractId: string, muxedAddress: string, state: ChainOrder, transactions: DemoUpdate[],
  rejection: {ledger:number,error:string}, events: ReceiptEvent[],
}

async function faucet(publicKey: string) {
  const response = await fetch('https://friendbot.stellar.org/?addr='+publicKey,
    {credentials:'omit', redirect:'error',signal:AbortSignal.timeout(45000)})
  if (!response.ok) throw Error('Friendbot is temporarily unavailable')
  const result = await response.json()
  return typeof result.hash==='string' && /^[0-9a-f]{64}$/.test(result.hash) ? result.hash : undefined
}

// Called only after explicit opt-in. The three ephemeral signers never enter
// local storage, URLs, exports or logs. The public receipt contains no secrets.
export async function runBrowserOrder(proof: Proof, epochs: 5 | 6, onUpdate: (step: DemoUpdate)=>void): Promise<DemoReceipt> {
  const rpc=server()
  await testnet(rpc)
  const c=proof.contractId
  await checkWasm(rpc,c,proof.wasmHash)
  const payer=Keypair.random(), worker=Keypair.random(), arbiter=Keypair.random()
  const employer=payer.publicKey()
  const transactions: DemoUpdate[]=[]
  const events: ReceiptEvent[]=[]
  const note=(row: DemoUpdate)=>{
    transactions.push(row)
    onUpdate(row)
  }
  onUpdate({label:'Requesting free test XLM',pending:true})
  let funded: string | undefined
  try { funded = await faucet(employer) } catch {
    // A transport timeout can happen after a successful payment. Check the
    // account before giving up and never repeat a funding request blindly.
    await wait(1800)
  }
  await retry(()=>rpc.getAccount(employer),5)
  note({label:'Friendbot funded demo',hash:funded})
  await checkAsset(rpc,employer,c)
  const submit=async (key: Keypair,label: string,op: xdr.Operation | xdr.Operation[])=>{
    onUpdate({label,pending:true})
    const tx = await send(rpc,key,op,h=>onUpdate({label,hash:h,pending:true}))
    const confirmed = readEvents(tx.resultMetaXdr)
    events.push(...confirmed)
    note({label,hash:tx.txHash,ledger:tx.ledger})
    return {tx,confirmed}
  }
  const setup=await submit(payer,'Create worker and arbiter',rolesOp(worker.publicKey(),arbiter.publicKey()))
  const now=Number(setup.tx.createdAt)
  const id=String(crypto.getRandomValues(new BigUint64Array(1))[0] || 1n)
  const t: Terms={id,employer,worker:worker.publicKey(),arbiter:arbiter.publicKey(),amount:'120000000',
    dataset:digestDataset(benchmark),threshold:226,default_worker:true,
    submit_by:String(now+600),reveal_by:String(now+900),arbitrate_by:String(now+1200)}
  const answer=answerKey(benchmark.evaluation)
  const salt=crypto.getRandomValues(new Uint8Array(32))
  const digest=commitment(c,t,answer,salt)
  const lock=await submit(payer,'Commit and lock 12 XLM',createOp(c,t,digest))
  const inbound=lock.confirmed.find(e=>e.contract===NATIVE && e.topics[0]==='transfer')
  if (!inbound || typeof inbound.data!=='object' || inbound.data?.to_muxed_id!==id || inbound.data.amount!==t.amount)
    throw Error('No matching muxed deposit')
  const prediction=predict(benchmark,epochs)
  await submit(worker,'Submit 240 predictions',predictOp(c,id,prediction))
  const tampered=answer.slice()
  tampered[0] = tampered[0]! ^ 128
  const draft=build(await retry(()=>rpc.getAccount(employer)),[settleOp(c,id,tampered,salt)])
  const sim=await retry(()=>rpc.simulateTransaction(draft))
  if (!Api.isSimulationError(sim) || !sim.error.includes('Error(Contract, #2)')) throw Error('Missing BadCommitment rejection')
  const rejection={ledger:sim.latestLedger,error:'BadCommitment #2'}
  onUpdate({label:'Altered answer rejected · RPC simulation',ledger:sim.latestLedger})
  const settlement=await submit(payer,'Reveal and settle',settleOp(c,id,answer,salt))
  const state=await orderState(rpc,c,id)
  const correct=compare(prediction,answer).correct
  const paid=correct>=t.threshold
  if (state.correct!==correct || state.commitment!==hex(digest) || state.phase[0] !== (paid?'Paid':'Refunded') ||
      !settlement.confirmed.some(e=>e.contract===NATIVE && e.topics[1]===c &&
        e.topics[2]===(paid?t.worker:t.employer) && e.data===t.amount)) throw Error('Settlement differs from local verification')
  return {contractId:c,muxedAddress:route(c,id),state,transactions,rejection,events}
}
