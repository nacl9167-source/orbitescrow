import { describe, it, expect, vi } from 'vitest'
import { xdr } from '@stellar/stellar-sdk/base'
import { readFileSync } from 'node:fs'
import * as rpcTools from '../src/protocol/rpc.ts'
import { refresh } from '../src/protocol/console.ts'
import { historyWindow } from '../src/protocol/history.ts'
import { verification,connectionLabel } from '../src/live-view.ts'
import { comparableMeta, records, verifyLive } from '../scripts/verify-proof.mjs'
import { browserArchive,verifyBrowser } from '../scripts/verify-browser.mjs'
import { native } from '../src/protocol/wire.ts'

const [proof,archive]=records()
const browser=JSON.parse(readFileSync('docs/BROWSER_TESTNET.json','utf8'))
const signed=browserArchive()
const sample=proof.transactions.find(t=>t.action==='reveal_and_settle')
const raw=archive.transactions[sample.hash].resultMetaXdr
function edit(change){
  const meta=xdr.TransactionMeta.fromXDR(raw,'base64')
  change(meta.v4)
  return meta.toXDR('base64')
}

describe('Read-only RPC comparison',()=>{
  it('equates ledger-change enumeration order and node-local execution timing only',()=>{
    const modified=edit(m=>{
      m.operations[0].changes.reverse()
      const timing=m.diagnosticEvents.find(d=>{
        const [key,name]=d.event.body.v0.topics
        return key?.type==='scvSymbol'&&native(key)==='core_metrics'&&
          name?.type==='scvSymbol'&&native(name)==='invoke_time_nsecs'
      })
      expect(timing).toBeTruthy()
      m.diagnosticEvents=m.diagnosticEvents.filter(d=>d!==timing)
    })
    expect(modified).not.toEqual(raw)
    expect(comparableMeta(modified)===comparableMeta(raw)).toEqual(true)
  })
  it('rejects substituted scores, dropped ledger changes, or reordered transfer events',()=>{
    const cases=[
      m=>{m.sorobanMeta.returnValue=xdr.ScVal.scvU32(225)},
      m=>{m.operations[0].changes.pop()},
      m=>{m.operations[0].events.reverse()},
    ]
    for(const change of cases)expect(comparableMeta(edit(change))!==comparableMeta(raw)).toEqual(true)
  })
})

describe('Supplementary Chrome orders',()=>{
  it('verifies both independent Testnet sessions against all ten signed envelopes',()=>{
    expect(verifyBrowser(browser,signed)).toEqual(10)
  })
  it('blocks a forged routing ID, swapped signature source, or incorrect recipient',()=>{
    for(const mutate of [
      b=>{b.results[0].muxedAddress=b.results[1].muxedAddress},
      b=>{b.results[1].transactions[3]=b.results[0].transactions[3]},
      b=>{b.results[0].events.at(-1).topics[2]=b.results[0].state.terms.employer},
    ]){
      const b=structuredClone(browser)
      mutate(b)
      expect(()=>verifyBrowser(b,signed)).toThrow()
    }
    const a=structuredClone(signed)
    const [left,right]=browser.results.map(o=>o.transactions[3].hash)
    a.transactions[left].envelopeXdr=a.transactions[right].envelopeXdr
    expect(()=>verifyBrowser(browser,a)).toThrow()
  })
})

it('keeps contract state live when the public RPC window passes the signed history',async()=>{
  const oldestLedger=proof.transactions.at(-1).ledger+1
  const rpc={
    getHealth:async()=>({oldestLedger,latestLedger:oldestLedger+100}),
    getLatestLedger:async()=>({sequence:oldestLedger+100}),
    getNetwork:async()=>({protocolVersion:30,passphrase:proof.network}),
    getContractWasmByContractId:async()=>readFileSync('artifacts/orbit_escrow_soroban.wasm'),
    getTransaction:vi.fn(), getEvents:vi.fn(),
    getAccount:async()=>new (await import('@stellar/stellar-sdk/base')).Account(proof.accounts.employer,'1'),
    simulateTransaction:async()=>({error:'Error(Contract, #1)'}),
  }
  try{
    const state=vi.spyOn(rpcTools,'orderState').mockImplementation(async (_rpc,c,id)=>{
      expect(c).toBe(proof.contractId)
      return proof.orders.find(o=>o.id===id).state
    })
    vi.spyOn(rpcTools,'checkAsset').mockResolvedValue(undefined)
    vi.spyOn(rpcTools,'view').mockImplementation(async (_rpc,_s,_c,name)=>name==='asset'?proof.nativeSac:'0')
    const lines=[]
    const live=await verifyLive(proof,archive,line=>lines.push(line),rpc)
    const feed=await refresh(proof,rpc)
    const desk={connection:'verified',feed}
    expect(state).toHaveBeenCalledTimes(12)
    expect(live).toMatchObject({transactions:0,archived:25,events:0,total:'0',balance:'0'})
    expect(feed).toMatchObject({archived:true,expired:25,matched:0,locked:'0',balance:'0'})
    expect(connectionLabel(desk)).toBe('Live + XDR')
    for(const output of [lines.join('\n'),verification(desk)]){
      expect(output).toContain('Live Contract + Permanent Signed XDR Archive')
      expect(output).toContain('Run live order')
    }
    expect(rpc.getEvents).not.toHaveBeenCalled()
    expect(rpc.getTransaction).not.toHaveBeenCalled()
    const row=proof.transactions.at(-1)
    const race=await historyWindow({...rpc,getHealth:async()=>({oldestLedger:row.ledger,latestLedger:oldestLedger+100})})
    expect(race.expired(row)).toBe(false)
    rpc.getTransaction.mockResolvedValue({status:'NOT_FOUND',oldestLedger})
    expect(await race.transaction(row)).toBeNull()
    expect(race.expired(row)).toBe(true)
  }finally{vi.restoreAllMocks()}
})
