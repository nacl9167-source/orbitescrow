import { withChrome } from '../../tests/browser-kit.mjs'
import { readFileSync, mkdirSync,writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { installStage } from './stage.mjs'
import { seconds,fps,srt,cues,chapters } from './timeline.mjs'
import { mux } from './webm.mjs'
import { soundtrack } from './sound.mjs'
import assert from 'node:assert/strict'

const folder=resolve('work/M2/film-hd')
const target=resolve('release')
const file=name=>resolve(folder,name)
const out=name=>resolve(target,'ORBITESCROW_'+name)
mkdirSync(target,{recursive:true})
const capture=JSON.parse(readFileSync(file('capture.json')))
assert.equal(capture.expert.length,2)
const transcript=readFileSync(file('verify.txt'),'utf8')
const raw=packets=>packets.map(p=>({...p,data:Buffer.from(p.data,'base64')}))
const preview=process.argv.includes('--preview')
await withChrome(async(browser,origin)=>{
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(origin+'#replay')
  await page.locator('.oe-hero').waitFor()
  await page.exposeFunction('readFrame',name=>{
    if(name==='web.png')return readFileSync('artifacts/browser-paid.png').toString('base64')
    if(name==='phone.png')return readFileSync('artifacts/browser-refunded.png').toString('base64')
    assert(/^(screen-\d+|orbit|expert-22[56])\.png$/.test(name))
    return readFileSync(file(name)).toString('base64')
  })
  await page.evaluate(installStage,{capture,cues,chapters,seconds,fps,transcript})
  const picture=async(t,name,cover=false,scale=.5)=>{
    const png=await page.evaluate(args=>window.snapshot(...args),[t,cover,scale])
    writeFileSync(name,Buffer.from(png,'base64'))
  }
  await picture(3,preview?file('cover.png'):out('Cover.png'),true,1)
  if(preview){
    for(const t of [2,8,16,24,31,38,45,49,54,59,63,69,72,75,80,84,96,102])
      await picture(t,file('preview-'+t+'.png'))
    console.log('Prepared movie contact frames')
  }else{
    const audio=await page.evaluate(soundtrack,{seconds,actions:capture.actions})
    assert.equal(audio.packets.length,seconds*50)
    console.log('Opus packets',audio.packets.length,'peak',audio.peak.toFixed(3),'RMS',audio.rms.toFixed(3))
    const video=[]
    await page.evaluate(()=>window.initializeMovie())
    for(let from=0;from<seconds*fps;from+=fps*3) {
      const batch=await page.evaluate(([i,j])=>window.chunk(i,j),[from,Math.min(from+fps*3,seconds*fps)])
      video.push(...raw(batch))
      console.log('Encoded',Math.min(from/fps+3,seconds),'/',seconds,'s',video.length,'frames ready')
    }
    assert.deepEqual(errors,[])
    const movie=mux(video,raw(audio.packets),audio.head?Buffer.from(audio.head,'base64'):null,seconds,fps)
    writeFileSync(out('Demo.webm'),movie)
    writeFileSync(out('Demo.srt'),srt)
    console.log('Wrote',movie.length,'bytes',video.length,'video frames',cues.length,'subtitles')
  }
  assert.deepEqual(errors,[])
  await page.close()
})
