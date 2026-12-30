// Shared by the static filing dashboard and research tools. No remote scripts or data requests.
;(() => {
  const root = document.documentElement,
    script = document.currentScript
  const pages = script.hasAttribute('data-pages')
  const directory = new URL('.', script.src)
  const path = location.pathname.slice(directory.pathname.length) || 'index.html'
  const origin = 'https://dat.rahilbhavan.com/'
  const archive = 'https://rahilbhavan.github.io/dat-accretion/'
  const rel = script.getAttribute('src').replace(/dat-shell\.js.*$/, '')
  const bar = document.createElement('header')
  bar.className = 'dat-bar'
  const primary = [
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
    const local = fromPages === pages
    const current =
      local &&
      (file === path ||
        (file === 'filings/index.html' && path.startsWith('filings/')) ||
        (file === 'capital/index.html' && path.startsWith('capital/')) ||
        (file === 'companies.html' && /^[A-Z0-9]+\.html$/.test(path)))
    const href = local ? rel + file : (fromPages ? archive : origin) + file
    return '<a href="' + href + '"' + (current ? ' aria-current="page"' : '') + '>' + text + '</a>'
  }
  const home = pages ? rel + 'index.html' : archive
  bar.innerHTML = `<div class="dat-inner"><a class="dat-brand" href="${home}"><svg width="25" height="24" viewBox="0 0 28 26" aria-hidden="true"><path fill="#e4bb80" d="M0 25 11 2h6L6 25zm10 0 9-19 3 6-6 13zm10 0 4-9 4 9z"/></svg>DAT Research</a>
 <button type="button" id="theme"></button><button type="button" class="dat-menu" aria-controls="dat-links" aria-expanded="false">Menu</button>
 <nav id="dat-links" class="desk-nav" aria-label="Research">${primary.map(destination).join('')}<details><summary>More</summary><div class="dat-tools">${Object.entries(groups).map(([label, links]) =>
   `<section><strong>${label}</strong>${links.map(destination).join('')}</section>`).join('')}</div></details></nav></div>`
  const old = document.querySelector('body > header')
  const source = old?.querySelector('.top-nav')
  if (source) document.querySelector('main').prepend(source)
  if (old) old.replaceWith(bar)
  else document.body.prepend(bar)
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
  matchMedia('(max-width: 1279px)').addEventListener('change', close)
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
    if (meta) meta.content = '#131b30'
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
