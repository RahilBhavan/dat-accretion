// Shared by the static filing dashboard and research tools. No remote scripts or data requests.
;(() => {
  const root = document.documentElement,
    script = document.currentScript
  const pages = script.hasAttribute('data-pages') && location.hostname !== 'dat.rahilbhavan.com' && !location.hostname.endsWith('.vercel.app')
  const directory = new URL('.', script.src)
  const path = location.pathname.slice(directory.pathname.length) || 'index.html'
  const origin = 'https://dat.rahilbhavan.com/'
  const archive = 'https://rahilbhavan.github.io/dat-accretion/'
  const rel = script.getAttribute('src').replace(/dat-shell\.js.*$/, '')
  const bar = document.createElement('header')
  bar.className = 'dat-bar'
  const primary = [
    ['Stock screener', 'market.html', true],
    ['Weekly trades', 'index.html', true],
    ['Stock moves &amp; hedges', 'trader.html', true],
    ['Holdings', 'history.html'],
    ['Fundamentals', 'fundamentals.html', true],
    ['Investors', 'capital/index.html', true],
    ['Trade simulator', 'playbook.html', true],
    ['Treasury models', 'models.html'],
    ['Stock sales & buybacks', 'index.html'],
    ['Fund redemptions', 'credit.html'],
  ]
  const groups = {
    'Model a decision': [
      ['Financing comparison', 'financing.html', true],
      ['Bitcoin purchase simulator', 'deployment.html', true],
      ['Preferred stock study', 'rotation.html', true],
      ['The Cost of Waiting', 'cost-of-waiting.html', true],
    ],
    'Check the evidence': [
      ['SEC filings', 'filings/index.html', true],
      ['Strategy history', 'history.html', true],
      ['Weekly methodology', 'research.html', true],
      ['Trade ledger', 'ledger.html'],
      ['Metric definitions', 'methods.html'],
    ],
    'Explore research': [
      ['Companies', 'companies.html'],
      ['Results', 'results.html'],
      ['Research studies', 'studies.html'],
      ['Weekly note', 'weekly.html'],
      ['Demo & data import', 'demo.html'],
    ],
  }
  const destination = ([text, file, fromPages = false]) => {
    const market = file === 'market.html'
    const local = fromPages === pages
    const current =
      market ? root.hasAttribute('data-market') : !root.hasAttribute('data-market') && local &&
      (file === path ||
        (file === 'filings/index.html' && path.startsWith('filings/')) ||
        (file === 'capital/index.html' && path.startsWith('capital/')) ||
        (file === 'companies.html' && /^[A-Z0-9]+\.html$/.test(path)))
    const href = market ? origin : local ? rel + file : (fromPages ? archive : origin) + file
    return '<a ' + (market ? 'data-screener ' : '') + 'href="' + href + '"' + (current ? ' aria-current="page"' : '') + '>' + text + '</a>'
  }
  const home = origin
  bar.innerHTML = `<div class="dat-inner"><a class="dat-brand" aria-label="DAT Research home" href="${home}"><svg aria-hidden="true" width="29" height="29" viewBox="0 0 28 28"><path fill="#e6bf80" d="M1 2h12c5 0 9 2 11.5 5H1zM1 10h7v8H1zm16 0h9a12 12 0 0 1 0 8h-9a6 6 0 0 0 0-8zM1 21h23.5c-2.5 3-6.5 5-11.5 5H1z"/></svg><svg aria-label="DAT" role="img" width="47" height="18" viewBox="0 0 49 18"><path fill="currentColor" fill-rule="evenodd" d="M0 0h8a9 9 0 0 1 0 18H0zm4 4v10h4a5 5 0 0 0 0-10zM17 18l7-18h5l7 18h-4.5L30 14h-7l-1.5 4zm7.2-7.5h4.6l-2.3-6.2zM33 0h16v4h-6v14h-4V4h-6z"/></svg><span>Research</span></a>
 <button type="button" id="theme"></button><button type="button" class="dat-menu" aria-controls="dat-links" aria-expanded="false">Menu</button>
 <nav id="dat-links" class="desk-nav" aria-label="Research">${primary.map(destination).join('')}<details><summary>More</summary><div class="dat-tools">${Object.entries(groups).map(([label, links]) =>
   `<section><strong>${label}</strong>${links.map(destination).join('')}</section>`).join('')}</div></details></nav></div>`
  const old = document.querySelector('body > header')
  const source = old?.querySelector('.top-nav')
  if (source) document.querySelector('main').prepend(source)
  if (old) old.replaceWith(bar)
  else document.body.prepend(bar)
  // Carry only the issuer, never position sizes or edited assumptions.
  const screen = bar.querySelector('[data-screener]')
  if (!root.hasAttribute('data-market')) {
    function carryTicker() {
      const picked = document.querySelector('#symbol, #trace-stock, #ticker, #issuer, #company:is(select), #firm:is(select)')
      const params = new URLSearchParams(location.search)
      const ticker = picked?.value || params.get('ticker') || params.get('firm') || path.split('/').at(-1).split('.')[0]
      const dest = new URL(screen.href)
      if (['MSTR','BMNR','SBET','ASST','DFDV','HSDT','XXI','FWDI','UPXI','NAKA'].includes(ticker)) {
        dest.searchParams.set('ticker',ticker)
      } else dest.searchParams.delete('ticker')
      screen.href = dest.href
    }
    screen.addEventListener('click',carryTicker)
    screen.addEventListener('focus',carryTicker)
    screen.addEventListener('pointerenter',carryTicker)
  }
  const menu = bar.querySelector('.dat-menu'),
    more = bar.querySelector('details')
  const close = () => {
    menu.setAttribute('aria-expanded', 'false')
    more.open = false
  }
  menu.onclick = () => {
    if (menu.getAttribute('aria-expanded') === 'true') close()
    else menu.setAttribute('aria-expanded', 'true')
  }
  document.addEventListener('click', (e) => {
    if (!bar.contains(e.target)) close()
    else if (!more.contains(e.target)) more.open = false
  })
  bar.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !bar.contains(event.relatedTarget)) close()
  })
  matchMedia('(max-width: 1399px)').addEventListener('change', close)
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    if (more.open) {
      more.open = false
      more.querySelector('summary').focus()
    } else if (menu.getAttribute('aria-expanded') === 'true') {
      close()
      menu.focus()
    }
  })
  const theme = bar.querySelector('#theme')
  const entry = new URL(location.href)
  let saved = entry.searchParams.get('appearance')
  if (saved) {
    entry.searchParams.delete('appearance')
    history.replaceState(history.state, '', entry)
  }
  try {
    saved = saved || localStorage.getItem('theme')
  } catch {}
  function apply(dark) {
    const choice = dark ? 'dark' : 'light'
    root.dataset.theme = choice
    root.classList.toggle('is-dark', dark)
    theme.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme')
    const glyph = dark
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>'
      : '<path d="M20 15A9 9 0 0 1 9 4a8.5 8.5 0 1 0 11 11Z"/>'
    theme.innerHTML = `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">${glyph}</svg>`
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.content = '#101e33'
    for (const a of bar.querySelectorAll('a')) {
      if (a.origin === location.origin) continue
      const url = new URL(a.href)
      url.searchParams.set('appearance', choice)
      a.href = url.href
    }
    try {
      localStorage.setItem('theme', choice)
    } catch {}
  }
  theme.onclick = () => apply(root.dataset.theme !== 'dark')
  apply(saved === 'dark' || (!saved && matchMedia('(prefers-color-scheme:dark)').matches))
})()
