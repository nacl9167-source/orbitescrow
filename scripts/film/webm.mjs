// Minimal seekable WebM for the fixed VP9 + Opus assets produced by Chrome.
import assert from 'node:assert/strict'
const cat = (...parts)=>Buffer.concat(parts.flat())
function uint(n,min=1) {
  let s=BigInt(n).toString(16)
  if(s.length%2)s='0'+s
  return Buffer.from(s.padStart(min*2,'0'),'hex')
}
function vint(n) {
  let size=1
  while(n>=Math.pow(2,size*7)-1)size++
  return uint((1n<<BigInt(size*7))|BigInt(n),size)
}
const f64=n=>{const b=Buffer.alloc(8);b.writeDoubleBE(n);return b}
function element(id,...data) {
  const body=cat(...data.map(d=>typeof d==='string'?Buffer.from(d):typeof d==='number'?uint(d):d))
  return cat(uint(id),vint(body.length),body)
}
const el=element
export function mux(video,audio,opusHead,seconds,fps) {
  assert.equal(video.length,seconds*fps)
  assert(video[0].key)
  const header=el(0x1a45dfa3,el(0x4286,1),el(0x42f7,1),el(0x42f2,4),el(0x42f3,8),
    el(0x4282,'webm'),el(0x4287,4),el(0x4285,2))
  const info=el(0x1549a966,el(0x2ad7b1,1000000),el(0x4d80,'Chrome WebCodecs'),el(0x5741,'ORBITESCROW'),
    el(0x4489,f64(seconds*1000)),el(0x7ba9,'ORBITESCROW | AI evaluation escrow on Stellar'))
  const v=el(0xae,el(0xd7,1),el(0x73c5,1),el(0x83,1),el(0x86,'V_VP9'),el(0x23e383,Math.round(1e9/fps)),
    el(0xe0,el(0xb0,1920),el(0xba,1080)))
  const head=opusHead || Buffer.from('4f707573486561640102380180bb0000000000','hex')
  assert.equal(head.subarray(0,8).toString(),'OpusHead')
  const a=el(0xae,el(0xd7,2),el(0x73c5,2),el(0x83,2),el(0x86,'A_OPUS'),el(0x63a2,head),
    el(0x56aa,Math.round(head.readUInt16LE(10)*1e9/48000)),el(0x56bb,80000000),
    el(0xe1,el(0xb5,f64(48000)),el(0x9f,2)))
  const tracks=el(0x1654ae6b,v,a)
  const seek=(i,t,c)=>el(0x114d9b74,...[[0x1549a966,i],[0x1654ae6b,t],[0x1c53bb6b,c]]
    .map(([id,pos])=>el(0x4dbb,el(0x53ab,uint(id)),el(0x53ac,uint(pos,8)))))
  const offset=seek(0,0,0).length
  let pos=offset+info.length+tracks.length
  const blocks=[...video,...audio].sort((a,b)=>a.time-b.time || a.track-b.track)
  const clusters=[],cues=[]
  let current=[],start=0
  function close(){
    if(!current.length)return
    const cluster=el(0x1f43b675,el(0xe7,start),...current)
    clusters.push(cluster)
    cues.push(el(0xbb,el(0xb3,start),el(0xb7,el(0xf7,1),el(0xf1,pos))))
    pos+=cluster.length
    current=[]
  }
  for(const b of blocks){
    if(b.track===1 && b.key){close();start=b.time}
    assert(b.time>=start && b.time-start<32768)
    const prefix=Buffer.alloc(4)
    prefix[0]=0x80+b.track
    prefix.writeInt16BE(b.time-start,1)
    prefix[3]=b.key?0x80:0
    current.push(el(0xa3,prefix,b.data))
  }
  close()
  const index=seek(offset,offset+info.length,pos)
  return cat(header,el(0x18538067,index,info,tracks,...clusters,el(0x1c53bb6b,...cues)))
}
