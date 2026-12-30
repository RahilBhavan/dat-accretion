const { chromium } = require('playwright'),
  path = require('node:path')
;(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  try {
    let issues = 0
    const full = process.env.DAT_ALL === '1'
    const routes = full ? require('node:fs').readdirSync(process.argv[2], {recursive:true})
      .filter(f => f.endsWith('.html')).sort() : []
    const studies = ['valuation','allocation','report','credit','preferred','markets'].map(view => {
      const page = ['credit','preferred','markets'].includes(view) ? 'playbook' : 'fundamentals'
      return 'weekly/' + page + '.html?view=' + view
    })
    const cases = full ? [[1440,'light'],[360,'dark'],[1440,'dark'],[360,'light']] :
      [[1440,'light'],[360,'light'],[320,'light']]
    for (const [width, colorScheme] of cases) {
      const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, reducedMotion: 'reduce' })
      await p.addInitScript({ path: require.resolve('axe-core/axe.min.js') })
      await p.route('**/*', (route) => {
        const u = new URL(route.request().url())
        if (process.env.DAT_LOCAL === '1' && u.origin === 'http://127.0.0.1:8750') return route.continue()
        if (u.origin !== 'https://dat.rahilbhavan.com') return route.abort()
        return route.fulfill({
          path: path.join(process.argv[2], u.pathname === '/' ? 'market.html' : u.pathname),
        })
      })
      const sample = [
        '',
        'companies.html',
        'credit.html',
        'demo.html',
        'history.html',
        'ledger.html',
        'methods.html',
        'models.html',
        'results.html',
        'studies.html',
        'weekly.html',
        'MSTR.html',
        'weekly/history.html',
        'weekly/financing.html',
        'weekly/rotation.html',
        'weekly/research.html',
        'weekly/deployment.html',
        'weekly/cost-of-waiting.html',
        'coverage/cash-carry.html',
        'coverage/funding-window.html',
        'coverage/models.html',
        'coverage/textbook.html',
        'reserves/web/index.html',
        'sales.html',
        'weekly/index.html',
        'weekly/playbook.html',
        'weekly/fundamentals.html',
        'weekly/trader.html',
        'coverage/index.html',
        'http://127.0.0.1:8750/research/workbench',
        'http://127.0.0.1:8750/research/',
      ]
      const pages = full ? ['', ...routes, ...studies, ...sample.filter(f => f.startsWith('http'))] : sample
      for (const f of pages) {
        if (f.startsWith('http') && process.env.DAT_LOCAL !== '1') continue
        const response = await p.goto(f.startsWith('http') ? f : 'https://dat.rahilbhavan.com/' + f)
        if (!response.ok()) throw new Error('Failed to load ' + f)
        if (f.endsWith('workbench')) await p.waitForSelector('#output details')
        if (f.endsWith('/research/')) await p.waitForSelector('#result table')
        await p.evaluate(() => document.fonts.ready)
        if (full && !f.startsWith('http')) {
          const problem = await p.evaluate(theme => {
            const root = document.documentElement
            if (root.scrollWidth > innerWidth) return 'Page overflow'
            if (root.dataset.view && root.dataset.theme !== theme) return 'Wrong theme'
          }, colorScheme)
          if (problem) throw new Error(problem + ' ' + f + ' ' + width + ' ' + colorScheme)
        }
        const results = await p.evaluate(async () =>
          (
            await axe.run({
              runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
            })
          ).violations.map((v) => [
            v.id,
            v.nodes.length,
            v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary.slice(0, 175)]),
          ]),
        )
        issues += results.reduce((sum, v) => sum + v[1], 0)
        console.log(JSON.stringify({ width, colorScheme, f, results }))
      }
      await p.close()
    }
    if (issues) throw new Error(issues + ' accessibility findings')
  } finally {
    await browser.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
