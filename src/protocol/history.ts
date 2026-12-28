import { Api, type Server } from '@stellar/stellar-sdk/rpc'
import { retry } from './rpc.ts'
import { native } from './wire.ts'
import type { ProofRow } from './console.ts'

export const hybridTitle = 'Live Contract + Permanent Signed XDR Archive'
export const canonical = (v: unknown): string => {
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']'
  if (v && typeof v === 'object') return '{' + Object.entries(v).sort(([a],[b])=>a.localeCompare(b))
    .map(([k,x])=>JSON.stringify(k)+':'+canonical(x)).join(',') + '}'
  return JSON.stringify(v)
}

// getHealth advertises the inclusive retention boundary. Some gateways
// also expose oldestLedger on tip, transaction or event responses.
export async function historyWindow(rpc: Server) {
  const [health,tip] = await Promise.all([retry(()=>rpc.getHealth()),retry(()=>rpc.getLatestLedger())])
  let oldest = Math.max(health.oldestLedger, Number((tip as {oldestLedger?:number}).oldestLedger ?? 0))
  const latest = Math.max(health.latestLedger,tip.sequence ?? 0)
  if (!Number.isSafeInteger(oldest) || oldest<1 || !Number.isSafeInteger(latest) || latest<oldest)
    throw Error('Invalid Testnet ledger range')
  const expired = (row: Pick<ProofRow,'ledger'>) => row.ledger < oldest
  async function advance(reported?: number) {
    const next = reported && reported>oldest ? reported : (await retry(()=>rpc.getHealth())).oldestLedger
    if (!Number.isSafeInteger(next) || next<1) throw Error('Invalid RPC history boundary')
    oldest=Math.max(oldest,next)
  }

  async function transaction(row:ProofRow) {
    if (expired(row)) return null
    return retry(async()=>{
      if (expired(row)) return null
      const tx = await rpc.getTransaction(row.hash)
      if (tx.status===Api.GetTransactionStatus.SUCCESS) return tx
      if (tx.status===Api.GetTransactionStatus.NOT_FOUND) {
        await advance(tx.oldestLedger)
        if (expired(row)) return null
      }
      throw Error('RPC '+tx.status+' for retained transaction '+row.hash)
    })
  }

  async function events(rows:ProofRow[],contract:string) {
    const targets=rows.filter(r=>r.id)
    return retry(async()=>{
      const retained=targets.filter(r=>!expired(r))
      if(!retained.length)return 0
      const query={
        startLedger:retained[0]!.ledger,endLedger:retained.at(-1)!.ledger+1,
        filters:[{type:'contract' as const,contractIds:[contract]}],limit:100,
      }
      // The window may have moved while transaction checks were in flight.
      const batch=await rpc.getEvents(query).catch(async err=>{await advance();throw err})
      let matched=0
      for (const row of retained) {
        const live=batch.events.find(e=>e.txHash===row.hash)
        const expected=row.events[0]!
        if (!live) {
          await advance(batch.oldestLedger)
          if(expired(row))continue
        }
        if(!live || live.ledger!==row.ledger || live.contractId?.contractId()!==contract ||
          canonical(live.topic.map(native))!==canonical(expected.topics) ||
          canonical(native(live.value))!==canonical(expected.data))
          throw Error('Event differs from signed archive for '+row.hash)
        matched++
      }
      return matched
    })
  }
  return { latest, get oldest(){return oldest}, expired, transaction, events }
}
