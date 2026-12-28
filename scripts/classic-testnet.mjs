import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { network, ledgerTime, fund, account, submit, records } from './horizon.mjs'
import { balanceIds, NETWORK, budget, funding, plan, settlement, receipt } from './protocol.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const args = new Set(process.argv.slice(2))
if ((args.has('--native') && args.has('--sdk')) || [...args].some(flag => !['--native', '--sdk'].includes(flag))) {
  console.error('Usage: node scripts/classic-testnet.mjs [--native|--sdk]')
  process.exitCode = 1
} else {
  main().catch(e => {
    console.error('Testnet stopped:', e.code === 'ERR_MODULE_NOT_FOUND' ?
      'Install scripts/stellar dependencies or explicitly select --native.' : e.message); process.exitCode = 1
  })
}

async function main() {
  let driver
  if (args.has('--native')) driver = await import('./native-xdr.mjs')
  else {
    try { driver = await import('./stellar/sdk.mjs') }
    catch (error) {
      if (args.has('--sdk') || error.code !== 'ERR_MODULE_NOT_FOUND' || !error.message.includes('@stellar/stellar-sdk')) throw error
      console.log('Official SDK unavailable. Using the built-in Node Testnet XDR driver.')
      driver = await import('./native-xdr.mjs')
    }
  }
  const identity = await network()
  console.log('Stellar Testnet verified, ledger', identity.history_latest_ledger, 'via', driver.driverName)
  const keys = { employer: driver.fresh(), worker: driver.fresh(), escrow: driver.fresh() }
  const accounts = Object.fromEntries(Object.entries(keys).map(([k, v]) => [k, v.publicKey]))
  const run = resolve(root, 'work/testnet', accounts.employer)
  await mkdir(run, { recursive: true })
  const proof = {
    schema: 'orbitescrow.testnet.v1', network: 'Stellar Testnet', networkPassphrase: NETWORK,
    protocol: 'Stellar Classic', driver: driver.driverName, contractId: null,
    accounts, budgetXlm: budget, openingXlm: funding, transactions: [], milestones: [],
  }
  console.log('Public evidence directory:', run)
  async function save(name, value) {
    const file = resolve(run, name)
    await writeFile(file + '.tmp', JSON.stringify(value, null, 2) + '\n')
    await rename(file + '.tmp', file)
  }
  async function add(tx, kind, id) {
    const row = receipt(tx, kind, id)
    proof.transactions.push(row)
    await save('progress.json', proof)
    console.log('Confirmed', kind, id ?? '', row.hash, 'ledger', row.ledger)
    return row
  }
  async function send(role, ops, kind, id) {
    const sender = await account(accounts[role])
    const now = await ledgerTime()
    if (sender.account_id !== accounts[role]) throw new Error('Unexpected sender')
    const signed = driver.sign(keys[role], sender.sequence, ops, 'ORBIT ' + kind + (id ? ' M' + id : ''), now + 180)
    return add(await submit(signed), kind, id)
  }
  await add(await fund(accounts.employer), 'friendbot')
  await send('employer', plan(accounts, 1).open, 'open')
  const { items, lock } = plan(accounts, await ledgerTime())
  const locked = await send('escrow', lock, 'lock')
  const [ops, effects] = await Promise.all([records(locked.hash, 'operations'), records(locked.hash, 'effects')])
  const ids = balanceIds(items, ops, effects)
  for (const [index, item] of items.entries()) {
    proof.milestones.push({ ...item, balanceId: ids[index], state: 'locked' })
  }
  await save('progress.json', proof)
  for (const item of proof.milestones) {
    const refund = item.id === items.length
    if (refund) {
      console.log('Waiting for refund eligibility at', new Date(item.deadline * 1000).toISOString())
      const deadline = Date.now() + 210000
      while ((await ledgerTime()) < item.deadline) {
        if (Date.now() > deadline) throw new Error('Ledger clock did not reach refund eligibility')
        await wait(5100)
      }
    }
    const row = await send(refund ? 'employer' : 'worker', settlement(item, item.balanceId, refund),
      refund ? 'refund' : 'release', item.id)
    item.state = refund ? 'refunded' : 'released'
    item.txHash = row.hash
    await save('progress.json', proof)
  }
  proof.completedAt = proof.transactions.at(-1).at
  await save('receipt.json', proof)
  const { verify } = await import('./verify-classic.mjs')
  const archive = await verify(proof)
  await save('operations.json', archive)
  console.log('Verified receipt:', resolve(run, 'receipt.json'))
}
