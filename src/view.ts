import { brand, icon, agentIcon, type Icon } from './icons.ts'
import {
  eventTitle, title, employer, worker, arbiter, totals, DAY, type Escrow, type Milestone, type AuditEntry,
} from './escrow.ts'
import { evidence, expertTx, short, stepCount } from './chain.ts'

export type Screen = 'console' | 'activity'
export type Check = 'idle' | 'checking' | 'confirmed' | 'failed'
export type Delivery = { kind: 'empty' | 'reading' | 'match' | 'mismatch' | 'error', digest?: string, file?: string, message?: string, size?: number }
export type UI = { s: Escrow, selected: number, screen: Screen, playing: boolean, check: Check, delivery: Delivery }
export const escapeHTML = (str: string) => str.replace(/[&<>"']/g, v => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[v]!))
export const format = (x: number) => x.toLocaleString('en-US')
const money = (x: number) => `<span class="amount">${format(x)} <small>XLM</small></span>`
export const idText = (i: number) => String(i).padStart(2, '0')
const labelFor = (s: Escrow, m: Milestone) =>
  m.state === 'locked' && s.now >= m.deadline ? 'expired' : m.state
const statusNames = { pending: 'Pending', locked: 'Locked', proven: 'Verified', released: 'Released', refunded: 'Refunded', disputed: 'Disputed', expired: 'Expired' }
const statusIcons: Record<keyof typeof statusNames, Icon> = {
  pending: 'time', locked: 'lock', proven: 'shield', released: 'checkCircle', refunded: 'refund', disputed: 'alert', expired: 'time',
}
const stamp = (time: number) => new Date(time * 1000).toISOString().slice(11, 19)
export const txLink = (hash: string, text: string) => `<a class="link" href="${expertTx(hash)}" target="_blank" rel="noopener noreferrer">${text} ${icon('external', 14)}</a>`
export const copy = (value: string, description: string) => `<button type="button" class="copy" data-copy="${value}" aria-label="Copy ${description}" title="Copy ${description}">${icon('copy', 15)}</button>`
export const header = ({ s, screen }: UI) => `
  <header><a class="oe-back" href="#console">${icon('prev',14)} Live Testnet <em>·</em> ${s.mode==='sandbox'?'Local file milestones':'Classic replay · Time predicates only'}</a><div class="wrap top">
    <button class="brand" data-action="console" aria-label="ORBITESCROW console">${brand}<span>ORBIT<span>ESCROW</span></span></button>
    <nav aria-label="Workspace">
      <button data-action="console" class="nav ${screen === 'console' ? 'active' : ''}" ${screen === 'console' ? 'aria-current="page"' : ''}>Console</button>
      <button data-action="activity" class="nav ${screen === 'activity' ? 'active' : ''}" ${screen === 'activity' ? 'aria-current="page"' : ''} aria-label="Activity">${icon('activity')}<span>Activity</span></button>
      <button data-action="guide" class="nav" aria-label="Guide">${icon('guide')}<span>Guide</span></button>
    </nav>
    <div class="mode" role="group" aria-label="Demo mode">
      <button data-action="sandbox" aria-pressed="${s.mode === 'sandbox'}">${icon('flask', 16)}Offline sandbox</button>
      <button data-action="testnet" aria-pressed="${s.mode === 'testnet'}">${icon('stellar', 17)}Testnet replay</button>
    </div>
    <button class="secondary export" data-action="export" aria-label="Export JSON" title="Download the audit receipt">${icon('download', 17)}<span>Export JSON</span></button>
  </div></header>`

export function banner({ s, playing, check }: UI) {
  if (s.mode !== 'testnet') return ''
  const status = { idle: 'Check on Horizon', checking: 'Checking…', confirmed: '7 of 7 confirmed', failed: 'Retry Horizon check' }[check]
  return `<section class="banner" aria-label="Testnet evidence">
    <div class="banner-text"><span class="signal ${playing ? 'playing' : ''}"></span>
      <div><strong>${playing ? 'Replaying ' + s.events.length + ' of ' + stepCount + ' transactions' : 'Stellar Testnet'}</strong>
      <span>${playing ? (s.events.length ? eventTitle[s.events.at(-1)!.kind] : 'Starting replay') : 'Recorded ' + evidence.completedAt.slice(0, 10) + ' · Stellar Classic · Read-only'}</span></div>
    </div>
    <div class="banner-buttons">
      <button class="secondary" data-action="${playing ? 'skip' : 'play'}">${icon(playing ? 'skip' : 'play', 15)}${playing ? 'Skip to end' : 'Play 7 transactions'}</button>
      <button class="secondary ${check}" data-action="check" title="Check transactions and on-chain hashes against Testnet Horizon" ${check === 'checking' ? 'disabled' : ''}>${icon(check === 'confirmed' ? 'checkCircle' : 'radio', 16)}${status}</button>
    </div>
    <div class="oe-classic" aria-label="Classic transaction timeline">${evidence.transactions.map((tx,i) =>
      `<a href="${tx.expertUrl}" target="_blank" rel="noopener noreferrer" class="${i===s.events.length-1?'current':i<s.events.length?'past':''}"><b>${['Fund','Open','Lock','Pay 1','Pay 2','Pay 3','Refund'][i]}</b><small>${tx.ledger} ${icon('external',11)}</small></a>`).join('')}</div>
    ${check === 'failed' ? '<p class="error-text">Live check unavailable or receipt mismatch. Showing saved evidence only.</p>' : ''}
  </section>`
}

export function hero({ s }: UI) {
  const { budget, locked, released, refunded, pending } = totals(s)
  const state = pending ? 'Funding' : locked ? 'Active' : 'Settled'
  return `<section class="hero" aria-labelledby="mission-title">
    <div class="space"><canvas id="planet" aria-hidden="true"></canvas>
      <button data-action="agents" class="agent atlas">${agentIcon()}<span>${employer}<small>Employer agent</small></span></button>
      <button data-action="agents" class="agent nova">${agentIcon(true)}<span>${worker}<small>Worker agent</small></span></button>
    </div>
    <div class="hero-content">
      <div class="mission"><h1 id="mission-title">${title}</h1><span class="state"><i></i>${state}</span></div>
      <button class="agents-mobile" data-action="agents">${agentIcon()}${employer} ${icon('arrow', 14)} ${agentIcon(true)}${worker}</button>
      <div class="budget-label">Total budget</div>
      <div class="balance" aria-label="Total escrow budget ${format(budget)} XLM">${format(budget)}<span class="decimals">.00</span> <small>XLM</small></div>
      <div class="budget-track" aria-hidden="true">
        ${(Object.entries({ locked, released, refunded }) as [string, number][]).map(([name, val]) => val ? `<i class="${name}" style="flex:${val}"></i>` : '').join('')}
      </div>
      <div class="stats">
        ${(Object.entries({ locked, released, refunded }) as ['locked' | 'released' | 'refunded', number][]).map(([name, val]) => `
          <div><span class="stat-label"><i class="${name}"></i>${statusNames[name]}</span>${money(val)}</div>`).join('')}
      </div>
    </div>
  </section>`
}

function subline(s: Escrow, m: Milestone) {
  if (s.mode === 'testnet') {
    const row = s.events.find(ev => ev.hash === m.txHash && ev.hash)
    if (row) return 'Ledger ' + format(row.ledger!)
    if (m.state === 'pending') return 'Awaiting funding'
    return 'Claimable balance'
  }
  switch (labelFor(s, m)) {
    case 'released': return 'Paid to ' + worker
    case 'refunded': return 'Returned to ' + employer
    case 'disputed': return 'Awaiting ' + arbiter
    case 'proven': return 'Awaiting approval'
    case 'expired': return 'Refund available'
    default: {
      const n = Math.ceil((m.deadline - s.now) / DAY)
      return 'Due in ' + n + (n === 1 ? ' day' : ' days')
    }
  }
}
export function timeline({ s, selected }: UI) {
  const settled = s.milestones.filter(m => ['released', 'refunded'].includes(m.state)).length
  return `<section class="panel stages" aria-labelledby="milestones-title">
    <div class="panel-title">
      <h2 id="milestones-title">${icon('layers', 21)}Milestones</h2>
      <span class="muted counter">${settled} of ${s.milestones.length} settled</span>
    </div>
    <div class="rows">${s.milestones.map(m => {
    const status = labelFor(s, m)
    return `<button class="milestone ${status}" data-select="${m.id}" aria-pressed="${selected === m.id}" aria-controls="details">
        <span class="node">${status === 'released' ? icon('check', 17) : status === 'refunded' ? icon('refund', 16) : idText(m.id)}</span>
        <span class="m-title">${m.title}<small>${subline(s, m)}</small></span>
        ${money(m.amount)}
        <span class="badge ${status}">${icon(statusIcons[status], 14)}${statusNames[status]}</span>
        ${icon('next', 15)}
      </button>`
  }).join('')}</div>
    <div class="stages-foot">
      ${s.mode === 'sandbox' ? `<span>${icon('flask', 15)}Local simulation</span><button class="link muted" data-action="reset">${icon('reset', 14)}Reset sandbox</button>` :
      `<span>${icon('stellar', 16)}${s.events.length} of ${stepCount} transactions</span><button class="link" data-action="activity">View evidence ${icon('arrow', 15)}</button>`}
    </div>
  </section>`
}
export const findSelected = ({ s, selected }: UI) => s.milestones.find(m => m.id === selected)!
export function proofActions(ui: UI) {
  const { s, delivery: d } = ui
  const m = findSelected(ui)
  const expired = m.state === 'locked' && m.deadline <= s.now
  const recorded = s.mode === 'testnet'
  const good = d.kind === 'match'
  const failed = d.kind === 'mismatch' || d.kind === 'error'
  const extra = recorded ? (m.state === 'refunded' ? 'No delivery was claimed. This checks the original commitment.' : 'Compare locally with the recorded commitment.') : ''
  if (d.kind === 'empty') return `
    <button class="primary action-wide" data-action="sample">${icon('document', 17)}Use sample delivery ${icon('arrow', 17)}</button>
    ${recorded ? `<p class="hint">${extra}</p>` : `<button class="link muted deadline" data-action="expire">${icon('time', 14)}Simulate expiry</button>`}`
  return `<div class="verdict ${failed ? 'bad' : good ? 'good' : ''}" role="status">
      <div>${icon(failed ? 'alert' : good ? 'checkCircle' : 'time', 17)}
        <strong>${failed ? (d.kind === 'error' ? 'Input error' : 'Hash mismatch') : good ? 'Hash matches' : 'Hashing…'}</strong>
        ${d.digest ? `<button data-action="hash" class="link digest">${short(d.digest, 10)}</button>` : ''}
      </div>
      ${d.message ? `<span>${escapeHTML(d.message)}</span>` : failed && !recorded ? '<span>Submission blocked. Check the exact bytes and line endings.</span>' : ''}
    </div>
    ${good && !recorded && !expired ? `<button class="primary action-wide" data-action="prove">${icon('shield', 18)}Submit proof ${icon('arrow', 17)}</button>` : ''}
    ${failed ? `<button class="secondary action-wide" data-action="sample">Try sample delivery ${icon('arrow', 16)}</button>` : ''}
    ${recorded && good ? `<p class="hint">${extra}</p>` : ''}`
}
export function details(ui: UI) {
  const { s, delivery: d } = ui
  const m = findSelected(ui)
  const status = labelFor(s, m)
  const recorded = s.mode === 'testnet'
  const inputAllowed = (status === 'locked' || recorded) && status !== 'pending'
  const hashLine = `<div class="commitment">
    <span>${recorded ? 'On-chain hash' : 'Expected hash'}</span>
    <button class="digest link" data-action="hash" aria-label="Show full commitment">${short(m.commitment, 10)}</button>
    ${copy(m.commitment, 'expected hash')}</div>`
  let content = ''
  if (inputAllowed) {
    content = `<div class="drop" id="drop">
        <textarea id="artifact" aria-label="Paste delivery text" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
        <div class="prompt">${icon('upload', 27)}<span>Drop a file or paste text</span>
          <button class="link" data-action="browse">Browse files</button>
        </div>
        <div class="file-preview" hidden>${icon('document', 24)}<span id="file-name"></span></div>
        <span class="byte-count" hidden></span>
        <button class="clear" data-action="clear" aria-label="Clear delivery" hidden>${icon('close', 16)}</button>
        <input type="file" hidden id="file" aria-label="Delivery file"/>
      </div>
      <div id="proof-actions">${proofActions(ui)}</div>`
  } else {
    if (status === 'proven') content = `
      <div class="summary good" role="status">${icon('shield', 30)}<strong>Delivery verified</strong>
        <span>${worker}’s delivery matches the commitment. As ${employer}, approve the payout or raise a dispute.</span></div>
      <button class="primary action-wide" data-action="release">Release ${format(m.amount)} XLM ${icon('arrow')}</button>
      <button class="link muted deadline" data-action="dispute">${icon('alert', 14)}Raise dispute</button>`
    if (status === 'disputed') content = `
      <div class="summary warning" role="status">${icon('alert', 28)}<strong>Funds frozen</strong>
        <span>As ${arbiter}, decide who receives ${format(m.amount)} XLM. This decision is final in the sandbox.</span></div>
      <div class="decision"><button class="primary" data-action="award">Pay ${worker}</button>
      <button class="secondary" data-action="return">Refund ${employer}</button></div>`
    if (status === 'expired') content = `
      <div class="summary warning" role="status">${icon('time', 29)}<strong>Deadline reached</strong>
        <span>No verified delivery was submitted in time. Only the employer can receive this refund.</span></div>
      <button class="primary action-wide" data-action="refund">Refund ${format(m.amount)} XLM ${icon('refund', 17)}</button>`
    if (status === 'pending') content = `<div class="summary">${icon('time', 28)}<strong>Awaiting escrow funding</strong><span>Replay in progress</span></div>`
    if (status === 'released' || status === 'refunded') {
      const next = s.milestones.find(v => v.state === 'locked' || v.state === 'proven' || v.state === 'disputed')
      content = `<div class="summary ${status === 'released' ? 'good' : ''}" role="status">${icon('checkCircle', 32)}<strong>${format(m.amount)} XLM ${status}</strong>
        <span>${status === 'released' ? worker : employer} received this simulated payout. The milestone is closed.</span></div>
        ${next ? `<button class="secondary action-wide" data-select="${next.id}">Continue to ${next.title} ${icon('arrow', 17)}</button>` :
          `<button class="secondary action-wide" data-action="export">${icon('download')}Export receipt</button>`}`
    }
  }
  const tx = recorded && m.txHash ? `<div class="tx-detail">${icon('stellar', 16)}${statusNames[status]} · ${format(m.amount)} XLM ${txLink(m.txHash, 'Stellar Expert')}</div>` : ''
  return `<section id="details" tabindex="-1" class="panel detail" aria-labelledby="details-title">
    <div class="panel-title">
      <h2 id="details-title">${icon('shield', 22)}Proof verifier</h2><button class="algorithm" data-action="hash">SHA-256 ${icon('info', 13)}</button>
    </div>
    <div class="proof-body ${d.kind === 'empty' ? '' : 'filled'}">
      <div class="for-stage"><span>M${idText(m.id)}</span>${m.title}</div>
      ${status === 'pending' ? '' : hashLine}
      ${tx}
      ${content}
    </div>
  </section>`
}
export function activity({ s, screen }: UI) {
  const full = screen === 'activity'
  const items = s.events.slice().reverse().slice(0, full ? Infinity : 3)
  const recorded = s.mode === 'testnet'
  const row = (event: AuditEntry) => {
    const item = s.milestones.find(m => m.id === event.id)
    const cls = event.kind === 'release' || event.kind === 'award' ? 'good' : event.kind === 'lock' || event.kind === 'create' ? 'warning' : ''
    const hash = event.hash ?? event.digest
    return `<div class="log-row">
      <span class="log-icon ${cls}">${icon(event.kind === 'release' ? 'check' : event.kind === 'prove' ? 'shield' : event.kind === 'lock' || event.kind === 'create' ? 'lock' : event.kind === 'refund' ? 'refund' : 'activity', 16)}</span>
      <div class="event-name"><strong>${eventTitle[event.kind]}</strong><small>${item?.title ?? title}</small></div>
      <span class="event-who">${recorded ? 'Ledger ' + format(event.ledger!) : event.actor}</span>
      <span class="event-unit">${event.amount ? money(event.amount) : '—'}</span>
      <span class="event-hash">${event.hash ? txLink(event.hash, short(event.hash, 6)) : event.digest ? `<span class="digest">${short(event.digest, 6)}</span>` : 'Sandbox'}${hash ? copy(hash, event.hash ? 'transaction hash' : 'proof hash') : ''}</span>
      <time>${stamp(event.at)} UTC</time>
    </div>`
  }
  return `<section class="panel log" aria-label="Activity log"><div class="panel-title"><h2>${icon('activity', 21)}Activity log</h2>
    ${full ? `<span class="muted">${items.length} ${recorded ? 'transactions' : 'events'}</span>` : `<button class="link muted" data-action="activity">View all ${icon('arrow', 16)}</button>`}
    </div>
    ${items.length ? items.map(row).join('') : '<p class="empty-log">Waiting for the first recorded transaction…</p>'}
  </section>`
}
export const accounts = () => `<section class="panel accounts">
  <div class="panel-title"><h2>${icon('wallet', 20)}Testnet accounts</h2><span class="muted">Public IDs</span></div>
  ${Object.entries(evidence.accounts).map(([role, address]) => `<div class="account"><strong>${role}</strong>
    <code>${address}</code>${copy(address, role + ' account')}</div>`).join('')}
</section>`
export function screenHTML(ui: UI) {
  const consoleView = ui.screen === 'console'
  return `${header(ui)}
  <main class="wrap">
    ${banner(ui)}
    ${consoleView ? `${hero(ui)}
      <div class="workspace">${timeline(ui)}${details(ui)}</div>` :
      `<div class="section-heading"><h1>Activity</h1><button data-action="console" class="link">${icon('prev', 14)}Back to console</button></div>`}
    ${activity(ui)}
    ${!consoleView && ui.s.mode === 'testnet' ? accounts() : ''}
  </main>
  <footer class="wrap"><span>${icon('stellar', 17)}Built on Stellar</span><span>${ui.s.mode === 'sandbox' ? 'Offline sandbox · No network calls' : 'Stellar Testnet · Recorded transactions'}</span></footer>`
}
