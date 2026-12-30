const { chromium } = require('playwright'),
  assert = require('node:assert/strict'),
  path = require('path')
;(async () => {
  const root = path.resolve(process.argv[2])
  const b = await chromium.launch({ executablePath: '/usr/bin/chromium' })
  try {
    for (const width of [390, 1280]) {
      const p = await b.newPage({
        viewport: { width, height: 900 },
        reducedMotion: 'reduce',
        colorScheme: width === 390 ? 'dark' : 'light',
      })
      const errors = []
      p.setDefaultTimeout(4000)
      p.on('pageerror', (e) => errors.push(e.message))
      await p.route('**/*', (r) => r.fulfill({ path: root + new URL(r.request().url()).pathname }))
      async function open(file) {
        await p.goto('https://dat.rahilbhavan.com/' + file + '.html')
        await p.evaluate(() => document.fonts.ready)
      }
      async function check(label, sel) {
        if (sel)
          await p
            .locator(sel)
            .first()
            .evaluate((e) => e.scrollIntoView({ block: 'start', behavior: 'instant' }))
        if (process.env.DAT_CAPTURES)
          await p.screenshot({ path: process.env.DAT_CAPTURES + '/' + width + '-' + label + '.png' })
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label)
        assert.deepEqual(errors, [])
        console.log(width, label, 'passed')
      }
      async function change(sel, act) {
        const before = await p.innerText(sel)
        await act()
        await p.waitForFunction(([s, t]) => document.querySelector(s).innerText !== t, [sel, before])
      }
      await open('sales')
      await change('#comparison-result', () => p.fill('#size', '25'))
      await p.click('#assumptions button[type=reset]')
      assert.equal(await p.inputValue('#size'), '12')
      await check('sales-reset', '#comparison-result')
      await open('history')
      await change('#history', () => p.selectOption('#kind', 'statements'))
      await check('financial-statements')
      await open('credit')
      await change('#heat', () => p.getByRole('button', { name: 'Still held', exact: true }).click())
      await p.locator('#heat button:enabled').first().click()
      await check('redemptions', '#inspect')
      await open('weekly/financing')
      await change('#comparison', () => p.selectOption('#firm', 'BMNR'))
      await check('financing', '#window')
      await open('weekly/fundamentals')
      await change('#list', () => p.selectOption('#asset', 'SOL'))
      await check('peers', '#peers')
      await open('weekly/playbook')
      await change('#sim-result', () => p.fill('#sim input[name=cost]', '2'))
      await check('scenario', '#sim')
      await open('weekly/rotation')
      await change('#calc output', () => p.click('#gross'))
      await p.click('#line')
      assert.match(await p.innerText('#calc output'), /At break-even/)
      assert.ok((await p.inputValue('#calc [name=price]')).length < 12)
      await check('break-even', '#calc')
      await open('weekly/deployment')
      await change('#answer', () => p.click('#examples [data-start="36"]'))
      await check('deployment', '#answer')
      await open('weekly/capital/firms/MSTR')
      await p.press('.history input', 'Home')
      await change('.history output', () => p.press('.history input', 'End'))
      await p.locator('.events button').first().click()
      assert.equal(await p.locator('.events button').first().getAttribute('aria-pressed'), 'true')
      await check('issuer-events', '.events')
      await open('weekly/trader')
      await change('#risk', () => p.selectOption('#symbol', 'BMNR'))
      await check('stock-hedge', '#risk')
      await open('coverage/textbook')
      await check('textbook', '#ch1 figure')
      await open('models')
      await p.selectOption('#scenario', { index: 0 })
      await check('models', '#lab .work')
      await p.close()
    }
  } finally {
    await b.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
