// Shared by the static filing dashboard and research tools. No remote scripts or data requests.
;(() => {
  const root = document.documentElement
  const origin = location.origin + '/'
  const archive = origin + 'weekly/'
  const pages = location.pathname.startsWith('/weekly/')
  const route = location.pathname.slice(pages ? '/weekly/'.length : 1)
  const path = /^(coverage|reserves)\//.test(route) ? 'models.html' :
    route.replace(/^sales\.html$/, 'index.html') || 'index.html'
  const bar = document.createElement('header')
  bar.className = 'dat-bar'
  const groups = {
    Overview: [
      ['Weekly trades', 'index.html', true],
      ['Stock moves &amp; hedges', 'trader.html', true],
      ['Weekly note', 'weekly.html'],
      ['Results', 'results.html'],
    ],
    Companies: [
      ['Stock screener', 'market.html', true],
      ['Company directory', 'companies.html'],
      ['Fundamentals', 'fundamentals.html', true],
      ['Treasury holdings history', 'history.html'],
      ['Investors', 'capital/index.html', true],
    ],
    Research: [
      ['SEC filings', 'filings/index.html', true],
      ['Strategy history', 'history.html', true],
      ['Research studies', 'studies.html'],
      ['Trade ledger', 'ledger.html'],
      ['Preferred stock study', 'rotation.html', true],
      ['The Cost of Waiting', 'cost-of-waiting.html', true],
    ],
    Models: [
      ['Treasury models', 'models.html'],
      ['Bitcoin purchase simulator', 'deployment.html', true],
      ['Fund redemptions', 'credit.html'],
    ],
    Strategy: [
      ['Trade simulator', 'playbook.html', true],
      ['Financing comparison', 'financing.html', true],
      ['Stock sales & buybacks', 'index.html'],
    ],
    Methodology: [
      ['Metric definitions', 'methods.html'],
      ['Weekly methodology', 'research.html', true],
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
    const href = market ? origin : (fromPages ? archive : origin) + file
    return '<a ' + (market ? 'data-screener ' : '') + 'href="' + href + '"' + (current ? ' aria-current="page"' : '') + '>' + text + '</a>'
  }
  const home = origin
  bar.innerHTML = `<div class="dat-inner"><a class="dat-brand" aria-label="DAT Research home" href="${home}"><svg aria-hidden="true" width="29" height="29" viewBox="0 0 28 28"><path fill="#e6bf80" d="M1 2h12c5 0 9 2 11.5 5H1zM1 10h7v8H1zm16 0h9a12 12 0 0 1 0 8h-9a6 6 0 0 0 0-8zM1 21h23.5c-2.5 3-6.5 5-11.5 5H1z"/></svg><svg aria-label="DAT" role="img" width="47" height="18" viewBox="0 0 49 18"><path fill="currentColor" fill-rule="evenodd" d="M0 0h8a9 9 0 0 1 0 18H0zm4 4v10h4a5 5 0 0 0 0-10zM17 18l7-18h5l7 18h-4.5L30 14h-7l-1.5 4zm7.2-7.5h4.6l-2.3-6.2zM33 0h16v4h-6v14h-4V4h-6z"/></svg><span>Research</span></a>
 <button type="button" id="theme"></button><button type="button" class="dat-menu" aria-controls="dat-links" aria-expanded="false">Menu</button>
 <nav id="dat-links" class="desk-nav" aria-label="Research">${Object.entries(groups).map(([label, links]) =>
   `<details name="dat-section"><summary>${label}</summary><div class="dat-tools">${links.map(destination).join('')}</div></details>`).join('')}</nav></div>`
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
  const menu = bar.querySelector('.dat-menu')
  const sections = bar.querySelectorAll('#dat-links details')
  function closeSections(except) {
    for (const section of sections) {
      if (section !== except) section.open = false
    }
  }
  function close() {
    menu.setAttribute('aria-expanded', 'false')
    closeSections()
  }
  menu.onclick = () => {
    if (menu.getAttribute('aria-expanded') === 'true') close()
    else menu.setAttribute('aria-expanded', 'true')
  }
  document.addEventListener('click', (event) => {
    if (!bar.contains(event.target)) close()
    else closeSections(event.target.closest('details'))
  })
  bar.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !bar.contains(event.relatedTarget)) close()
  })
  matchMedia('(max-width: 999px)').addEventListener('change', close)
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    const active = bar.querySelector('details[open]')
    if (active) {
      active.open = false
      active.querySelector('summary').focus()
    } else if (menu.getAttribute('aria-expanded') === 'true') {
      close()
      menu.focus()
    }
  })
  const theme = bar.querySelector('#theme')
  // Reuse the current menu labels and build the rest of the index from public headings.
  const index = /* PUBLIC_INDEX */ []
  const aliases = new Map([...bar.querySelectorAll('nav a')].map(a => [a.pathname, a.textContent]))
  const views = { valuation:'Valuation', allocation:'Capital allocation', credit:'Credit risk',
    preferred:'Preferreds', markets:'Derivatives', report:'Reports' }
  for (const [view, label] of Object.entries(views)) {
    const page = ['credit','preferred','markets'].includes(view) ? 'playbook' : 'fundamentals'
    index.push(['/weekly/' + page + '.html?view=' + view, label, 'Issuer research', view])
  }
  const normalize = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
  const entries = index.map(([url, title, kind, extra]) => {
    const alias = aliases.get(url)
    const label = alias || title
    const keywords = normalize([title, alias, kind, extra, url.split('/').pop()].join(' '))
    return { url, label, kind, keywords, alias }
  })
  const trigger = document.createElement('button')
  trigger.type = 'button'
  trigger.id = 'dat-find'
  trigger.setAttribute('aria-label', 'Search DAT Research')
  trigger.setAttribute('aria-haspopup', 'dialog')
  trigger.innerHTML = '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg><span>Search</span><kbd></kbd>'
  theme.before(trigger)
  trigger.setAttribute('aria-keyshortcuts', 'Control+k Meta+k')
  trigger.querySelector('kbd').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'
  const dialog = document.createElement('dialog')
  dialog.id = 'dat-search'
  dialog.setAttribute('aria-labelledby','dat-find-label')
  dialog.innerHTML = `<div class="find-head">
    <label id="dat-find-label" for="dat-query">Search DAT Research</label>
    <button type="button" aria-label="Close search">×</button></div>
    <input id="dat-query" type="search" placeholder="Ticker, company, filing or tool" autocomplete="off" autofocus>
    <p role="status"></p><div class="find-results"></div>`
  const query = dialog.querySelector('input')
  const results = dialog.querySelector('.find-results')
  function showMatches() {
    const term = normalize(query.value)
    const words = term.split(' ')
    const score = row => normalize(row.label) === term ? 0 :
      normalize(row.label).startsWith(term) ? 1 : row.alias ? 2 : row.kind.endsWith(' filing') ? 4 : 3
    const matches = term ? entries.filter(row => words.every(word => row.keywords.includes(word)))
      .sort((a,b) => score(a) - score(b)) : [...aliases.keys()].map(url => entries.find(row => row.url === url)).filter(Boolean)
    dialog.querySelector('[role=status]').textContent = !term ? 'Research and tools' :
      !matches.length ? 'No matches. Try a shorter name or a ticker.' :
      matches.length + (matches.length === 1 ? ' match' : ' matches')
    results.replaceChildren(...matches.map(row => {
      const link = document.createElement('a')
      link.href = row.url
      const label = document.createElement('span')
      label.textContent = row.label
      const type = document.createElement('small')
      type.textContent = row.kind
      link.append(label, type)
      return link
    }))
    results.scrollTop = 0
  }
  function openSearch() {
    close()
    if (!dialog.isConnected) document.body.append(dialog)
    query.value = ''
    showMatches()
    dialog.showModal()
    query.focus()
  }
  trigger.onclick = openSearch
  query.oninput = showMatches
  dialog.querySelector('button').onclick = () => dialog.close()
  dialog.onclick = e => {
    if (e.target === dialog) {
      const r = dialog.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close()
    }
  }
  dialog.onkeydown = e => {
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); dialog.close() }
    if (e.target === query && e.key === 'Enter' && !e.isComposing) results.firstElementChild?.click()
    if (e.target === query || results.contains(e.target)) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        const next = e.target === query ? results.firstElementChild : e.target.nextElementSibling
        next?.focus()
      } else if (e.key === 'ArrowUp' && e.target !== query) {
        e.preventDefault()
        const previous = e.target.previousElementSibling || query
        previous.focus()
      }
    }
  }
  document.addEventListener('keydown', e => {
    if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.defaultPrevented ||
        e.target.isContentEditable || e.target.closest('input,select,textarea,[role=slider]') ||
        document.querySelector('dialog[open]')) return
    e.preventDefault()
    openSearch()
  })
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
  requestAnimationFrame(() => requestAnimationFrame(() => { root.dataset.ready = '' }))
  theme.onclick = () => apply(root.dataset.theme !== 'dark')
  apply(saved === 'dark' || (!saved && matchMedia('(prefers-color-scheme:dark)').matches))
})()

// Filter the public directory locally. The complete filing list remains available without JS.
;(() => {
  const directory = document.querySelector('[data-view="companies"] .listing')
  if (!directory) return
  const filter = document.createElement('div')
  filter.className = 'company-filter'
  filter.innerHTML = '<input type="search" aria-label="Find a company or ticker" placeholder="Find a company or ticker" autocomplete="off"><span role="status"></span>'
  directory.before(filter)
  const input = filter.querySelector('input')
  const count = filter.querySelector('span')
  const companies = [...directory.querySelectorAll('a')]
  const update = () => {
    const query = input.value.trim().toLowerCase()
    let matches = 0
    for (const link of companies) {
      link.hidden = !link.textContent.toLowerCase().includes(query)
      if (!link.hidden) matches++
    }
    count.textContent = matches ? matches + (matches === 1 ? ' company' : ' companies') : 'No match. Try a ticker or clear your search.'
    directory.hidden = !matches
  }
  input.addEventListener('input', update)
  update()
})()

// Long indexes keep their original order and all links when filters are clear.
;(() => {
  const lists = [...document.querySelectorAll('.filing-list')]
  const ledger = [...document.querySelectorAll('main table.ledger')]
  if (!lists.length && !ledger.length) return
  const filter = document.createElement('div')
  filter.className = 'dat-filter'
  filter.innerHTML = '<select aria-label="Filter by company"><option value="">All companies</option></select>' +
    (lists.length ? '<input type="search" aria-label="Filter filings" placeholder="Date, form or week" autocomplete="off">' : '') +
    '<span role="status"></span><button type="button">Clear</button>'
  const select = filter.querySelector('select')
  const input = filter.querySelector('input')
  const groups = (lists.length ? lists : ledger).map((node,i) => {
    const heading = lists.length ? node.parentElement.querySelector('h2') : document.querySelectorAll('main > h2')[i]
    const nodes = lists.length ? [node.parentElement] : [heading,node]
    if (ledger.length) {
      for (let sibling = heading.nextElementSibling; sibling && sibling !== node; sibling = sibling.nextElementSibling) {
        nodes.push(sibling)
      }
    }
    select.add(new Option(heading.textContent, String(i)))
    const items = [...node.querySelectorAll(lists.length ? 'li' : 'tbody tr')]
    return { nodes, items:items.map(item => [item,item.textContent.toLowerCase()]) }
  })
  groups[0].nodes[0].before(filter)
  function update() {
    const term = input?.value.toLowerCase().trim() || ''
    let count = 0
    groups.forEach(({nodes,items}, i) => {
      const visible = !select.value || select.value === String(i)
      let found = 0
      for (const [item, text] of items) {
        item.hidden = !text.includes(term)
        if (!item.hidden && visible) found++
      }
      for (const node of nodes) node.hidden = !found
      count += found
    })
    filter.querySelector('span').textContent = count ? count + (count === 1 ? ' result' : ' results') : 'No matches. Clear the filters to see all filings.'
    filter.querySelector('button').disabled = !term && !select.value
  }
  filter.oninput = update
  filter.querySelector('button').onclick = () => {
    select.value = ''
    if (input) input.value = ''
    update()
    select.focus()
  }
  update()
})()

// Enhance overflow containers only when necessary, including tables rebuilt by a calculator.
;(() => {
  const main = document.querySelector('main, .page')
  if (!main) return
  if (!document.querySelector('a.skip-link, a.jump-board, a[href="#main"]')) {
    const skip = document.createElement('a')
    skip.className = 'dat-skip'
    main.id ||= 'dat-content'
    skip.href = '#' + main.id
    skip.textContent = 'Skip to content'
    document.body.prepend(skip)
  }
  const selector = '.r-scroll,.tbl,.table-scroll,.chartwrap,.scroll-x,.scroll,.table-wrap,.tr-scroll'
  const seen = new WeakSet()
  const update = box => {
    const wide = box.scrollWidth > box.clientWidth + 1 && box.clientWidth > 0
    if (wide && !box.hasAttribute('tabindex')) {
      box.tabIndex = 0
      box.dataset.datTab = ''
    } else if (!wide && box.hasAttribute('data-dat-tab')) {
      box.removeAttribute('tabindex')
      delete box.dataset.datTab
    }
    box.classList.toggle('dat-more-left', wide && box.scrollLeft > 1)
    box.classList.toggle('dat-more-right', wide && box.scrollWidth - box.clientWidth - box.scrollLeft > 1)
  }
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) {
      const box = entry.target.closest(selector)
      if (box) update(box)
    }
  })
  function watch(node) {
    if (node.nodeType !== 1) return
    const boxes = [...node.querySelectorAll(selector)]
    const parent = node.closest(selector)
    if (parent) boxes.push(parent)
    for (const box of boxes) {
      if (!seen.has(box)) {
        seen.add(box)
        observer.observe(box)
        box.addEventListener('scroll', () => update(box), {passive:true})
      }
      for (const table of box.querySelectorAll('table')) observer.observe(table)
    }
  }
  watch(main)
  // Set initial keyboard access before the first ResizeObserver delivery.
  main.querySelectorAll(selector).forEach(update)
  new MutationObserver(changes => {
    for (const change of changes) for (const node of change.addedNodes) watch(node)
  }).observe(main, {childList:true, subtree:true})
})()

// On narrow screens, a long form can put the result several screens below its inputs.
// Use focus rather than rewriting the hash that stores the active study or scenario.
;(() => {
  const pairs = [
    ['#lab .work form', '#lab .out'],
    ['.workbench form', '.workbench section[aria-labelledby="result-heading"]'],
    ['#settings .layout aside', '#settings #answer'],
    ...['sim','rep','funding','dl'].map(id => ['#' + id, '#' + id + '-result'])
  ]
  for (const [a,b] of pairs) {
    const form = document.querySelector(a)
    const result = document.querySelector(b)
    if (!form || !result) continue
    const jump = (title, target) => {
      const button = document.createElement('button')
      button.className = 'dat-jump'
      button.type = 'button'
      button.textContent = title
      button.onclick = () => {
        const alert = form.querySelector('[role=alert]') || document.querySelector('#settings #error')
        const invalid = alert?.textContent.trim() && alert.getClientRects().length
        const region = target === form ? form : invalid ? alert : result.querySelector('.hero') || result
        const focus = target === form ? form.querySelector('select:enabled,input:enabled:not([type=hidden])') : region
        if (focus === region && !focus.hasAttribute('tabindex')) focus.tabIndex = -1
        focus.focus({preventScroll:true})
        region.scrollIntoView({block:'start'})
      }
      return button
    }
    const above = result.id === 'answer' || result.matches('#lab .out')
    form.prepend(jump(above ? 'View result ↑' : 'View result ↓', result))
    // Output elements are replaced on edit. Keep the return action outside them.
    const back = jump(above ? 'Edit inputs ↓' : 'Edit inputs ↑', form)
    if (result.id === 'answer') result.after(back)
    else result.before(back)
  }
})()
