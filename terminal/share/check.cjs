const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const engine = process.env.DAT_ENGINE || 'chromium'
const playwright = require(process.env.DAT_PLAYWRIGHT || 'playwright-core')
const folder = path.resolve(process.argv[2])
const file = path.join(folder, 'DAT-Research.html')
const original = fs.readFileSync(file)
const sample = fs.readFileSync(path.join(folder, 'synthetic-example.csv'), 'utf8')
;(async () => {
  const browser = await playwright[engine].launch(
    engine === 'chromium'
      ? {
          executablePath: process.env.DAT_CHROMIUM || '/usr/bin/chromium',
          args: ['--disable-dev-shm-usage'],
        }
      : { executablePath: process.env.DAT_BROWSER },
  )
  try {
    const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 1000 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text())
    })
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url())
    })
    page.setDefaultTimeout(4500)
    await page.goto(pathToFileURL(file).href)
    await page.evaluate(() => document.fonts.ready)
    if (errors.length) throw Error(errors.join(' '))
    const text = (s) => page.innerText(s)
    const input = (name, s) =>
      page.setInputFiles('#file', { name, mimeType: 'text/plain', buffer: Buffer.from(s) })
    const download = async (selector) => {
      const pending = page.waitForEvent('download')
      await page.click(selector)
      return fs.readFileSync(await (await pending).path(), 'utf8')
    }
    assert.equal(await page.locator('.company').count(), 4)
    assert.equal(await download('#sample'), sample)
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 960 })
      await page.waitForTimeout(140)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      if (process.env.DAT_QA_DIR)
        await page.screenshot({
          path: path.join(process.env.DAT_QA_DIR, 'screen-' + width + '.png'),
          fullPage: true,
        })
    }
    if (engine === 'chromium' && process.env.DAT_QA_DIR) {
      await page.pdf({
        path: path.join(process.env.DAT_QA_DIR, 'synthetic.pdf'),
        format: 'A4',
        printBackground: true,
      })
    }
    await page.click('#compare')
    assert.equal(await page.locator('dialog tbody tr').count(), 4)
    await page.click('#close')
    await page.click('[data-key="SYN03"]')
    assert.match(await text('.metrics'), /NAV is not positive/)
    await page.fill('#find', 'SYN02')
    await page.click('[data-key="SYN02"]')
    await page.selectOption('#date', '2025-02-01')
    assert.equal(await page.locator('#records tbody tr').count(), 2)
    await page.click('#neutral')
    assert.equal(await text('#shockLabel'), '0%')
    const first = sample.split('\r\n')[0]
    const demo = first + '\nT001,"Synthetic, issuer",BTC,2025-03-01,20,100,50,8,300,400,100,"=1+1"'
    await input('synthetic.csv', demo)
    await page.waitForSelector('#reset')
    assert.match(await text('.metrics'), /1×/)
    assert.match(await text('#scenario'), /\$500/)
    await page.fill('#raise', '800')
    await page.fill('#fee', '0')
    await page.fill('#issue', '8')
    assert.match(await text('#effect'), /No change/)
    await page.fill('#issue', '4')
    assert.match(await text('#effect'), /Dilutive/)
    await page.fill('#issue', '16')
    assert.match(await text('#effect'), /Accretive/)
    await page.fill('#fee', '100')
    assert.match(await text('#effect'), /Enter a nonnegative raise/)
    await page.fill('#shock', '-80')
    assert.match(await text('#scenario'), /\$0/)

    assert.equal(await page.locator('.chart').count(), 0)
    const csv = await download('#export')
    assert.match(csv, /"'=1\+1"/)
    await input('roundtrip.csv', csv)
    await page.waitForFunction(() => document.querySelector('#records').innerText.includes("'=1+1"))
    for (const bad of [
      demo + '\n' + demo.split('\n')[1],
      demo.replace('03-01', '02-31'),
      demo.replace(',100,50', ',0,50'),
      demo.replace(',300,', ',,'),
      demo + '"',
      first,
    ]) {
      await input('invalid.csv', bad)
      await page.waitForSelector('#alert')
      assert.match(await text('#analysis'), /Synthetic, issuer/)
    }
    const report = {
      title: 'Synthetic test',
      day: '2025-03-01',
      key: 'T001',
      scope: '<img src=x onerror=alert(1)>',
      total: 31,
      rows: Array.from({ length: 31 }, (_, i) => ({ key: 'T001', amount: i, unknown: null })),
    }
    await input('synthetic.json', JSON.stringify(report))
    await page.waitForSelector('#next')
    assert.equal(await page.locator('img').count(), 0)
    await page.click('#next')
    assert.equal(await page.locator('#records tbody tr').count(), 6)
    await page.fill('#filter', '31')
    assert.equal(await page.locator('#records tbody tr').count(), 1)
    assert.match(await download('#export'), /31,"T001"|31","T001"/)
    await input('broken.json', '{"rows":null}')
    await page.waitForSelector('#alert')
    assert.equal(await text('#title'), report.title)
    if (process.env.DAT_REPORT_DIR) {
      const folder = process.env.DAT_REPORT_DIR
      const reports = fs
        .readdirSync(folder)
        .filter((name) => name.endsWith('.json') && name !== 'manifest.json')
      assert.equal(reports.length, 31)
      for (const report of reports) {
        const body = fs.readFileSync(path.join(folder, report), 'utf8')
        const d = JSON.parse(body)
        await input(report, body)
        await page.waitForFunction((title) => document.getElementById('title').textContent === title, d.title)
        assert.equal(await page.locator('#records tbody tr').count(), Math.min(25, d.total), report)
        assert.equal(await page.locator('#alert').isVisible(), false)
      }
      console.log('Verified 31 private report imports offline. No report was included in the demo.')
    }
    await page.reload()
    assert.equal(await text('#mode'), 'Synthetic example')
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0)
    assert.deepEqual(fs.readFileSync(file), original)
    assert.deepEqual(errors, [])
    console.log(
      engine +
        ' offline passed at 1440, 768, 390 and 320 px. Issuer, date, comparison, financing, zero and negative NAV, stress, CSV import/export, invalid records, text isolation, report pagination, filter, reload and zero HTTP requests checked.',
    )
  } finally {
    await browser.close()
  }
})()
