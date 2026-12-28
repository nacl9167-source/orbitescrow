import { hybridTitle } from './protocol/history.ts'
import receipt from '../docs/TESTNET_PROOF.json'
import { brand, icon, agentIcon } from './icons.ts'
import { copy, escapeHTML, format } from './view.ts'
import { EXPLORER, unhex } from './protocol/wire.ts'
import { compare, bits } from './protocol/model.ts'
import type { Feed, Proof, ProofRow, Run } from './protocol/console.ts'

export const proof = receipt as Proof
export type Screen = 'console' | 'trail' | 'replay' | 'lab'
export type Desk = {
  page: Screen, selected: number, connection: 'connecting' | 'verified' | 'saved' | 'offline',
  feed?: Feed, filter: string, epoch: number, threshold: number, altered: boolean,
}
export const short = (s:string,n=7) => s.slice(0,n)+'…'+s.slice(-n)
export const external = (url:string,text:string,cls='') =>
  `<a class="oe-external ${cls}" href="${url}" target="_blank" rel="noopener noreferrer">${text}${icon('external',15)}</a>`
export const txLink = (hash:string,label=short(hash)) => external(EXPLORER+'/tx/'+hash,label)
export const contractLink = (label:string) => external(EXPLORER+'/contract/'+proof.contractId,label)
export const names = ['At threshold','Below threshold','No submission','No reveal','No ruling','Arbiter ruling']
export const code = (s:string,what:string) => `<div class="oe-code"><code>${s}</code>${copy(s,what)}</div>`
export const dataRow = (key:string,value:string) => `<div class="oe-pair"><span>${key}</span><strong>${value}</strong></div>`
export const badge = (paid:boolean) => `<span class="oe-badge ${paid?'paid':'returned'}">${icon(paid?'checkCircle':'refund',15)}${paid?'Paid':'Refunded'}</span>`
export const orderTxs = (id:string) => proof.transactions.filter(row=>row.id===id)
export const orderAt = (d:Desk,n=d.selected) => (d.connection==='verified' && d.feed ? d.feed.orders : proof.orders)[n]!
export const numberOf = (id:string | null) => proof.orders.findIndex(o=>o.id===id)
const otherBits = bits(unhex(proof.orders[1]!.state.prediction!,30))
export const changed = bits(unhex(proof.orders[0]!.state.prediction!,30)).findIndex((b,i)=>b!==otherBits[i])
export const qnum = (index:number) => 'Q'+String(index+1).padStart(3,'0')
const clock = (at:string) => at.slice(11,19)
const labels:Record<string,string> = {
  fund_deployer:'Fund deployer',prepare_deployer:'Prepare accounts',friendbot:'Fund employer',create_accounts:'Create roles',
  upload_wasm:'Upload WASM',deploy:'Deploy contract',create_escrow:'Lock XLM',submit_prediction:'Submit predictions',
  reveal_and_settle:'Score and settle',refund_expired:'Refund expired order',settle_timeout:'Default to worker',
  raise_dispute:'Open dispute',resolve_dispute:'Arbiter ruling',
}

export function status(d:Desk) {
  if (d.connection==='verified' && d.feed) return `<i class="oe-signal"></i><span>Ledger <b>${format(d.feed.ledger)}</b></span>${icon('reset',15)}`
  if (d.connection==='connecting') return '<i class="oe-signal busy"></i>Checking RPC'
  if (d.connection==='offline') return icon('flask',16)+(d.page==='lab'?'Local only':'Saved proof')
  return `<i class="oe-signal busy"></i>Saved proof${icon('reset',15)}`
}

export const header = (d:Desk) => `<header class="oe-head"><div class="wrap oe-bar">
  <a class="brand" href="#console" aria-label="ORBITESCROW live console">${brand}<span>ORBIT<span>ESCROW</span></span></a>
  <nav aria-label="Settlement views">${([['console','Live Testnet'],['trail','Proof trail'],['lab','Offline lab']] as const)
    .map(([page,label])=>`<a class="oe-tab ${d.page===page?'on':''}" href="#${page}" ${d.page===page?'aria-current="page"':''}>${label}</a>`).join('')}
  </nav>
  <button class="oe-status" aria-label="Refresh network status" data-do="refresh" ${d.connection==='offline'?'disabled':''}>${status(d)}</button>
  <button data-do="export" class="secondary oe-export" aria-label="Export proof JSON" title="Export proof JSON">${icon('download',17)}<span>Export JSON</span></button>
</div></header>`

export function hero(d:Desk) {
  const replay=d.page==='replay'
  return `<section class="hero oe-hero">
    <div class="space"><canvas id="planet" aria-hidden="true"></canvas>
      <button data-do="architecture" class="agent atlas">${agentIcon()}<span>Atlas<small>Employer agent</small></span></button>
      <button data-do="architecture" class="agent nova">${agentIcon(true)}<span>Nova<small>Worker agent</small></span></button>
    </div>
    <div class="oe-hero-body">
      <div class="oe-eyebrow">${icon('stellar',18)} STELLAR TESTNET <em>·</em> SOROBAN 30</div>
      <h1>AI evaluation escrow</h1>
      <p class="oe-pitch">Model teams fund blind tests. Soroban scores the agent’s predictions and settles in XLM.</p>
      <div class="oe-volume">7,200<span>.00</span> <small>XLM</small><span class="oe-settled">${icon('checkCircle',15)}6 orders settled</span></div>
      <div class="oe-breakdown"><span>3,600 paid</span><span>3,600 refunded</span><span>0 locked</span></div>
      <div class="oe-cta">
        <button class="primary" data-do="guide">${icon('play',17)}Guided walkthrough</button>
        ${replay?'<a class="secondary" href="#console">Go live</a>':`<button class="secondary" data-do="demo">${icon('wallet',17)}Run live order</button>`}
      </div>
    </div>
  </section>`
}
export function verification(d:Desk) {
  const f=d.feed
  if(!f||d.connection!=='verified')return ''
  const funds=(amount:string)=>amount==='0'?'0 XLM':BigInt(amount).toLocaleString('en-US')+' stroops'
  return `<section class="oe-evidence">
    <div><h2>${f.archived?hybridTitle:'Live contract and signed evidence'}</h2>
      <p><strong>Live RPC</strong> · Contract code matches the WASM hash. Six settled orders verified. Native SAC balance ${funds(f.balance)}, locked ${funds(f.locked)}.</p>
      <p><strong>Signed XDR</strong> · 25 signatures checked locally. ${f.expired} transactions before ledger ${format(f.oldest)}. ${f.matched}/19 events matched live. Archived results alone cannot prove ledger inclusion.</p></div>
    <div><button data-do="demo" class="secondary">${icon('wallet',16)}Run live order</button><small>12 test XLM · ~20s in both demos<br>Network timing varies</small></div>
  </section>`
}
export const rowSource=(d:Desk,ledger:number,hasEvent:boolean) =>
  d.connection!=='verified'||!d.feed?'Saved':ledger<d.feed.oldest?'Archive · XDR':hasEvent?'Live event · XDR':'Signed XDR'
export const connectionLabel = (d:Desk) => d.connection==='verified' ? (d.feed?.archived?'Live + XDR':'RPC verified') : d.connection==='connecting' ? 'Saved · checking RPC' : 'Saved Testnet proof'
export const chainStrip = (d:Desk) => `<div class="oe-chain">
    <span>${icon('terminal',16)} Contract ${contractLink(short(proof.contractId,9))}${copy(proof.contractId,'contract ID')}</span>
    <button data-do="architecture">${icon('layers',16)}<b>CAP-84</b> <span>order routing</span>${icon('info',14)}</button>
    <a href="#trail">${icon('activity',17)}<b>25</b> transactions ${icon('arrow',15)}</a>
    <span class="oe-source" title="Read-only RPC checks cover WASM, stored orders and available events">${connectionLabel(d)}</span>
  </div>`
export function bitInfo(index:number,prediction:string,answer:string) {
  const key=bits(unhex(answer,30))[index], p=bits(unhex(prediction,30))[index]
  return `<b>${qnum(index)}</b> Predicted ${p} <em>·</em> Key ${key} ${icon(key===p?'checkCircle':'alert',15)}`
}
export function grid(prediction:string,answer:string,active=changed) {
  const mask=compare(unhex(prediction,30),unhex(answer,30)).mask
  return `<div class="oe-map" role="group" aria-label="240 predictions compared with the answer key" data-prediction="${prediction}" data-answer="${answer}">
    ${mask.map((match,i)=>`<button data-bit="${i}" tabindex="${i===active?'0':'-1'}" class="${match?'hit':'miss'} ${active===i?'inspect':''}" aria-label="${qnum(i)} ${match?'match':'mismatch'}"></button>`).join('')}
    </div>
    <div class="oe-map-foot"><span class="oe-legend"><i></i>Match <i></i>Miss</span><span class="oe-bit-info">${bitInfo(active,prediction,answer)}</span></div>`
}

export function scoring(d:Desk) {
  const {state:s}=orderAt(d)
  return `<section class="panel oe-score">
    <div class="oe-title"><h2>${icon('grid',21)}On-chain scoring</h2><span>Pass at <b>226 / 240</b></span></div>
    <div class="oe-inner">
      <div class="oe-switch" role="group" aria-label="Compare orders">${[0,1].map(i=>{
        const o=orderAt(d,i)
        return `<button data-select-run="${i}" aria-pressed="${d.selected===i}">
          <span class="oe-run-id">Order ${i?'B':'A'} <em>·</em> ${o.epochs} epochs</span>
          <strong>${o.state.correct}<small> / 240</small></strong>${badge(!i)}
        </button>`
      }).join('')}</div>
      <div class="oe-caption"><strong>Prediction map</strong><span>30 bytes <em>·</em> ${s.correct} matches <em>·</em> ${240-s.correct!} misses</span></div>
      ${grid(s.prediction!,s.answer!)}
      <button class="oe-diff" data-do="difference">${icon('scan',17)}<span>One prediction differs at <strong>${qnum(changed)}</strong></span>${icon('arrow',16)}</button>
    </div>
  </section>`
}

export function settlement(d:Desk) {
  const order=orderAt(d), paid=order.state.phase[0]==='Paid'
  const tx=orderTxs(order.id).at(-1)!
  return `<section class="panel oe-receipt" aria-live="polite">
    <div class="oe-title"><h2>${icon('shield',22)}Settlement receipt</h2><button class="oe-mini-btn" data-do="details">Details ${icon('next',15)}</button></div>
    <div class="oe-inner">
      <div class="oe-award ${paid?'':'refund'}"><div class="oe-medal">${agentIcon(paid)}</div>
        <div><strong>${paid?'Paid to Nova':'Refunded to Atlas'}</strong><small>${paid?'Worker':'Employer'} <em>·</em> Native XLM</small></div>
        <b>1,200 <small>XLM</small></b>
      </div>
      <div class="oe-facts">
        ${dataRow('Order route',short(order.muxedAddress,9)+copy(order.muxedAddress,'muxed address'))}
        ${dataRow('Commitment',short(order.state.commitment,9)+copy(order.state.commitment,'commitment'))}
        ${dataRow('Transaction',txLink(tx.hash)+copy(tx.hash,'settlement hash'))}
        ${dataRow('Ledger',format(tx.ledger)+' <em>·</em> '+clock(tx.at)+' UTC')}
      </div>
      <div class="oe-buttons"><button class="secondary" data-do="tamper">${icon('fingerprint',17)}Test tampering</button>
      ${external(tx.expertUrl,'Stellar Expert','secondary')}</div>
    </div>
  </section>`
}
export const safeguards = () => `<section class="panel oe-exits">
  <div class="oe-title"><h2>${icon('time',21)}Timeout protection</h2><span>4 orders closed</span></div>
  <div class="oe-exit-list">${proof.orders.slice(2).map((o,i)=>`<button data-exit="${i+2}">
    <small>Order ${String.fromCharCode(67+i)}</small><strong>${names[i+2]}</strong>
    ${badge(o.state.phase[0]==='Paid')}${icon('next',17)}</button>`).join('')}</div>
  </section>`
export const transaction = (row:ProofRow, highlight=false, desk?:Desk) => {
  const idx=numberOf(row.id)
  return `<div class="oe-tx ${highlight?'oe-highlight':''}">
    <span class="oe-tx-symbol">${icon(row.id?'activity':'stellar',18)}</span>
    <span class="oe-tx-title"><b>${labels[row.action]}</b><small>${idx<0?'Setup':'Order '+String.fromCharCode(65+idx)}${row.events[0]?.topics[0]==='orbit'?' · '+row.events[0]?.topics[2]:''}</small>${desk?`<small class="oe-origin" data-ledger="${row.ledger}" data-event="${!!row.id}">${rowSource(desk,row.ledger,!!row.id)}</small>`:''}</span>
    <span class="oe-tx-time">${clock(row.at)} UTC</span>
    <span class="oe-tx-ledger">Ledger ${format(row.ledger)}</span>
    <span class="oe-tx-link">${txLink(row.hash)}${copy(row.hash,'transaction hash')}</span>
  </div>`
}
export const stream = (d:Desk) => {
  const trail=d.page==='trail'
  const rows=trail ? proof.transactions.filter(r=>d.filter==='all' || (r.id??'setup')===d.filter)
    : [...proof.transactions].reverse().filter(r=>r.id).slice(0,4)
  return `<section class="panel oe-stream">
    <div class="oe-title"><h2>${icon('activity',21)}${trail?'Transactions':'Contract events'}</h2>
    ${trail?`<span>${rows.length} records</span>`:'<a class="oe-mini-btn" href="#trail">View all '+icon('arrow',16)+'</a>'}</div>
    ${trail?`<div class="oe-filters">${[['all','All'],['setup','Setup'],...proof.orders.map((o,i)=>[o.id,'Order '+String.fromCharCode(65+i)])].map(([k,v])=>`<button data-filter="${k}" aria-pressed="${d.filter===k}">${v}</button>`).join('')}</div>`:''}
    <div class="oe-txs">${rows.map(r=>transaction(r,false,d)).join('')}</div>
  </section>`
}
export const footer = () => `<div class="oe-foot"><span>ORBITESCROW <em>·</em> Testnet only</span>
  <a href="#replay">Saved replay</a><a href="#sandbox">File sandbox</a><a href="#classic">Classic archive</a>
  <button data-do="architecture">Protocol guide ${icon('guide',15)}</button></div>`

export function proofTrail(d:Desk) {
  return `<div class="oe-page-top"><div><div class="oe-eyebrow">STELLAR TESTNET <em>·</em> 26 DEC 2026</div>
    <h1>Proof trail</h1><p>Six orders, 19 contract events and 25 confirmed transactions. ${connectionLabel(d)}.</p></div>
    <button class="primary" data-do="guide">${icon('play',17)}Guided walkthrough</button></div>
    <div id="oe-evidence">${verification(d)}</div>
    <div class="panel oe-addresses">
      <div><span>Contract ID ${contractLink('Stellar Expert')}</span>${code(proof.contractId,'contract ID')}</div>
      <div><span>WASM SHA-256</span>${code(proof.wasmHash,'WASM hash')}</div>
    </div>
    <div class="oe-sims">${proof.simulations.map(s=>`<button data-do="tamper">
      ${icon('shield',22)}<div><strong>${s.error} #${s.code}</strong><small>RPC simulation · Ledger ${format(s.ledger)} · No transaction</small></div>${icon('next',18)}</button>`).join('')}</div>
    ${stream(d)}`
}

export function detail(o:Run) {
  const s=o.state, t=s.terms, i=numberOf(o.id)
  const content=[`<div class="oe-detail-head">${badge(s.phase[0]==='Paid')} 1,200 XLM <em>·</em> ${names[i]}</div>`,
    dataRow('Order ID',o.id),dataRow('Decision',escapeHTML(s.decision!)),
    dataRow('Submission deadline',new Date(1000*Number(t.submit_by)).toISOString().slice(11,19)+' UTC'),
    dataRow('Reveal deadline',new Date(1000*Number(t.reveal_by)).toISOString().slice(11,19)+' UTC'),
    dataRow('Arbitration deadline',new Date(1000*Number(t.arbitrate_by)).toISOString().slice(11,19)+' UTC'),
    '<h3>CAP-84 route</h3>'+code(o.muxedAddress,'muxed address'),
    '<h3>Public dataset digest</h3>'+code(t.dataset,'dataset digest'),
    '<h3>Answer commitment</h3>'+code(s.commitment,'commitment')]
  for (const [name,value] of [['Prediction',s.prediction],['Answer key',s.answer],['Revealed salt',s.salt]] as const)
    if(value)content.push('<h3>'+name+'</h3>'+code(value,name))
  content.push('<h3>Stellar Expert</h3>'+orderTxs(o.id).map(r=>dataRow(labels[r.action]!,txLink(r.hash))).join(''))
  return content.join('')
}
