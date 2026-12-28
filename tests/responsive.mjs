import { withChrome, pageFor } from './browser-kit.mjs'
import assert from 'node:assert/strict'

await withChrome(async (browser, origin) => {
  const { page, context, errors, requests } = await pageFor(browser, origin, { width: 1280, height: 900 })
  const failures = []
  const widths = [320, 350, 360, 375, 390, 414, 430, 500, 560, 561, 640, 768, 790, 791, 820, 900, 1010, 1011, 1024, 1100, 1180, 1181, 1280, 1366, 1440, 1920]
  await context.setOffline(true)
  for (const width of widths) {
    await page.setViewportSize({ width, height: 844 })
    const click = action => page.locator('[data-action="' + action + '"]:visible').first().click()
    const check = async state => {
      const issues = await page.evaluate(() => {
        const selectors = 'html,body,header,.top,.panel,.mode,.hero,.milestone,.commitment,.m-title,.stats,.proof-body,.action-wide,.log-row,.banner,.banner-buttons,.account,.event-hash,button,.verdict>div'
        return [...document.querySelectorAll(selectors)].filter(el => el.clientWidth && el.scrollWidth - el.clientWidth > 2)
          .map(el => [el.className || el.tagName, el.clientWidth, el.scrollWidth])
      })
      if (issues.length) failures.push({ width, state, issues: issues.slice(0, 4) })
    }
    await check('console')
    await click('sample')
    await page.locator('.verdict.good').waitFor()
    await check('match')
    await click('testnet')
    await check('replay')
    await click('activity')
    await check('activity')
    await click('console')
    await click('sandbox')
  }
  console.log('Viewport checks:', widths.length * 4, 'Failures:', failures.length, JSON.stringify(failures.slice(0, 10)))
  assert.equal(failures.length, 0)
  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  await context.close()
})
