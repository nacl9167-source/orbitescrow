// Compositing stage for the real browser screencast. The movie and cover
// use the same procedural orbital artwork as the console.
export async function installStage({capture,cues,chapters,seconds,fps,transcript}) {
  const canvas=document.createElement('canvas')
  const svg=document.querySelector('.brand svg').outerHTML.replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" ')
  document.body.replaceChildren(canvas)
  canvas.width=1920; canvas.height=1080
  const ctx=canvas.getContext('2d',{alpha:false,desynchronized:false})
  function image(src) {
    const img=new Image()
    img.src=src
    return img.decode().then(()=>img)
  }
  const asset=async name=>image('data:image/png;base64,'+await window.readFrame(name))
  const brand=await image('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg))
  const [orbit,paid,refund,explorerA,explorerB]=await Promise.all(
    ['orbit.png','web.png','phone.png','expert-226.png','expert-225.png'].map(asset))
  const C={white:'#f8fafc',cyan:'#53e4fb',muted:'#a5bad0',green:'#58edbe',lilac:'#bbcbff',edge:'#223749',bg:'#070b12'}
  const sans='"Segoe UI Variable Text","Segoe UI",Arial,sans-serif'
  const mono='Consolas,"Cascadia Mono",monospace'
  const clamp=x=>Math.max(0,Math.min(1,x))
  const ease=x=>clamp(x)**2*(3-2*clamp(x))
  const mix=(a,b,t)=>a+(b-a)*t
  const pi=Math.PI
  const rect=(x,y,w,h,r,fill,stroke,lw=1)=>{
    ctx.beginPath();ctx.roundRect(x,y,w,h,r)
    if(fill){ctx.fillStyle=fill;ctx.fill()}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=lw;ctx.stroke()}
  }
  function text(s,x,y,size,color=C.white,weight=500,font=sans,align='left',tracking=0) {
    ctx.font=weight+' '+size+'px '+font
    ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.letterSpacing=tracking+'px'
    ctx.fillStyle=color
    ctx.fillText(s,x,y)
    return ctx.measureText(s).width
  }
  function glow(x,y,r,color,alpha=1) {
    ctx.save()
    ctx.globalAlpha*=alpha
    const g=ctx.createRadialGradient(x,y,0,x,y,r)
    g.addColorStop(0,color);g.addColorStop(1,color+'00')
    ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r)
    ctx.restore()
  }
  function dot(x,y,r,color) {
    ctx.beginPath();ctx.arc(x,y,r,0,2*pi);ctx.fillStyle=color;ctx.fill()
  }
  function logo(x,y,size) {
    ctx.drawImage(brand,x,y-size*1.12,size*1.46,size*1.46)
    const a=x+size*1.76
    const font='Arial,sans-serif'
    const w=text('ORBIT',a,y,size,C.white,800,font,'left',size*.024)
    text('ESCROW',a+w,y,size,C.cyan,800,font,'left',size*.024)
  }
  let seed=144
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const stars=Array.from({length:420},()=>[random()*1920,random()*1080,random()**3*1.2+.24,random()*6])
  function space(t,full=false) {
    ctx.fillStyle=C.bg;ctx.fillRect(0,0,1920,1080)
    glow(1410,472,1030,'#075985',full?.45:.2)
    glow(60,790,740,'#153956',full?.36:.2)
    for(const [x,y,r,a] of stars){
      ctx.globalAlpha=(.34+Math.sin(a+t*.74)*.19)*(full?1:.53)
      dot(x,y,r,'#b2e4ff')
    }
    ctx.globalAlpha=1
  }
  function orbital(t,outro,cover) {
    space(t,true)
    const scale=cover?2.8:2.72+ease(t/9)*.11
    const x=1400+(cover?0:25*Math.cos(t*.33)),y=506+(cover?0:8*Math.sin(t*.4))
    // Native canvas uses a 2.5x raster and an 800 by 360 design grid.
    ctx.save()
    ctx.translate(x,y)
    ctx.scale(scale,scale)
    ctx.drawImage(orbit,-446,-181,800,360)
    for(const [radius,ry,angle,offset,speed] of [[294,67,-.24,1.85,-.18],[342,86,-.24,4.45,.13],[236,102,.34,.67,.19]]) {
      const u=offset+t*speed
      const X=radius*Math.cos(u)*Math.cos(angle)-ry*Math.sin(u)*Math.sin(angle)
      const Y=radius*Math.cos(u)*Math.sin(angle)+ry*Math.sin(u)*Math.cos(angle)
      if(Math.hypot(X,Y)<122&&Math.sin(u)<0)continue
      glow(X,Y,16,'#18eeff',.69);dot(X,Y,2.1,'#e9ffff')
      ctx.lineWidth=.5;ctx.strokeStyle='#a4f6ff';ctx.beginPath();ctx.arc(X,Y,5+Math.sin(t*2+offset)*1.3,0,2*pi);ctx.stroke()
    }
    ctx.restore()
    const fade=ctx.createLinearGradient(0,0,0,1080)
    fade.addColorStop(0,'#070b12');fade.addColorStop(.035,'#070b12')
    fade.addColorStop(.19,'#070b1200');fade.addColorStop(.79,'#070b1200')
    fade.addColorStop(.914,'#070b12');fade.addColorStop(1,'#070b12')
    ctx.fillStyle=fade;ctx.fillRect(0,0,1920,1080)
    const shade=ctx.createLinearGradient(0,0,1130,0)
    shade.addColorStop(0,'#070b12d8');shade.addColorStop(.67,'#070b12b0');shade.addColorStop(1,'#070b1200')
    ctx.fillStyle=shade;ctx.fillRect(0,0,1160,1080)
    const enter=cover?1:ease(t/.66)
    logo(105,135,47)
    text('STELLAR TESTNET    /    SOROBAN 30',1800,126,22,C.cyan,600,mono,'right',1.4)
    ctx.save();ctx.translate(0,28*(1-enter));ctx.globalAlpha=enter
    rect(115,282,58,4,2,C.cyan)
    text('AI EVALUATION ESCROW',195,293,23,C.cyan,700,mono,'left',3.6)
    if(!outro){
      text('One prediction.',108,434,109,C.white,700,sans,'left',-3.4)
      text('Two outcomes.',108,558,109,C.cyan,700,sans,'left',-3.4)
    }else{
      text('Score the work.',108,434,105,C.white,700,sans,'left',-4.4)
      text('Settle on Stellar.',108,556,103,C.cyan,700,sans,'left',-4.3)
    }
    ctx.restore()
    const details=cover?1:ease((t-.7)/.7)
    ctx.globalAlpha=details
    if(!outro) {
      text('1,200 XLM at stake for each AI evaluation.',115,644,36,C.muted,400,sans,'left',-.65)
      const outcomes=[['226','PAID',C.green],['225','REFUNDED',C.lilac]]
      outcomes.forEach(([number,label,color],i)=>{
        const k=cover?1:ease((t-1.03-i*.46)/.59)
        ctx.globalAlpha=k
        const X=115+373*i,Y=738+20*(1-k)
        rect(X,Y-44,344,98,16,i?'#101c30':'#0c2527',i?'#344c72':'#20534a',1.5)
        text(number,X+25,Y+21,47,C.white,650,sans,'left',-2)
        text('/ 240',X+112,Y+18,23,C.muted,500)
        dot(X+205-(i?11:0),Y+7,5,color)
        text(label,X+223-(i?11:0),Y+14,20,color,700,mono,'left',.65)
      })
    }else{
      text('25 transactions  /  6 orders  /  0 locked XLM',115,657,31,C.muted,500,sans,'left',-.45)
      text('COMMIT     →     PREDICT     →     REVEAL',116,760,26,C.green,650,mono,'left',1.5)
    }
    ctx.globalAlpha=1
    if(cover) {
      rect(115,939,1690,1,0,'#284154')
      text('COMMIT    /    PREDICT    /    REVEAL',116,996,20,C.muted,600,mono,'left',1.6)
      text('NATIVE XLM     +     CAP-84',1805,996,20,C.muted,600,mono,'right',1.6)
    }
  }
  function chapter(t) {
    const [at,n,label,sub]=chapters.findLast(c=>t>=c[0])
    const u=ease((t-at)/.32)
    rect(0,0,1920,76,0,'#070b12')
    logo(64,48,24)
    rect(385,20,1,34,0,'#254154')
    ctx.save();ctx.globalAlpha=u
    text(n,422,48,23,C.cyan,700,mono)
    text(label,480,49,27,C.white,600)
    text(sub,1850,47,22,C.muted,500,sans,'right')
    ctx.restore()
  }
  function captions(t) {
    const cue=cues.find(([a,b])=>a<=t&&t<b)
    const g=ctx.createLinearGradient(0,941,0,1080)
    g.addColorStop(0,'#060a10ed');g.addColorStop(.45,'#060a10');g.addColorStop(1,'#04080e')
    ctx.fillStyle=g;ctx.fillRect(0,941,1920,139)
    rect(0,940,1920,1,0,'#2b4055')
    if(cue) {
      const [a,b,line]=cue
      const u=clamp(Math.min(t-a+.042,b-t)/.125)
      ctx.save()
      ctx.globalAlpha=u
      const w=text(line,960,1013+(1-u)*5,35,'#f2f7fb',550,sans,'center',-.27)
      if(w>1760)throw Error('Subtitle too wide '+w)
      ctx.restore()
    }
    const x=86+1748*t/seconds
    rect(86,1051,1748,3,1.5,'#233345')
    rect(86,1051,x-86,3,1.5,C.cyan)
    dot(x,1052,4.5,C.cyan)
    for(const [at] of chapters)dot(86+1748*at/seconds,1052,3,at<t?'#b1f6ff':'#51677c')
  }

  const cameras=[
    [7,.95,720,449],[9.5,.97,720,436],[12.75,1.2,675,365],
    [13.3,1.25,720,450],[20.8,1.28,720,450],[22.1,1.29,720,450],
    [28.5,1.27,720,450],[29.4,1.27,720,450],[35.3,1.28,720,450],
    [36,1.28,720,450],[41.86,1.25,720,450],
    [42.72,1.36,720,602],[46.48,1.4,728,612],[47.05,1.4,724,612],
    [49.7,1.42,713,612],[51.78,1.42,713,612],[52.32,1.4,720,450],[55.61,1.4,720,450],
    [56.36,1.33,720,596],[57.62,1.33,720,596],[58.24,1.10,720,449],
    [60.95,1.32,720,405],[62.7,1.52,720,505],[64.55,1.54,720,535],[65.65,1.08,720,442],
    [66.55,1.04,720,416],[67.45,1.32,720,322],[70.18,1.4,720,309],
    [71.59,1.19,720,439],[73.2,1.19,720,455],
  ]
  function camera(t){
    const i=cameras.findIndex(x=>x[0]>t)
    const from=cameras[i-1]||cameras.at(-1)
    if(i<1)return from.slice(1)
    const to=cameras[i]
    const u=ease((t-from[0])/(to[0]-from[0]))
    return [1,2,3].map(k=>mix(from[k],to[k],u))
  }
  const actions=capture.actions
  function pointer(t) {
    const current=actions.findLast(a=>a.t<=t)
    const next=actions.find(a=>a.t>t)
    if(!current && (!next||next.t-t>1.45))return
    const dt=t-(current?.t??-10)
    const lead=(next?.t??1000)-t
    const from=current||{x:639,y:290}
    const motion=ease(1-lead/.83)
    const x=mix(from.x,next?.x??from.x,motion)
    const y=mix(from.y,next?.y??from.y,motion)-18*Math.sin(motion*pi)
    const fade=Math.max(1-ease((dt-.6)/.55),ease((1.2-lead)/.4))
    if(fade<=0)return
    ctx.save();ctx.globalAlpha=fade
    if(dt<.5&&current?.click){
      const u=ease(dt/.5)
      ctx.beginPath();ctx.arc(current.x,current.y,9+u*28,0,2*pi)
      ctx.lineWidth=2.1;ctx.strokeStyle='rgba(94,235,255,'+(1-u)+')';ctx.stroke()
    }
    ctx.translate(x,y)
    ctx.fillStyle='#fff';ctx.strokeStyle='#081322';ctx.lineWidth=2;ctx.lineJoin='round'
    const arrow=new Path2D('M0 0 L2 26 L8 20 L13 30 L18 27 L13 17 L22 17 Z')
    ctx.fill(arrow);ctx.stroke(arrow);ctx.restore()
  }

  const frames=capture.frames
  const holds=frames.filter(f=>f.kind==='hold')
  let latest=null,latestImage
  async function source(t){
    // Use original moving frames during UI changes, and the same interaction's
    // supersampled hold for the following inspection / zoom period.
    const action=actions.findLast(a=>a.t<=t)
    let f=frames.findLast(frame=>frame.t<=t)
    const hold=holds.findLast(frame=>frame.t<=t+.125 && frame.t>=(action?.t??7))
    if(hold && !actions.some(a=>a.t>t && a.t-t<.16))f=hold
    if(f.name!==latest){
      const loaded=await asset(f.name)
      latestImage=loaded;latest=f.name
    }
    return latestImage
  }
  function viewport(img,s,cx,cy,t,onscreen) {
    const width=Math.min(1840,1440*s)
    const height=852
    const left=960-width/2
    const top=82
    const rx=Math.max(left+width-1440*s,Math.min(left,960-cx*s))
    const ry=Math.max(top+height-900*s,Math.min(top,508-cy*s))
    ctx.save()
    rect(left,top,width,height,17,'#080e16')
    ctx.clip()
    ctx.translate(rx,ry)
    ctx.scale(s,s)
    ctx.drawImage(img,0,0,1440,900)
    if(onscreen)pointer(t)
    else {
      const local=t-(t<77.875?73.2:77.875)
      const visible=ease((local-.9)/.5)
      ctx.globalAlpha=visible
      rect(96,449,1064,62,6,'#ffd95e07','#ffd46f',2)
      rect(60,197,188,59,6,null,'#58e6f8',1.7)
      rect(508,478,85,26,4,'#ffc15622','#ffda86',1.4)
    }
    ctx.restore()
    rect(left,top,width,height,17,null,'#283d4e',1.5)
  }
  function orders(t){
    const a=ease((t-82)/.48),b=ease((t-82.4)/.5)
    text('Fresh Testnet orders',124,184,50,C.white,650,sans,'left',-1)
    text('12 XLM each     /     Testnet Demo Keypair',1793,183,25,C.muted,500,mono,'right')
    ctx.save()
    ctx.globalAlpha=a
    const ox=28*(1-a)
    text('WEB  /  226 PAID',136+ox,296,20,C.green,700,mono,'left',.8)
    text('01',136+ox,430,112,'#194859',600,mono)
    text('Desktop',136+ox,505,36,C.white,620)
    text('Chrome',136+ox,551,36,C.muted,450)
    text('Ledger 6,448,596',136+ox,628,21,C.cyan,500,mono)
    rect(134+ox,675,162,3,1,C.green)
    ctx.drawImage(paid,440,135,560,630,393+ox,237,577,650)
    ctx.restore()
    ctx.save()
    ctx.globalAlpha=b
    const oy=32*(1-b)
    ctx.drawImage(refund,13,105,364,621,1043,222+oy,399,681)
    text('FILE   /   225 REFUNDED',1518,296+oy,20,C.lilac,700,mono,'left',.6)
    text('02',1516,430+oy,112,'#293757',600,mono)
    text('Mobile',1518,505+oy,36,C.white,620)
    text('viewport',1518,551+oy,36,C.muted,450)
    text('Ledger 6,448,605',1518,628+oy,21,C.lilac,500,mono)
    rect(1518,675+oy,162,3,1,C.lilac)
    ctx.restore()
  }
  function terminal(t) {
    const u=t-88.5
    const lines=transcript.trim().split(/\r?\n/)
    rect(119,148,1682,731,23,'#09121d','#273c50',2)
    rect(119,148,1682,74,[23,23,0,0],'#102032')
    dot(170,186,7,C.green)
    text('TESTNET RPC     /     READ ONLY',197,194,21,C.cyan,650,mono,'left',1.5)
    text('ORBITESCROW',1738,194,21,C.muted,600,mono,'right',2)
    text('›',167,289,40,C.cyan,600,mono)
    const cmd='node scripts/verify-proof.mjs --live'
    text(cmd.slice(0,Math.floor(54*u)),206,288,30,C.white,600,mono)
    lines.forEach((line,i)=>{
      const t0=[.83,1.13,1.74,2,2.25,3.44,4.25,5.12,6,6.57][i]??7
      if(u<t0)return
      const alpha=ease((u-t0)/.17)
      const y=349+i*50+(1-alpha)*7
      ctx.save()
      ctx.globalAlpha=alpha
      const color=line.startsWith('LIVE')?C.cyan:C.green
      text(line.slice(0,4),168,y,24,color,600,mono)
      text(line.slice(6),263,y,23.6,i===5||i===6||i===7?C.white:'#b7cbdf',450,mono)
      ctx.restore()
    })
    if(u>7.1 && Math.floor(u*2)%2===0)rect(169,831,14,3,1,C.green)
  }
  window.drawFrame=async (t,cover=false)=>{
    ctx.setTransform(1,0,0,1,0,0)
    ctx.globalAlpha=1
    ctx.imageSmoothingEnabled=true
    ctx.imageSmoothingQuality='high'
    if(cover){orbital(3,false,true);return}
    if(t<7 || t>=98.5)orbital(t<7?t:t-98.5,t>=98.5,false)
    else {
      space(t)
      if(t<73.2)viewport(await source(t),...camera(t),t,true)
      else if(t<82) {
        const a=t<77.875
        const u=ease((t-(a?73.2:77.875)-.55)/2.6)
        viewport(a?explorerA:explorerB,mix(1.28,1.46,u),mix(720,675,u),mix(318,297,u),t,false)
      }else if(t<88.5)orders(t)
      else terminal(t)
      chapter(t)
    }
    captions(t)
    const cut=[7,73.2,77.875,82,88.5,98.5].find(k=>Math.abs(t-k)<.18)
    if(cut)rect(0,0,1920,940,0,'rgba(5,11,17,'+(.85*ease(1-Math.abs(t-cut)/.18))+')')
    if(t>104.5)rect(0,0,1920,1080,0,'rgba(5,11,17,'+ease((t-104.5)/.5)+')')
  }
  window.snapshot=async (t,cover=false,scale=1)=>{
    await window.drawFrame(t,cover)
    const out=document.createElement('canvas')
    out.width=1920*scale;out.height=1080*scale
    const o=out.getContext('2d')
    o.imageSmoothingQuality='high'
    o.drawImage(canvas,0,0,out.width,out.height)
    return out.toDataURL('image/png').split(',')[1]
  }
  let encoder,error,packets=[]
  window.initializeMovie=()=>{
    encoder=new VideoEncoder({output(chunk){
      const data=new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      let raw=''
      for(let i=0;i<data.length;i+=24000)raw+=String.fromCharCode(...data.subarray(i,i+24000))
      packets.push({time:Math.round(chunk.timestamp/1000),track:1,key:chunk.type==='key',data:btoa(raw)})
    },error(e){error=e}})
    encoder.configure({codec:'vp09.00.41.08',width:1920,height:1080,framerate:fps,
      bitrate:7800000,bitrateMode:'variable',latencyMode:'quality',hardwareAcceleration:'prefer-software'})
  }
  window.chunk=async (from,to)=>{
    for(let i=from;i<to;i++){
      if(error)throw error
      await window.drawFrame(i/fps)
      const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/fps),duration:Math.round((i+1)*1e6/fps)-Math.round(i*1e6/fps)})
      const keyFrame=i%(fps*2)===0 || [7,73.20833,77.875,82,88.5,98.5].some(c=>Math.round(c*fps)===i)
      encoder.encode(frame,{keyFrame})
      frame.close()
      if(encoder.encodeQueueSize>9)await new Promise(ok=>encoder.addEventListener('dequeue',ok,{once:true}))
    }
    if(to===seconds*fps){await encoder.flush();encoder.close()}
    if(error)throw error
    const result=packets
    packets=[]
    return result
  }
}
