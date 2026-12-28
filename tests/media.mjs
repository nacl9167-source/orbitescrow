import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'node:http'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { withChrome } from './browser-kit.mjs'
import { seconds,fps,srt,cues } from '../scripts/film/timeline.mjs'
const local=resolve('work/M2/media-check')
mkdirSync(local,{recursive:true})
const file=s=>resolve(local,s)
const asset=name=>resolve('release/ORBITESCROW_'+name)
const stream=readFileSync(asset('Demo.webm'))
assert(stream.includes(Buffer.from('V_VP9')) && stream.includes(Buffer.from('A_OPUS')))
const cover=readFileSync(asset('Cover.png'))
assert.deepEqual([cover.readUInt32BE(16),cover.readUInt32BE(20)],[1920,1080])
assert.equal(readFileSync(asset('Demo.srt'),'utf8').replaceAll('\r',''),srt)
let prev=0
for (const [start,end,text] of cues) {
  assert(start>=prev && end>start && end<=seconds && text.length/(end-start)<23)
  assert(Number.isInteger(start*fps)&&Number.isInteger(end*fps))
  prev=end
}
// Same-origin loopback avoids Canvas SecurityError when inspecting decoded pixels.
const preview=createServer((req,res)=>{
  if(req.url==='/') {
    res.writeHead(200,{'Content-Type':'text/html'})
    return res.end('<!doctype html><html lang="en"><meta charset="UTF-8"><link rel="icon" href="data:,"><body style="margin:0;background:#070b12"><video muted playsinline preload="auto" src="/demo.webm"></video></body></html>')
  }
  if(req.url!=='/demo.webm'){res.writeHead(404);return res.end()}
  const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
  const start=Number(range?.[1]||0),end=Number(range?.[2]||stream.length-1)
  res.writeHead(range?206:200,{'Content-Type':'video/webm','Accept-Ranges':'bytes','Content-Length':end-start+1,
    ...(range?{'Content-Range':'bytes '+start+'-'+end+'/'+stream.length}:{})})
  res.end(stream.subarray(start,end+1))
})
preview.listen(0,'127.0.0.1')
await once(preview,'listening')
preview.unref()
await withChrome(async browser=>{
  const page=await browser.newPage({viewport:{width:1920,height:1080}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))})
  await page.exposeFunction('frameSheet',(index,png)=>{
    writeFileSync(file('sheet-'+Number(index)+'.png'),Buffer.from(png,'base64'))
  })
  await page.goto('http://127.0.0.1:'+preview.address().port+'/')
  await page.waitForFunction(()=>document.querySelector('video').readyState>=2||document.querySelector('video').error)
  const info=await page.evaluate(()=>{
    const v=document.querySelector('video')
    return {width:v.videoWidth,height:v.videoHeight,duration:v.duration,error:v.error?.message??null}
  })
  console.log('WebM',JSON.stringify(info))
  assert.equal(info.error,null)
  assert.equal(info.width,1920);assert.equal(info.height,1080);assert(Math.abs(info.duration-seconds)<.04)
  const result=await page.evaluate(async({seconds,fast})=>{
    const v=document.querySelector('video')
    const canvases=[0,1,2,3].map(()=>{
      const c=document.createElement('canvas')
      c.width=1440;c.height=1080
      return c.getContext('2d')
    })
    const smaller=document.createElement('canvas')
    smaller.width=120;smaller.height=68
    const probe=smaller.getContext('2d',{willReadFrequently:true})
    let frames=0,samples=0,black=0,gap=0,last=0
    let tracking=true
    function callback(now,meta){
      if(!tracking)return
      const t=meta.mediaTime
      gap=Math.max(gap,t-last);last=t
      frames++
      if(t>=samples*2.2+.74 && samples<48){
        const c=canvases[Math.floor(samples/12)]
        const x=(samples%3)*480,y=(Math.floor(samples/3)%4)*270
        c.imageSmoothingQuality='high'
        c.drawImage(v,0,0,1920,1080,x,y,480,270)
        samples++
      }
      if(frames%4===0){
        probe.drawImage(v,0,0,120,68)
        const data=probe.getImageData(0,0,120,68).data
        let high=0
        for(let i=0;i<data.length;i+=4)high=Math.max(high,data[i+1])
        if(high<25&&t>.2&&t<seconds-.5)black++
      }
      v.requestVideoFrameCallback(callback)
    }
    v.requestVideoFrameCallback(callback)
    const end=new Promise((ok,fail)=>{
      v.onended=ok
      v.onerror=()=>fail(Error(v.error.message))
      setTimeout(()=>fail(Error('Playback timeout at '+v.currentTime)),(seconds+30)*1000)
    })
    if(fast)v.playbackRate=3
    await v.play();await end
    tracking=false
    const playback=v.getVideoPlaybackQuality()
    for(const [i,c] of canvases.entries())await window.frameSheet(i,c.canvas.toDataURL('image/png').split(',')[1])
    const seeks=[]
    for(const pos of [1.5,16,32,46,52,62,70,76,80,84,96,102]){
      const ready=new Promise(ok=>v.onseeked=ok)
      v.currentTime=pos;await ready
      seeks.push(v.currentTime)
    }
    return {frames,clockGap:gap,total:playback.totalVideoFrames,dropped:playback.droppedVideoFrames,
      decodedVideo:v.webkitVideoDecodedByteCount,decodedAudio:v.webkitAudioDecodedByteCount,black,samples,seeks:seeks.length}
  },{seconds,fast:process.argv.includes('--fast')})
  console.log('Playback',JSON.stringify(result))
  assert(result.decodedAudio>100000 && result.decodedVideo>1000000)
  assert(result.total>=seconds*fps-2)
  assert.equal(result.black,0)
  if(!process.argv.includes('--fast'))assert(result.clockGap<.34 && result.dropped<result.total*.01, 'Too many skipped frames in real-time playback')
  assert.equal(result.samples,48)
  assert.equal(result.seeks,12)
  assert.deepEqual(errors,[])
  writeFileSync(file('results.json'),JSON.stringify({...info,...result,subtitleCues:cues.length,errors},null,2)+'\n')
  await page.close()
})
preview.close()
