import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { withChrome, pageFor } from './browser-kit.mjs'
import mission from '../src/mission.json' with {type: 'json'}
import proof from '../docs/CLASSIC_TESTNET_PROOF.json' with {type: 'json'}

const name = process.argv[2] ?? 'acceptance'
if (!/^[a-zA-Z0-9_-]+$/.test(name)) throw new Error('Use a simple run name.')
const live = process.argv.includes('--live')
const dir = resolve('work/review', name)
await mkdir(dir, { recursive: true })
const report = { chrome: '', live, results: [] }
const controls = { sandbox: 'Offline sandbox', testnet: 'Testnet replay' }
const dimensions = [[1440, 900], [390, 844]]
const snap = async (page, tag, fullPage = false) => {
  const width = page.viewportSize().width
  await page.screenshot({ path: resolve(dir, width + '-' + tag + '.png'), fullPage, animations: 'disabled' })
}
async function layout(page, tag) {
  const { width, height } = page.viewportSize()
  const data = await page.evaluate(() => {
    const nodes = [...document.querySelectorAll('.panel,.hero,.milestone,.stats,.mode,.proof-body,.log-row,.account,.banner,.commitment,.decision,button,.event-hash,.m-title,.amount')]
      .filter(el => el.clientWidth > 0 && el.scrollWidth - el.clientWidth > 2)
      .map(el => [el.className, el.clientWidth, el.scrollWidth])
    return { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight, innerHeight, nodes }
  })
  assert.equal(data.width, width, tag + ' document overflow')
  assert.equal(data.innerHeight, height, tag + ' viewport height')
  assert.deepEqual(data.nodes, [], tag + ' element overflow ' + JSON.stringify(data.nodes))
}
async function exercise(browser, origin, [width, height]) {
  const start = Date.now()
  const { page, context, errors, requests } = await pageFor(browser, origin, { width, height }, 2, live)
  const mobile = width < 560
  const button = action => page.locator('[data-action="' + action + '"]:visible').first()
  const tap = async control => mobile ? control.tap() : control.click()
  const press = action => tap(button(action))
  const choose = async id => tap(page.locator('.milestone[data-select="' + id + '"]'))
  const stage = id => page.locator('.milestone[data-select="' + id + '"] .badge')
  const visible = async selector => page.locator(selector).first().waitFor({ state: 'visible' })
  const text = selector => page.locator(selector).first().innerText()
  const mode = async name => {
    await press(name)
    assert.equal((await button(name).getAttribute('aria-pressed')), 'true')
    assert.equal((await button(name).innerText()).trim(), controls[name])
  }
  const accessible = async (actions, tag) => {
    const problems = await page.evaluate(names => {
      const toast = document.querySelector('#notice.visible')?.getBoundingClientRect()
      return names.filter(name => {
        const el = document.querySelector('[data-action="' + name + '"]')
        if (!el) return true
        const b = el.getBoundingClientRect()
        return b.bottom > innerHeight || b.top < 0 || b.height === 0 ||
          (toast && toast.left < b.right && toast.right > b.left && toast.top < b.bottom && toast.bottom > b.top)
      })
    }, actions)
    assert.deepEqual(problems, [], tag + ' obscured controls: ' + problems.join(','))
  }
  const exported = async label => {
    const [file] = await Promise.all([page.waitForEvent('download'), press('export')])
    assert.equal(file.suggestedFilename(), 'orbitescrow-' + label + '-receipt.json')
    const dest = resolve(dir, width + '-' + label + '.json')
    await file.saveAs(dest)
    const raw = await readFile(dest, 'utf8')
    assert.doesNotMatch(raw, /\bS[A-Z2-7]{55}\b|privateKey|secretSeed/)
    const json = JSON.parse(raw)
    assert.equal(json.submittedFromBrowser, false)
    return json
  }
  const reset = async () => {
    await press('reset')
    await press('reset-confirm')
    await visible('[data-action="sample"]')
    assert.equal(await stage(2).innerText(), 'Locked')
  }
  const prove = async () => {
    await press('sample')
    await visible('[data-action="prove"]')
    assert.equal(await page.locator('#artifact').inputValue(), mission.milestones[1].sample)
    await press('prove')
    await visible('[data-action="release"]')
    assert.equal(await stage(2).innerText(), 'Verified')
  }
  try {
    await context.setOffline(true)
    await layout(page, 'initial')
    assert.equal(await page.locator('.milestone').count(), 4)
    assert.equal(await stage(1).innerText(), 'Released')
    assert.equal(await page.locator('.milestone[aria-pressed=true]').getAttribute('data-select'), '2')
    await snap(page, 'opening')
    await press('guide')
    await visible('#dialog[open]')
    await press('close')
    await press('agents')
    await visible('#dialog[open]')
    await page.keyboard.press('Escape')
    await choose(2)
    await page.locator('#artifact').fill(mission.milestones[1].sample + '!')
    await visible('.verdict.bad')
    assert.equal(await button('prove').count(), 0)
    await layout(page, 'mismatch')
    await accessible(['sample'], 'mismatch')
    await snap(page, 'mismatch')
    await press('hash')
    assert.ok((await text('#dialog')).includes(proof.milestones[1].sha256))
    await press('close')
    await press('clear')
    await page.locator('#file').setInputFiles({ name: 'oversize.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(8193) })
    await visible('.verdict.bad')
    assert.match(await text('.verdict'), /8,192/)
    await press('clear')
    const chooser = page.waitForEvent('filechooser')
    await press('browse')
    await (await chooser).setFiles({ name: 'report.json', mimeType: 'application/json', buffer: Buffer.from(mission.milestones[1].sample) })
    await visible('.verdict.good')
    assert.equal(await text('#file-name'), 'report.json')
    await press('clear')
    // Simulate an actual file payload and inspect the exact-byte digest.
    const transfer = await page.evaluateHandle(sample => {
      const d = new DataTransfer()
      d.items.add(new File([sample], 'sample.txt', { type: 'text/plain' }))
      return d
    }, mission.milestones[1].sample)
    await page.locator('#drop').dispatchEvent('drop', { dataTransfer: transfer })
    await visible('.verdict.good')
    await transfer.dispose()
    assert.equal(await text('#file-name'), 'sample.txt')
    await press('clear')
    await press('sample')
    await visible('.verdict.good')
    await layout(page, 'matching input')
    await accessible(['prove'], 'match')
    assert.match(await text('.byte-count'), /bytes/)
    assert.equal(await text('.verdict .digest'), await text('.commitment .digest'))
    await snap(page, 'match')
    await page.locator('#artifact').fill('replacement')
    await visible('.verdict.bad')
    assert.equal(await button('prove').count(), 0)
    await prove()
    await layout(page, 'proven')
    await accessible(['release', 'dispute'], 'employer approval')
    await snap(page, 'proven')
    await press('release')
    await visible('.milestone[data-select="2"].released')
    assert.equal(await button('release').count(), 0)
    const settled = await exported('sandbox')
    assert.equal(settled.mode, 'offline-simulation')
    assert.equal(settled.totalsXlm.released, 3600)
    assert.equal(settled.network, null)
    assert.equal(settled.events.length, 5)
    assert.ok(!('replayedTransactions' in settled))
    await reset()
    await prove()
    await press('dispute')
    await visible('.milestone.disputed')
    assert.equal(await button('release').count(), 0)
    await layout(page, 'disputed')
    await accessible(['award', 'return'], 'arbitration')
    await snap(page, 'dispute')
    await press('return')
    assert.equal(await stage(2).innerText(), 'Refunded')
    await reset()
    await prove()
    await press('dispute')
    await press('award')
    assert.equal(await stage(2).innerText(), 'Released')
    await choose(3)
    await press('expire')
    await press('close')
    assert.equal(await stage(3).innerText(), 'Locked')
    await press('expire')
    await press('expire-confirm')
    await visible('[data-action="refund"]')
    assert.equal(await stage(3).innerText(), 'Expired')
    await accessible(['refund'], 'expired')
    await press('refund')
    assert.equal(await stage(3).innerText(), 'Refunded')
    assert.equal(await button('refund').count(), 0)
    await mode('testnet')
    await layout(page, 'recorded mode')
    await snap(page, 'replay', true)
    await press('play')
    await visible('[data-action="skip"]')
    await press('skip')
    await visible('[data-action="play"]')
    await press('play')
    await page.locator('[data-action="play"]').waitFor({ timeout: 14000 })
    assert.equal(await stage(4).innerText(), 'Refunded')
    assert.equal(await stage(3).innerText(), 'Released')
    await choose(2)
    await press('sample')
    await visible('.verdict.good')
    assert.equal(await button('prove').count(), 0)
    assert.equal(await button('release').count(), 0)
    assert.equal(await page.locator('.tx-detail a').getAttribute('href'), proof.transactions[4].expertUrl)
    await press('activity')
    await layout(page, 'evidence log')
    assert.equal(await page.locator('.log-row').count(), 7)
    const links = await page.locator('.event-hash a').evaluateAll(list => list.map(a => a.href))
    assert.deepEqual(links, proof.transactions.map(t => t.expertUrl).reverse())
    assert.deepEqual(await page.locator('.account code').allInnerTexts(), Object.values(proof.accounts))
    const recorded = await exported('testnet')
    assert.equal(recorded.mode, 'stellar-testnet-replay')
    assert.equal(recorded.totalsXlm.refunded, 900)
    assert.deepEqual(recorded.replayedTransactions, proof.transactions)
    assert.deepEqual(requests, [], 'Unexpected connection in sandbox or offline replay')
    await press('check')
    await visible('[data-action="check"].failed')
    assert.deepEqual(requests, [], 'Offline check should not call Horizon')
    await context.setOffline(false)
    if (live) {
      await press('check')
      await page.locator('[data-action="check"].confirmed').waitFor({ timeout: 25000 })
      assert.equal(requests.length, 13)
      assert.ok(requests.every(url => url.startsWith('https://horizon-testnet.stellar.org/')))
    }
    await page.locator('#notice.visible').waitFor({ state: 'hidden' })
    await page.evaluate(() => window.scrollTo(0, 0))
    await snap(page, 'activity', true)
    await press('console')
    await page.evaluate(() => window.scrollTo(0, 0))
    await snap(page, 'testnet-verified', true)
    await mode('sandbox')
    assert.equal(await stage(2).innerText(), 'Released')
    assert.equal(await stage(3).innerText(), 'Refunded')
    await reset()
    assert.equal(await stage(3).innerText(), 'Locked')
    assert.deepEqual(errors, [])
    const result = {
      width, height, scale: 2, offlineRequests: 0, liveHorizonReads: requests.length, errors,
      durationMs: Date.now() - start, receipts: 2, transactions: links.length, passed: true
    }
    report.results.push(result)
    console.log('PASS', JSON.stringify(result))
  } catch (error) {
    await snap(page, 'failure', true)
    console.error('Failure at', width, JSON.stringify({ requests: requests.length, errors }).slice(0, 900))
    throw error
  } finally { await context.close() }
}
await withChrome(async (browser, origin) => {
  report.chrome = browser.version()
  for (const dim of dimensions.filter(([w]) => !process.argv.includes('--mobile') || w === 390)) await exercise(browser, origin, dim)
})
await writeFile(resolve(dir, 'report.json'), JSON.stringify(report, null, 2) + '\n')
