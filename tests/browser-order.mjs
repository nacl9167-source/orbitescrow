// Explicit, opt-in Testnet submission. The normal UI test suite is read-only.
import { withChrome } from './browser-kit.mjs'
import assert from 'node:assert/strict'
import { mkdir,readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { getSuccess, orderState, server, testnet } from '../src/protocol/rpc.ts'
import { readEvents, route, commitment, hex, unhex } from '../src/protocol/wire.ts'
import proof from '../docs/TESTNET_PROOF.json' with {type:'json'}

const epochs=Number(process.argv[2])
assert([5,6].includes(epochs),'Pass 6 for payment or 5 for refund')
const portable=process.argv.includes('--portable')
const dir=resolve('work/M2/browser-order-'+epochs+(portable?'-file':'-web'))
await mkdir(dir,{recursive:true})
await withChrome(async(browser,origin)=>{
  const context=await browser.newContext({viewport:portable?{width:390,height:844}:{width:1440,height:900},
    isMobile:portable,hasTouch:portable,acceptDownloads:true,timezoneId:'UTC',locale:'en-US'})
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220))})
  await page.goto(portable?pathToFileURL(resolve('ORBITESCROW.html')).href:origin)
  try {
    await page.locator('#app[data-connection=verified]').waitFor({timeout:55000})
    await page.locator('[data-do=demo]').click()
    assert.match(await page.locator('#proof-dialog').innerText(),/Testnet Demo Keypair/i)
    await page.locator('[data-epochs="'+epochs+'"]').click()
    await page.locator('[data-do=save-demo],#proof-dialog h2:text("Testnet run interrupted")').waitFor({timeout:220000})
    await page.screenshot({path:resolve(dir,'result.png')})
    if(!await page.locator('[data-do=save-demo]').count())throw Error((await page.locator('#proof-dialog').innerText()).slice(0,420))
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('[data-do=save-demo]').click()])
    await download.saveAs(resolve(dir,'receipt.json'))
    const raw=await readFile(await download.path(),'utf8')
    assert(!/\bS[A-Z2-7]{55}\b/.test(raw))
    const receipt=JSON.parse(raw)
    assert.equal(receipt.contractId,proof.contractId)
    const o=receipt.state
    const id=o.terms.id
    assert.equal(o.correct,epochs+220)
    assert.equal(o.phase[0],epochs===6?'Paid':'Refunded')
    assert.equal(o.terms.amount,'120000000')
    assert.equal(hex(commitment(receipt.contractId,o.terms,unhex(o.answer,30),unhex(o.salt,32))),o.commitment)
    assert.equal(route(proof.contractId,id),receipt.muxedAddress)
    const rpc=server()
    await testnet(rpc)
    assert.deepEqual(o,await orderState(rpc,proof.contractId,id))
    const events=[]
    for (const row of receipt.transactions.slice(1)) {
      const tx=await getSuccess(rpc,row.hash)
      assert.equal(tx.ledger,row.ledger)
      events.push(...readEvents(tx.resultMetaXdr))
      console.log('PASS',row.label,row.ledger,row.hash)
    }
    assert.deepEqual(receipt.events,events)
    assert.equal(receipt.rejection.error,'BadCommitment #2')
    assert.deepEqual(errors,[])
    console.log('PASS',o.correct,o.phase[0],receipt.muxedAddress,portable?'file':'web')
  } catch(e) {
    console.log('Errors',JSON.stringify(errors.slice(-4)))
    await page.screenshot({path:resolve(dir,'error.png')})
    throw e
  } finally { await context.close() }
})
