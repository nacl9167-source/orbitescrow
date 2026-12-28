import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { withChrome, pageFor } from './browser-kit.mjs'
import mission from '../src/mission.json' with {type: 'json'}

const entry = pathToFileURL(resolve(process.argv[2] ?? 'ORBITESCROW.html')).href
await withChrome(async browser => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const { page, context, errors, requests } = await pageFor(browser, entry, { width, height })
    await context.setOffline(true)
    const press = name => page.locator('[data-action="' + name + '"]:visible').first().click()
    await page.locator('#artifact').focus()
    await page.keyboard.insertText(mission.milestones[1].sample)
    await page.locator('.verdict.good').waitFor()
    await press('prove')
    await press('release')
    await page.locator('.milestone[data-select="2"].released').waitFor()
    const [download] = await Promise.all([page.waitForEvent('download'), press('export')])
    const receipt = JSON.parse(await readFile(await download.path(), 'utf8'))
    assert.equal(receipt.totalsXlm.released, 3600)
    assert.equal(receipt.mode, 'offline-simulation')
    await press('testnet')
    await press('activity')
    assert.equal(await page.locator('.event-hash a').count(), 7)
    assert.equal(await page.locator('.account code').count(), 3)
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
    await context.close()
    console.log('PASS standalone file', width + 'x' + height, 'offline approval, JSON, 7 receipt links, 0 requests, 0 errors')
  }
})
