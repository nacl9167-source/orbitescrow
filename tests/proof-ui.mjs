import { withChrome } from './browser-kit.mjs'
import assert from 'node:assert/strict'
import { readFile,mkdir,writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import proof from '../docs/TESTNET_PROOF.json' with {type:'json'}

const name=process.argv[2]??'acceptance'
assert(/^[a-z0-9_+-]+$/i.test(name))
const dest=resolve('work/M2',name)
await mkdir(dest,{recursive:true})
const report={results:[],widths:[]}
const sizes=[[1440,900],[390,844]]
const offline=process.argv.includes('--offline')
const appFile=pathToFileURL(resolve(process.env.ORBIT_PORTABLE_PATH??'ORBITESCROW.html')).href
async function layout(page,tag){
  const measure=await page.evaluate(()=>{
    const nodes=['html','body','#app','header','.oe-bar','.oe-page-top','.oe-main','.panel','.oe-columns','.oe-score','.oe-hero',
      '.oe-map','.oe-map-foot','.oe-award','.oe-pair','.oe-filters','.oe-tx','.oe-switch button','button:not([data-bit])','.oe-cta',
      '.oe-code','.oe-guide-row','.oe-route-card','.oe-dialog','.oe-dialog-body','.oe-steps','.oe-addresses','.oe-warning','.oe-classic']
    const issues=[...document.querySelectorAll(nodes.join(','))].filter(e=>e.clientWidth>0 && e.scrollWidth>e.clientWidth+2)
      .map(e=>[e.className||e.tagName,e.scrollWidth-e.clientWidth])
    const v=document.body.innerText
    return {issues,width:document.documentElement.scrollWidth,client:innerWidth,internal:/\b(M2|REV|V2)\b/i.test(v)}
  })
  assert.equal(measure.width,measure.client,tag+' document overflow')
  assert.deepEqual(measure.issues,[],tag+' element overflow '+JSON.stringify(measure.issues.slice(0,4)))
  assert.equal(measure.internal,false,tag+' internal label')
}
async function run(browser,origin,width,height,portable) {
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:2,locale:'en-US',timezoneId:'UTC',
    isMobile:width<560,hasTouch:width<560,acceptDownloads:true,serviceWorkers:'block',reducedMotion:'reduce'})
  const page=await ctx.newPage()
  const errors=[],calls=[],external=[]
  page.setDefaultTimeout(10000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,150))})
  page.on('request',r=>{
    if(r.url()===proof.rpc+'/' || r.url()===proof.rpc)calls.push(r.postDataJSON().method)
    else if(/^https:/.test(r.url()))external.push(r.url().split('?')[0])
  })
  await ctx.addInitScript(()=>{
    // Capture copy requests without overwriting the user's Windows clipboard.
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{window.copied=s}},configurable:true})
  })
  const entry=portable?appFile:origin
  const press=async sel=>{const button=page.locator(sel).first(); if(width<560)await button.tap();else await button.click()}
  const click=a=>press('[data-do="'+a+'"]:visible')
  const expectText=async(sel,match)=>assert.match(await page.locator(sel).first().innerText(),match)
  const save=async key=>{
    await layout(page,key)
    if(!portable)await page.screenshot({path:resolve(dest,width+'-'+key+'.png'),animations:'disabled'})
  }
  const download=async()=>{
    const [obj]=await Promise.all([page.waitForEvent('download'),click('export')])
    const raw=await readFile(await obj.path(),'utf8')
    assert(!/\bS[A-Z2-7]{55}\b|privateKey|secretSeed/.test(raw))
    return JSON.parse(raw)
  }
  const format=portable?'file':'web'
  try{
    if(offline)await ctx.setOffline(true)
    await page.goto(entry)
    await page.locator(offline?'#app[data-connection="saved"]':'#app[data-connection="verified"]').waitFor({timeout:60000})
    await page.mouse.move(1,1)
    if(!offline) {
      await expectText('.oe-status',/Ledger/)
      for(const method of ['getNetwork','getHealth','getLatestLedger','getLedgerEntries','simulateTransaction'])assert(calls.includes(method),method)
      if(!calls.includes('getEvents'))assert(await page.locator('.oe-hybrid').count())
    }
    assert.equal(await page.locator('.oe-map button').count(),240)
    assert.equal(await page.locator('.oe-map .miss').count(),14)
    await expectText('.oe-award',/Paid to Nova/)
    await expectText('.oe-bit-info',/Q073/)
    for(const sel of ['.oe-status','[data-do=guide]','[data-do=demo]','[data-select-run="0"]','[data-select-run="1"]']) {
      const box=await page.locator(sel).boundingBox()
      assert(box && box.y>=0 && box.y+box.height<height && box.x>=0 && box.x+box.width<=width,sel+' above fold')
    }
    await save('home')
    await press('[data-select-run="1"]')
    assert.equal(await page.locator('.oe-map .miss').count(),15)
    await expectText('.oe-award',/Refunded to Atlas/)
    assert.equal(await page.locator('.oe-buttons a').getAttribute('href'),proof.transactions.find(r=>r.id===proof.orders[1].id && r.action==='reveal_and_settle').expertUrl)
    await page.mouse.move(1,1)
    await save('refund')
    await press('[data-bit="72"]')
    await expectText('.oe-bit-info',/Predicted 0/)
    await page.locator('[data-bit="72"]').focus()
    await page.keyboard.press('ArrowRight')
    await expectText('.oe-bit-info',/Q074/)
    await click('details')
    await expectText('#proof-dialog',/CAP-84/)
    await layout(page,'details')
    await click('close')
    await click('difference')
    await expectText('.oe-selected',/Q073/)
    await click('close')
    await click('tamper')
    await expectText('.oe-safety',/matches/)
    await click('flip')
    await expectText('.oe-safety',/BadCommitment #2/)
    await save('mismatch')
    await click('flip')
    await expectText('.oe-safety',/matches/)
    await click('close')
    await click('guide')
    await click('pause')
    for(let step=0;step<4;step++){
      if(step>0)await click('next')
      await expectText('.oe-guide-inner',new RegExp('STEP '+(step+1)+' OF 4'))
      await page.mouse.move(1,1)
      await save('guide-'+(step+1))
    }
    await click('trail')
    await page.locator('.oe-filters').waitFor()
    assert.deepEqual(await page.locator('.oe-tx a').evaluateAll(a=>a.map(x=>x.href)),proof.transactions.map(t=>t.expertUrl))
    await press('[data-filter="'+proof.orders[0].id+'"]')
    assert.equal(await page.locator('.oe-tx').count(),3)
    await save('trail')
    await press('.oe-addresses .copy')
    assert.equal(await page.evaluate(()=>window.copied),proof.contractId)
    assert.deepEqual(await download(),proof)
    await press('a[href="#console"]')
    await page.locator('.oe-switch').waitFor()
    await click('demo')
    await expectText('#proof-dialog',/Testnet Demo Keypair/i)
    await layout(page,'live order')
    await click('close')
    await press('[data-exit="4"]')
    await expectText('#proof-dialog',/Default to worker/)
    await click('close')
    await click('architecture')
    await expectText('#proof-dialog',/PROTOCOL 30/)
    await click('close')
    const before=calls.length
    await press('a[href="#lab"]')
    await page.locator('[data-param=epoch]').first().waitFor()
    await press('[data-param=epoch][data-value="5"]')
    await expectText('.oe-safety',/Refund Atlas/)
    await press('[data-param=threshold][data-value="225"]')
    await expectText('.oe-safety',/Pay Nova/)
    await click('alter')
    await expectText('.oe-safety',/BadCommitment/)
    const local=await download()
    assert.equal(local.decision,'BadCommitment')
    assert.equal(local.submittedFromBrowser,false)
    await layout(page,'lab')
    await press('a[href="#replay"]')
    await page.locator('#app[data-connection=offline] .oe-score').waitFor()
    assert.equal(await page.locator('[data-do=demo]').count(),0)
    await click('guide')
    await click('close')
    await press('a[href="#classic"]')
    await page.locator('.oe-classic').waitFor()
    assert.deepEqual(await page.locator('.oe-classic a').evaluateAll(a=>a.map(x=>x.href)),(JSON.parse(await readFile('docs/CLASSIC_TESTNET_PROOF.json'))).transactions.map(t=>t.expertUrl))
    await press('[data-action=play]')
    await page.locator('.oe-classic a.current').waitFor()
    await press('[data-action=skip]')
    await layout(page,'classic')
    assert.equal(calls.length,before,'Offline activities should issue no RPC requests')
    assert.deepEqual(external,[])
    assert(!calls.some(m=>!['getNetwork','getHealth','getLatestLedger','getLedgerEntries','getEvents','simulateTransaction'].includes(m)))
    assert.deepEqual(errors,[])
    const result={format,width,height,scale:2,errors,overflow:0,rpcReads:calls.length,offlineActivityReads:calls.length-before,passed:true}
    report.results.push(result)
    console.log('PASS',JSON.stringify(result))
  }catch(e){
    console.log('Failed',format,width,JSON.stringify(errors).slice(0,480),calls.length)
    await page.screenshot({path:resolve(dest,width+'-error.png')})
    throw e
  }finally{await ctx.close()}
}

await withChrome(async(browser,origin)=>{
  report.chrome=browser.version()
  for(const portable of (offline?[true]:[false,true]))for(const [w,h] of sizes)await run(browser,origin,w,h,portable)
  const context=await browser.newContext({viewport:{width:320,height:844}})
  const page=await context.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(appFile+'#replay')
  await page.locator('.oe-score').waitFor()
  for(const width of [320,350,360,375,390,414,430,500,560,561,600,640,710,768,790,791,820,900,1000,1001,1010,1011,1024,1100,1160,1161,1180,1181,1280,1366,1440,1920]){
    await page.setViewportSize({width,height:844})
    await layout(page,'replay '+width)
    await page.locator('[data-do=guide]').click()
    await layout(page,'walkthrough '+width)
    await page.locator('[data-do=close]').click()
    await page.locator('a[href="#lab"]').click()
    await page.locator('.oe-lab').waitFor()
    await layout(page,'lab '+width)
    await page.locator('a[href="#replay"]').click()
    await page.locator('.oe-score').waitFor()
    report.widths.push(width)
  }
  assert.deepEqual(errors,[])
  await context.close()
  console.log('PASS',report.widths.length,'widths × 3 offline views')
  await writeFile(resolve(dest,'report.json'),JSON.stringify(report,null,2)+'\n')
})
