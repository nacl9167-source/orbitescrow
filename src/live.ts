import { icon } from './icons.ts'
import { drawOrbit } from './orbit.ts'
import { escapeHTML, format } from './view.ts'
import { architecture, difference, guide, lab, localReceipt, tamper } from './walkthrough.ts'
import { bitInfo, chainStrip, code, connectionLabel, detail, footer, header, hero,
  orderAt, proof, proofTrail, verification, rowSource, safeguards, scoring, settlement, status, stream, txLink, type Desk, type Screen } from './live-view.ts'
import { refresh, runBrowserOrder, type DemoReceipt, type DemoUpdate } from './protocol/console.ts'

export function mountDesk(root: HTMLElement, legacy: (mode?: 'sandbox'|'testnet')=>void) {
  const modal = document.querySelector<HTMLDialogElement>('#proof-dialog')!
  const d:Desk={page:'console',selected:0,connection:'connecting',filter:'all',epoch:6,threshold:226,altered:false}
  let active=true, generation=0, checking=false, flip=false
  let guideStep=0, timer:number|undefined, reconnect:number|undefined
  let demoBusy=false, last:DemoReceipt | undefined
  const $ = <T extends HTMLElement=HTMLElement>(selector:string) => document.querySelector<T>(selector)
  const exportJSON = (data:unknown, name:string) => {
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}))
    a.download='ORBITESCROW_'+name+'.json'
    a.click()
    window.setTimeout(()=>URL.revokeObjectURL(a.href),3000)
  }
  const banner = () => {
    if (d.page==='replay') return '<div class="oe-warning">Saved Soroban replay · Network disabled <a href="#console">Go live</a></div>'
    if (d.connection==='saved') return '<div class="oe-warning">Live checks unavailable · Showing the saved Testnet proof <button data-do="refresh">Retry</button></div>'
    if (d.connection==='verified' && d.feed?.archived && d.page==='console')
      return '<a href="#trail" class="oe-hybrid">Live Contract + Permanent Signed XDR Archive <span>Review sources →</span></a>'
    return ''
  }
  function repaint() {
    if(!active)return
    const body=d.page==='lab'?lab(d):d.page==='trail'?proofTrail(d):
      hero(d)+chainStrip(d)+'<div class="oe-columns">'+scoring(d)+settlement(d)+'</div><div id="oe-evidence">'+verification(d)+'</div>'+safeguards()+stream(d)
    root.innerHTML=header(d)+'<main class="wrap oe-main"><div id="oe-warning">'+banner()+'</div>'+body+footer()+'</main>'
    const canvas=$<HTMLCanvasElement>('#planet')
    if(canvas)drawOrbit(canvas)
  }
  function updateConnection() {
    const el=$('.oe-status')
    if(!active || !el)return
    el.innerHTML=status(d)
    el.dataset.state=d.connection
    el.title=d.feed && d.connection==='verified'?'WASM and 6 orders match · '+d.feed.matched+' live events · Refresh':'Check Testnet connection'
    const source=$('.oe-source')
    if(source) source.textContent=connectionLabel(d)
    const note=$('#oe-warning')
    if(note)note.innerHTML=banner()
    const panel=$('#oe-evidence')
    if(panel)panel.innerHTML=verification(d)
    root.querySelectorAll<HTMLElement>('.oe-origin').forEach(el=>{
      el.textContent=rowSource(d,Number(el.dataset.ledger),el.dataset.event==='true')
    })
    const tag=$('.oe-page-top p')
    if(tag && d.page==='trail') tag.textContent='Six orders, 19 contract events and 25 confirmed transactions. '+connectionLabel(d)+'.'
    root.dataset.connection=d.connection
  }
  async function check(initial=false) {
    if (!active || checking || d.connection==='offline') return
    const current=generation
    checking=true
    if(initial) {d.connection='connecting'; updateConnection()}
    try {
      if(!navigator.onLine) throw Error('Offline')
      const feed=await refresh(proof)
      if(current!==generation)return
      d.feed=feed
      d.connection='verified'
    } catch {
      if(current!==generation)return
      d.feed=undefined
      d.connection='saved'
    } finally {
      if(current===generation){
        checking=false
        updateConnection()
      }
    }
  }
  function route() {
    if(demoBusy) return
    if(modal.open)modal.close()
    window.clearInterval(reconnect)
    stop()
    generation++
    checking=false
    const path=location.hash.slice(1)
    active=!['sandbox','classic'].includes(path)
    if(!active){
      delete root.dataset.connection
      legacy(path==='classic'?'testnet':'sandbox')
    }else{
      legacy()
      d.page=(['trail','replay','lab'].includes(path)?path:'console') as Screen
      d.filter='all'
      const offline=d.page==='lab'||d.page==='replay'
      if(offline)d.feed=undefined
      d.connection=offline?'offline':d.feed && Date.now()-d.feed.checkedAt<45000?'verified':'connecting'
      repaint()
      updateConnection()
      if(!offline) {
        if(d.connection!=='verified')void check(true)
        reconnect=window.setInterval(()=>{if(!document.hidden&&!demoBusy)void check()},45000)
      }
    }
    window.scrollTo(0,0)
  }
  function dialog(title:string,body:string,wide=false) {
    modal.className='oe-dialog'+(wide?' oe-large':'')
    modal.innerHTML=`<div class="dialog-top"><h2 id="oe-title">${title}</h2>
      <button class="close" data-do="close" aria-label="Close dialog" ${demoBusy?'disabled':''}>${icon('close',20)}</button></div>
      <div class="oe-dialog-body">${body}</div>`
    if(!modal.open)modal.showModal()
    modal.scrollTop=0
  }
  function stop(){window.clearInterval(timer); timer=undefined}
  function showGuide() {
    if(guideStep===3)stop()
    dialog('Guided Proof Walkthrough',guide(guideStep,!!timer),true)
  }
  function play() {
    stop()
    timer=window.setInterval(()=>{ guideStep++; showGuide() },8000)
    showGuide()
  }
  function begin() {
    const previous=last?'<button class="oe-mini-btn oe-wide" data-do="last">View last browser receipt</button>':''
    dialog('Run a live order',`
      <div class="oe-eyebrow">${icon('wallet',17)} Testnet Demo Keypair</div>
      <p>Create three temporary accounts in this tab with free Friendbot XLM. Sign a real 12 XLM Testnet order, train Nova, simulate an edited answer and settle it.</p>
      <div class="oe-demo-choices">
        <button data-epochs="6"><strong>6 training epochs</strong><span>226 / 240 · Pay Nova</span>${icon('arrow')}</button>
        <button data-epochs="5"><strong>5 training epochs</strong><span>225 / 240 · Refund Atlas</span>${icon('arrow')}</button>
      </div>
      <p>Choose a run to submit Testnet transactions. Both recorded runs took 20 seconds from funding to settlement. Keep this tab open until confirmation. Network delays can add time. Keys stay in memory and disappear when the run ends. No wallet or real funds.</p>${previous}`)
  }
  function showDemo(receipt:DemoReceipt) {
    const state=receipt.state
    dialog('Testnet settlement confirmed',`<div class="oe-eyebrow">Testnet Demo Keypair</div>
      <div class="oe-safety ${state.phase[0]==='Paid'?'good':'refund'}">${icon('checkCircle')} ${state.correct} / 240 · ${state.phase[0]} 12 XLM</div>
      <p>Order ${state.terms.id} · Fresh Testnet receipt</p>
      ${code(receipt.muxedAddress,'muxed address')}
      <h3>Confirmed transactions</h3>
      ${receipt.transactions.map(t=>`<div class="oe-pair"><span>${t.label}</span>${t.hash?txLink(t.hash):'Account confirmed'}</div>`).join('')}
      <p>${receipt.rejection.error} · RPC simulation at ledger ${format(receipt.rejection.ledger)}</p>
      <button class="primary oe-wide" data-do="save-demo">${icon('download',17)}Save this order</button>`)
  }
  async function demo(epochs:5|6) {
    if(demoBusy||d.connection==='offline')return
    demoBusy=true
    const list:DemoUpdate[]=[]
    const progress=(step:DemoUpdate)=>{
      if(!step.pending)list.push(step)
      dialog('Running a Testnet order',`<div class="oe-eyebrow">Testnet Demo Keypair</div>
        <div class="oe-progress"><i></i></div><p>${step.label}${step.pending?'…':' ✓'}</p>
        ${list.map(t=>`<div class="oe-pair"><span>${t.label}</span>${t.hash?txLink(t.hash):icon('check',17)}</div>`).join('')}
        <p>Keep this tab open while Stellar closes the next ledger.</p>`)
    }
    progress({label:'Checking Testnet and WASM',pending:true})
    try {
      last=await runBrowserOrder(proof,epochs,progress)
      demoBusy=false
      showDemo(last)
      void check()
    }catch(e){
      demoBusy=false
      const message=e instanceof Error?escapeHTML(e.message.slice(0,190)):'Network error'
      dialog('Testnet run interrupted',`<p>${message}</p><p>The receipt below lists confirmed steps only. No automatic resubmission.</p>`+
        list.map(t=>`<div class="oe-pair"><span>${t.label}</span>${t.hash?txLink(t.hash):'Confirmed'}</div>`).join('')+
        '<button class="secondary oe-wide" data-do="close">Close</button>')
    }
  }
  function inspect(target:HTMLElement,focus=false){
    const map=target.closest<HTMLElement>('.oe-map')
    if(!map)return
    const old=map.querySelector<HTMLElement>('.inspect')
    if(old){old.classList.remove('inspect');old.tabIndex=-1}
    target.classList.add('inspect')
    target.tabIndex=0
    if(focus)target.focus({preventScroll:true})
    map.nextElementSibling!.querySelector('.oe-bit-info')!.innerHTML=bitInfo(Number(target.dataset.bit),map.dataset.prediction!,map.dataset.answer!)
  }
  root.addEventListener('pointerover',e=>{
    const t=(e.target as HTMLElement).closest<HTMLElement>('[data-bit]')
    if(t && e.pointerType==='mouse')inspect(t)
  })
  root.addEventListener('keydown',e=>{
    const t=(e.target as HTMLElement).closest<HTMLElement>('[data-bit]')
    if(!t)return
    const cols=getComputedStyle(t.parentElement!).gridTemplateColumns.split(' ').length
    const delta=({ArrowRight:1,ArrowLeft:-1,ArrowUp:-cols,ArrowDown:cols} as Record<string,number>)[e.key]
    if(!delta)return
    e.preventDefault()
    const next=$('[data-bit="'+(Number(t.dataset.bit)+delta)+'"]')
    if(next)inspect(next,true)
  })
  function handle(e:MouseEvent) {
    if(!active)return
    const el=(e.target as HTMLElement).closest<HTMLElement>('button,a')
    if(!el || el.hasAttribute('disabled'))return
    const v=el.dataset
    if(v.bit!==undefined){inspect(el);return}
    if(v.selectRun!==undefined){
      d.selected=Number(v.selectRun)
      const box=$('.oe-columns')!
      box.innerHTML=scoring(d)+settlement(d)
      $('[data-select-run="'+d.selected+'"]')?.focus({preventScroll:true})
      return
    }
    if(v.exit!==undefined){dialog('Order '+String.fromCharCode(65+Number(v.exit)),detail(orderAt(d,Number(v.exit))));return}
    if(v.stage!==undefined){stop();guideStep=Number(v.stage);showGuide();return}
    if(v.epochs){void demo(Number(v.epochs)===5?5:6);return}
    if(v.param==='threshold'||v.param==='epoch'){
      d[v.param]=Number(v.value)
      repaint()
      $('[data-param="'+v.param+'"][data-value="'+v.value+'"]')?.focus({preventScroll:true})
      return
    }
    if(v.filter){
      d.filter=v.filter
      $('.oe-stream')!.outerHTML=stream(d)
      $('[data-filter="'+d.filter+'"]')?.focus({preventScroll:true})
      return
    }
    switch(v.do) {
      case 'close': case 'trail': modal.close(); break
      case 'refresh': void check(true); break
      case 'architecture':dialog('How settlement works',architecture());break
      case 'difference':dialog('A one-bit difference',difference());break
      case 'details':dialog('Order '+(d.selected?'B':'A')+' · Receipt',detail(orderAt(d)));break
      case 'guide':guideStep=0;play();break
      case 'next':stop();guideStep=Math.min(guideStep+1,3);showGuide();break
      case 'previous':stop();guideStep=Math.max(guideStep-1,0);showGuide();break
      case 'pause':if(timer){stop();showGuide()}else{if(guideStep===3)guideStep=0;play()}break
      case 'tamper':flip=false;dialog('Test a changed answer',tamper(flip));break
      case 'flip':flip=!flip;dialog('Test a changed answer',tamper(flip));break
      case 'alter':d.altered=!d.altered;repaint();break
      case 'demo':begin();break
      case 'last':if(last)showDemo(last);break
      case 'save-demo':if(last)exportJSON(last,'Testnet_'+last.state.terms.id);break
      case 'export':if(d.page==='lab')exportJSON(localReceipt(d),'Local_Simulation');else exportJSON(proof,'Testnet_Proof');break
    }
  }
  root.addEventListener('click',handle)
  modal.addEventListener('click',e=>{
    if(e.target===modal && !demoBusy){
      const r=modal.getBoundingClientRect()
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()
    }else handle(e)
  })
  modal.addEventListener('cancel',e=>{if(demoBusy)e.preventDefault()})
  modal.addEventListener('close',stop)
  // Do not leave the tour running while a judge follows a transaction link.
  modal.addEventListener('click',e=>{
    if(timer && (e.target as HTMLElement).closest('a[target=_blank]')) {
      stop()
      const btn=modal.querySelector('[data-do=pause]')
      if(btn)btn.textContent='Play'
    }
  })
  window.addEventListener('hashchange',route)
  window.addEventListener('online',()=>void check(true))
  window.addEventListener('offline',()=>{if(active && d.connection!=='offline'){generation++;checking=false;d.connection='saved';d.feed=undefined;updateConnection()}})
  window.addEventListener('beforeunload',e=>{if(demoBusy)e.preventDefault()})
  route()
}
