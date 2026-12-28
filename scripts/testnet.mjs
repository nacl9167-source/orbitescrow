// Free Stellar Testnet only. No persisted secret keys, wallet imports or configurable network.
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { randomBytes } from 'node:crypto'
import { resolve } from 'node:path'
import { Address, Keypair, Operation, hash, xdr } from '@stellar/stellar-sdk/base'
import { Api } from '@stellar/stellar-sdk/rpc'
import { fund, network } from './horizon.mjs'
import { answerKey } from '../src/protocol/employer.ts'
import { predict, compare } from '../src/protocol/model.ts'
import data from '../src/protocol/telemetry.json' with {type:'json'}
import { NETWORK, RPC, EXPLORER, NATIVE, hex, native, uint, addr, invoke, readEvents,
  digestDataset, commitment, route, createOp, settleOp } from '../src/protocol/wire.ts'
import { build, server, testnet, send, rolesOp, getSuccess, wait, checkAsset, checkWasm,
  view, retry, orderState } from '../src/protocol/rpc.ts'

const root = fileURLToPath(new URL('../',import.meta.url))
const args = process.argv.slice(2)
if (args.some(f => !['--record','--reuse'].includes(f))) throw Error('Usage: node scripts/testnet.mjs [--record] [--reuse]')
const dest = name => resolve(root,'docs',name + '.json')
if (args.includes('--record') && existsSync(dest('TESTNET_PROOF'))) throw Error('The submitted proof is immutable. Run without --record.')
const run = resolve(root,'work','testnet',new Date().toISOString().replace(/[:.]/g,'-'))
mkdirSync(run,{recursive:true})
const wasm = readFileSync(resolve(root,'artifacts/orbit_escrow_soroban.wasm'))
const wasmHash = hash(wasm)
const rpc = server()
const employer = Keypair.random(), arbiter = Keypair.random()
const dataset = digestDataset(data)
const answer = answerKey(data.evaluation)
const baseId = randomBytes(8).readBigUInt64BE() & 0x7ffffffffffffff0n
const proof = {
  schema:'orbitescrow.soroban/1', network:NETWORK, protocol:30, rpc:RPC, nativeSac:NATIVE,
  wasmHash:hex(wasmHash), wasmBytes:wasm.length, contractId:null,
  accounts:{employer:employer.publicKey(),worker:null,arbiter:arbiter.publicKey()},
  benchmark:{name:'Inference triage',synthetic:true,training:128,evaluation:240,dataset},
  transactions:[], orders:[], simulations:[],
}
const archive = {network:NETWORK,transactions:{},simulations:[]}
const json = obj => JSON.stringify(obj,null,2) + '\n'
function save() {
  writeFileSync(resolve(run,'TESTNET_PROOF.json'),json(proof))
  writeFileSync(resolve(run,'TESTNET_OPERATIONS.json'),json(archive))
}

function record(tx,action,id=null) {
  assert.equal(tx.status,'SUCCESS')
  const hash = tx.txHash
  assert.match(hash,/^[a-f0-9]{64}$/)
  assert(!archive.transactions[hash])
  archive.transactions[hash] = {
    envelopeXdr:tx.envelopeXdr.toXDR('base64'),resultXdr:tx.resultXdr.toXDR('base64'),
    resultMetaXdr:tx.resultMetaXdr.toXDR('base64'),
  }
  const row = { action,id,ledger:tx.ledger,at:new Date(Number(tx.createdAt)*1000).toISOString(),hash,
    expertUrl:EXPLORER+'/tx/'+hash,result:tx.returnValue ? native(tx.returnValue) : null,events:readEvents(tx.resultMetaXdr) }
  proof.transactions.push(row)
  console.log(action,id || '',tx.ledger,hash)
  save()
  return row
}
async function post(action,op,id=null,signer=employer) {
  return record(await send(rpc,signer,op),action,id)
}
async function now() {
  return Number((await retry(() => rpc.getLatestLedger())).closeTime)
}
async function until(at) {
  const end = Date.now()+460000
  while (Date.now()<end) {
    const left = at-await now()
    if (left <= 0) return
    if (!Number.isSafeInteger(left)) throw Error('Invalid ledger clock')
    await wait(Math.min(12000,Math.max(left*1000,2000)))
  }
  throw Error('Ledger clock did not reach timeout')
}
async function rejection(id,op,code,name) {
  const draft = build(await retry(() => rpc.getAccount(proof.accounts.employer)),[op])
  const sim = await retry(() => rpc.simulateTransaction(draft))
  assert(Api.isSimulationError(sim),'Unexpected simulation success')
  assert(new RegExp('Contract,\\s*#'+code+'\\)').test(sim.error),sim.error.slice(0,480))
  const sample = {id,method:'simulateTransaction',error:name,code,ledger:sim.latestLedger,
    diagnostic:sim.error.split('\n').find(s => s.includes('Contract,'))?.trim()}
  console.log('RPC rejection',name,sample.ledger,sample.diagnostic)
  proof.simulations.push(sample)
  archive.simulations.push({ ...sample, unsignedEnvelope:draft.toXDR(),message:sim.error,
    events:(sim.events ?? []).map(e=>e.toXDR('base64')) })
  save()
}
const agent = fork(new URL('worker.mjs',import.meta.url),[],{stdio:['ignore','inherit','inherit','ipc']})
async function response() {
  const [msg] = await once(agent,'message',{signal:AbortSignal.timeout(180000)})
  if (msg.error) throw Error(msg.error)
  return msg
}
const ready = response()
const secrets = new Map()
const actionId = n => (baseId + BigInt(n)).toString()
async function lock(n,scenario,windows,epochs=null) {
  const id = actionId(n)
  const t = { ...proof.accounts, id, amount:'12000000000',dataset,threshold:226,default_worker:true,
    submit_by:String(windows[0]),reveal_by:String(windows[1]),arbitrate_by:String(windows[2]) }
  const salt = randomBytes(32)
  const c = proof.contractId
  const digest = commitment(c,t,answer,salt)
  const w = route(c,id)
  secrets.set(id,salt)
  const row = await post('create_escrow',createOp(c,t,digest),id)
  const incoming = row.events.find(e=>e.contract===NATIVE && e.topics[0]==='transfer')
  assert.equal(incoming?.data.to_muxed_id,id)
  assert.equal(incoming?.data.amount,t.amount)
  const order = {scenario,id,epochs,muxedAddress:w,state:await orderState(rpc,c,id)}
  assert.equal(order.state.commitment,hex(digest))
  assert.deepEqual(order.state.terms,t)
  proof.orders.push(order)
  save()
}
async function agentAction(n,action) {
  const id = actionId(n)
  const {epochs} = proof.orders.find(o=>o.id===id)
  const result = response()
  agent.send({contract:proof.contractId,id,action,epochs})
  const msg = await result
  const tx = await getSuccess(rpc,msg.hash)
  record(tx,action==='predict'?'submit_prediction':'raise_dispute',id)
  if (action==='predict') {
    const state = await orderState(rpc,proof.contractId,id)
    assert.equal(state.prediction,msg.prediction)
    assert.equal(state.prediction,hex(predict(data,epochs)))
  }
}
async function runDemo() {
  const worker = await ready
  assert.equal(worker.dataset,dataset)
  proof.accounts.worker = worker.worker
  console.log('Receipt directory',run)
  await testnet(rpc)
  await network()
  for (const epochs of [5,6]) assert.equal(compare(predict(data,epochs),answer).correct,220+epochs)
  if (args.includes('--reuse')) {
    const source = existsSync(dest('TESTNET_PROOF')) ? resolve(root,'docs') : resolve(root,'work','testnet','bootstrap')
    const saved = JSON.parse(readFileSync(resolve(source,'TESTNET_PROOF.json')))
    assert.equal(saved.network,NETWORK)
    assert.equal(saved.wasmHash,proof.wasmHash)
    proof.contractId = saved.contractId
    proof.deploymentAccounts = saved.deploymentAccounts ?? saved.accounts
    for (const old of saved.transactions.slice(0,4)) {
      const row = record(await getSuccess(rpc,old.hash),old.action)
      if (row.action==='friendbot') row.action='fund_deployer'
      if (row.action==='create_accounts') row.action='prepare_deployer'
    }
    assert.equal(proof.transactions.at(-1).result,proof.contractId)
    console.log('Reusing confirmed deployment', proof.contractId)
    await checkWasm(rpc,proof.contractId,proof.wasmHash)
    assert.equal(await view(rpc,proof.deploymentAccounts.employer,proof.contractId,'locked_total'),'0')
  }
  const first = await fund(proof.accounts.employer)
  record(await getSuccess(rpc,first.hash),'friendbot')
  await post('create_accounts',rolesOp(worker.worker,proof.accounts.arbiter))
  if (!proof.contractId) {
    const upload = await post('upload_wasm',Operation.uploadContractWasm({wasm}))
    assert.equal(upload.result,proof.wasmHash)
    const deploy = await post('deploy',Operation.createCustomContract({address:new Address(proof.accounts.employer),wasmHash}))
    proof.contractId = deploy.result
  }
  const c = proof.contractId
  assert.match(c,/^C[A-Z2-7]{55}$/)
  console.log('Deployed',c,proof.wasmHash)
  save()
  await checkWasm(rpc,c,proof.wasmHash)
  await checkAsset(rpc,proof.accounts.employer,c)
  const start = await now()
  assert(Number.isSafeInteger(start))
  const windows = [start+600,start+900,start+1200]
  await lock(1,'threshold',windows,6)
  await lock(2,'below',windows,5)
  assert.equal(await view(rpc,proof.accounts.employer,c,'locked_total'),'24000000000')
  await agentAction(1,'predict')
  await agentAction(2,'predict')
  const altered = answer.slice()
  altered[0] ^= 0x80
  const a = actionId(1)
  await rejection(a,settleOp(c,a,altered,secrets.get(a)),2,'BadCommitment')
  for (const n of [1,2]) {
    const id = actionId(n)
    const op = settleOp(c,id,answer,secrets.get(id))
    const row = await post('reveal_and_settle',op,id)
    assert.equal(row.result,n===1 ? 226 : 225)
    if (n===1) await rejection(id,op,1,'BadState')
    console.log('Host score',row.result,'/ 240')
  }

  const t = await now()
  const deadlines = [t+166,t+190,t+300]
  await lock(3,'noDelivery',deadlines)
  await lock(4,'noReveal',deadlines,6)
  await lock(5,'unanswered',deadlines,6)
  await lock(6,'arbitrated',deadlines,5)
  for (const n of [4,5,6]) await agentAction(n,'predict')
  console.log('Waiting for genuine ledger deadlines',deadlines.join(' / '))
  await until(deadlines[0])
  await post('refund_expired',invoke(c,'refund_expired',uint(actionId(3))),actionId(3),arbiter)
  await until(deadlines[1])
  await agentAction(5,'dispute')
  await agentAction(6,'dispute')
  await post('resolve_dispute',invoke(c,'resolve_dispute',uint(actionId(6)),xdr.ScVal.scvBool(false)),actionId(6),arbiter)
  await until(deadlines[2])
  for (const n of [4,5]) await post('settle_timeout',invoke(c,'settle_timeout',uint(actionId(n))),actionId(n),arbiter)
  for (const o of proof.orders) {
    o.state = await orderState(rpc,c,o.id)
    assert(o.state.settled_at)
  }
  proof.lockedAtCompletion = await view(rpc,proof.accounts.employer,c,'locked_total')
  proof.sacAtCompletion = await view(rpc,proof.accounts.employer,NATIVE,'balance',addr(c))
  assert.equal(proof.lockedAtCompletion,'0')
  assert.equal(proof.sacAtCompletion,'0')
  proof.completedAt = proof.transactions.at(-1).at
  save()
  if (args.includes('--record')) {
    writeFileSync(dest('TESTNET_PROOF'),json(proof),{flag:'wx'})
    writeFileSync(dest('TESTNET_OPERATIONS'),json(archive),{flag:'wx'})
  }
  console.log('SUCCESS',proof.transactions.length,'confirmed transactions, 2 RPC refusals, 0 locked stroops')
}
try { await runDemo() }
finally { agent.disconnect() }
