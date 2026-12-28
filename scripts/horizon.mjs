import { setTimeout as delay } from 'node:timers/promises'
import { HORIZON, FRIEND, HASH, ACCOUNT, requireTestnet } from './protocol.mjs'

// No configurable RPC endpoint, network passphrase or redirect. Only public
// identifiers and signed Testnet transactions cross this module's boundary.
export async function request(path, { method = 'GET', tx, rounds = 4, timeout = 17000, missing = false } = {}) {
  const url = new URL(path, HORIZON)
  if (url.username || url.password || url.hash ||
    (url.origin !== HORIZON && !(url.origin + '/' === FRIEND && url.pathname === '/' &&
      ACCOUNT.test(url.searchParams.get('addr')))) ||
    (method !== 'GET' && !(method === 'POST' && url.href === HORIZON + '/transactions'))) {
    throw new Error('Only Stellar Testnet Horizon and Friendbot are permitted')
  }
  for (let attempt = 1; attempt <= rounds; attempt++) {
    try {
      const res = await fetch(url, {
        method, redirect: 'error', signal: AbortSignal.timeout(timeout),
        headers: { Accept: 'application/json' },
        ...(tx ? { body: new URLSearchParams({ tx }) } : {}),
      })
      if (missing && res.status === 404) return null
      const json = await res.json().catch(() => null)
      if (res.ok && json) return json
      const codes = json?.extras?.result_codes
      const err = new Error(url.hostname + ' HTTP ' + res.status + (codes ? ' ' + JSON.stringify(codes) : ''))
      err.permanent = res.status < 500 && res.status !== 429 && res.status !== 408
      err.status = res.status
      throw err
    } catch (error) {
      if (error.permanent || attempt === rounds) throw error
      console.warn('Retrying ' + url.hostname + ' after ' + error.name + ' (' + attempt + '/' + rounds + ')')
      await delay(1000 * attempt)
    }
  }
}

export async function network() {
  const root = await request('/')
  requireTestnet(root)
  return root
}
export async function ledgerTime() {
  const response = await request('/ledgers?order=desc&limit=1')
  const value = Date.parse(response._embedded.records[0].closed_at) / 1000
  if (!Number.isSafeInteger(value)) throw new Error('Invalid ledger clock')
  return value
}
export async function account(address, missing = false) {
  if (!ACCOUNT.test(address)) throw new Error('Invalid address')
  return request('/accounts/' + address, { missing })
}
export async function confirmed(hash, attempts = 6) {
  if (!HASH.test(hash)) throw new Error('Invalid transaction hash')
  for (let i = 0; i < attempts; i++) {
    const record = await request('/transactions/' + hash, { missing: true })
    if (record) {
      if (!record.successful || record.hash !== hash) throw new Error('Transaction failed: ' + hash)
      return record
    }
    if (i + 1 < attempts) await delay(1900)
  }
  return null
}
export async function fund(address) {
  if (!ACCOUNT.test(address)) throw new Error('Invalid Friendbot destination')
  for (let i = 0; i < 3; i++) {
    try {
      await request(FRIEND + '?addr=' + address, { rounds: 1, timeout: 32000 })
    } catch (error) {
      console.warn('Checking funding directly after Friendbot response: ' + error.message)
    }
    // A timeout may have happened after submission. Never fund twice blindly.
    for (let j = 0; j < 5; j++) {
      if (await account(address, true)) {
        const history = await request('/accounts/' + address + '/transactions?order=asc&limit=1')
        const first = history._embedded.records[0]
        if (first?.successful) return first
      }
      await delay(1400)
    }
  }
  throw new Error('Friendbot did not fund the new Testnet account')
}
export async function submit(signed) {
  for (let i = 0; i < 3; i++) {
    let sendError
    try {
      const reply = await request('/transactions', { method: 'POST', tx: signed.xdr, rounds: 1, timeout: 33000 })
      if (reply.hash !== signed.hash) throw new Error('Unexpected transaction hash')
    } catch (error) {
      sendError = error
    }
    // For an unknown outcome query the original hash. If necessary resubmit
    // the exact same signed envelope with its original sequence and bounds.
    const tx = await confirmed(signed.hash, sendError?.permanent ? 1 : 5)
    if (tx) return tx
    if (sendError?.permanent) throw sendError
    if (i < 2) console.warn('Retrying the unchanged envelope after an inconclusive Horizon response')
  }
  throw new Error('No confirmation for ' + signed.hash)
}
export async function records(hash, kind) {
  if (!HASH.test(hash) || !['operations', 'effects'].includes(kind)) throw new Error('Invalid lookup')
  return (await request('/transactions/' + hash + '/' + kind + '?limit=200&order=asc'))._embedded.records
}
