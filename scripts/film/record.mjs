// Direct Chrome screencast. Playback timings refer to the editorial clock.
// Capture only read-only UI interactions and the two public Testnet pages.
import { withChrome } from '../../tests/browser-kit.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { performance } from 'node:perf_hooks'
import assert from 'node:assert/strict'
import proof from '../../docs/TESTNET_PROOF.json' with {type:'json'}

const path=resolve('work/M2/film-hd')
mkdirSync(path,{recursive:true})
const file=name=>resolve(path,name)
const manifest={frames:[],actions:[],chrome:'',ledger:'',expert:[],createdAt:new Date().toISOString()}
const save=()=>writeFileSync(file('capture.json'),JSON.stringify(manifest,null,2))
const cmd=promisify(execFile)
async function verifier(){
  const {stdout}=await cmd(process.execPath,['scripts/verify-proof.mjs','--live'],{windowsHide:true})
  assert.match(stdout,/PASS  25\/25/)
  assert.match(stdout,/PASS  19\/19/)
  writeFileSync(file('verify.txt'),stdout.trim()+'\n')
  console.log('Recorded verified CLI transcript')
}
await withChrome(async(browser,origin)=>{
  manifest.chrome=browser.version()
  const ctx=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2,locale:'en-US',timezoneId:'UTC',serviceWorkers:'block'})
  await ctx.route('**/*',r=>{
    const req=r.request(),url=new URL(req.url()),p=url.pathname
    if(url.origin===origin || ['blob:','data:'].includes(url.protocol))return r.continue()
    if(url.origin===proof.rpc && req.method()==='POST' && ['getNetwork','getHealth','getLatestLedger','getLedgerEntries','getEvents','simulateTransaction'].includes(req.postDataJSON()?.method))return r.continue()
    if(url.protocol==='https:' && req.method()==='GET' && ['stellar.expert','api.stellar.expert'].includes(url.hostname)
       && (p.startsWith('/explorer/testnet/') || p.startsWith('/api/explorer/testnet/') ||
         (/\.(js|css|woff2?|ttf|webp|svg|ico|png|json)$/.test(p) && !p.startsWith('/explorer/'))))return r.continue()
    return r.abort()
  })
  const page=await ctx.newPage()
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))})
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(origin)
  await page.locator('#app[data-connection=verified]').waitFor({timeout:60000})
  manifest.ledger=await page.locator('.oe-status').innerText()
  const image=await page.locator('#planet').evaluate(c=>c.toDataURL('image/png').split(',')[1])
  writeFileSync(file('orbit.png'),Buffer.from(image,'base64'))
  const cdp=await ctx.newCDPSession(page)
  let n=0, start=performance.now()
  const at=()=>7+(performance.now()-start)/1000
  function addFrame(data,t,kind) {
    const bytes=Buffer.from(data,'base64')
    const name='screen-'+String(n++).padStart(4,'0')+'.png'
    const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
    assert(width>=1440 && height>=900)
    writeFileSync(file(name),bytes)
    manifest.frames.push({t,name,kind,width,height})
  }
  cdp.on('Page.screencastFrame',({sessionId,data})=>{
    void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
    // Retain real changes as variable-rate frames. Static intervals hold their last frame.
    addFrame(data,at(),'delta')
  })
  const still=async()=>{
    const data=await page.screenshot({type:'png',scale:'device'})
    assert.equal(data.readUInt32BE(16),2880,'Require 2x source for zoom cuts')
    addFrame(data.toString('base64'),at(),'hold')
  }
  await cdp.send('Page.startScreencast',{format:'png',maxWidth:2880,maxHeight:1800,everyNthFrame:1})
  await still()
  manifest.frames[0].t=7
  manifest.frames.at(-1).t=7
  console.log('Capturing browser at',manifest.frames[0].width,manifest.frames[0].height,manifest.ledger)
  const until=async t=>{const delay=Math.round((t-at())*1000);if(delay>0)await page.waitForTimeout(delay)}
  async function act(t,selector,click=true) {
    await until(t-.65)
    const loc=page.locator(selector).first()
    const box=await loc.boundingBox()
    assert(box,selector)
    const x=box.x+box.width*.68, y=box.y+box.height*.58
    assert(x<1440 && y<900,selector)
    await page.mouse.move(x,y,{steps:12})
    await until(t)
    manifest.actions.push({t:at(),x,y,selector,click})
    if(click)await page.mouse.click(x,y)
    console.log(at().toFixed(2),selector)
    await page.waitForTimeout(245)
    await still()
    save()
  }
  const button=k=>'[data-do="'+k+'"]:visible'
  await act(12.75,button('guide'))
  await act(14.4,button('pause'))
  await act(21.7,button('next'))
  await act(28.9,button('next'))
  await act(35.4,button('next'))
  await act(41.9,button('close'))
  await act(44.0,'[data-select-run="0"]',false)
  await act(46.6,'[data-select-run="1"]')
  await act(49.5,'[data-bit="72"]',false)
  await act(51.75,button('difference'))
  await act(55.65,button('close'))
  await act(56.6,'[data-select-run="0"]')
  await act(57.65,button('tamper'))
  await act(61.2,button('flip'))
  await act(65.8,button('close'))
  await act(66.95,'.oe-bar a[href="#trail"]')
  await act(70.8,'[data-filter="'+proof.orders[0].id+'"]')
  await until(72.5)
  await cdp.send('Page.stopScreencast')
  assert.deepEqual(errors,[])
  assert(manifest.frames.length>20)
  save()
  console.log('Screen changes',manifest.frames.length)
  const transcript=verifier().catch(err=>{console.error(err.message.slice(0,220));return false})
  for(const [i,score] of [[0,226],[1,225]]){
    if(i===1)await page.locator('[data-filter="'+proof.orders[1].id+'"]').click()
    const link=page.locator('.oe-tx a').last()
    const box=await link.boundingBox()
    if(!i)manifest.actions.push({t:72.85,x:box.x+box.width*.53,y:box.y+box.height/2,selector:'Stellar Expert',click:true})
    const [external]=await Promise.all([ctx.waitForEvent('page'),link.click()])
    const row=proof.transactions.find(r=>r.id===proof.orders[i].id&&r.action==='reveal_and_settle')
    assert.equal(external.url(),row.expertUrl)
    await external.waitForLoadState('domcontentloaded')
    await external.waitForFunction(n=>document.body?.innerText.includes('reveal_and_settle')&&document.body.innerText.includes(n+'u32'),score,{timeout:33000})
    const content=await external.locator('body').innerText()
    assert(content.includes(row.hash) && content.includes(String(row.ledger)) && content.includes('Successful'))
    await external.evaluate(()=>document.fonts.ready)
    await external.waitForTimeout(800)
    await external.screenshot({path:file('expert-'+score+'.png')})
    manifest.expert.push({hash:row.hash,score,ledger:row.ledger})
    console.log('Stellar Expert',score,row.hash)
    save()
    await external.close()
  }
  assert(await transcript!==false,'Live verification failed')
  save()
  await ctx.close()
})
