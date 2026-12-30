// The filing date controls the inbox. Period dates control the balance comparison.
// These are today's reconstructions, not unrevised point-in-time trading signals.
;(() => {
  'use strict'
  const actions = {
    issue_common: 'Common issuance',
    buyback_common: 'Common repurchase',
    issue_pref: 'Preferred issuance',
    retire_pref: 'Preferred repurchase',
    est_issuance: 'Estimated issuance',
  }
  const finite = Number.isFinite
  const growth = (x, y) => finite(x) && x > 0 && finite(y) ? y / x - 1 : null
  const gross = r => finite(r?.units) && finite(r.shares) && r.shares > 0 ? r.units / r.shares : null

  // Effects are additive changes in net coins per share. Divide their sum by
  // the single opening level, even when a filing spans two reporting periods.
  function attribution(e) {
    if (!e.ledger || !(e.prior?.net > 0) || !finite(e.change.net)) return null
    const parts = {price: 0, financing: 0, carry: 0, conversions: 0, residual: 0}
    for (const r of e.balances) {
      if (!r.effects) return null
      for (const [name, value] of Object.entries(r.effects)) {
        if (!finite(value)) return null
        if (Object.hasOwn(actions, name) || ['buy_coin', 'sell_coin'].includes(name)) parts.financing += value
        else if (name === 'itm_flip') parts.conversions += value
        else if (['price', 'carry', 'residual'].includes(name)) parts[name] += value
        else return null
      }
    }
    for (const k of Object.keys(parts)) parts[k] *= 10000 / e.prior.net
    return Math.abs(Object.values(parts).reduce((a,b) => a + b, 0) - 10000 * e.change.net) < 1e-6 ? parts : null
  }

  function collect(data) {
    const events = new Map()
    function bucket(ticker, firm, row, ledger) {
      const id = JSON.stringify([ticker, row.filed, row.url])
      if (!events.has(id)) events.set(id, {
        id, ticker, coin: firm.coin, filed: row.filed, url: row.url, scope: firm.scope?.replace(' The broader issuer series below is separate.', ''),
        ledger, balances: [], updates: [], decisions: [],
      })
      return events.get(id)
    }
    for (const [ticker, firm] of Object.entries(data['playbook.json']?.firms || {})) {
      for (const r of firm.weeks) {
        const e = bucket(ticker, firm, r, true)
        e.balances.push({end: r.week_end, units: r.C, shares: r.S, net: r.n, effects: r.effects, url: r.url, filed: r.filed})
        e.decisions.push(...(r.decisions || []))
      }
    }
    for (const [ticker, firm] of Object.entries(data['weekly-seven.json']?.firms || {})) {
      for (const r of firm.balances) bucket(ticker, firm, r, false).balances.push(r)
      for (const r of firm.updates) bucket(ticker, firm, r, false).updates.push(r)
    }

    const result = Array.from(events.values()).sort((a, b) =>
      b.filed.localeCompare(a.filed) || a.ticker.localeCompare(b.ticker))
    for (const e of result) {
      e.balances.sort((a, b) => a.end.localeCompare(b.end))
      e.last = e.balances.at(-1)
      if (!e.last) continue
      // When a filing includes two cutoffs, compare to the previous filing.
      // Only a first filing may use an opening column in that same document.
      e.prior = result.filter(p => p.ticker === e.ticker && p.filed < e.filed)
        .flatMap(p => p.balances).filter(r => r.end < e.last.end)
        .sort((a, b) => b.end.localeCompare(a.end))[0] || e.balances.find(r => r.end < e.last.end)
      e.change = {
        units: growth(e.prior?.units, e.last.units),
        shares: growth(e.prior?.shares, e.last.shares),
        gross: growth(gross(e.prior), gross(e.last)),
        net: growth(e.prior?.net, e.last.net),
      }
      e.parts = attribution(e)
    }
    return result
  }

  // Compare actual displayed source records. A backfilled filing or revised opening
  // balance must resurface even when its publication date precedes the last visit.
  const signature = e => JSON.stringify([e.balances, e.prior, e.decisions, e.updates, e.scope])
  const unread = (e, reviewed) => reviewed[e.id] !== signature(e)
  const key = 'dat.filings.reviewed.v1'
  const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
  const number = x => finite(x) ? x.toLocaleString('en-US', {maximumFractionDigits: 2}) : 'Unavailable'
  const usd = x => finite(x) ? (x < 0 ? '−' : '') + '$' + number(Math.abs(x)) : 'Unavailable'
  const pct = x => !finite(x) ? 'Unavailable' : x === 0 || Math.abs(x) < 1e-12 ? '0.00%'
    : (x < 0 ? '−' : '+') + (Math.abs(x) < .00005 ? '&lt;0.005' : (100 * Math.abs(x)).toFixed(2)) + '%'
  const source = (url, label) => /^https:\/\/www\.sec\.gov\/Archives\//.test(url)
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>` : 'Source unavailable'

  function update(e, r) {
    const parts = []
    if (finite(r.debtChange)) parts.push('Debt change ' + usd(r.debtChange))
    if (finite(r.sharesChange)) parts.push('Share equivalents ' + (r.sharesChange > 0 ? '+' : '') + number(r.sharesChange))
    if (finite(r.debt)) parts.push('Debt ' + usd(r.debt))
    if (finite(r.shares)) parts.push(number(r.shares) + ' shares')
    if (finite(r.units)) parts.push(number(r.units) + ' ' + esc(e.coin))
    return [esc(r.label), parts.join(' · ')].filter(Boolean).join(' ')
  }

  function item(e, ctx, reviewed, open) {
    const ticker = esc(e.ticker), c = e.change, coin = esc(e.coin)
    const estimated = e.ticker === 'BMNR'
    const summary = e.last ? `<b>Gross ${coin}/share ${pct(c.gross)}</b>
      <span>${coin} ${pct(c.units)} · Shares ${pct(c.shares)}</span>
      <small>${e.ledger ? (estimated ? 'Estimated diluted' : 'Modeled diluted') : 'Basic'} · ${esc(e.last.end)}</small>`
      : `<b>Partial update</b> <span>${update(e, e.updates[0])}</span>`
    const detail = []
    if (e.last) {
      const basis = e.ledger ? 'Modeled diluted shares can change when the stock crosses a conversion or exercise price.' : esc(e.scope)
      detail.push(`<p>${basis}${estimated ? ' BitMine shares are estimated between filings. ETH changes include staking.' : ''}</p>`)
      if (e.prior) {
        const a = e.prior, b = e.last
        detail.push(`<p>From ${esc(a.end)} to ${esc(b.end)} · ${coin} held ${number(a.units)} to ${number(b.units)} · Shares ${number(a.shares)} to ${number(b.shares)}.</p>`)
        if (e.ledger) detail.push(`<p>Net ${coin}/share ${pct(c.net)} after cash, senior claims and other model adjustments. Coin prices can change this measure.</p>`)
        if (e.parts) {
          const bp = x => Math.abs(x) < 1e-8 ? '0' : (x < 0 ? '−' : '+') + (Math.abs(x) < .05 ? '&lt;0.05' : Math.abs(x).toFixed(1))
          const v = e.parts
          detail.push(`<p>In basis points of opening net ${coin}/share · Coin price ${bp(v.price)} · Capital and coin trades ${bp(v.financing)} · Carry ${bp(v.carry)} · Conversion and exercise effects ${bp(v.conversions)} · Unexplained ${bp(v.residual)}.</p>`)
        }
        if (e.balances.length > 1) detail.push(`<p>One filing covers ${e.balances.map(r => esc(r.end)).join(' and ')}. Only the final balance closes this comparison.</p>`)
      } else detail.push(`<p>First balance here · ${number(e.last.units)} ${coin} · ${number(e.last.shares)} shares. No earlier comparison.</p>`)
      for (const d of e.decisions) {
        detail.push(`<p>${esc(actions[d.action] || d.action)} · ${esc(d.ticker)} ${usd(d.usd)}${d.url && d.url !== e.url ? ' · ' + source(d.url, 'Transaction filing') : ''}</p>`)
      }
    }
    if (e.updates.length) {
      if (e.last || e.updates.length > 1) detail.push(...e.updates.map(r => `<p>${update(e, r)}</p>`))
      detail.push('<p>Separate disclosure. The dates or definitions may differ, so these amounts stay outside the balance comparison.</p>')
    }
    const links = [source(e.url, 'SEC filing')]
    const copy = ctx.data['playbook.json']?.pages?.[e.url]
    if (/^filings\/[a-z0-9_-]+\.html$/i.test(copy))
      links.unshift(`<a href="${esc(copy)}" target="_blank" rel="noopener">Local filing copy</a>`)
    if (e.prior && e.prior.url !== e.url) {
      const priorCopy = ctx.data['playbook.json']?.pages?.[e.prior.url]
      if (/^filings\/[a-z0-9_-]+\.html$/i.test(priorCopy))
        links.push(`<a href="${esc(priorCopy)}" target="_blank" rel="noopener">Prior local copy</a>`)
      links.push(source(e.prior.url, 'Prior filing · ' + e.prior.filed))
    }
    if (e.last?.support) links.push(source(e.last.support, 'Supporting disclosure'))
    if (e.prior?.support && e.prior.support !== e.last?.support) links.push(source(e.prior.support, 'Prior supporting disclosure'))
    if (e.ticker !== ctx.ticker && ctx.universe.some(x => x.ticker === e.ticker))
      links.push(`<button type="button" data-issuer="${ticker}">Inspect ${ticker}</button>`)
    const revised = reviewed[e.id] && unread(e, reviewed)
    return `<details class="te-row"${open ? ' open' : ''}><summary>
      <span class="te-id"><strong>${ticker}</strong> Filed ${esc(e.filed)}${revised ? ' · Revised here' : ''}</span>
      <span class="te-facts">${summary}</span></summary>
      <div class="te-detail">${detail.join('')}<div class="te-links">${links.join('')}</div></div></details>`
  }

  const views = new WeakMap()
  function render(root, ctx) {
    const old = views.get(root)
    old?.listener.abort()
    const view = {listener: new AbortController()}
    views.set(root, view)
    const events = collect(ctx.data)
    if (!events.length) {
      root.innerHTML = '<h2>Filing changes</h2><p>Filing data unavailable. Check the dashboard inputs.</p>'
      return
    }
    const latest = events[0].filed
    const selected = events.find(e => e.ticker === ctx.ticker)
    const since = new Date(Date.parse(latest) - 6 * 86400000).toISOString().slice(0, 10)
    let reviewed = {}
    try {
      const stored = JSON.parse(localStorage.getItem(key))
      if (stored && typeof stored === 'object' && !Array.isArray(stored)) reviewed = stored
    } catch { /* Reading the feed still works with browser storage disabled. */ }

    root.innerHTML = `<h2>Filing changes</h2>
      <div class="te-filter">
        <label>Coverage<select data-scope><option value="all">All issuers</option><option value="one">${esc(ctx.ticker)} only</option></select></label>
        <label>Filings<select data-period><option value="latest">Latest per issuer</option><option value="recent">Last 7 days in data</option><option value="window">Scanner dates</option><option value="unread">Unreviewed</option><option value="all">Full history</option></select></label>
        <button type="button" data-save>Mark shown as reviewed</button>
      </div>
      <p class="te-status" role="status"></p>
      <div class="te-feed"></div>
      <p class="te-note">Selected disclosures by filing date, without intraday timing. The latest included filing is ${esc(latest)}. Gross coins per share exclude cash and claims. Changes in holdings can include rewards and corrections. Review history stays in this browser. To track new or revised records, mark Full history as reviewed, then choose Unreviewed.</p>`
    const q = s => root.querySelector(s)
    const scope = q('[data-scope]'), period = q('[data-period]'), save = q('[data-save]'), feed = q('.te-feed')
    const tape = root.ownerDocument.querySelector('#tape')
    if (old) {
      scope.value = old.scope.value
      period.value = old.period.value
    }
    Object.assign(view, {scope, period})
    let rows
    function draw(note = '') {
      const {start: from, end: to} = tape?.dataset || {}
      const window = period.value === 'window'
      const eligible = events.filter(e => scope.value === 'all' || e.ticker === ctx.ticker)
      rows = eligible.filter(e => period.value === 'latest' ? e.filed === eligible.find(r => r.ticker === e.ticker).filed
        : window ? from && to && e.filed >= from && e.filed <= to
        : period.value === 'recent' ? e.filed >= since
        : period.value === 'unread' ? unread(e, reviewed) : true)
      const lead = rows.find(e => e.ticker === ctx.ticker)
      if (lead) rows = [lead, ...rows.filter(e => e !== lead)]
      const start = window ? (from && to ? ` · ${from} through ${to}, inclusive. Filing times relative to market close are unknown` : ' · Scanner window unavailable')
        : period.value === 'recent' ? ` · ${since} through ${latest}` : ''
      const status = `${rows.length} filing${rows.length === 1 ? '' : 's'}${start} · ${rows.filter(e => unread(e, reviewed)).length} unreviewed`
      q('.te-status').textContent = note + status + (lead ? ' · ' + ctx.ticker + ' first.'
        : period.value === 'recent' && selected ? '. Last ' + ctx.ticker + ' filing here was ' + selected.filed + '. Choose Full history for details.' : '.')
      save.disabled = !rows.some(e => unread(e, reviewed))
      feed.innerHTML = rows.length ? rows.map(e => item(e, ctx, reviewed, e === lead)).join('')
        : '<p>No filings match this view. Choose Full history to see all included records.</p>'
    }
    tape?.addEventListener('trader-window', () => {
      if (period.value === 'window') draw()
    }, {signal: view.listener.signal})
    root.ownerDocument.defaultView.addEventListener('storage', event => {
      if (event.key !== key && event.key !== null) return
      try {
        const incoming = JSON.parse(event.newValue)
        reviewed = incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? incoming : {}
        draw()
      } catch { /* Ignore malformed history in another tab. */ }
    }, {signal: view.listener.signal})
    scope.onchange = period.onchange = () => draw()
    save.onclick = () => {
      try {
        const latestReview = JSON.parse(localStorage.getItem(key))
        const next = {...latestReview, ...Object.fromEntries(rows.map(e => [e.id, signature(e)]))}
        localStorage.setItem(key, JSON.stringify(next))
        reviewed = next
        draw('Review saved. ')
      } catch { draw('Review could not be saved. Browser storage is unavailable. ') }
    }
    feed.onclick = ev => {
      const button = ev.target.closest('[data-issuer]')
      if (button) ctx.select(button.dataset.issuer)
    }
    draw()
  }

  const api = {render, collect, signature, unread}
  if (typeof module !== 'undefined') module.exports = api
  if (typeof window !== 'undefined') window.TraderEvents = api
})()
