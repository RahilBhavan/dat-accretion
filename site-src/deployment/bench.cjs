// Run with the same Playwright setup as ui.test.cjs. Optional argument overrides deployment.js
// so a baseline from git show can use the same page, browser and synthetic financing inputs.
const { chromium } = require(process.env.DAT_PLAYWRIGHT || 'playwright-core')
const path = require('node:path')

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    const errors = []
    page.on('pageerror', (error) => errors.push(error))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== 'https://static.test') return route.abort()
      const file = url.pathname.split('/weekly/')[1]
      const override = file === 'deployment.js' && process.argv[2]
      return route.fulfill({ path: override || path.join('site', file) })
    })
    await page.goto('https://static.test/weekly/deployment.html')
    await page.evaluate(() => document.fonts.ready)
    console.log('Chromium', browser.version(), 'synthetic financing, ms/input')
    const samples = await page.evaluate(() => {
      const results = {}
      for (const [id, a, b, batch, layout] of [
        ['pick', 2, 5, 1],
        ['start', 36, 94, 1],
        ['coupon', 9, 12, 1],
        ['month', 6, 24, 50],
        ['month', 6, 24, 50, true],
      ]) {
        const el = document.getElementById(id)
        const times = []
        for (let i = 0; i < 37; i++) {
          const start = performance.now()
          for (let j = 0; j < batch; j++) {
            el.value = (i * batch + j) % 2 ? a : b
            el.dispatchEvent(new Event('input', { bubbles: true }))
            if (layout) document.body.getBoundingClientRect()
          }
          times.push((performance.now() - start) / batch)
        }
        results[layout ? id + ' + layout' : id] = times.slice(6)
      }
      return results
    })
    if (errors.length) throw errors[0]
    for (const [id, times] of Object.entries(samples)) {
      times.sort((a, b) => a - b)
      console.log(id, 'median', times[15].toFixed(3), 'p90', times[27].toFixed(3))
    }
  } finally {
    await browser.close()
  }
})()
