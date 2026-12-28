// The offline path checks signed Testnet envelopes, raw results and meta. Only
// --live asserts that the public RPC currently serves the same chain history.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { Address, Keypair, StrKey, TransactionBuilder, hash, xdr } from '@stellar/stellar-sdk/base'
import { historyWindow, hybridTitle } from '../src/protocol/history.ts'
import { Api } from '@stellar/stellar-sdk/rpc'
import data from '../src/protocol/telemetry.json' with {type:'json'}
import { answerKey } from '../src/protocol/employer.ts'
import { predict, compare } from '../src/protocol/model.ts'
import { RPC, EXPLORER, NETWORK, NATIVE, digestDataset, route, native, hex, unhex, commitment,
  readEvents, addr, settleOp } from '../src/protocol/wire.ts'
import { server, testnet, checkWasm, checkAsset, orderState, retry, view, build } from '../src/protocol/rpc.ts'

const read = file => readFileSync(new URL('../'+file,import.meta.url))
export const records = () => [JSON.parse(read('docs/TESTNET_PROOF.json')), JSON.parse(read('docs/TESTNET_OPERATIONS.json'))]
const canonical = new Map([
  ['threshold', ['lock','predict','score','Paid',6,226]],
  ['below', ['lock','predict','score','Refunded',5,225]],
  ['noDelivery', ['lock','missed','Refunded',null,null]],
  ['noReveal', ['lock','predict','default','Paid',6,null]],
  ['unanswered', ['lock','predict','dispute','default','Paid',6,null]],
  ['arbitrated', ['lock','predict','dispute','ruling','Refunded',5,null]],
])
const methods = {
  lock:'create_escrow', predict:'submit_prediction', score:'reveal_and_settle', dispute:'raise_dispute',
  missed:'refund_expired', default:'settle_timeout', ruling:'resolve_dispute',
}
const time = row => String(Date.parse(row.at) / 1000)
export function call(tx,contract,method) {
  assert.equal(tx.operations.length,1)
  const op = tx.operations[0]
  assert(!op.source)
  assert.equal(op.type,'invokeHostFunction')
  const f = op.func.invokeContract
  assert.equal(Address.fromScAddress(f.contractAddress).toString(),contract)
  assert.equal(f.functionName.toString(),method)
  return f.args.map(native)
}
export function changed(meta,contract,tag,id,ledger) {
  for (const change of meta.v4.operations[0].changes) {
    const entry = change.created ?? change.updated
    const d = entry?.data?.contractData
    if (!d || d.key.type!=='scvVec' || Address.fromScAddress(d.contract).toString()!==contract) continue
    const key = native(d.key)
    if (key[0]!==tag || key[1]!==id) continue
    assert.equal(entry.lastModifiedLedgerSeq,ledger)
    return native(d.val)
  }
  throw Error('Missing '+tag+' ledger mutation')
}
export function infrastructure(proof,row,tx) {
  const op = tx.operations[0]
  const deployer = proof.deploymentAccounts ?? proof.accounts
  const roles = ['fund_deployer','prepare_deployer','upload_wasm','deploy'].includes(row.action) ? deployer : proof.accounts
  if (['friendbot','fund_deployer'].includes(row.action)) {
    assert.equal(op.type,'createAccount')
    assert.equal(op.destination,roles.employer)
    assert.equal(Number(op.startingBalance),10000)
    assert(tx.signatures.some(s=>Keypair.fromPublicKey(op.source).verify(tx.hash(),s.signature)))
    return
  }
  assert.equal(tx.source,roles.employer)
  if (['create_accounts','prepare_deployer'].includes(row.action)) {
    assert.deepEqual(tx.operations.map(o=>[o.type,o.destination,Number(o.startingBalance)]),
      [['createAccount',roles.worker,10],['createAccount',roles.arbiter,10]])
    return
  }
  assert.equal(tx.operations.length,1)
  if (row.action==='upload_wasm') {
    assert.equal(hex(hash(op.func.wasm)),proof.wasmHash)
    assert.equal(row.result,proof.wasmHash)
    return
  }
  assert.equal(row.action,'deploy')
  const args = op.func.createContractV2
  assert.equal(hex(args.executable.wasmHash.value),proof.wasmHash)
  assert.equal(args.constructorArgs.length,0)
  const preimage = xdr.HashIdPreimage.envelopeTypeContractId(new xdr.HashIdPreimageContractId({
    networkId:new xdr.Hash(hash(Buffer.from(NETWORK))),contractIdPreimage:args.contractIdPreimage,
  }))
  assert.equal(StrKey.encodeContract(hash(preimage.toXDR())),proof.contractId)
  assert.equal(row.result,proof.contractId)
}
function simulationEvidence(proof,archive) {
  assert.equal(proof.simulations.length,2)
  assert.equal(archive.simulations.length,2)
  const o = proof.orders[0]
  const rows = proof.transactions.filter(r=>r.id===o.id)
  for (const [idx,[code,name]] of [[2,'BadCommitment'],[1,'BadState']].entries()) {
    const {unsignedEnvelope,message,events,...sample} = archive.simulations[idx]
    assert.deepEqual(sample,proof.simulations[idx])
    assert.equal(sample.id,o.id)
    assert.equal(sample.method,'simulateTransaction')
    assert.equal(sample.code,code)
    assert.equal(sample.error,name)
    assert(!('hash' in sample))
    assert.equal(sample.diagnostic,'HostError: Error(Contract, #'+code+')')
    assert(message.includes(sample.diagnostic))
    if (!idx) assert(sample.ledger >= rows[1].ledger && sample.ledger < rows[2].ledger)
    else assert(sample.ledger >= rows[2].ledger)
    const tx = TransactionBuilder.fromXDR(unsignedEnvelope,NETWORK)
    assert.equal(tx.source,proof.accounts.employer)
    assert.equal(tx.signatures.length,0)
    const args = call(tx,proof.contractId,'reveal_and_settle')
    const answer = unhex(o.state.answer,30)
    if (!idx) answer[0] ^= 128
    assert.deepEqual(args,[o.id,hex(answer),o.state.salt])
    const diagnostics = events.map(b64=>xdr.DiagnosticEvent.fromXDR(b64,'base64').event)
    assert.deepEqual(native(diagnostics[0].body.v0.data),args)
    assert(diagnostics.some(e=>e.contractId && StrKey.encodeContract(e.contractId.value)===proof.contractId &&
      e.body.v0.topics.some(v=>v.type==='scvError' && v.error.type==='sceContract' && v.error.contractCode===code)))
  }
}

// Shared by the primary run and the two separately signed Chrome receipts.
export function verifiedTransaction(hashValue,{envelopeXdr,resultXdr,resultMetaXdr}) {
  const tx = TransactionBuilder.fromXDR(envelopeXdr,NETWORK)
  assert.equal(hex(tx.hash()),hashValue)
  assert(tx.signatures.some(s=>Keypair.fromPublicKey(tx.source).verify(tx.hash(),s.signature)),'Invalid signer')
  assert.equal(xdr.TransactionResult.fromXDR(resultXdr,'base64').result.type,'txSuccess')
  const meta = xdr.TransactionMeta.fromXDR(resultMetaXdr,'base64')
  return {tx,meta}
}

export function verifyOffline(proof,archive) {
  const c = proof.contractId
  const rows = proof.transactions
  const accounts = proof.accounts
  assert.equal(proof.schema,'orbitescrow.soroban/1')
  assert.equal(proof.protocol,30)
  assert.equal(proof.network,NETWORK)
  assert.equal(archive.network,NETWORK)
  assert.equal(proof.rpc,RPC)
  assert.equal(proof.nativeSac,NATIVE)
  assert.equal(new Set(Object.values(accounts)).size,3)
  for (const id of Object.values(accounts)) assert(StrKey.isValidEd25519PublicKey(id))
  const wasm = read('artifacts/orbit_escrow_soroban.wasm')
  assert.equal(hex(hash(wasm)),proof.wasmHash)
  assert.equal(wasm.length,proof.wasmBytes)
  assert.equal(proof.benchmark.dataset,digestDataset(data))
  assert.equal(proof.benchmark.training,data.training.length)
  assert.equal(proof.benchmark.evaluation,data.evaluation.length)
  assert.equal(proof.benchmark.synthetic,true)
  assert.deepEqual(proof.orders.map(o=>o.scenario),[...canonical.keys()])
  assert.equal(new Set(proof.orders.map(o=>o.id)).size,6)
  const init = proof.deploymentAccounts ?
    ['fund_deployer','prepare_deployer','upload_wasm','deploy','friendbot','create_accounts'] :
    ['friendbot','create_accounts','upload_wasm','deploy']
  assert.deepEqual(rows.filter(r=>r.id===null).map(r=>r.action),init)
  assert.equal(Object.keys(archive.transactions).length,rows.length)
  assert.equal(new Set(rows.map(r=>r.hash)).size,rows.length)
  let balance = 0n, paid = 0n, refunded = 0n, prev = 0
  const history = new Map(proof.orders.map(o=>[o.id,[]]))
  for (const row of rows) {
    assert(Number.isSafeInteger(row.ledger) && row.ledger>=prev)
    prev = row.ledger
    assert.equal(row.expertUrl,EXPLORER+'/tx/'+row.hash)
    const {tx,meta} = verifiedTransaction(row.hash,archive.transactions[row.hash])
    assert.deepEqual(readEvents(meta),row.events)
    const retval = meta.v4.sorobanMeta?.returnValue
    assert.deepEqual(retval ? native(retval) : null,row.result)
    if (row.id===null) { infrastructure(proof,row,tx); continue }
    const id = row.id
    const order = proof.orders.find(o=>o.id===id)
    const o = order.state, t = o.terms
    const [receipt,transfer] = row.events
    const action = receipt.topics[2]
    history.get(id).push(action)
    assert.equal(receipt.contract,c)
    assert.deepEqual(receipt.topics,['orbit',id,action])
    assert.equal(methods[action],row.action)
    const args = call(tx,c,row.action)
    const state = changed(meta,c,'Order',id,row.ledger)
    assert.deepEqual(state.terms,t)
    assert.equal(state.commitment,o.commitment)
    assert.equal(receipt.data.at,time(row))
    assert.deepEqual(receipt.data.phase,state.phase)
    assert.equal(receipt.data.amount,t.amount)
    assert.equal(receipt.data.correct??null,state.correct)
    const at = Number(time(row))
    if (action==='lock') {
      assert.equal(tx.source,t.employer)
      assert.deepEqual(args,[t,o.commitment,order.muxedAddress])
      assert.equal(state.created_at,time(row))
      assert(at < Number(t.submit_by))
      assert.deepEqual(state.phase,['Locked'])
      assert.equal(state.prediction,null)
      balance += BigInt(t.amount)
      assert.deepEqual(transfer,{contract:NATIVE,topics:['transfer',t.employer,c,'native'],data:{amount:t.amount,to_muxed_id:id}})
    } else if (action==='predict') {
      assert.equal(tx.source,t.worker)
      assert.deepEqual(args,[id,o.prediction])
      assert.equal(o.prediction,hex(predict(data,order.epochs)))
      assert.equal(state.prediction,o.prediction)
      assert.deepEqual(state.phase,['Submitted'])
      assert.equal(state.submitted_at,time(row))
      assert.equal(state.submitted_at,o.submitted_at)
      assert(at < Number(t.submit_by))
      assert.equal(row.events.length,1)
    } else if (action==='dispute') {
      assert.equal(tx.source,t.worker)
      assert.deepEqual(args,[id,t.worker])
      assert.deepEqual(state.phase,['Disputed'])
      assert(at>=Number(t.reveal_by) && at<Number(t.arbitrate_by))
      assert.equal(row.events.length,1)
    } else {
      assert.deepEqual(state,o)
      assert.equal(o.decision,action)
      assert.equal(o.settled_at,time(row))
      if (action==='score') {
        assert.equal(tx.source,t.employer)
        assert.deepEqual(args,[id,o.answer,o.salt])
        assert(at < Number(t.reveal_by))
        const answer = answerKey(data.evaluation)
        assert.equal(hex(answer),o.answer)
        assert.equal(hex(commitment(c,t,answer,unhex(o.salt,32))),o.commitment)
        assert.equal(compare(unhex(o.prediction,30),answer).correct,o.correct)
        assert.equal(row.result,o.correct)
        assert.equal(o.phase[0],o.correct>=t.threshold?'Paid':'Refunded')
      } else {
        assert.deepEqual(args,action==='ruling'?[id,false]:[id])
        assert.deepEqual(row.result,o.phase)
        assert.equal(o.answer,null)
        assert.equal(o.salt,null)
        if (action==='missed') assert(at>=Number(t.submit_by) && o.prediction===null)
        if (action==='default') assert(at>=Number(t.arbitrate_by) && t.default_worker)
        if (action==='ruling') {
          assert.equal(tx.source,t.arbiter)
          assert(at>=Number(t.reveal_by) && at<Number(t.arbitrate_by))
        }
      }
      const worker = o.phase[0]==='Paid'
      assert.deepEqual(transfer,{contract:NATIVE,topics:['transfer',c,worker?t.worker:t.employer,'native'],data:t.amount})
      balance -= BigInt(t.amount)
      if (worker) paid += BigInt(t.amount)
      else refunded += BigInt(t.amount)
    }
    if (transfer) {
      assert.equal(row.events.length,2)
      assert.equal(changed(meta,NATIVE,'Balance',c,row.ledger).amount,String(balance))
    }
    if (!state.settled_at) assert(state.salt===null && state.answer===null)
    assert(balance>=0n)
    assert.equal(receipt.data.locked,String(balance))
  }
  for (const {id,state:o,scenario,epochs,muxedAddress} of proof.orders) {
    const t = o.terms
    assert.equal(t.id,id)
    assert.equal(route(c,id),muxedAddress)
    assert.equal(t.amount,'12000000000')
    assert.equal(t.threshold,226)
    assert.equal(t.dataset,proof.benchmark.dataset)
    assert.equal(t.default_worker,true)
    assert(Number(t.submit_by)<Number(t.reveal_by) && Number(t.reveal_by)<Number(t.arbitrate_by))
    for (const [role,key] of Object.entries(accounts)) assert.equal(t[role],key)
    assert.deepEqual([...history.get(id),o.phase[0],epochs,o.correct],canonical.get(scenario))
  }
  assert(Number(proof.orders[1].state.submitted_at)<Number(proof.orders[0].state.settled_at))
  assert.notEqual(proof.orders[0].state.salt,proof.orders[1].state.salt)
  simulationEvidence(proof,archive)
  assert.equal(balance,0n)
  assert.equal(paid,36_000_000_000n)
  assert.equal(refunded,paid)
  assert.equal(proof.lockedAtCompletion,'0')
  assert.equal(proof.sacAtCompletion,'0')
  assert.equal(proof.completedAt,rows.at(-1).at)
  return {count:rows.length,events:rows.filter(r=>r.id).length,paid:String(paid),refunded:String(refunded)}
}

// RPC nodes produce local timing diagnostics and enumerate ledger changes in
// different orders. Compare the full change multiset per operation, retaining
// ordered events, fees, return values and every byte of each ledger entry.
export function comparableMeta(base64) {
  const meta = xdr.TransactionMeta.fromXDR(base64,'base64')
  const m = meta.v4
  m.diagnosticEvents = m.diagnosticEvents.filter(e=>{
    const [kind,metric] = e.event.body.v0.topics
    return !(kind?.type==='scvSymbol' && native(kind)==='core_metrics' &&
             metric?.type==='scvSymbol' && native(metric)==='invoke_time_nsecs')
  })
  for (const list of [m.txChangesBefore, m.txChangesAfter, ...m.operations.map(o=>o.changes)])
    list.sort((a,b)=>Buffer.compare(a.toXDR(),b.toXDR()))
  return meta.toXDR('base64')
}

function reportArchive(proof,archive,report){
  const summary = verifyOffline(proof,archive)
  report('PASS  Offline XDR | '+summary.count+' transactions | 6 orders | 2 archived RPC refusals')
  report('PASS  3,600 XLM paid | 3,600 XLM refunded | 0 outstanding in this run')
  report('XDR   Local signatures and saved results only. No current ledger or network inclusion check.')
}

export async function verifyLive(proof,archive,report=console.log,rpc=server()) {
  reportArchive(proof,archive,report)
  const c = proof.contractId
  const source = proof.accounts.employer
  await testnet(rpc)
  await checkWasm(rpc,c,proof.wasmHash)
  await checkAsset(rpc,source,c)
  const history=await historyWindow(rpc)
  report('LIVE  Stellar Testnet | protocol 30 | ledger '+history.latest)
  report('PASS  Contract '+c)
  report('PASS  WASM '+proof.wasmHash+' | native XLM SAC')
  const archived=[]
  const batches = async (items,fn) => {
    for (let i=0;i<items.length;i+=3) await Promise.all(items.slice(i,i+3).map(fn))
  }
  await batches(proof.transactions,async row=>{
    const live=await history.transaction(row)
    if(!live){archived.push(row);return}
    assert.equal(live.txHash,row.hash)
    assert.equal(live.ledger,row.ledger)
    assert.equal(Number(live.createdAt),Number(time(row)))
    const saved = archive.transactions[row.hash]
    for (const key of ['envelopeXdr','resultXdr']) {
      assert(live[key].toXDR('base64')===saved[key],key+' mismatch '+row.hash)
    }
    assert(comparableMeta(live.resultMetaXdr.toXDR('base64'))===comparableMeta(saved.resultMetaXdr),
      'Ledger metadata mismatch '+row.hash)
  })
  const n = proof.transactions.length
  const checked=n-archived.length
  report('PASS  '+checked+'/'+n+' transaction hashes, signed envelopes, results and metadata matched via RPC')
  await batches(proof.orders,async o=>{
    assert.deepEqual(await orderState(rpc,c,o.id),o.state)
  })
  report('PASS  6/6 persistent orders | 226 paid | 225 refunded | 4 timed exits')
  const events=await history.events(proof.transactions,c)
  const targets=proof.transactions.filter(row=>row.id)
  report('PASS  '+events+'/'+targets.length+' Soroban events via RPC | CAP-84 routes | native SAC transfers')
  if(archived.length || events<targets.length){
    report('MODE  '+hybridTitle+' | RPC retains ledgers from '+history.oldest)
    report('XDR   '+archived.length+'/'+n+' transactions outside RPC history | '+(targets.length-events)+' archived events')
    for(const row of archived.sort((a,b)=>a.ledger-b.ledger))report('XDR   '+row.ledger+' '+row.action+' '+row.hash)
    report('XDR   Signatures bind transaction contents. Saved results and events are not fresh inclusion proofs.')
  }
  const total = await view(rpc,source,c,'locked_total')
  const balance = await view(rpc,source,NATIVE,'balance',addr(c))
  assert(BigInt(balance)>=BigInt(total))
  report('LIVE  '+total+' locked stroops | '+balance+' SAC stroops at query time')
  const o = proof.orders[0]
  const op = settleOp(c,o.id,unhex(o.state.answer,30),unhex(o.state.salt,32))
  const tx = build(await retry(()=>rpc.getAccount(source)),[op])
  const sim = await retry(()=>rpc.simulateTransaction(tx))
  assert(Api.isSimulationError(sim) && sim.error.includes('Error(Contract, #1)'))
  report('PASS  Replay refused now (BadState #1) | pre-reveal BadCommitment #2 archived')
  report('TRY   Run live order | fresh 12 XLM Testnet escrow | ~20 seconds in recorded runs, timing varies')
  return {ledger:history.latest,transactions:checked,archived:archived.length,events,total,balance}
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const argv = process.argv.slice(2)
  if (argv.length>1 || argv.some(a=>!['--live','--offline'].includes(a))) throw Error('Use --live or --offline')
  const [proof,archive] = records()
  if (argv.includes('--offline')) reportArchive(proof,archive,console.log)
  else await verifyLive(proof,archive)
}
