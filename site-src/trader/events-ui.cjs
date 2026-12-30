// Use DAT_SITE pointing to the parent of the staged weekly directory.
const assert = require('node:assert/strict')
const {chromium} = require(process.env.DAT_PLAYWRIGHT || 'playwright-core')
const {join, resolve} = require('node:path')
const {pathToFileURL} = require('node:url')

;(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM})
  try {
    const file = resolve(process.env.DAT_SITE, 'weekly/trader.html')
    for (const width of [1280, 375, 320]) {
      const page = await browser.newPage({viewport:{width, height:900}})
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      page.setDefaultTimeout(5000)
      await page.goto(pathToFileURL(file).href + '?ticker=MSTR#events')
      await page.locator('#events [data-period]').waitFor()
      if (width === 320) await page.evaluate(() => document.documentElement.dataset.theme = 'dark')
      const first = page.locator('.te-row').first()
      assert.match(await first.innerText(), /MSTR[\s\S]*basis points/)
      if (width === 1280) {
        const [copy] = await Promise.all([
          page.waitForEvent('popup'),
          first.getByText('Local filing copy').click(),
        ])
        await copy.waitForLoadState()
        assert.match(copy.url(), /filings\/.+\.html$/)
        assert.match(await copy.innerText('body'), /Strategy/i)
        await copy.close()
      }
      if (process.env.DAT_EVENT_CAPTURE) await page.screenshot({path: join(process.env.DAT_EVENT_CAPTURE, width + '.png')})
      await page.selectOption('[data-period]', 'window')
      for (const horizon of ['1', '5', '21']) {
        await page.locator('[name="tape-sessions"]').evaluate((el, value) => {
          el.value = value
          el.dispatchEvent(new Event('change'))
        }, horizon)
        assert.ok(await page.evaluate(() => {
          const {start, end} = document.querySelector('#tape').dataset
          const filings = Array.from(document.querySelectorAll('.te-id'), e => e.textContent.match(/\d{4}-\d\d-\d\d/)[0])
          return start && end && document.querySelector('.te-status').textContent.includes(start + ' through ' + end)
            && filings.every(day => day >= start && day <= end)
        }))
      }
      await page.selectOption('[data-period]', 'all')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      await page.selectOption('[data-scope]', 'one')
      await page.locator('[data-save]').click()
      await page.selectOption('[data-period]', 'unread')
      assert.equal(await page.locator('.te-row').count(), 0)
      await page.reload()
      await page.selectOption('[data-scope]', 'one')
      await page.selectOption('[data-period]', 'unread')
      assert.equal(await page.locator('.te-row').count(), 0)
      await page.selectOption('[data-scope]', 'all')
      assert.ok(await page.locator('.te-row').count() > 0)
      await first.locator('summary').focus()
      await page.keyboard.press('Enter')
      await first.locator('button').click()
      assert.ok(await first.evaluate(el => el.open))
      assert.equal(await page.inputValue('[data-period]'), 'unread')
      assert.doesNotMatch(await page.innerText('#events'), /NaN|undefined|Infinity/)
      await page.evaluate(() => { Storage.prototype.setItem = () => { throw Error('Blocked') } })
      await page.locator('[data-save]').click()
      assert.match(await page.innerText('.te-status'), /could not be saved/)
      assert.deepEqual(errors, [])
      await page.close()
    }
    console.log('Filing filters, scanner sync, local review, keyboard, issuer switch and width checks passed')
  } finally {
    await browser.close()
  }
})().catch(e => {console.error(e); process.exitCode = 1})
