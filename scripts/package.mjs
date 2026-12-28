// Windows 11 uses libarchive for ZIP creation and a separate .NET reader for extraction.
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { archiveName, audit, bundleFiles, digest, files, manifest, title } from './check-delivery.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const path=(...p)=>resolve(root,...p)
const output=path('release')
const checkOnly=process.argv.includes('--check')
if(process.argv.length>(checkOnly?3:2))throw Error('Usage: node scripts/package.mjs [--check]')
const windows=process.platform==='win32'
const execute=(cmd,args,opts={})=>execFileSync(cmd,args,{windowsHide:true,encoding:'utf8',cwd:root,...opts})
const source=audit(root,false)
const base=path('work/M2')
mkdirSync(base,{recursive:true})
const temp=mkdtempSync(resolve(base,'package-'))
const project='ORBITESCROW'
const staging=resolve(temp,'source')
const parent=resolve(temp,'extracted')
const extracted=resolve(parent,project)
const zip=resolve(checkOnly?output:temp,archiveName)
const dest=resolve(output,archiveName)

if(!checkOnly){
  // Never copy arbitrary working-directory files to the archive.
  const {syncProof}=await import('./sync-evidence.mjs')
  await syncProof(true)
  const dir=resolve(staging,project)
  for(const file of files){
    const target=resolve(dir,file)
    mkdirSync(dirname(target),{recursive:true})
    copyFileSync(path(file),target)
  }
  writeFileSync(resolve(dir,title),manifest(source))
  assert.deepEqual(audit(dir),source)
  if(windows)execute('tar.exe',['-a','-cf',zip,'-C',staging,project])
  else execute('zip',['-q','-r',zip,project],{cwd:staging})
}

// Verify all entry names before extraction. Reject duplicates and traversal.
const listing=(windows?execute('tar.exe',['-tf',zip]):execute('unzip',['-Z1',zip])).replaceAll('\r','').split('\n').filter(Boolean)
const permitted=[...files,title].map(file=>project+'/'+file)
assert.equal(new Set(listing).size,listing.length,'Repeated archive member')
for(const f of listing)assert(permitted.includes(f)||(f.endsWith('/')&&permitted.some(n=>n.startsWith(f))),'Unrecognized member '+f)
assert.deepEqual(listing.filter(f=>!f.endsWith('/')).sort(),permitted.sort())
mkdirSync(parent,{recursive:true})
if(windows){
  execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory($env:ORBIT_ZIP,$env:ORBIT_OUT)"],
    {env:{...process.env,ORBIT_ZIP:zip,ORBIT_OUT:parent}})
}else execute('unzip',['-q',zip,'-d',parent])
assert.deepEqual(readdirSync(parent),[project])
assert.deepEqual(audit(extracted),source)
assert.equal(readFileSync(resolve(extracted,title),'utf8'),manifest(source))
const extractedAudit=execute(process.execPath,['scripts/check-delivery.mjs'],{cwd:extracted})
console.log(extractedAudit.trim())
const hash=digest(readFileSync(zip))
if(!checkOnly){
  const sums=Object.fromEntries(bundleFiles.map(f=>[f,source[f]]))
  sums['release/'+archiveName]=hash
  if(existsSync(dest))copyFileSync(dest,resolve(temp,'prior.zip'))
  copyFileSync(zip,dest)
  assert.equal(digest(readFileSync(dest)),hash)
  writeFileSync(dest+'.sha256',hash+'  '+archiveName+'\n')
  writeFileSync(resolve(output,title),manifest(sums))
}
console.log(execute(process.execPath,['scripts/check-delivery.mjs']).trim())
console.log('PASS  Archive and extraction byte equality',files.length,'payload files + manifest')
console.log('SHA256',hash,archiveName)
console.log('Extracted',extracted)
