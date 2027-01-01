const assert = require('node:assert/strict')
const { pathToFileURL } = require('node:url')
const { chromium } = require(process.env.DAT_PLAYWRIGHT || 'playwright-core')

async function check() {
  const browser = await chromium.launch({ executablePath: process.env.DAT_CHROMIUM || '/usr/bin/chromium' })
  try {
    const errors = []
    const page = await browser.newPage({ offline: true })
    page.on('pageerror', e => errors.push(e.message))
    page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
    for (const width of [1440, 1000, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 850 })
      for (const [path, weekly] of [[process.argv[2], false], [process.argv[3], true]]) {
        await page.goto(pathToFileURL(path).href)
        assert.equal(await page.innerText('#title'), 'Student treasury lab')
        assert.equal(await page.locator('#weekly').count(), weekly ? 1 : 0)
        if (weekly) {
          for (const key of ['MSTR', 'SBET', 'BMNR']) {
            await page.click('[data-key="' + key + '"]')
            assert.match(await page.innerText('#analysis'), /Close 20/)
          }
          await page.click('#reset')
        }
        assert.equal(await page.innerText('#mode'), 'Synthetic example')
        assert.equal(await page.getAttribute('[aria-pressed="true"][data-key]', 'data-key'), 'SYN02')
        assert.match(await page.innerText('.lesson'), /Units per share -19.25%/)
        await page.selectOption('#date', '2025-01-01')
        assert.equal(await page.locator('.lesson').count(), 0)
        await page.selectOption('#date', '2025-12-01')
        await page.click('#compare')
        assert.ok(await page.isVisible('dialog'))
        await page.keyboard.press('Escape')
        await page.focus('#try-issue')
        await page.keyboard.press('Enter')
        assert.equal(await page.evaluate(() => document.activeElement.id), 'issue')
        await page.fill('#issue', '0.10')
        assert.match(await page.innerText('#effect'), /Dilutive/)
        await page.fill('#issue', '1000')
        assert.match(await page.innerText('#effect'), /Accretive/)
        if (weekly) {
          await page.click('#weekly')
          assert.match(await page.innerText('#mode'), /Weekly data/)
        }
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      }
    }
    assert.deepEqual(errors, [])
    console.log('Both student editions passed offline at 1440, 1000, 768, 390 and 320 px. No HTTP requests.')
  } finally {
    await browser.close()
  }
}
check().catch(error => { console.error(error); process.exitCode = 1 })
