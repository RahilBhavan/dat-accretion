// DAT_SITE points to a staged weekly directory. DAT_SCREENSHOTS is optional.
const pw = require(process.env.DAT_PLAYWRIGHT || 'playwright-core')
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path')
;(async () => {
  for (const name of ['chromium', 'firefox']) {
    const b = await pw[name].launch({ executablePath: process.env[name.toUpperCase()] })
    try {
      const p = await b.newPage({ reducedMotion: 'reduce' })
      p.setDefaultTimeout(4500)
      const errors = []
      p.on('pageerror', (e) => errors.push(String(e)))
      await p.route('**/*', async (r) => {
        const url = new URL(r.request().url())
        const f = url.pathname.split('/weekly/')[1]
        if (!f || url.origin !== 'https://static.test') {
          errors.push(url.href)
          return r.abort()
        }
        const file = path.join(process.env.DAT_SITE || 'site', f)
        if (!fs.existsSync(file)) {
          errors.push(file)
          return r.abort()
        }
        return r.fulfill({
          path: file,
          headers: { 'Content-Security-Policy': "default-src 'self'; connect-src 'none'" },
        })
      })
      await p.goto('https://static.test/weekly/deployment.html')
      await p.evaluate(() => document.fonts.ready)
      const checkWidth = async () =>
        assert(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          'page overflow',
        )
      const snap = async (tag) => {
        await p.evaluate(
          () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
        )
        await checkWidth()
        if (name === 'chromium' && process.env.DAT_SCREENSHOTS)
          await p.screenshot({
            path: path.join(process.env.DAT_SCREENSHOTS, tag + '.png'),
            fullPage: true,
          })
      }
      for (const width of [1280, 390, 320, 768]) {
        await p.setViewportSize({ width, height: 900 })
        for (const mode of ['light', 'dark']) {
          if ((await p.evaluate(() => document.documentElement.dataset.theme || 'light')) !== mode)
            await p.click('#theme')
          await snap(width + mode)
        }
        await p.selectOption('#path', 'synthetic')
        await checkWidth()
        await p.selectOption('#path', 'history')
      }
      const headline = await p.innerText('#headline')
      assert.match(headline, /7.71 more/)
      assert.match(await p.innerText('#explain'), /30.31.*22.60/)
      assert.match(await p.innerText('#context'), /25 of 85/)
      await p.click('[data-start="36"]')
      assert.match(await p.innerText('#headline'), /24.33 less/)
      await p.click('[data-start="94"]')
      await p.selectOption('#metric', 'price')
      assert.equal(await p.locator('#legend span').count(), 1)
      const line = await p.locator('#chart polyline').elementHandle()
      const endX = await p.getAttribute('#chart circle', 'cx')
      await p.focus('#month')
      await p.keyboard.press('ArrowLeft')
      assert.match(await p.innerText('#cursor'), /23.*Oct 2023/)
      assert(await line.evaluate((el) => el.isConnected))
      assert(Number(await p.getAttribute('#chart circle', 'cx')) < Number(endX))
      assert.equal(await p.getAttribute('#month', 'aria-valuetext'), await p.innerText('#cursor'))
      await p.locator('#chart').click({ position: { x: 10, y: 80 } })
      assert.equal(await p.inputValue('#month'), '0')
      assert.equal(await p.innerText('#headline'), headline)
      await p.selectOption('#metric', 'cash')
      assert.match(await p.innerText('#legend'), /m/)
      await p.check('#expanded')
      assert(await p.isVisible('#results th:nth-child(8)'))
      await p.click('#results button[data-id="5"]')
      assert.match(await p.innerText('#ledgerTitle'), /buybacks/)
      assert.equal(await p.evaluate(() => document.activeElement.id), 'answer')
      await p.click('summary:has-text("Fees")')
      await p.fill('#floor', '600')
      assert(await p.isHidden('#more'))
      assert(await p.isVisible('#error'))
      assert.equal(await p.getAttribute('#floor', 'aria-invalid'), 'true')
      await p.fill('#floor', '100')
      await p.click('summary:has-text("Timing")')
      await p.selectOption('#gate', '1')
      await p.fill('#issue', '98')
      assert.match(await p.innerText('#headline'), /skipped/)
      assert.match(await p.innerText('#explain'), /below/)
      assert.match(await p.innerText('#cohorts tbody tr:first-child'), /85\s+0$/)
      await p.click('button[type=reset]')
      await p.waitForFunction(() => document.querySelector('#headline').innerText.includes('7.71'))
      assert.match(await p.innerText('#context'), /25 of 85/)
      // Synthetic financing under severe cash stress. Scrub across a stopped plan in both directions.
      const markers = await p.evaluate(() => {
        const set = (id, value) => {
          const el = document.getElementById(id)
          el.value = value
          el.dispatchEvent(new Event('input', { bubbles: true }))
        }
        set('senior', 0)
        set('assets', 1)
        set('cash', 100)
        set('coupon', 50)
        set('issue', 10)
        return [24, 0, 24].map((month) => {
          set('month', month)
          return document.querySelectorAll('#chart circle').length
        })
      })
      assert.deepEqual(markers, [0, 2, 0])
      await p.click('button[type=reset]')
      await p.waitForFunction(() => document.querySelector('#headline').innerText.includes('7.71'))
      await p.setViewportSize({ width: 320, height: 900 })
      await p.selectOption('#path', 'synthetic')
      await p.fill('#vol', '0')
      assert(await p.isHidden('#history'))
      assert(await p.isHidden('#reservePct'))
      await p.click('summary:has-text("Fees")')
      await p.fill('#reservePct', '100')
      assert.match(await p.innerText('#basis'), /\$0.0m available/)
      await snap('synthetic')
      const [d] = await Promise.all([p.waitForEvent('download'), p.click('#download')])
      assert.equal(fs.readFileSync(await d.path(), 'utf8').split('\n').length, 151)
      await p.click('.note')
      await p.waitForURL('**/cost-of-waiting.html')
      await snap('study')
      await p.click('a[href="deployment.html?start=36"]')
      await p.waitForFunction(() => document.querySelector('#start').value === '36')
      assert.match(await p.innerText('#headline'), /24.33 less/)
      assert.deepEqual(errors, [])
      console.log(name, 'passed')
    } finally {
      await b.close()
    }
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
