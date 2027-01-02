'use strict'
;(() => {
  const $ = (id) => document.getElementById(id)
  const T = Treasury
  const names = {
    funding: {
      face: 'Face value ($m)',
      issue: 'Offer ($ per $100)',
      coupon: 'Dividend (%/yr)',
      yieldPct: 'Cash yield (%/yr)',
    },
    reserves: {
      floor: 'Cash floor ($m)',
      fee: 'Issue fee (%)',
      reservePct: 'Dividend reserve (%)',
    },
    rules: {
      gate: 'When to sell STRC',
      high: 'Max. dip from high (%)',
      minIssue: 'Min. offer ($)',
      step: 'Scheduled purchases',
      months: 'Term (months)',
      dip: 'Double buys at drop (%)',
    },
    buyback: {
      prefDiscount: 'Pref. discount (%)',
      commonDiscount: 'NAV discount (%)',
      prefMark: 'Pref. quote ($)',
      commonMark: 'Common (% NAV)',
      friction: 'Cost + impact (%)',
    },
    opening: {
      spot: 'BTC price ($)',
      assets: 'BTC value ($m)',
      cash: 'Cash ($m)',
      senior: 'Senior claims ($m)',
      shares: 'Shares (m)',
    },
    simulation: { drift: 'Annual growth (%)', vol: 'Annual volatility (%)', seed: 'Random seed' },
  }
  const choices = {
    gate: [
      [0, 'Always issue'],
      [1, 'Near high + min. offer'],
    ],
    step: [
      [1, 'Monthly'],
      [3, 'Quarterly'],
    ],
  }
  function option(value, text, selected = false) {
    return '<option value="' + value + '" ' + (selected ? 'selected' : '') + '>' + text + '</option>'
  }
  for (const [group, inputs] of Object.entries(names)) {
    $(group).innerHTML = Object.entries(inputs)
      .map(([k, label]) => {
        const [min, max] = T.bounds[k]
        const control = choices[k]
          ? '<select id="' + k + '">' + choices[k].map(([v, l]) => option(v, l)).join('') + '</select>'
          : '<input required type="number" id="' +
            k +
            '" step="' +
            (['seed', 'months'].includes(k) ? 1 : 'any') +
            '" min="' +
            min +
            '" max="' +
            max +
            '" value="' +
            T.defaults[k] +
            '">'
        return '<label>' + label + control + '</label>'
      })
      .join('')
  }
  const monthLabel = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
  const date = (i) => monthLabel.format(Date.UTC(2020, 4 + i, 1))
  for (let i = btcReturns.length - 24; i >= 12; i--)
    $('start').insertAdjacentHTML('beforeend', option(i, date(i), i === 18))
  const requested = new URLSearchParams(location.search).get('start')
  if (Array.from($('start').options).some((o) => o.value === requested)) $('start').value = requested
  const labels = [
    'No raise',
    'Buy now',
    '12-month plan',
    '24-month plan',
    'Buy more on dips',
    'BTC and buybacks',
  ]
  const subjects = [
    'Skipping the raise',
    '',
    'Buying over 12 months',
    'Buying over 24 months',
    'Buying more on dips',
    'Combining BTC and buybacks',
  ]
  const strategies = [
    'Skip the raise',
    '',
    'Buy over 12 months',
    'Buy over 24 months',
    'Buy more on dips',
    'BTC and buybacks',
  ]
  $('pick').innerHTML = strategies.map((l, i) => (l ? option(i, l, i === 3) : '')).join('')
  const formats = [0, 1, 2].map(
    (d) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }),
  )
  const num = (v, d = 2) => (v == null ? '—' : formats[d].format(v))
  const tick = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 5 })
  const money = (v, d = 2) => (v == null ? '—' : (v < 0 ? '−$' : '$') + num(Math.abs(v), d))
  const delta = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + money(v))
  const table = (id, heads, rows, active = -1) => {
    $(id).innerHTML =
      '<thead><tr>' +
      heads.map((h) => '<th scope="col">' + h + '</th>').join('') +
      '</tr></thead><tbody>' +
      rows
        .map(
          ([label, ...cells], i) =>
            '<tr class="' +
            (i === active ? 'selected' : '') +
            '"><th scope="row">' +
            label +
            '</th>' +
            cells.map((x) => '<td>' + x + '</td>').join('') +
            '</tr>',
        )
        .join('') +
      '</tbody>'
  }
  function explainResult(row, now, c, stats) {
    const diff = row.nav - now.nav
    const id = row.id
    let title, explanation
    if (!now.issued) {
      title = 'Raise skipped. All strategies follow the no-raise path.'
      const reason = []
      if (c.issue < c.minIssue)
        reason.push('The ' + money(c.issue) + ' offer was below the ' + money(c.minIssue) + ' minimum.')
      if (c.spot < state.high * (1 - c.high / 100) - 1e-8)
        reason.push(
          'BTC was ' +
            num((1 - c.spot / state.high) * 100, 1) +
            '% below its high, outside your ' +
            c.high +
            '% limit.',
        )
      explanation =
        reason.join(' ') + ' Change the start month or the rule under Timing & purchase rules.'
    } else if (row.failed || now.failed) {
      title = 'The treasury ran out of spendable cash.'
      explanation =
        [row, now]
          .filter((r) => r.failed)
          .map(
            (r) =>
              labels[r.id] +
              ' fell ' +
              money(r.shortfall) +
              'm short of the cash floor in month ' +
              r.failed +
              '.',
          )
          .join(' ') + ' Try a smaller raise or more opening cash.'
    } else {
      const direction = diff > 0 ? 'more' : 'less'
      title =
        subjects[id] +
        (Math.abs(diff) < 0.005
          ? ' finished within one cent per share of buying now.'
          : ' left ' + money(Math.abs(diff)) + ' ' + direction + ' per share than buying now.')
      const values =
        'Ending net asset value (NAV) was ' +
        money(row.nav) +
        ' per common share versus ' +
        money(now.nav) +
        ' with an upfront purchase. '
      let reason = ''
      if (!id)
        reason =
          'Skipping the raise avoided ' +
          money(now.paid, 1) +
          'm in dividends and the new preferred claim.'
      else if (!now.deployable)
        reason = 'All proceeds were reserved for dividends, leaving nothing to invest.'
      else if (id === 5)
        reason =
          'The treasury spent ' +
          money(
            row.ledger.reduce((t, p) => t + p.prefCash + p.commonCash, 0),
            1,
          ) +
          'm on buybacks and ' +
          money(row.cost, 1) +
          'm on Bitcoin.'
      else if (id === 4)
        reason =
          'The plan doubled scheduled orders when BTC was at least ' +
          c.dip +
          '% below its running high, subject to available cash.'
      else if (row.avg != null && now.avg != null)
        reason =
          'The ' +
          (c.step === 1 ? 'monthly' : 'quarterly') +
          ' plan paid an average of ' +
          money(row.avg, 0) +
          ' per BTC versus ' +
          money(now.avg, 0) +
          ' upfront.'
      explanation = values + reason
    }
    $('headline').textContent = title
    $('scenario').textContent = state.sim
      ? 'Synthetic BTC and financing · seed ' + c.seed
      : state.period + ' · synthetic financing'
    $('explain').textContent = explanation
    const context = $('context')
    context.textContent = stats
      ? stats.n
        ? 'Ahead of buying now in ' + stats.wins + ' of ' + stats.n + ' overlapping periods. '
        : 'No completed pairs met the issue rule. '
      : 'Synthetic BTC path with a fixed ending price. Changing the seed changes the route to that price.'
    if (stats) {
      const a = document.createElement('a')
      a.href = '#history'
      a.textContent = 'See the breakdown'
      context.append(a)
    }
  }
  // The historical sweep depends on the assumptions and fixed returns, not the viewed plan or month.
  let lastSweep
  function historyStats(c) {
    if (!lastSweep || Object.keys(c).some((k) => c[k] !== lastSweep.config[k]))
      lastSweep = { config: c, rows: T.rolling(c, btcReturns) }
    return lastSweep.rows
  }
  let state
  function chart() {
    if (!state) return
    const { row, now } = state
    const k = $('metric').value
    const fmt = (v) =>
      k === 'nav'
        ? money(v)
        : k === 'price'
          ? money(v, 0)
          : k === 'cash'
            ? money(v, 1) + 'm'
            : num(v, k === 'coins' ? 2 : 0)
    const series = k === 'price' ? [state.rows[0]] : [row, now]
    const values = series.flatMap((r) => r.ledger.map((p) => p[k]))
    const lo = Math.min(...values),
      hi = Math.max(...values)
    const span = Math.max(hi - lo, Math.abs(hi) * 0.002, 0.00001)
    const unit = 10 ** Math.floor(Math.log10(span / 4))
    const interval = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((n) => unit * n).find((n) => n * 4 >= span)
    const min = Math.floor(lo / interval) * interval
    const count = Math.max(1, Math.ceil((hi - min) / interval))
    const max = min + count * interval
    const width = $('chart').clientWidth,
      height = width < 400 ? 188 : 235
    const left = width < 400 ? 56 : 82
    const x = (i) => left + ((width - left - 7) * i) / 24
    const y = (v) => 14 + ((height - 42) * (max - v)) / (max - min)
    let svg = ''
    for (let i = 0; i <= count; i++) {
      const v = min + interval * i
      svg +=
        '<path stroke="var(--field-rule)" d="M' +
        left +
        ' ' +
        y(v) +
        'H' +
        width +
        '"/><text text-anchor="end" x="' +
        (left - 7) +
        '" y="' +
        (y(v) + 4) +
        '">' +
        tick.format(Math.abs(v) < interval * 1e-7 ? 0 : v) +
        '</text>'
    }
    for (let i = 0; i <= 4; i++) {
      svg +=
        '<text text-anchor="middle" x="' + x(i * 6) + '" y="' + (height - 6) + '">' + i * 6 + '</text>'
    }
    svg += '<path id="month-guide" stroke="var(--field-muted)" opacity=".6"/>'
    series.forEach((r, i) => {
      const stroke = i ? 'var(--metal)' : 'var(--signal)'
      svg +=
        '<polyline fill="none" stroke="' +
        stroke +
        '" stroke-width="2.5" ' +
        (i ? 'stroke-dasharray="6 4"' : '') +
        ' points="' +
        r.ledger.map((p) => x(p.m) + ',' + y(p[k])).join(' ') +
        '"/>'
      svg += '<circle r="4" fill="' + stroke + '"/>'
    })
    $('chart').innerHTML =
      '<svg role="img" aria-label="Synthetic financing, ' +
      $('metric').selectedOptions[0].text +
      ' over months 0 to 24. ' +
      series
        .map(
          (r) =>
            (k === 'price' ? 'BTC' : labels[r.id]) +
            (r.failed ? ' stopped at month ' + r.failed : ' ended at ' + fmt(r.ledger[24][k])),
        )
        .join('. ') +
      '. Inspect values with the slider." viewBox="0 0 ' +
      width +
      ' ' +
      height +
      '">' +
      svg +
      '</svg>'
    $('window').textContent = k === 'price' ? 'Both plans use this BTC path' : 'Month by month'
    $('legend').setAttribute('aria-live', 'polite')
    const guide = $('month-guide')
    const markers = $('chart').querySelectorAll('circle')
    const lines = $('chart').querySelectorAll('polyline')
    // Keep the scales and lines until the metric, scenario or chart size changes.
    function inspectMonth() {
      const m = +$('month').value
      guide.setAttribute('d', 'M' + x(m) + ' 10V' + (height - 25))
      const cursor = m + ' / 24' + (state.sim ? '' : ' · ' + date(state.start + m))
      $('cursor').value = cursor
      $('month').setAttribute('aria-valuetext', cursor)
      $('legend').innerHTML = series
        .map((r, i) => {
          const point = r.ledger[m]
          const marker = markers[i]
          if (point) {
            if (!marker.isConnected) lines[i].after(marker)
            marker.setAttribute('cx', x(m))
            marker.setAttribute('cy', y(point[k]))
          } else marker.remove()
          const name = k === 'price' ? 'Rebased BTC price' : labels[r.id]
          return '<span>' + name + ' · ' + (point ? fmt(point[k]) : 'Stopped') + '</span>'
        })
        .join('')
    }
    state.axis = { left, width, inspectMonth }
    inspectMonth()
  }
  function render() {
    const sim = $('path').value === 'synthetic'
    $('simulation').hidden = !sim
    $('period').hidden = $('examples').hidden = sim
    for (const b of $('examples').querySelectorAll('button'))
      b.setAttribute('aria-pressed', b.dataset.start === $('start').value)
    for (const k of ['minIssue', 'high']) $(k).parentElement.hidden = $('gate').value === '0'
    for (const input of document.querySelectorAll('[aria-invalid]')) {
      input.removeAttribute('aria-invalid')
      input.removeAttribute('aria-describedby')
    }
    let field
    const c = { ...T.defaults }
    try {
      for (const [group, inputs] of Object.entries(names)) {
        if (!sim && group === 'simulation') continue
        for (const [k, label] of Object.entries(inputs)) {
          const el = $(k)
          if (el.parentElement.hidden) continue
          field = el
          if (!el.validity.valid)
            throw Error(
              label +
                ' requires ' +
                (el.step === '1' ? 'a whole number' : 'a number') +
                ' from ' +
                el.min +
                ' to ' +
                el.max +
                '.',
            )
          c[k] = Number(el.value)
        }
      }
      if (c.floor > c.cash) field = $('floor')
      else if (c.assets + c.cash <= c.senior) field = $('senior')
      T.validate(c)
    } catch (e) {
      state = null
      field.setAttribute('aria-invalid', 'true')
      field.setAttribute('aria-describedby', 'error')
      field.closest('label').after($('error'))
      $('error').textContent =
        field.id === 'floor' && c.floor > c.cash
          ? 'Use a floor of ' + money(c.cash) + 'm or less, or increase opening cash.'
          : e.message
      $('basis').textContent = 'Correct the highlighted input to update the comparison.'
      $('error').hidden = false
      const group = field.closest('details')
      if (group) group.open = true
      $('output').hidden = $('more').hidden = true
      return
    }
    $('error').hidden = true
    $('output').hidden = $('more').hidden = false
    $('history').hidden = sim
    const start = +$('start').value,
      id = +$('pick').value
    const path = sim ? T.synthetic(c) : T.historical(btcReturns, start, c.spot)
    const rows = T.compare(c, path),
      row = rows[id],
      now = rows[1]
    const period = sim ? 'Synthetic BTC · seed ' + c.seed : date(start) + ' – ' + date(start + 24)
    state = { c, rows, row, now, period, high: path.high, sim, start }
    const rolling = sim ? null : historyStats(c)
    explainResult(row, now, c, rolling?.[id])
    chart()
    $('basis').textContent =
      (c.gate
        ? 'BTC starts ' +
          num((1 - c.spot / path.high) * 100, 1) +
          '% below the high. Offer ' +
          money(c.issue) +
          '. '
        : '') +
      (now.issued
        ? money(now.net, 1) +
          'm after fees. ' +
          (c.reservePct ? money(now.deployable, 1) + 'm available for trades. ' : '')
        : 'The issue rule failed. All policies follow the no-raise balance.') +
      ' BTC starts at ' +
      money(c.spot, 0) +
      '. ' +
      (sim ? 'Illustrative path with fixed end growth.' : 'Only monthly BTC returns are historical.')
    const h = T.hurdles(c)
    $('par').innerHTML = !now.issued
      ? 'No issuance.'
      : '<strong>' +
        money(Math.abs(h.drag), 2) +
        'm ' +
        (h.drag >= 0 ? 'cost' : 'gain') +
        '</strong><p>Separate 12-month test with all net proceeds held for dividends. Cost equals dividends less interest. ' +
        (h.parChange == null
          ? 'Proceeds exhausted.'
          : 'To cover the preferred face value if BTC rebounds immediately to its opening price, pay at most ' +
            money(c.spot * (1 + h.parChange / 100)) +
            ' per BTC (' +
            num(h.parChange) +
            '% from the start).') +
        '</p>'
    const target = T.breakEven(row, now)
    $('hurdle').innerHTML =
      target == null
        ? 'No positive break-even price for this comparison.'
        : '<strong>' +
          money(target) +
          '</strong><p>Modeled average ' +
          money(row.avg) +
          '. This all-in price would match immediate NAV per share with all other cash flows fixed.</p>'
    const heads = [
      'Strategy',
      'NAV / share',
      'vs buy now',
      'vs no raise',
      'Net sats / share',
      'Avg. BTC cost',
      'BTC bought',
      'BTC sold',
      'Dividends ($m)',
      'Interest ($m)',
      'Pref. retired ($m)',
      'Common spend ($m)',
      'Runway (mo)',
      'Max drawdown',
    ]
    table(
      'results',
      heads,
      rows.map((r) => {
        const name =
          r.id === 1
            ? 'Buy now'
            : '<button data-id="' +
              r.id +
              '" aria-pressed="' +
              (id === r.id) +
              '">' +
              labels[r.id] +
              '</button>'
        if (r.failed) return [name, 'Stopped M' + r.failed, ...Array(heads.length - 2).fill('—')]
        return [
          name,
          money(r.nav),
          delta(now.failed ? null : r.nav - now.nav),
          delta(r.nav - rows[0].nav),
          num(r.sats, 0),
          money(r.avg),
          num(r.bought),
          num(r.sold),
          num(r.paid),
          num(r.earned),
          num(r.retired),
          num(r.repurchased),
          num(r.runway, 1),
          num(r.drawdown, 1) + '%',
        ]
      }),
      id,
    )
    $('exception').textContent =
      rows
        .map((r) =>
          r.failed
            ? labels[r.id] +
              ' missed the floor by ' +
              money(r.shortfall) +
              'm at month ' +
              r.failed +
              '.'
            : r.sold
              ? labels[r.id] + ' sold BTC for cash.'
              : '',
        )
        .filter(Boolean)
        .join(' ') +
      ' A dash means unavailable or no dividend obligation. Negative common NAV can produce drawdowns above 100%.'
    if (!sim) {
      $('rolling').textContent =
        'Across 85 overlapping periods, higher and lower count how often each strategy ended with more or less NAV per share than buying now. The median shows the typical gap per share. We exclude skipped raises and cash shortfalls. All financing is synthetic.'
      table(
        'cohorts',
        ['Strategy', 'Compared', 'Higher', 'Lower', 'Tied', 'Median', 'Skipped', 'Failed'],
        rolling.map((r, i) => [
          labels[i],
          r.n,
          r.wins,
          r.losses,
          r.ties,
          delta(r.median),
          r.skipped,
          r.failed,
        ]),
        id,
      )
    }
    $('ledgerTitle').textContent = labels[id] + ' · synthetic monthly ledger'
    table(
      'ledger',
      [
        'Month',
        'BTC price',
        'BTC bought',
        'BTC sold',
        'Total cash',
        'Set aside',
        'Interest',
        'Dividends',
        'Pref. spend',
        'Common spend',
        'BTC held',
        'Pref. face',
        'Shares',
        'NAV / share',
      ],
      row.ledger.map((p) => [
        p.m,
        money(p.price),
        num(p.buy),
        num(p.sale),
        num(p.cash),
        num(p.reserve),
        num(p.income),
        num(p.dividend),
        num(p.prefCash),
        num(p.commonCash),
        num(p.coins),
        num(p.pref),
        num(p.shares),
        money(p.nav),
      ]),
    )
  }
  $('download').onclick = () => {
    const { rows, c, period, high } = state
    const fields = Object.keys(rows[0].ledger[0])
    const lines = [
      [
        'synthetic_financing',
        'btc_path',
        'initial_high',
        'rule',
        'issued',
        'failed_month',
        'shortfall_m',
        ...Object.keys(c).map((k) => 'input_' + k),
        ...fields,
      ],
    ]
    for (const r of rows)
      for (const p of r.ledger)
        lines.push([
          'yes',
          period,
          high,
          T.labels[r.id],
          r.issued,
          r.failed,
          r.shortfall,
          ...Object.values(c),
          ...fields.map((k) => p[k]),
        ])
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([lines.map((l) => l.join(',')).join('\r\n')], { type: 'text/csv' }),
    )
    link.download = 'synthetic-treasury.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  $('results').onclick = (e) => {
    const id = e.target.dataset.id
    if (!id) return
    $('pick').value = id
    if ($('metric').value === 'price') $('metric').value = 'nav'
    render()
    $('answer').focus({ preventScroll: true })
    $('answer').scrollIntoView({ block: 'start' })
  }
  $('examples').onclick = (e) => {
    if (!e.target.dataset.start) return
    $('start').value = e.target.dataset.start
    render()
  }
  function inspect(e) {
    if (!state?.axis) return
    const { left, width } = state.axis
    const fraction = (e.clientX - $('chart').getBoundingClientRect().left - left) / (width - left - 7)
    $('month').value = Math.round(24 * fraction)
    state.axis.inspectMonth()
  }
  $('chart').onpointerdown = (e) => {
    $('chart').setPointerCapture(e.pointerId)
    inspect(e)
  }
  $('chart').onpointermove = (e) => {
    if ($('chart').hasPointerCapture(e.pointerId)) inspect(e)
  }
  $('settings').oninput = (e) => {
    if (e.target.id === 'month') state?.axis.inspectMonth()
    else if (e.target.id === 'metric') chart()
    else render()
  }
  $('settings').onreset = () => {
    $('expanded').checked = false
    for (const panel of document.querySelectorAll('#settings details, details.sheet')) panel.open = false
    setTimeout(render)
  }
  $('settings').onsubmit = (e) => e.preventDefault()
  new ResizeObserver(chart).observe($('chart'))
  render()
})()
