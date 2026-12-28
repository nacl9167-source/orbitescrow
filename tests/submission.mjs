import assert from 'node:assert/strict'
import { mkdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { withChrome } from './browser-kit.mjs'
import { proofBlocks } from '../scripts/sync-evidence.mjs'
import { records } from '../scripts/verify-proof.mjs'

const path=resolve(process.argv[2]??'release/ORBITESCROW_Submission.html')
const [proof]=records()
const expected=proofBlocks(proof)
const out=resolve('work/M2/kit')
mkdirSync(out,{recursive:true})
await withChrome(async browser=>{
  for(const [width,height] of [[1440,900],[390,844],[320,740]]) {
    const errors=[], requests=[]
    const context=await browser.newContext({viewport:{width,height},offline:true})
    const page=await context.newPage()
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    page.on('request',r=>{if(r.url().startsWith('http'))requests.push(r.url())})
    // Isolate the copy target. Never read or write the OS clipboard during tests.
    await context.addInitScript(()=>{
      Object.defineProperty(navigator,'clipboard',{value:{async writeText(text){
        if(window.blocked)throw new Error('permission denied')
        window.payload=text
      }}})
    })
    await page.goto(pathToFileURL(path).href)
    await page.waitForFunction(()=>document.querySelector('canvas').width===2000)
    assert.equal(await page.locator('[data-id]').count(),9)
    assert.equal(await page.locator('tbody tr').count(),25)
    assert.deepEqual(await page.locator('tbody a').evaluateAll(links=>links.map(l=>[l.textContent,l.href])),
      proof.transactions.map(r=>[r.hash,'https://stellar.expert/explorer/testnet/tx/'+r.hash]))
    for (const link of await page.locator('nav a').evaluateAll(links=>links.map(l=>l.href)))
      assert(existsSync(fileURLToPath(link)),'Local asset missing '+link)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    await page.screenshot({path:resolve(out,width+'.png')})
    for(const button of await page.locator('button[data-id]').all()){
      const id=await button.getAttribute('data-id')
      const intended=id==='proof-data'?expected.sample.join('\n'):await page.locator('#'+id).textContent()
      assert(intended.trim().length>0)
      await button.click()
      assert(await button.evaluate(e=>e.classList.contains('done')))
      assert.equal(await page.evaluate(()=>window.payload),intended)
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
    }
    await page.evaluate(()=>{window.blocked=true})
    await page.locator('button[data-id="proof-data"]').click()
    const selection=await page.locator('dialog[open] textarea').evaluate(e=>e.value.substring(e.selectionStart,e.selectionEnd))
    assert.equal(selection,expected.sample.join('\n'))
    await page.locator('dialog button').click()
    assert.equal(await page.locator('dialog[open]').count(),0)
    assert.deepEqual(errors,[])
    assert.deepEqual(requests,[])
    console.log('PASS',width+'x'+height,'9 copy fields, selection fallback, 25 explorer URLs, 4 local assets, no requests, overflow or errors')
    await context.close()
  }
})
