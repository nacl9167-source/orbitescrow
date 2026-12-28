import { icon } from './icons.ts'
import { format } from './view.ts'
import { changed, code, contractLink, dataRow, grid, names, orderTxs, proof, qnum, short, txLink, type Desk } from './live-view.ts'
import { answerKey } from './protocol/employer.ts'
import { bitmap, bits, compare, predict } from './protocol/model.ts'
import { commitment, hex, unhex } from './protocol/wire.ts'
import benchmark from './protocol/telemetry.json'

const [a,b] = proof.orders
const key = answerKey(benchmark.evaluation)
const first = a!.state
const second = b!.state
export const architecture = () => `
  <div class="oe-eyebrow">STELLAR TESTNET <em>·</em> PROTOCOL 30 “BELL”</div>
  <h3>Who needs this?</h3>
  <p>Fine-tuning and quantization teams, benchmark bounty platforms, red teams and labeling buyers can fund blind evaluations. Independent agents see the stake and the passing rule before running inference. Buyers can check the score without having to predict a file hash or trust a marketplace to grade the work.</p>
  <h3>1. Commit the rubric</h3>
  <p>Atlas holds back a 240-bit answer key and a fresh 32-byte salt. The contract binds the commitment to its network, address, roles, dataset, deadlines, threshold and order ID.</p>
  <h3>2. Lock native XLM</h3>
  <p>Each W address routes a native SAC transfer to the same contract with a different 64-bit ID. The contract checks both parts and keeps separate order records. Only deposits made through create_escrow count.</p>
  <h3>3. Predict, reveal and settle</h3>
  <p>Nova trains a logistic classifier on 128 labeled examples. It signs 240 predictions for inference quality triage. Soroban checks the reveal, counts matching bits and transfers XLM in one transaction.</p>
  <h3>4. Close every timed state</h3>
  <p>Missing work refunds Atlas. After a missed reveal either party may open a dispute. The arbiter can decide before the cutoff. After it, anyone may trigger payment to Nova. A keeper call is required.</p>
  <h3>Demo scope</h3>
  <p>The synthetic labels and two training budgets are public for reproducible boundary tests. The protocol verifies the score against committed answers. It cannot verify label quality or prove which model ran. No production funds.</p>
  <h3>Contract ${contractLink('Open explorer')}</h3>${code(proof.contractId,'contract ID')}
  <h3>Native XLM SAC</h3>${code(proof.nativeSac,'native SAC address')}
  ${Object.entries(proof.accounts).map(([k,v])=>'<h3>'+k.charAt(0).toUpperCase()+k.slice(1)+'</h3>'+code(v,k)).join('')}
`

const compactTx = (id:string,n:number,label:string) => {
  const r = orderTxs(id).at(n)!
  return `<div class="oe-guide-row"><span>${label}</span><small>${format(r.ledger)}</small>${txLink(r.hash,short(r.hash,6))}</div>`
}
export function contrast() {
  const p=bits(unhex(first.prediction!,30)), q=bits(unhex(second.prediction!,30)), y=bits(key)
  return `<div class="oe-differ"><div class="oe-cell-head"><b>Question</b><b>Key</b><b>Order A</b><b>Order B</b></div>
  ${Array.from({length:5},(_,k)=>changed-2+k).map(i=>`<div class="${i===changed?'oe-selected':''}"><b>${qnum(i)}</b><span>${y[i]}</span><span>${p[i]}</span><span>${q[i]}</span></div>`).join('')}
  </div>`
}
export const difference = () => `<p>Both orders use the same 128 training rows and 240 test inputs. Six training epochs and five epochs produce exactly one different prediction.</p>
  ${contrast()}
  ${dataRow('Order A · 6 epochs','226 / 240 · Paid')}
  ${dataRow('Order B · 5 epochs','225 / 240 · Refunded')}
  <h3>Two settlement transactions</h3>
  ${compactTx(a!.id,-1,'Nova received 1,200 XLM')}${compactTx(b!.id,-1,'Atlas received 1,200 XLM')}`
export function tamper(altered:boolean) {
  const original = unhex(first.answer!,30)
  const changedKey = original.slice()
  if (altered) changedKey[0] = changedKey[0]! ^ 128
  const candidate = hex(commitment(proof.contractId,first.terms,changedKey,unhex(first.salt!,32)))
  const match = candidate===first.commitment
  return `<div class="oe-eyebrow">ORDER A <em>·</em> LOCAL SHA-256 CHECK</div>
    <p>Keep the salt and order terms fixed. Flip the first answer to repeat the exact edit used in the Testnet simulation.</p>
    <h3>Committed before prediction</h3>${code(first.commitment,'commitment')}
    <h3>Recomputed with Q001 = ${bits(changedKey)[0]}</h3>${code(candidate,'recomputed digest')}
    <div class="oe-safety ${match?'good':'bad'}">${icon(match?'checkCircle':'shield',21)}${match?'Commitment matches':'Mismatch · BadCommitment #2'}</div>
    <button class="primary oe-wide" data-do="flip">${icon(altered?'reset':'fingerprint',18)}${altered?'Restore answer':'Flip one answer'}</button>
    <h3>Saved Testnet RPC diagnostics</h3>
    ${proof.simulations.map(s=>dataRow(s.error+' #'+s.code,'Ledger '+format(s.ledger))).join('')}
    <p>These are read-only simulations. Neither produced a transaction hash. The valid reveal was confirmed in between.</p>
    ${compactTx(a!.id,-1,'Valid reveal')}`
}

const stages = [
  ['Commit','Two equal stakes, separate routes','Atlas commits to a salted answer key before seeing Nova’s predictions. The native XLM SAC records each 1,200 XLM deposit under a different CAP-84 order ID.'],
  ['Predict','One prediction makes the difference','Nova signs a 30-byte prediction for each order. The worker sees 240 inputs. This comparison uses the answer key revealed later.'],
  ['Settle','A single point decides 1,200 XLM','Soroban rejects the changed answer, accepts the original and releases XLM. The settled order rejects a replay. Order B falls one point short.'],
  ['Timeout','Four ways to close a stalled order','Missing predictions refund the employer. If the key stays hidden, the arbiter has a limited window to rule. Otherwise a keeper can trigger payment to the worker.'],
] as const
export function guide(step:number, playing:boolean) {
  const stage=stages[step]!
  const locks = [a!,b!].map((o,i)=>`<div class="oe-route-card"><span>Order ${i?'B':'A'} · 1,200 XLM</span><b>${o.id}</b>${code(o.muxedAddress,'muxed address')}</div>`).join('')
  const reject=(i:number)=>`<div class="oe-guide-row oe-refusal"><span>${proof.simulations[i]!.error} #${proof.simulations[i]!.code}</span><small>${format(proof.simulations[i]!.ledger)}</small><b>RPC simulation</b></div>`
  const panels=[
    '<div class="oe-routes">'+locks+'</div>'+compactTx(a!.id,0,'Lock order A')+compactTx(b!.id,0,'Lock order B'),
    contrast()+compactTx(a!.id,1,'Submit A · 6 epochs')+compactTx(b!.id,1,'Submit B · 5 epochs'),
    `<div class="oe-scores"><div><strong>226 <small>/ 240</small></strong>Paid to Nova</div><div><strong>225 <small>/ 240</small></strong>Refunded to Atlas</div></div>`+
    reject(0)+compactTx(a!.id,-1,'Order A · Worker paid')+reject(1)+compactTx(b!.id,-1,'Order B · Refunded'),
    `<div class="oe-summary"><b>3,600 XLM paid</b><b>3,600 refunded</b><b>0 locked</b></div>`+
    [2,5,3,4].map(i=>compactTx(proof.orders[i]!.id,-1,names[i]+' · '+(i===2 || i===5?'Refunded':'Paid'))).join(''),
  ]
  return `<div class="oe-steps">${stages.map(([title],i)=>`<button data-stage="${i}" class="${i===step?'oe-now':i<step?'oe-past':''}"><span>0${i+1}</span>${title}</button>`).join('')}</div>
    <div class="oe-guide-inner">
      <div class="oe-eyebrow">SAVED TESTNET REPLAY <em>·</em> STEP ${step+1} OF 4</div>
      <h3>${stage[1]}</h3><p>${stage[2]}</p>${panels[step]}
    </div>
    <div class="oe-guide-controls">
      <button data-do="pause" class="oe-mini-btn">${playing?'Pause':step===3?'Replay':'Play'}</button>
      <button data-do="previous" class="secondary" ${step===0?'disabled':''}>Back</button>
      ${step===3?'<a class="primary" data-do="trail" href="#trail">Proof trail '+icon('arrow',16)+'</a>':'<button class="primary" data-do="next">Next '+icon('arrow',16)+'</button>'}
    </div>`
}

function evaluate(d:Desk) {
  const prediction=predict(benchmark,d.epoch)
  const terms={...first.terms,threshold:d.threshold}
  const salt=unhex(first.salt!,32)
  const digest=hex(commitment(proof.contractId,terms,key,salt))
  const inputs=bits(key)
  if(d.altered) inputs[0]=1-inputs[0]!
  const submitted=bitmap(inputs)
  const match=hex(commitment(proof.contractId,terms,submitted,salt))===digest
  const {correct}=compare(prediction,key)
  const paid=correct>=d.threshold
  return {prediction,terms,submitted,match,digest,correct,paid}
}
export function localReceipt(d:Desk) {
  const {prediction,terms,submitted,match,digest,correct,paid}=evaluate(d)
  return {mode:'offline-simulation',submittedFromBrowser:false,terms,trainingEpochs:d.epoch,
    commitment:digest,answer:hex(submitted),salt:first.salt,prediction:hex(prediction),
    correct:match?correct:null,decision:!match?'BadCommitment':paid?'Paid':'Refunded'}
}
export function lab(d:Desk) {
  const {prediction,match,digest,correct,paid}=evaluate(d)
  return `<div class="oe-page-top"><div><div class="oe-eyebrow">${icon('flask',17)} OFFLINE SIMULATION</div>
    <h1>Try the scoring rule</h1><p>Train a local classifier, change the threshold and test a reveal. No network calls or transfers.</p></div>
    <a class="secondary" href="#sandbox">${icon('document',17)} File sandbox</a></div>
    <div class="oe-columns oe-lab">
      <section class="panel"><div class="oe-title"><h2>${icon('grid',21)}Local predictions</h2><span>128 training examples</span></div>
      <div class="oe-inner"><div class="oe-model"><b>${correct} <small>/ 240</small></b><span>${(correct/2.4).toFixed(1)}% accuracy</span></div>
      ${grid(hex(prediction),hex(key))}
      <h3>Simulated commitment</h3>${code(digest,'simulated commitment')}</div></section>
      <section class="panel"><div class="oe-title"><h2>${icon('flask',20)}Order terms</h2><span>Local only</span></div><div class="oe-inner">
        ${([['epoch','Training epochs',[4,5,6,10]],['threshold','Required correct',[220,225,226,230]]] as const).map(([k,label,values])=>
          `<h3>${label}</h3><div class="oe-filters">${values.map(v=>`<button data-param="${k}" data-value="${v}" aria-pressed="${v===d[k]}">${v}</button>`).join('')}</div>`).join('')}
        <button class="secondary oe-wide" data-do="alter">${d.altered?'Restore answer':'Change one answer after commit'}</button>
        <div class="oe-safety ${!match?'bad':paid?'good':'refund'}">${icon('shield',20)}${!match?'BadCommitment · Settlement blocked':paid?'Threshold reached · Pay Nova':'Below threshold · Refund Atlas'}</div>
        <p class="oe-caption">Each threshold change creates a new local commitment. The revealed key is public in this fixture.</p>
      </div></section>
    </div>`
}
