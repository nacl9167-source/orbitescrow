import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { withChrome } from './browser-kit.mjs'
import proof from '../docs/TESTNET_PROOF.json' with {type:'json'}
import control from '../docs/CLASSIC_TESTNET_PROOF.json' with {type:'json'}

const url=pathToFileURL(resolve(process.argv[2]??'ORBITESCROW.html')).href
// Test the real playback intervals. No injected clock, signing or manual advances.
await withChrome(async browser=>{
  await Promise.all([[1440,900],[390,844]].map(async ([width,height])=>{
    const context=await browser.newContext({offline:true,viewport:{width,height},hasTouch:width===390,isMobile:width===390})
    const page=await context.newPage()
    const errors=[],remote=[]
    page.on('pageerror',err=>errors.push(err.message))
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
    page.on('request',r=>{if(r.url().startsWith('http'))remote.push(r.url())})
    await page.goto(url+'#replay')
    await page.locator('[data-do="guide"]').click()
    for(const [i,indices] of [[6,7],[8,9],[10,11],[19,22,23,24]].entries()){
      await page.locator('.oe-guide-inner .oe-eyebrow').filter({hasText:'STEP '+(i+1)+' OF 4'}).waitFor({timeout:12500})
      const actual=await page.locator('.oe-guide-inner a[href*="/tx/"]').evaluateAll(a=>a.map(e=>e.href))
      assert.deepEqual(actual,indices.map(n=>proof.transactions[n].expertUrl))
      assert.equal(await page.locator('.oe-steps .oe-now').getAttribute('data-stage'),String(i))
      assert.equal(await page.locator('[data-do=pause]').textContent(),i===3?'Replay':'Pause')
    }
    await page.keyboard.press('Escape')
    await page.locator('a[href="#classic"]').click()
    assert.deepEqual(await page.locator('.oe-classic a').evaluateAll(a=>a.map(e=>e.href)),control.transactions.map(t=>t.expertUrl))
    await page.locator('[data-action="play"]:visible').first().click()
    for(const [i,t] of control.transactions.entries()){
      await page.locator('.oe-classic .current[href="'+t.expertUrl+'"]').waitFor({timeout:3500})
      assert.equal(await page.locator('.oe-classic .past').count(),i)
    }
    assert.deepEqual(errors,[])
    assert.deepEqual(remote,[])
    console.log('PASS',width+'x'+height,'4 automatic stages, 10 ordered links, 7 sequential Classic highlights, no network or errors')
    await context.close()
  }))
})
