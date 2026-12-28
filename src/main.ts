import './style.css'
import './responsive.css'
import './live.css'
import { mountDesk } from './live.ts'
import { audit, checkHorizon, evidence, replay, stepCount } from './chain.ts'
import { arbiter, employer, LIMIT, sampleFor, sandbox, sha256, textBytes, transition, worker, type Command } from './escrow.ts'
import { icon } from './icons.ts'
import { drawOrbit } from './orbit.ts'
import { banner, copy, findSelected, format, proofActions, screenHTML, type Delivery, type UI } from './view.ts'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const root = $('#app')
const dialog = $<HTMLDialogElement>('#dialog')
const toast = $('#notice')
let simulation = await sandbox()
const ui: UI = { s: simulation, selected: 2, screen: 'console', playing: false, check: 'idle', delivery: { kind: 'empty' } }
let generation = 0
let bytes: Uint8Array | undefined
let busy = false
let replayTimer: number | undefined
let toastTimer: number | undefined
let live: AbortController | undefined

function notify(message: string) {
  toast.textContent = message
  toast.classList.add('visible')
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3200)
}
function resetInput() {
  generation++
  bytes = undefined
  ui.delivery = { kind: 'empty' }
}
function render() {
  resetInput()
  root.innerHTML = screenHTML(ui)
  const canvas = $<HTMLCanvasElement>('#planet')
  if (canvas) drawOrbit(canvas)
}
function focusDetail() {
  const el = $('#details')
  if (!el) return
  el.focus({ preventScroll: true })
  const r = el.getBoundingClientRect()
  const stacked = matchMedia('(max-width: 790px)').matches
  if (stacked || r.top < 0 || r.bottom > innerHeight) el.scrollIntoView({ block: stacked ? 'center' : 'nearest', behavior: 'instant' })
}
function showDelivery(d: Delivery) {
  ui.delivery = d
  const active = d.kind !== 'empty'
  const box = $('#drop')
  if (!box) return
  box.classList.toggle('has-value', active)
  box.classList.toggle('has-file', !!d.file)
  $('.proof-body').classList.toggle('filled', active)
  $('.clear').hidden = !active
  $('.file-preview').hidden = !d.file
  $('#file-name').textContent = d.file ?? ''
  $('.byte-count').hidden = !d.size
  $('.byte-count').textContent = d.size ? (d.file ? 'File' : 'UTF-8') + ' · ' + format(d.size) + (d.size === 1 ? ' byte' : ' bytes') : ''
  $<HTMLTextAreaElement>('#artifact').readOnly = !!d.file
  $('#proof-actions').innerHTML = proofActions(ui)
}
async function inspect(value: string | File) {
  const version = ++generation
  const file = typeof value === 'string' ? undefined : value.name
  const selected = findSelected(ui)
  bytes = undefined
  if (value === '') { showDelivery({ kind: 'empty' }); return }
  showDelivery({ kind: 'reading', file })
  try {
    if (typeof value !== 'string' && (value.size > LIMIT || !value.size)) throw new Error('Use a file between 1 and 8,192 bytes.')
    if (typeof value === 'string' && value.length > LIMIT) throw new Error('Use up to 8,192 UTF-8 bytes.')
    const data = typeof value === 'string' ? textBytes(value) : new Uint8Array(await value.arrayBuffer())
    const digest = await sha256(data)
    if (version !== generation) return
    bytes = data
    showDelivery({ kind: digest === selected.commitment ? 'match' : 'mismatch', digest, file, size: data.byteLength })
  } catch (error) {
    if (version === generation) showDelivery({ kind: 'error', file, message: error instanceof Error ? error.message : 'Cannot read this file.' })
  }
}
function fillText(value: string) {
  const input = $<HTMLTextAreaElement>('#artifact')
  input.value = value
  $<HTMLInputElement>('#file').value = ''
  void inspect(value)
}
async function act(command: Command) {
  if (busy || ui.s.mode !== 'sandbox') return
  busy = true
  const version = generation
  const index = ui.selected
  try {
    const next = await transition(simulation, index, command)
    if (version !== generation) return
    ui.s = simulation = next
    render()
    focusDetail()
    // The resulting panel provides persistent feedback next to the next action.
    toast.classList.remove('visible')
  } catch (error) { notify(error instanceof Error ? error.message : 'Unable to apply this action.') }
  finally { busy = false }
}
function showDialog(title: string, body: string, action?: string, label?: string) {
  dialog.innerHTML = `<div class="dialog-top"><h2 id="dialog-title">${title}</h2>
    <button aria-label="Close dialog" class="close" data-action="close">${icon('close', 20)}</button></div>
    <div class="dialog-body">${body}</div>
    ${action ? `<div class="dialog-foot"><button data-action="close" class="secondary">Cancel</button><button data-action="${action}" class="primary">${label}</button></div>` : ''}`
  dialog.showModal()
}
function info(action: string) {
  const m = findSelected(ui)
  switch (action) {
    case 'guide':
      showDialog('How ORBITESCROW works', `
        <h3>1 · Check a delivery</h3>
        <p>Choose a locked milestone. Paste the exact text, drop a file up to 8 KiB, or load the sample. A single changed byte changes the SHA-256 result.</p>
        <h3>2 · Settle in the offline sandbox</h3>
        <p>Submit a matching proof as ${worker}. As ${employer}, release the funds or raise a dispute. ${arbiter} can award either agent. An unproven milestone can be refunded at its deadline.</p>
        <h3>3 · Inspect Testnet evidence</h3>
        <p>Testnet replay uses seven real Stellar Classic transactions. Check on Horizon to confirm the hashes, time predicates and claims. Open Activity for Stellar Expert links and account IDs.</p>
        <p>Classic claims depended on time predicates. The file digest was checked locally. The separate Live Testnet console shows the deployed Soroban contract that scores predictions and transfers XLM.</p>
        <p class="hint">Classic replay and the file sandbox never sign or broadcast. Export JSON before reloading to keep your sandbox activity.</p>`)
      break
    case 'agents':
      showDialog('Escrow participants', `
        <h3>${employer} · Employer</h3><p>Funds all four milestones and approves verified work.</p>
        <h3>${worker} · Worker</h3><p>Delivers the requested artifact and receives approved payouts.</p>
        <h3>${arbiter} · Arbiter</h3><p>Resolves a frozen milestone in the sandbox and the Rust rules.</p>
        ${ui.s.mode === 'testnet' ? '<p>The Testnet receipt uses the separate, time-based Stellar Classic flow. Polaris does not sign those transactions.</p>' : ''}`)
      break
    case 'hash':
      showDialog('SHA-256 commitment', `
        <p>${m.title} · ${format(m.amount)} XLM</p>
        <h3>${ui.s.mode === 'sandbox' ? 'Expected digest' : 'Recorded commitment'} ${copy(m.commitment, 'full commitment')}</h3>
        <code>${m.commitment}</code>
        ${ui.delivery.digest ? `<h3>Computed digest ${copy(ui.delivery.digest, 'calculated hash')}</h3><code>${ui.delivery.digest}</code>` : ''}
        ${m.balanceId ? `<h3>Claimable balance ${copy(m.balanceId, 'balance ID')}</h3><code>${m.balanceId}</code>` : ''}
        <p>Text uses exact UTF-8 bytes. For line endings and binary data, use the original file. Files stay on this device.</p>
        <p>A match establishes byte identity. The employer reviews the quality of the work.</p>`)
      break
    case 'reset':
      showDialog('Reset sandbox?', '<p>Restore the example with the first milestone released. Unsaved local changes will be lost. The Testnet receipt stays intact.</p>', 'reset-confirm', 'Reset sandbox')
      break
    case 'expire': {
      const affected = ui.s.milestones.filter(t => t.state === 'locked' && t.deadline <= m.deadline && t.deadline > ui.s.now)
      showDialog('Advance the sandbox clock?', `<p>Move to the deadline for ${m.title}. The following unproven work will expire and become refundable.</p>
        <p><strong>${affected.map(a => a.title).join(' · ')}</strong></p><p>Verified deliveries stay protected. This only changes the local simulation.</p>`, 'expire-confirm', 'Advance clock')
      break
    }
  }
}
function stopReplay() {
  window.clearInterval(replayTimer)
  ui.playing = false
}
function finishReplay() {
  stopReplay()
  ui.s = replay()
  ui.selected = 2
  render()
}
function play() {
  stopReplay()
  ui.playing = true
  let count = 0
  const step = () => {
    ui.s = replay(++count)
    ui.selected = evidence.transactions[count - 1]?.milestoneId ?? 1
    if (count === stepCount) stopReplay()
    render()
    if (!ui.playing) notify('Replay complete · 6,600 XLM released · 900 XLM refunded')
  }
  step()
  replayTimer = window.setInterval(step, 1250)
}
function switchMode(mode: 'sandbox' | 'testnet') {
  if (mode === ui.s.mode) return
  stopReplay()
  live?.abort()
  if (ui.check === 'checking') ui.check = 'idle'
  ui.s = mode === 'sandbox' ? simulation : replay()
  ui.selected = ui.s.milestones.find(m => m.state === 'locked' || m.state === 'disputed' || m.state === 'proven')?.id ?? 2
  render()
  window.scrollTo(0, 0)
}
async function check() {
  if (ui.s.mode !== 'testnet' || ui.check === 'checking') return
  if (!navigator.onLine) {
    ui.check = 'failed'
    $('.banner').outerHTML = banner(ui)
    notify('Offline · The saved Testnet receipt is still available.')
    return
  }
  const controller = live = new AbortController()
  const timeout = window.setTimeout(() => controller.abort('timeout'), 20000)
  ui.check = 'checking'
  $('.banner').outerHTML = banner(ui)
  try {
    const count = await checkHorizon(controller.signal)
    if (controller !== live || ui.s.mode !== 'testnet') return
    ui.check = 'confirmed'
    notify(count + ' transactions, commitments and claims verified.')
  } catch {
    if (controller !== live || ui.s.mode !== 'testnet') return
    ui.check = 'failed'
  } finally {
    window.clearTimeout(timeout)
    if (controller === live && ui.s.mode === 'testnet') $('.banner').outerHTML = banner(ui)
  }
}
function download() {
  const blob = new Blob([JSON.stringify(audit(ui.s), null, 2) + '\n'], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'orbitescrow-' + ui.s.mode + '-receipt.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 5000)
  notify(ui.s.mode === 'sandbox' ? 'Sandbox receipt exported' : 'Testnet replay receipt exported')
}

document.addEventListener('click', async event => {
  const target = event.target as Element
  if (target === dialog) {
    const bounds = dialog.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close()
    return
  }
  const button = target.closest<HTMLButtonElement>('button')
  if (!button || button.disabled) return
  const { action, select, copy: copied } = button.dataset
  if (copied) {
    try {
      await navigator.clipboard.writeText(copied)
      const original = button.innerHTML
      button.innerHTML = icon('check', 15)
      setTimeout(() => button.innerHTML = original, 1300)
      notify('Copied to clipboard')
    } catch {
      if (dialog.open) dialog.close()
      const proof = $<HTMLDialogElement>('#proof-dialog')
      if (proof.open) proof.close()
      showDialog('Copy manually', `<code tabindex="0">${copied}</code>`)
    }
    return
  }
  if (select) {
    if (ui.playing) {
      stopReplay()
      ui.s = replay()
    }
    ui.selected = Number(select)
    render()
    focusDetail()
    return
  }
  if (!action) return
  if (action !== 'check') toast.classList.remove('visible')
  switch (action) {
    case 'console': case 'activity':
      if (ui.screen !== action) { ui.screen = action; render() }
      window.scrollTo(0, 0)
      break
    case 'guide': case 'agents': case 'hash': case 'reset': case 'expire': info(action); break
    case 'close': dialog.close(); break
    case 'sandbox': case 'testnet': switchMode(action); break
    case 'reset-confirm':
      dialog.close()
      ui.s = simulation = await sandbox()
      ui.selected = 2
      render()
      notify('Sandbox restored')
      break
    case 'expire-confirm': dialog.close(); await act({ kind: 'advance', role: 'clock' }); break
    case 'browse': $<HTMLInputElement>('#file').click(); break
    case 'sample': fillText(sampleFor(ui.selected)); break
    case 'clear': fillText(''); $('#artifact').focus(); break
    case 'prove':
      if (bytes && ui.delivery.kind === 'match') await act({ kind: 'prove', role: 'worker', bytes })
      break
    case 'release': await act({ kind: 'release', role: 'employer' }); break
    case 'dispute': await act({ kind: 'dispute', role: 'employer' }); break
    case 'award': case 'return': await act({ kind: action, role: 'arbiter' }); break
    case 'refund': await act({ kind: 'refund', role: 'clock' }); break
    case 'export': download(); break
    case 'check': await check(); break
    case 'play': play(); break
    case 'skip': finishReplay(); break
  }
})
root.addEventListener('input', e => {
  const el = e.target as HTMLTextAreaElement
  if (el.id === 'artifact') void inspect(el.value)
})
root.addEventListener('change', e => {
  const input = e.target as HTMLInputElement
  if (input.id === 'file' && input.files?.[0]) void inspect(input.files[0])
})
root.addEventListener('paste', e => {
  if ((e.target as Element).id !== 'artifact') return
  const file = e.clipboardData?.files[0]
  if (file) { e.preventDefault(); void inspect(file) }
})
for (const type of ['dragover', 'drop'] as const) {
  window.addEventListener(type, event => {
    if (!event.dataTransfer?.types.includes('Files')) return
    event.preventDefault()
    const drop = (event.target as Element).closest('#drop')
    if (!drop) return
    if (type === 'dragover') drop.classList.add('drag')
    else {
      drop.classList.remove('drag')
      const file = event.dataTransfer.files[0]
      if (file) void inspect(file)
    }
  })
}
root.addEventListener('dragleave', e => {
  const drop = (e.target as Element).closest('#drop')
  if (drop && !drop.contains(e.relatedTarget as Node | null)) drop.classList.remove('drag')
})
mountDesk(root, mode => {
  stopReplay()
  generation++
  live?.abort()
  live = undefined
  if (ui.check==='checking') ui.check='idle'
  if (dialog.open) dialog.close()
  if (!mode) return
  ui.screen='console'
  if (ui.s.mode!==mode) switchMode(mode)
  else render()
})
