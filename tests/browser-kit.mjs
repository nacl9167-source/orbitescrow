import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { once } from 'node:events'
import { existsSync } from 'node:fs'

export async function withChrome(fn) {
  const executablePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
  if (!existsSync(executablePath)) throw new Error('Chrome not found. Set CHROME_PATH to the local executable.')
  const temp = resolve('.tmp', 'browser')
  await mkdir(temp, { recursive: true })
  process.env.TEMP = process.env.TMP = process.env.TMPDIR = temp
  const server = await preview({ preview: { port: 0, host: '127.0.0.1', open: false }, logLevel: 'error' })
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  const browser = await chromium.launch({
    headless: true, executablePath, downloadsPath: temp,
    args: ['--disable-background-networking', '--disable-component-update', '--disable-sync',
      '--disable-domain-reliability', '--disable-default-apps', '--no-first-run', '--disable-breakpad',
      '--disable-extensions', '--disable-client-side-phishing-detection', '--disable-crash-reporter',
      '--disable-features=MediaRouter,OptimizationHints,Translate'],
  })
  try {
    console.log('Google Chrome', browser.version(), executablePath)
    await fn(browser, origin)
  } finally {
    await browser.close()
    const closing = once(server.httpServer, 'close')
    server.httpServer.close()
    await closing
  }
}
export async function pageFor(browser, origin, viewport, scale = 1, online = false) {
  const mobile = viewport.width <= 560
  const context = await browser.newContext({
    viewport, deviceScaleFactor: scale, locale: 'en-US', timezoneId: 'UTC', isMobile: mobile, hasTouch: mobile,
    acceptDownloads: true, serviceWorkers: 'block', reducedMotion: 'reduce',
  })
  const errors = [], requests = []
  await context.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === origin || ['data:', 'blob:', 'file:'].includes(url.protocol)) return route.continue()
    requests.push(url.href)
    if (online && url.origin === 'https://horizon-testnet.stellar.org' && route.request().method() === 'GET') return route.continue()
    return route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(6500)
  page.on('console', msg => { if (msg.type() === 'error') errors.push({ type: 'console', text: msg.text() }) })
  page.on('pageerror', error => errors.push({ type: 'pageerror', text: error.message }))
  await page.goto(origin + '#sandbox')
  await page.locator('#details').waitFor()
  return { page, context, errors, requests }
}
