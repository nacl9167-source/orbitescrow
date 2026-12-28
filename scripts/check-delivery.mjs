// No npm packages are needed to check a freshly extracted ORBITESCROW folder.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync, existsSync } from 'node:fs'
import { resolve, relative, sep, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const group=(prefix,text)=>text.trim().split(/\s+/).map(s=>prefix+s)
export const media=group('release/ORBITESCROW_', 'Demo.webm Demo.srt Cover.png Submission.html')
export const archiveName='ORBITESCROW-V1.0.zip'
export const files=[
  ...group('', `.gitattributes .gitignore README.md LICENSE ORBITESCROW.html start.cmd index.html
    Cargo.lock Cargo.toml package.json package-lock.json tsconfig.json vite.config.ts vercel.json netlify.toml`),
  ...group('contracts/orbit_escrow/',`Cargo.toml src/lib.rs tests/state_machine.rs tests/testnet_vectors.rs
    soroban/Cargo.toml soroban/src/lib.rs soroban/src/test.rs`),
  ...group('artifacts/','orbit_escrow_soroban.wasm browser-paid.png browser-refunded.png THIRD_PARTY_NOTICES.txt'),
  ...group('src/',`main.ts orbit.ts icons.ts live-view.ts live.css live.ts walkthrough.ts
    chain.ts escrow.ts mission.json responsive.css style.css view.ts`),
  ...group('src/protocol/','console.ts employer.ts history.ts model.ts rpc.ts telemetry.json wire.ts'),
  ...group('scripts/',`check-delivery.mjs package.mjs classic-testnet.mjs fixture.mjs horizon.mjs native-xdr.mjs
    notices.ts protocol.mjs standalone.mjs submission-template.html sync-evidence.mjs testnet.mjs
    verify-browser.mjs verify-classic.mjs verify-proof.mjs worker.mjs stellar/package.json stellar/sdk.mjs stellar/sdk.test.mjs`),
  ...group('scripts/film/','record.mjs render.mjs sound.mjs stage.mjs timeline.mjs webm.mjs'),
  ...group('tests/',`browser-kit.mjs browser-order.mjs chain.test.ts chrome.mjs escrow.test.ts evidence.test.mjs media.mjs
    portable.mjs proof-ui.mjs protocol.test.mjs responsive.mjs settlement.test.mjs submission.mjs walkthrough.mjs`),
  ...group('docs/',`PROTOCOL.md SUBMISSION_GUIDE.md VALIDATION.md TESTNET_PROOF.json TESTNET_OPERATIONS.json
    BROWSER_TESTNET.json BROWSER_TESTNET_OPERATIONS.json CLASSIC_TESTNET_PROOF.json CLASSIC_TESTNET_OPERATIONS.json`),
  ...group('docs/snapshots/M3/','desktop.png mobile.png'),
  ...group('docs/snapshots/M2/','desktop.png mobile.png walkthrough.png'),
  ...media,
].sort()
assert.equal(new Set(files).size,files.length)
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
export const title='SHA256SUMS.txt'
export const manifest=hashes=>Object.keys(hashes).sort().map(p=>hashes[p]+'  '+p+'\n').join('')
export const bundleFiles=['ORBITESCROW.html','docs/TESTNET_PROOF.json','docs/TESTNET_OPERATIONS.json',
  'docs/BROWSER_TESTNET.json','docs/BROWSER_TESTNET_OPERATIONS.json','docs/CLASSIC_TESTNET_PROOF.json',
  'docs/CLASSIC_TESTNET_OPERATIONS.json','artifacts/orbit_escrow_soroban.wasm',
  'docs/SUBMISSION_GUIDE.md','docs/PROTOCOL.md','docs/VALIDATION.md','README.md',...media]
const normal=(root,abs)=>relative(root,abs).split(sep).join('/')

function inventory(dir,root=dir) {
  const found=[]
  for(const entry of readdirSync(dir,{withFileTypes:true})){
    const file=resolve(dir,entry.name)
    const path=normal(root,file)
    assert(!entry.isSymbolicLink() && !path.startsWith('../'),'Unexpected link or path')
    if(entry.isDirectory()){
      assert(files.some(f=>f.startsWith(path+'/')),'Unexpected folder '+path)
      found.push(...inventory(file,root))
    }else found.push(path)
  }
  return found.sort()
}
export function audit(root,extracted=true){
  if(extracted)assert.deepEqual(inventory(root),[...files,title].sort(),'Archive file list changed')
  const seen=new Map(),hashes={}
  const read=path=>readFileSync(resolve(root,path),'utf8')
  const json=path=>JSON.parse(read(path))
  for(const file of files){
    const path=resolve(root,file)
    assert(lstatSync(path).isFile()&&!lstatSync(path).isSymbolicLink(),'Unexpected path '+file)
    const data=readFileSync(path)
    assert(data.length>0,'Empty '+file)
    const hash=digest(data)
    assert(!seen.has(hash),'Duplicate '+file+' and '+seen.get(hash))
    seen.set(hash,file)
    hashes[file]=hash
    if(file.endsWith('.png')){
      assert.equal(data.toString('ascii',1,4),'PNG')
      const dimensions=file.endsWith('/mobile.png')?[780,1688]:file.endsWith('_Cover.png')?[1920,1080]:
        file.endsWith('browser-paid.png')?[1440,900]:file.endsWith('browser-refunded.png')?[390,844]:[2880,1800]
      assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],dimensions)
    }else if(file.endsWith('.webm')){
      assert.equal(data.readUInt32BE(0),0x1a45dfa3)
      assert(data.includes(Buffer.from('A_OPUS'))&&data.includes(Buffer.from('V_VP9')))
    }else if(file.endsWith('.wasm')){
      assert.equal(data.toString('hex',0,4),'0061736d')
    }else{
      const content=data.toString('utf8')
      assert(!/\bS[A-Z2-7]{55}\b|-----BEGIN (?:EC |RSA |OPENSSH )?PRIVATE KEY-----|[\w-]+:_[aA]uthToken=/.test(content),'Sensitive marker in '+file)
      assert(!/https:\/\/(?:horizon\.stellar\.org|soroban\.stellar\.org|mainnet\.)/i.test(content),'Unexpected endpoint in '+file)
      if(file.endsWith('.md')){
        for(const [,url] of content.matchAll(/\]\(([^)]+)\)/g)){
          if(/^https:|^#/.test(url))continue
          const ref=normal(root,resolve(dirname(path),url.split('#')[0]))
          assert(files.includes(ref),'Broken reference in '+file+' to '+ref)
        }
      }
    }
  }
  if(extracted)assert(read(title)===manifest(hashes),'At least one SHA-256 checksum differs from the archive manifest')
  const proof=json('docs/TESTNET_PROOF.json')
  assert.equal(proof.protocol,30)
  assert.equal(hashes['artifacts/orbit_escrow_soroban.wasm'],proof.wasmHash)
  const classic=json('docs/CLASSIC_TESTNET_PROOF.json')
  const browser=json('docs/BROWSER_TESTNET.json').results.flatMap(r=>r.transactions)
  assert.deepEqual([proof.transactions.length,browser.length,classic.transactions.length],[25,10,7])
  const app=read('ORBITESCROW.html'),kit=read(media[3])
  for(const content of [app,kit]){
    assert(!/<script[^>]+src=|<link[^>]+rel="stylesheet"/i.test(content))
    assert(content.includes(proof.contractId))
  }
  const guide=read('docs/SUBMISSION_GUIDE.md'),readme=read('README.md')
  const all=[...proof.transactions,...browser,...classic.transactions]
  assert.equal(new Set(all.map(t=>t.hash)).size,42)
  for(const row of all)assert(readme.includes(row.expertUrl),'README missing '+row.hash)
  for(const row of proof.transactions){
    assert(app.includes(row.hash)&&guide.includes(row.expertUrl)&&kit.includes(row.expertUrl),'Missing primary hash '+row.hash)
  }
  assert.equal((read(media[1]).match(/ --> /g)||[]).length,26)
  return hashes
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const root=resolve(process.argv[2]??fileURLToPath(new URL('../',import.meta.url)))
  const extracted=existsSync(resolve(root,title))
  const hashes=audit(root,extracted)
  if(!extracted){
    const zip='release/'+archiveName
    const sums=Object.fromEntries(bundleFiles.map(key=>[key,hashes[key]]))
    sums[zip]=digest(readFileSync(resolve(root,zip)))
    assert(readFileSync(resolve(root,'release',title),'utf8')===manifest(sums),'Release-side checksums changed')
    assert.equal(readFileSync(resolve(root,zip+'.sha256'),'utf8'),sums[zip]+'  '+archiveName+'\n')
  }
  console.log('PASS',extracted?'Full extracted manifest':'Source and sidecars',files.length,'files / 42 distinct confirmed receipts / 26 captions / linked documents and media / no sensitive markers')
}
