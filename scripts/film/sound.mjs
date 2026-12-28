// An original, quiet instrumental cue track. No sampled or remote audio.
export async function soundtrack({seconds,actions}) {
  const rate=48000, len=seconds*rate, tau=Math.PI*2
  const l=new Float32Array(len),r=new Float32Array(len)
  const hz=midi=>440*2**((midi-69)/12)
  const tone=(at,f,duration,level,attack,pan,shape='pluck')=>{
    const start=Math.floor(at*rate)
    const n=Math.min(len-start,Math.ceil(duration*rate))
    const left=Math.cos((pan+1)*Math.PI*.25)*level,right=Math.sin((pan+1)*Math.PI*.25)*level
    const step=tau*f
    for(let i=0;i<n;i++) {
      const t=i/rate,u=t/duration,phase=step*t
      const env=(1-Math.exp(-t/attack))*(1-u)**2
      let y=0
      if(shape==='pad')y=(Math.sin(phase)+.42*Math.sin(phase*1.0023)+.17*Math.sin(phase*1.998)) * Math.sin(Math.PI*u)**1.25
      else if(shape==='pulse')y=Math.sin(phase+2.5*(1-Math.exp(-t*45)))*Math.exp(-13*t)
      else y=(Math.sin(phase)+.23*Math.sin(phase*2.003)*Math.exp(-5*t)+.075*Math.sin(phase*3.01)*Math.exp(-8*t))*Math.exp(-2*u)
      l[start+i]+=y*env*left
      r[start+i]+=y*env*right
    }
  }
  const chords=[[47,54,57,62,66],[43,50,54,59,62],[38,45,54,57,64],[45,52,59,61,64]]
  const beat=.625
  for(let bar=0;bar<21;bar++) {
    const at=bar*8*beat
    const chord=chords[bar%4]
    chord.forEach((n,j)=>tone(at+j*.054,hz(n),8.7,j===0?.099:.052,.36,(j%2?-1:1)*j*.14,'pad'))
    for(let b=0;b<8;b++){
      const t=at+b*beat
      if(bar>=1&&bar<20&&b%2===0)tone(t,56,.39,b===0?.07:.042,.014,0,'pulse')
      if(bar>=2&&bar<18&&(b===0||b===3||b===6))
        tone(t,hz(chord[1]+12),.61,.031,.011,b===3?.25:-.2)
      if(b===1||b===5||(b===7&&bar%4===1)) {
        const m=chord[2+(b+bar)%3]+12
        tone(t,hz(m),2.7,.038,.018,b===1?-.48:.42)
        tone(t+.469,hz(m),1.8,.011,.026,b===1?.35:-.37)
      }
    }
  }
  for(const a of actions.filter(a=>a.click)){
    const f=hz(a.selector.includes('flip')?62:a.selector.includes('next')?81:78)
    tone(a.t,f,.41,.047,.004,(a.x/1440-.5)*.72)
    tone(a.t+.056,f*1.5,.55,.025,.008,0)
  }
  for(const [at,m] of [[.32,66],[.53,69],[.83,76],[7.15,74],[73.26,74],[77.98,66],[82.1,71],[88.61,69],[98.8,62],[99.12,69],[99.44,76],[100.1,78]])
    tone(at,hz(m),3.7,.072,.015,-.18)
  let peak=0, energy=0
  for(let i=0;i<len;i++){
    const gain=Math.min(1,i/(.26*rate),(len-i)/(2.1*rate))
    l[i]=(l[i]+(r[i-14219]||0)*.17)*gain
    r[i]=(r[i]+(l[i-17051]||0)*.16)*gain
    peak=Math.max(peak,Math.abs(l[i]),Math.abs(r[i]))
    energy+=(l[i]**2+r[i]**2)/2
  }
  const gain=Math.min(.38/peak,.062/Math.sqrt(energy/len))
  const packets=[]
  let head,error
  const base64=u=>btoa(String.fromCharCode(...u))
  const encoder=new AudioEncoder({output(chunk,meta){
    if(meta?.decoderConfig?.description)head=base64(new Uint8Array(meta.decoderConfig.description))
    const buf=new Uint8Array(chunk.byteLength)
    chunk.copyTo(buf)
    packets.push({data:base64(buf),time:packets.length*20,track:2,key:true})
  },error:e=>{error=e}})
  encoder.configure({codec:'opus',sampleRate:rate,numberOfChannels:2,bitrate:112000})
  for(let i=0;i<len;i+=960) {
    const planes=new Float32Array(1920)
    for(let j=0;j<960;j++){planes[j]=l[i+j]*gain;planes[960+j]=r[i+j]*gain}
    const f=new AudioData({format:'f32-planar',numberOfChannels:2,sampleRate:rate,numberOfFrames:960,timestamp:i/rate*1e6,data:planes})
    encoder.encode(f);f.close()
    if(error)throw error
    if(encoder.encodeQueueSize>100)await new Promise(ok=>encoder.addEventListener('dequeue',ok,{once:true}))
  }
  await encoder.flush()
  encoder.close()
  return {packets:packets.filter(p=>p.time<seconds*1000),head,peak:peak*gain,rms:Math.sqrt(energy/len)*gain}
}
