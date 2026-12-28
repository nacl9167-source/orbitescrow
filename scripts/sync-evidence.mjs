// Keep the README, submission guide and standalone copy kit tied to verified data.
import { readFile,writeFile,mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { brand } from '../src/icons.ts'
import { records,verifyOffline } from './verify-proof.mjs'
import { checkArchive } from './verify-classic.mjs'
import { verifyBrowser } from './verify-browser.mjs'
import classic from '../docs/CLASSIC_TESTNET_PROOF.json' with {type:'json'}
import classicOps from '../docs/CLASSIC_TESTNET_OPERATIONS.json' with {type:'json'}
import browser from '../docs/BROWSER_TESTNET.json' with {type:'json'}
const url=name=>new URL('../'+name,import.meta.url)
const read=name=>readFile(url(name),'utf8')
const fields=[
  ['Project name','ORBITESCROW'],
  ['One-line pitch','Model teams fund a blind test. Soroban checks the agent’s predictions against a committed answer key and settles the reward in native XLM.'],
  ['Project description',`A buyer testing a quantized model knows the hidden labels but cannot know the hash of the agent’s predictions. Prepayment rewards a bad submission. Payment after delivery lets a buyer keep the results and walk away.

ORBITESCROW lets fine-tuning and quantization teams, blind benchmark bounty platforms, distributed red teams and labeling buyers commission measurable work from independent inference agents. The buyer locks XLM and commits to salted labels. The agent signs 240 predictions. On reveal, Soroban counts correct bits and transfers XLM in the same transaction.

For a marketplace charging an illustrative 15–20%, a 1,200-unit job costs 180–240 units in commission. The fee alone gives neither party a verifiable blind acceptance rule. ORBITESCROW has no percentage commission in this prototype. Stellar network and storage fees still apply.`],
  ['What makes it different',`• One prediction at Q073 decides a 1,200 XLM Testnet reward. A score of 226 pays the agent. A score of 225 refunds the buyer.
• Stellar puts SHA-256, scoring and the native XLM Stellar Asset Contract transfer in one atomic invocation. No separate payout service is needed.
• CAP-84 routes identify six equal deposits under a single contract. Timed refunds, arbitration and a keeper-triggered default cover stalled orders.
• The two browser orders spent about 0.045 test XLM each on lock, prediction and settlement. Initial storage costs can be higher.
• Verify 25 signed transactions offline or run a fresh 12 XLM order with temporary Testnet keys. Both recorded browser runs took 20 seconds from funding to settlement. Timing varies.`],
  ['Technology','Stellar Testnet • Protocol 30 Bell • Soroban Rust SDK 30.1.0 • Native XLM Stellar Asset Contract • CAP-84 muxed contract addresses • Stellar JS SDK 17.4.0 • TypeScript • Vite • Logistic regression • Web Crypto • Playwright and real Chrome'],
  ['Scope and limitations',`Testnet prototype with no claimed production customers. The benchmark is a reproducible synthetic fixture. Its public labels and selected training budgets demonstrate a boundary case. The contract checks the reveal and score. Label quality and model provenance remain outside its checks. Timeout settlement needs a keeper call. The two refusals are RPC simulations without transaction hashes. No independent security audit or production deployment is claimed.`],
]
const actions={fund_deployer:'Fund deployer',prepare_deployer:'Prepare deployment accounts',friendbot:'Fund employer',create_accounts:'Create worker and arbiter',upload_wasm:'Upload WASM',deploy:'Deploy contract',
  create_escrow:'Lock 1,200 XLM',submit_prediction:'Submit prediction',reveal_and_settle:'Reveal and score',
  raise_dispute:'Open dispute',resolve_dispute:'Arbiter refund',refund_expired:'Missed delivery refund',settle_timeout:'Default payment'}
const wrap=lines=>['```text',...lines,'```'].join('\n')
const table=rows=>['| Step | Ledger | Testnet transaction on Stellar Expert |','|---|---:|---|',
  ...rows.map(([step,r])=>'| '+step+' | '+r.ledger+' | [`'+r.hash+'`]('+r.expertUrl+') |')].join('\n')
export function proofBlocks(p){
  const letter=id=>String.fromCharCode(65+p.orders.findIndex(o=>o.id===id))
  const rows=p.transactions.map(r=>[(r.id?letter(r.id)+' · ':'')+actions[r.action]+(r.action==='reveal_and_settle'?' · '+r.result+'/240':''),r])
  const ids=['Contract       '+p.contractId,'WASM SHA-256   '+p.wasmHash,'Native XLM SAC '+p.nativeSac,
    ...Object.entries(p.accounts).map(([role,v])=>role.padEnd(15)+v),
    'deployer       '+p.deploymentAccounts.employer]
  const routes=p.orders.map(o=>letter(o.id)+'  '+o.id.padEnd(20)+' '+o.muxedAddress)
  const browserRows=browser.results.flatMap((o,i)=>o.transactions.map(r=>[(i?'File':'Web')+' · '+r.label,r]))
  const classicRows=classic.transactions.map((r,i)=>[['Fund','Create accounts','Lock four balances','First payment','Second payment','Third payment','Refund'][i],r])
  const sample=['ORBITESCROW · Stellar Testnet · Soroban 30',...ids,'','Order ID and CAP-84 route',...routes,'',
    '6 equal orders | 3,600 XLM paid | 3,600 XLM refunded | 0 outstanding',
    'RPC simulations only | BadCommitment #2 at ledger '+p.simulations[0].ledger+' | BadState #1 at ledger '+p.simulations[1].ledger,'',
    ...rows.map(([action,r])=>action+' | '+r.ledger+' | '+r.expertUrl)]
  return {
    rows,ids,routes,sample,
    readme:[
      '[Inspect the deployed contract](https://stellar.expert/explorer/testnet/contract/'+p.contractId+') · [Signed XDR and metadata](docs/TESTNET_OPERATIONS.json) · [Optimized WASM](artifacts/orbit_escrow_soroban.wasm)',
      wrap(ids),wrap(['Order and unsigned 64-bit ID followed by its W address',...routes]),
      '<details>\n<summary>All 25 confirmed Testnet transactions, including deployment and account setup</summary>\n',
      table(rows),'The first four entries belong to the deployment session. The six orders used fresh parties on that same deployed contract. The first fee guard stopped before signing any order.',
      '</details>','<details>\n<summary>Two separate Chrome acceptance orders · 12 test XLM each</summary>\n',
      '[Browser receipts](docs/BROWSER_TESTNET.json) include public IDs, state, events and simulated rejection summaries. Their [signed XDR](docs/BROWSER_TESTNET_OPERATIONS.json) can be verified separately. These runs are outside the six-order totals.',
      table(browserRows),'</details>',
      '<details>\n<summary>Historical Stellar Classic control · 7 transactions</summary>\n',
      'This earlier demonstration stored hashes with ManageData. Time predicates governed the claimable balances. It released 6,600 XLM and refunded 900 XLM. It did not enforce model scoring.',
      wrap(Object.entries(classic.accounts).map(([k,v])=>k.padEnd(12)+v)),table(classicRows),'</details>',
    ].join('\n\n'),
    guide:[...fields.map(([name,v])=>'### '+name+'\n\n'+v.replaceAll('• ','- ')),'### Testnet proof block',wrap(sample)].join('\n\n')
  }
}
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
async function kit(b) {
  const illustration=ts.transpileModule(await read('src/orbit.ts'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText
  const card=(name,value,i)=>`<article><div class="row"><h2>${esc(name)}</h2><button data-id="field-${i}" aria-label="Copy ${esc(name)}">Copy</button></div><div class="field" id="field-${i}">${esc(value)}</div></article>`
  const table=b.rows.map(([name,r])=>`<tr><td>${esc(name)}</td><td>${r.ledger}</td><td><a href="${r.expertUrl}" target="_blank" rel="noopener noreferrer">${r.hash}</a></td></tr>`).join('')
  const values=[...fields,['Contract and asset IDs',b.ids.join('\n')],['CAP-84 routes',b.routes.join('\n')]]
  const page=await read('scripts/submission-template.html')
  return page.replace('<!--brand-->',()=>brand).replace('<!--art-->',()=>illustration)
    .replace('<!--cards-->',()=>values.map(([n,v],i)=>card(n,v,i)).join('\n'))
    .replace('<!--rows-->',()=>table).replace('<!--evidence-->',()=>esc(b.sample.join('\n')))
}
export async function syncProof(check=false){
  const [p,a]=records()
  verifyOffline(p,a)
  checkArchive(classic,classicOps)
  verifyBrowser()
  const blocks=proofBlocks(p)
  for(const [file,block] of [['README.md',blocks.readme],['docs/SUBMISSION_GUIDE.md',blocks.guide]]){
    const source=await read(file)
    const re=/<!-- proof:start -->[\s\S]*?<!-- proof:end -->/
    if(!re.test(source))throw Error('Missing proof markers in '+file)
    const next=source.replace(re,()=>'<!-- proof:start -->\n'+block+'\n<!-- proof:end -->')
    if(source!==next) {
      if(check)throw Error('Stale proof in '+file)
      await writeFile(url(file),next)
    }
  }
  const path='release/ORBITESCROW_Submission.html'
  const content=await kit(blocks)
  if(check) {
    if(await read(path)!==content)throw Error('Stale submission page')
  }else{
    await mkdir(url('release'),{recursive:true})
    await writeFile(url(path),content)
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  await syncProof(process.argv.includes('--check'))
  console.log('PASS  README, submission guide and copy kit match signed evidence.')
}
