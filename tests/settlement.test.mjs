import { describe, expect, it } from 'vitest'
import { Address, StrKey, TransactionBuilder, xdr } from '@stellar/stellar-sdk/base'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { answerKey } from '../src/protocol/employer.ts'
import { bitmap, bits, compare, predict } from '../src/protocol/model.ts'
import { records, verifyOffline } from '../scripts/verify-proof.mjs'
import { NETWORK, commitment, digestDataset, hex, route, unhex, native } from '../src/protocol/wire.ts'

const data = JSON.parse(readFileSync('src/protocol/telemetry.json'))
const [proof,archive] = records()
const [first,second] = proof.orders
const answer = answerKey(data.evaluation)
const salt = unhex(first.state.salt,32)
const c = proof.contractId

describe('Independent worker',()=>{
  it('ships labeled training rows and unlabeled inference inputs',()=>{
    expect(data.training).toHaveLength(128)
    expect(data.evaluation).toHaveLength(240)
    expect(data.training.every(x=>x.length===6)).toBe(true)
    expect(data.evaluation.every(x=>x.length===5)).toBe(true)
    expect(digestDataset(data)).toBe(proof.benchmark.dataset)
  })
  it('trains the standalone Agent and gets the exact archived bitmaps',()=>{
    const results=execFileSync(process.execPath,['scripts/worker.mjs'],{encoding:'utf8'}).trim().split(/\r?\n/).map(line=>JSON.parse(line))
    for(const [index,o] of [first,second].entries()){
      expect(results[index]).toEqual({dataset:digestDataset(data),epochs:o.epochs,prediction:o.state.prediction})
      expect(compare(predict(data,o.epochs),answer).correct).toBe(226-index)
    }
    expect(compare(predict(data,6),predict(data,5)).correct).toBe(239)
  })
  it('encodes MSB first and rejects non-binary or truncated inputs',()=>{
    const labels=Array.from({length:240},(_,i)=>Number(i===0||i===239))
    expect(hex(bitmap(labels))).toBe('80'+'00'.repeat(28)+'01')
    expect(bits(bitmap(labels))).toEqual(labels)
    expect(()=>bitmap([0,1])).toThrow()
    expect(()=>bitmap(labels.fill(2))).toThrow()
    expect(()=>bits(new Uint8Array(31))).toThrow()
    expect(()=>predict(data,0)).toThrow()
  })
})

describe('Bell transaction interoperability',()=>{
  it('reproduces the Rust canonical XDR vector',()=>{
    const t={...proof.deploymentAccounts,id:'977540111912244329',amount:'12000000000',dataset:digestDataset(data),
      threshold:226,default_worker:true,submit_by:'1798266000',reveal_by:'1798266300',arbitrate_by:'1798266600'}
    expect(hex(commitment(c,t,answer,new Uint8Array(32)))).toBe('fa64285b927480b5879e990d338fc28277a6a2b8c69cfcc28c8cdb4a239028e5')
  })
  it('binds every term, contract and salt',()=>{
    const t=first.state.terms
    const digest=hex(commitment(c,t,answer,salt))
    expect(digest).toBe(first.state.commitment)
    const changes={id:second.id,amount:'1',threshold:1,dataset:'01'.repeat(32),employer:t.worker,worker:t.employer,
      arbiter:t.worker,default_worker:false,submit_by:'1',reveal_by:'2',arbitrate_by:'3'}
    for(const [name,value] of Object.entries(changes)) expect(hex(commitment(c,{...t,[name]:value},answer,salt))).not.toBe(digest)
    expect(hex(commitment(proof.nativeSac,t,answer,salt))).not.toBe(digest)
    expect(hex(commitment(c,t,answer,salt.slice().fill(0)))).not.toBe(digest)
    expect(()=>commitment(c,t,answer.slice(1),salt)).toThrow()
  })
  it('routes the full unsigned id through a W address without floating-point loss',()=>{
    const id='18446744073709551615'
    const w=route(c,id)
    const payload=StrKey.decodeMuxedContract(w)
    expect(StrKey.encodeContract(payload.slice(0,32))).toBe(c)
    expect(Buffer.from(payload).readBigUInt64BE(32)).toBe(BigInt(id))
    expect(native(new Address(w).toScVal())).toBe(w)
    expect(()=>route(c,'0')).toThrow()
    expect(()=>route(c,'18446744073709551616')).toThrow()
    expect(()=>route(c,'012')).toThrow()
  })
  it('locks two identical 1,200 XLM amounts with different mux IDs before either settlement',()=>{
    const locks=proof.transactions.filter(row=>row.action==='create_escrow').slice(0,2)
    expect(locks[1].events[0].data.locked).toBe('24000000000')
    expect(locks.map(t=>t.events[1].data.to_muxed_id)).toEqual([first.id,second.id])
    expect(first.muxedAddress).not.toBe(second.muxedAddress)
  })
})

describe('Evidence audit',()=>{
  it('checks all raw signed envelopes, state changes, host scores and SAC transfers',()=>{
    expect(verifyOffline(proof,archive)).toEqual({count:25,events:19,paid:'36000000000',refunded:'36000000000'})
  })
  it('rejects a replaced envelope even if the explorer label was kept',()=>{
    const copy=structuredClone(archive)
    const [a,b]=proof.transactions.filter(t=>t.action==='submit_prediction')
    copy.transactions[a.hash].envelopeXdr=copy.transactions[b.hash].envelopeXdr
    expect(()=>verifyOffline(proof,copy)).toThrow()
  })
  it('detects edited outcome, receipt, W route and RPC error',()=>{
    for(const edit of [
      p=>p.orders[1].state.correct++,
      p=>p.transactions.at(-1).events[1].data='0',
      p=>p.orders[0].muxedAddress=p.orders[1].muxedAddress,
      p=>p.simulations[0].error='BadState',
      p=>p.orders[3].state.phase=['Refunded'],
    ]) {
      const copy=structuredClone(proof)
      edit(copy)
      expect(()=>verifyOffline(copy,archive)).toThrow()
    }
  })
  it('stores unsigned simulations, never fake failed transaction hashes',()=>{
    for(const s of archive.simulations) {
      const tx=TransactionBuilder.fromXDR(s.unsignedEnvelope,NETWORK)
      expect(tx.signatures).toHaveLength(0)
      expect(s.hash).toBeUndefined()
      expect(xdr.DiagnosticEvent.fromXDR(s.events.at(-1),'base64').event.body.v0.topics[1].error.contractCode).toBe(s.code)
    }
  })
})
