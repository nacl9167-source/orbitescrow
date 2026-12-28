// Read-only cross-checks of the two browser runs. No test identities needed.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { historyWindow } from '../src/protocol/history.ts'
import fixture from '../src/protocol/telemetry.json' with {type:'json'}
import receipts from '../docs/BROWSER_TESTNET.json' with {type:'json'}
import primary from '../docs/TESTNET_PROOF.json' with {type:'json'}
import { answerKey } from '../src/protocol/employer.ts'
import { predict,compare } from '../src/protocol/model.ts'
import { EXPLORER, NATIVE, NETWORK, digestDataset, route, native, hex, unhex,
  commitment,readEvents } from '../src/protocol/wire.ts'
import { server, testnet, checkWasm, orderState } from '../src/protocol/rpc.ts'
import { call, changed, comparableMeta, infrastructure, verifiedTransaction } from './verify-proof.mjs'

const contract=primary.contractId
const archiveURL=new URL('../docs/BROWSER_TESTNET_OPERATIONS.json',import.meta.url)
export const browserArchive=()=>JSON.parse(readFileSync(archiveURL,'utf8'))
const identifiers=['Friendbot funded demo','Create worker and arbiter','Commit and lock 12 XLM',
  'Submit 240 predictions','Reveal and settle']

export function verifyBrowser(proof=receipts, archive=browserArchive()) {
  assert.equal(proof.network,'Stellar Testnet')
  assert.equal(archive.network,NETWORK)
  assert.equal(proof.results.length,2)
  const seen=new Set()
  const ids=new Set(primary.orders.map(o=>o.id))
  const accounts=new Set()
  for(const [index,item] of proof.results.entries()) {
    const {state,transactions,events,rejection}=item
    const terms=state.terms
    const {id,worker,arbiter,employer,amount}=terms
    assert.equal(item.contractId,contract)
    assert.equal(item.viewport,index===0?'1440x900':'390x844')
    assert.equal(item.entry,index===0?'Vite preview':'ORBITESCROW.html')
    assert(!ids.has(id))
    ids.add(id)
    for(const key of [worker,employer,arbiter]){assert(!accounts.has(key));accounts.add(key)}
    assert.equal(amount,'120000000')
    assert.equal(terms.dataset,digestDataset(fixture))
    assert.equal(terms.threshold,226)
    assert.equal(terms.default_worker,true)
    assert.equal(route(contract,id),item.muxedAddress)
    const prediction=predict(fixture,6-index)
    const key=answerKey(fixture.evaluation)
    const correct=compare(prediction,key).correct
    assert.equal(state.correct,correct)
    assert.equal(correct,226-index)
    assert.equal(state.answer,hex(key))
    assert.equal(state.prediction,hex(prediction))
    assert.equal(state.commitment,hex(commitment(contract,terms,key,unhex(state.salt,32))))
    assert.deepEqual(state.phase,[index===0?'Paid':'Refunded'])
    assert.equal(state.decision,'score')
    assert.deepEqual(transactions.map(t=>t.label),identifiers)
    assert.equal(rejection.error,'BadCommitment #2')
    assert(rejection.ledger>=transactions[3].ledger && rejection.ledger<transactions[4].ledger)
    assert(!('hash' in rejection))
    const actual=[]
    for(const [i,row] of transactions.entries()) {
      assert.equal(row.expertUrl,EXPLORER+'/tx/'+row.hash)
      assert(!seen.has(row.hash))
      seen.add(row.hash)
      if(i)assert(row.ledger>=transactions[i-1].ledger)
      const saved=archive.transactions[row.hash]
      assert.equal(saved.ledger,row.ledger)
      const {tx,meta}=verifiedTransaction(row.hash,saved)
      if(i>0)actual.push(...readEvents(meta))
      if(i<2){
        infrastructure({accounts:terms},{action:i?'create_accounts':'friendbot'},tx)
        continue
      }
      assert.equal(tx.source,i===3?worker:employer)
      const method=['create_escrow','submit_prediction','reveal_and_settle'][i-2]
      const args=[[terms,state.commitment,item.muxedAddress],[id,state.prediction],[id,state.answer,state.salt]][i-2]
      assert.deepEqual(call(tx,contract,method),args)
      const update=changed(meta,contract,'Order',id,row.ledger)
      assert.deepEqual(update.terms,terms)
      assert.equal(update.commitment,state.commitment)
      const clock=String(saved.createdAt)
      if(i===2){
        assert.deepEqual(update.phase,['Locked'])
        assert.equal(state.created_at,clock)
        assert.equal(update.prediction,null)
      } else if(i===3) {
        assert.deepEqual(update.phase,['Submitted'])
        assert.equal(state.submitted_at,clock)
        assert.equal(update.prediction,state.prediction)
        assert.equal(update.answer,null)
        assert(BigInt(clock)<BigInt(terms.submit_by))
      } else {
        assert.deepEqual(update,state)
        assert.equal(state.settled_at,clock)
        assert(BigInt(clock)<BigInt(terms.reveal_by))
        assert.equal(native(meta.v4.sorobanMeta.returnValue),correct)
      }
    }
    assert.deepEqual(events,actual)
    const orbit=events.filter(e=>e.contract===contract)
    assert.deepEqual(orbit.map(e=>e.topics),['lock','predict','score'].map(a=>['orbit',id,a]))
    assert.deepEqual(orbit.map(e=>e.data.locked),[amount,amount,'0'])
    assert.equal(orbit[2].data.correct,correct)
    assert.deepEqual(events[3],{contract:NATIVE,topics:['transfer',employer,contract,'native'],data:{amount,to_muxed_id:id}})
    assert.deepEqual(events.at(-1),{contract:NATIVE,topics:['transfer',contract,index===0?worker:employer,'native'],data:amount})
  }
  assert.deepEqual(Object.keys(archive.transactions).sort(),[...seen].sort())
  return seen.size
}

// Capture the signed bytes directly from the pinned public Testnet endpoint.
// Loading the primary proof here only selects the previously deployed code.
export async function readBrowserRPC(){
  const rpc=server()
  await testnet(rpc)
  await checkWasm(rpc,contract,primary.wasmHash)
  const window=await historyWindow(rpc)
  const transactions={}
  for(const item of receipts.results) {
    const state=await orderState(rpc,contract,item.state.terms.id)
    assert.deepEqual(state,item.state)
    for(const row of item.transactions){
      const live=await window.transaction(row)
      if(!live)continue
      assert.equal(live.txHash,row.hash)
      assert.equal(live.ledger,row.ledger)
      transactions[row.hash]={ledger:live.ledger,createdAt:Number(live.createdAt),
        envelopeXdr:live.envelopeXdr.toXDR('base64'),resultXdr:live.resultXdr.toXDR('base64'),
        resultMetaXdr:live.resultMetaXdr.toXDR('base64')}
    }
  }
  const saved=browserArchive()
  verifyBrowser(receipts,{network:NETWORK,transactions:{...saved.transactions,...transactions}})
  return {network:NETWORK,transactions}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const flag=process.argv[2]??'--offline'
  if(!['--live','--offline'].includes(flag)||process.argv.length>3)throw Error('Use --live or --offline')
  const archive=browserArchive()
  const count=verifyBrowser(receipts,archive)
  console.log('PASS  Chrome signed XDR | '+count+' transactions | 12 XLM each | 226 paid, 225 refunded')
  if(flag==='--live'){
    const live=await readBrowserRPC()
    for(const [hash,tx] of Object.entries(live.transactions)){
      const saved=archive.transactions[hash]
      for(const key of ['ledger','createdAt','envelopeXdr','resultXdr'])assert.equal(tx[key],saved[key])
      assert(comparableMeta(tx.resultMetaXdr)===comparableMeta(saved.resultMetaXdr),'Browser metadata differs for '+hash)
    }
    const retained=Object.keys(live.transactions).length
    console.log('PASS  Testnet RPC | '+retained+'/10 transactions | 2/2 persistent orders | '+(10-retained)+' older transactions checked via signed XDR only')
  }
}
