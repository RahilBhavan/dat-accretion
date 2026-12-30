// Shared controls against the exact built artifact, with outbound requests blocked.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const path = require('node:path')
const fs = require('node:fs')
const root = path.resolve(process.argv[2])
const home = 'https://dat.rahilbhavan.com/'
const files = fs.readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.html'))
const capture = process.env.DAT_CAPTURES

;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  try {
    for (const width of [320, 390, 700, 1000, 1280]) {
      const p = await browser.newPage({
        viewport: { width, height: 820 },
        reducedMotion: 'reduce',
        colorScheme: width === 390 ? 'dark' : 'light',
      })
      p.setDefaultTimeout(3500)
      const errors = []
      p.on('pageerror', (e) => errors.push(e.message))
      await p.addInitScript({ path: require.resolve('axe-core/axe.min.js') })
      await p.route('**/*', (r) => {
        const url = new URL(r.request().url())
        if (url.origin + '/' !== home) return r.abort()
        let file = url.pathname.slice(1) || 'market.html'
        if (file === 'index.html') file = 'sales.html'
        return r.fulfill({ path: path.join(root, file) })
      })
      const goto = async (file) => {
        await p.goto(home + file)
        await p.evaluate(() => document.fonts.ready)
        assert.ok(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          width + ' ' + file,
        )
      }
      const shot = async (name) => {
        if (capture) await p.screenshot({ path: path.join(capture, width + '-' + name + '.png') })
      }
      await goto('')
      await p.click('#dat-find')
      assert.equal(await p.evaluate(() => document.activeElement.id), 'dat-query')
      await p.fill('#dat-query', 'BMNR')
      await shot('search')
      assert.ok(await p.locator('.find-results a[href="/BMNR.html"]').count())
      assert.ok(await p.locator('.find-results a[href^="/weekly/filings/"]').count())
      assert.equal(await p.locator('.find-results a').first().getAttribute('href'), '/BMNR.html')
      const findings = await p.evaluate(async () =>
        (
          await axe.run('#dat-search', {
            runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
          })
        ).violations.map((v) => v.id),
      )
      assert.deepEqual(findings, [])
      await p.press('#dat-query', 'ArrowDown')
      assert.ok(await p.evaluate(() => document.activeElement.matches('.find-results a')))
      await p.keyboard.press('ArrowUp')
      await p.keyboard.press('Escape')
      assert.equal(await p.evaluate(() => document.activeElement.id), 'dat-find')
      await p.keyboard.press('Control+k')
      await p.fill('#dat-query', 'no such company xyz')
      assert.match(await p.innerText('#dat-search [role=status]'), /No matches/)
      await p.fill('#dat-query', 'valuation')
      await p.press('#dat-query', 'Enter')
      await p.waitForURL('**/weekly/fundamentals.html?view=valuation')
      await p.waitForSelector('#study h1')
      await goto('weekly/filings/index.html')
      const all = await p.locator('.filing-list li:visible').count()
      assert.equal(
        all,
        files.filter((f) => f.startsWith('weekly/filings/') && !f.endsWith('/index.html')).length,
      )
      await p.selectOption('.dat-filter select', { label: 'Strategy' })
      assert.equal(await p.locator('#doc section:visible').count(), 1)
      await p.fill('.dat-filter input', '2026-12')
      assert.ok(await p.locator('.filing-list li:visible').count())
      await shot('filings')
      await p.fill('.dat-filter input', 'zero matches')
      assert.equal(await p.locator('.filing-list li:visible').count(), 0)
      await p.click('.dat-filter button')
      assert.equal(await p.locator('.filing-list li:visible').count(), all)
      await goto('ledger.html')
      await p.selectOption('.dat-filter select', { label: 'Strategy' })
      assert.equal(await p.locator('table.ledger:visible').count(), 1)
      assert.equal(await p.locator('main>h2:visible').first().innerText(), 'Strategy')
      await p.click('.dat-filter button')
      assert.equal(await p.locator('table.ledger:visible').count(), await p.locator('table.ledger').count())
      for (const file of [
        'models.html',
        'weekly/playbook.html',
        'weekly/deployment.html',
        'coverage/cash-carry.html',
        'coverage/funding-window.html',
      ]) {
        await goto(file)
        const jumps = p.locator('.dat-jump:visible')
        if (width > 700) assert.equal(await jumps.count(), 0)
        else {
          assert.ok((await jumps.count()) >= 2, file)
          for (let i = 0; i < (await jumps.count()); i += 2) {
            await jumps.nth(i).click()
            assert.ok(
              await p.evaluate(
                () =>
                  document.activeElement.matches(
                    '.hero, .result, #answer, section[aria-labelledby=result-heading]',
                  ) && document.activeElement.getBoundingClientRect().top >= 50,
              ),
              file + ' result covered',
            )
            await jumps.nth(i + 1).click()
            assert.ok(
              await p.evaluate(() => document.activeElement.matches('input,select')),
              file + ' input focus',
            )
          }
        }
      }
      await goto('demo.html')
      await p.click('#dat-find')
      await p.keyboard.press('Escape')
      await p.click('#help')
      assert.equal(await p.locator('dialog[open]').count(), 1)
      await p.click('#close')
      await goto('offline.html')
      await p.click('#help')
      await p.click('#close')
      assert.deepEqual(errors, [])
      console.log(width, 'search, filing filters, ledger, calculator controls and imports passed')
      await p.close()
    }
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
