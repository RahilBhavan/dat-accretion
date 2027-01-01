'use strict'
const sample = '@SAMPLE@'
const licenses = '@LICENSES@'
const fields = '@FIELDS@'.split(',')
const $ = (id) => document.getElementById(id)
const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
const num = (x, d = 2) =>
  x == null || !Number.isFinite(x) ? '—' : x.toLocaleString('en-US', { maximumFractionDigits: d })
const cash = (x) =>
  x == null
    ? '—'
    : (x < 0 ? '−' : '') +
      '$' +
      (x !== 0 && Math.abs(x) < 0.000001
        ? Math.abs(x).toExponential(3)
        : num(Math.abs(x), Math.abs(x) < 1 ? 6 : 2))
const short = (x) =>
  (x < 0 ? '−' : '') +
  '$' +
  Math.abs(x).toLocaleString('en-US', { notation: 'compact', maximumSignificantDigits: 4 })
const pct = (n) => (n == null ? '—' : (n > 0 ? '+' : '') + num(n) + '%')
const change = (a, b) => (a > 0 ? (b / a - 1) * 100 : null)
const sum = (r) => r.units * r.token_usd + r.cash_usd - r.debt_usd - r.preferred_usd
const group = (r) => (r.units / r.shares) * 1000000
const ratio = (r) => (sum(r) > 0 ? (r.share_usd * r.shares) / sum(r) : null)
function check(ok, msg) {
  if (!ok) throw Error(msg)
}
function csvRows(text) {
  const rows = []
  let row = [],
    word = '',
    quoted = false,
    closed = false
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n'
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          word += '"'
          i++
        } else {
          quoted = false
          closed = true
        }
      } else word += c
      continue
    }
    if (c === ',' || c === '\n' || c === '\r') {
      row.push(word.trim())
      word = ''
      closed = false
      check(row.length <= fields.length, 'Too many CSV columns. Use the example headers.')
      if (c !== ',') {
        if (row.length > 1 || row[0]) rows.push(row)
        row = []
        if (c === '\r' && text[i + 1] === '\n') i++
        check(rows.length <= 10001, 'Use at most 10,000 observations.')
      }
    } else if (c === '"' && !word && !closed) quoted = true
    else {
      check(!closed && c !== '"', 'Malformed CSV quotation.')
      word += c
    }
  }
  check(!quoted, 'Close the quoted CSV field.')
  return rows
}
function readSeries(text) {
  const [header, ...records] = csvRows(text.replace(/^\uFEFF/, ''))
  check(
    header?.length === fields.length && fields.every((f) => header.includes(f)),
    'Use the headers from Example CSV. All twelve columns are required.',
  )
  check(records.length, 'Add at least one observation.')
  const issuers = new Map()
  const seen = new Set()
  for (const [i, row] of records.entries()) {
    const label = 'Record ' + (i + 1) + '. '
    check(
      row.length === fields.length && row.every((v) => v && v.length < 2048),
      label + 'Supply all fields, including zeros where known.',
    )
    const r = Object.fromEntries(header.map((k, j) => [k, row[j]]))
    r.original = fields.map((f) => r[f])
    check(
      /^[A-Za-z0-9][A-Za-z0-9._-]{0,23}$/.test(r.key) &&
        /^[A-Za-z0-9]{1,16}$/.test(r.asset) &&
        r.name.length <= 120,
      label + 'Check the issuer key, name and asset symbol.',
    )
    check(
      /^\d{4}-\d\d-\d\d$/.test(r.date) &&
        Number.isFinite(Date.parse(r.date)) &&
        new Date(r.date).toISOString().slice(0, 10) === r.date,
      label + 'Enter a valid YYYY-MM-DD date.',
    )
    for (const field of fields.slice(4, 11)) {
      check(
        /^\d+(\.\d{1,12})?$/.test(r[field]) && +r[field] <= Number.MAX_SAFE_INTEGER,
        label + 'Check ' + field + '. Use a nonnegative decimal without separators.',
      )
      r[field] = Number(r[field])
    }
    check(
      r.shares > 0 && r.token_usd > 0 && r.share_usd > 0,
      label + 'Shares and both prices must be positive.',
    )
    check(!seen.has(r.key + '|' + r.date), label + 'Duplicate issuer and date.')
    seen.add(r.key + '|' + r.date)
    if (!issuers.has(r.key)) issuers.set(r.key, [])
    const history = issuers.get(r.key)
    check(
      !history.length || (history[0].asset === r.asset && history[0].name === r.name),
      label + 'Keep the name and asset constant for each issuer.',
    )
    history.push(r)
  }
  for (const series of issuers.values()) series.sort((a, b) => a.date.localeCompare(b.date))
  return issuers
}
function dialog(title, copy) {
  $('dt').textContent = title
  $('copy').innerHTML = copy
  $('dialog').showModal()
}
$('dialog').onclose = () => {
  $('copy').replaceChildren()
  $('dt').textContent = ''
}
$('close').onclick = () => $('dialog').close()
$('licenses').onclick = () => dialog('Software and font licenses', '<pre>' + esc(licenses) + '</pre>')
$('help').onclick = () =>
  dialog(
    'Open your own research',
    '<p>Choose <b>Example CSV</b> to get a template. Replace its rows with one observation per company and date, then choose <b>Open data</b>. Use one token and a consistent diluted share basis for each company.</p><p>Enter prices and claims in USD, using plain decimal numbers. Supply a source for each observation. Use zero only for known zeros. Do not count converted debt twice. Dates are observations, not publication dates.</p><p>Alternatively, open a single JSON report from DAT Research to search its evidence and read its methodology. Extract individual files from a ZIP first.</p><p>Limit files to 10 MiB and 10,000 rows. All processing takes place here. Imported values are unverified. Reset or reload to clear them.</p>',
  )
function download(name, body, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
$('sample').onclick = () => download('synthetic-example.csv', sample)
$('print').onclick = () => window.print()
$('open').onclick = () => $('file').click()
function csvCell(v) {
  let s = String(v ?? '')
  if (/^\s*[=+@-]/.test(s) && typeof v !== 'number') s = "'" + s
  return '"' + s.replaceAll('"', '""') + '"'
}
function exportRows(name, cols, rows) {
  download(name, [cols, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n')
}
function metrics(items) {
  return (
    '<div class="metrics">' +
    items
      .map(
        ([label, value, note]) =>
          '<div><small>' +
          esc(label) +
          '</small><strong>' +
          esc(value) +
          '</strong><small>' +
          esc(note) +
          '</small></div>',
      )
      .join('') +
    '</div>'
  )
}
function line(k, v, em = false) {
  return (
    '<div class="line ' + (em ? 'strong' : '') + '"><span>' + esc(k) + '</span><b>' + esc(v) + '</b></div>'
  )
}
function table(cols, rows) {
  return (
    '<div class="scroll" tabindex="0"><table><thead><tr>' +
    cols.map((c) => '<th scope="col">' + esc(c.replaceAll('_', ' ')) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows
      .map(
        (row) =>
          '<tr>' +
          row
            .map(
              (v) =>
                '<td class="' +
                (String(v).length > 38 ? 'long' : typeof v === 'number' ? 'num' : '') +
                '">' +
                esc(v ?? '—') +
                '</td>',
            )
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  )
}
function chart(rows) {
  const base = rows[0]
  if (rows.length < 2 || !base.units)
    return '<p>Growth needs two observations and positive opening holdings.</p>'
  const width = Math.max(245, $('plot').clientWidth)
  const height = 226,
    left = 54,
    right = width - 16
  const dates = rows.map((r) => Date.parse(r.date))
  const x = (i) => left + ((dates[i] - dates[0]) / (dates.at(-1) - dates[0])) * (right - left)
  const series = [
    rows.map((r) => change(base.units, r.units)),
    rows.map((r) => change(group(base), group(r))),
  ]
  const low = Math.min(0, ...series.flat()),
    high = Math.max(0, ...series.flat())
  const step = Math.max(0.01, (high - low) / 4)
  const scale = 10 ** Math.floor(Math.log10(step))
  const tick = ([1, 2, 2.5, 5, 10].find((n) => n * scale >= step) ?? 10) * scale
  const start = Math.floor(low / tick) * tick,
    end = Math.max(start + tick, Math.ceil(high / tick) * tick)
  const y = (v) => height - 34 - ((v - start) / (end - start)) * (height - 51)
  let svg =
    '<svg class="chart" role="img" aria-label="Percentage change in holdings and units per share since the first observation. Exact inputs are in the table below." viewBox="0 0 ' +
    width +
    ' ' +
    height +
    '">'
  for (let i = 0; i <= Math.round((end - start) / tick); i++) {
    const v = start + i * tick,
      pos = y(v)
    const label = Math.abs(v) > 9999 ? v.toExponential(1) : num(v, 3)
    svg +=
      '<path d="M' +
      left +
      ' ' +
      pos +
      ' H' +
      right +
      '" stroke="' +
      (Math.abs(v) < 1e-8 ? '#9bacc0' : '#e4eaf0') +
      '"/><text text-anchor="end" x="' +
      (left - 8) +
      '" y="' +
      (pos + 4) +
      '">' +
      label +
      '%</text>'
  }
  let last = -Infinity
  for (let i = 0; i < rows.length; i++) {
    let px = x(i)
    if (i !== rows.length - 1 && (px - last < 98 || right - px < 112)) continue
    last = px
    svg +=
      '<text text-anchor="' +
      (i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'middle') +
      '" x="' +
      px +
      '" y="' +
      (height - 7) +
      '">' +
      rows[i].date +
      '</text>'
  }
  series.forEach((values, j) => {
    const color = j ? '#ad541d' : '#165ba8'
    svg +=
      '<polyline fill="none" stroke="' +
      color +
      '" stroke-width="2.6" ' +
      (j ? 'stroke-dasharray="7 4"' : '') +
      ' points="' +
      values.map((v, i) => x(i) + ',' + y(v)).join(' ') +
      '"/>'
    values.forEach((v, i) => {
      if (values.length <= 50 || i === values.length - 1)
        svg +=
          '<circle cx="' +
          x(i) +
          '" cy="' +
          y(v) +
          '" r="3.6" fill="' +
          color +
          '" stroke="white"><title>' +
          rows[i].date +
          ' · ' +
          pct(v) +
          '</title></circle>'
    })
  })
  return svg + '</svg>'
}
let currentRows = []
function resize() {
  if ($('plot')) $('plot').innerHTML = chart(currentRows)
}
window.addEventListener('resize', resize)
function showSeries(issuers, synthetic/*@LABEL_ARG@*/) {
  const label = /*@LABEL@*/synthetic ? 'Synthetic example' : 'Imported CSV'
  $('mode').textContent = label
  $('title').textContent = 'Treasury analysis'
  $('subtitle').textContent = 'Compare balance growth, dilution and the value left for common shareholders.'
  $('workspace').innerHTML =
    '<div class="layout"><aside><div><h3>Issuers · ' +
    issuers.size +
    '</h3><input type="search" id="find" aria-label="Find an issuer" placeholder="Filter issuers"></div><nav class="companies" aria-label="Issuers" id="issuers"></nav></aside><div class="stack" id="analysis"></div></div>'
  let key = /*@DEFAULT@*/issuers.keys().next().value
  function list() {
    const q = $('find').value.toLowerCase()
    $('issuers').innerHTML =
      Array.from(issuers, ([id, history]) => {
        const r = history.at(-1)
        return (id + ' ' + r.name + ' ' + r.asset).toLowerCase().includes(q)
          ? '<button class="company" data-key="' +
              esc(id) +
              '" aria-pressed="' +
              (id === key) +
              '"><b>' +
              esc(id) +
              '</b><span>' +
              esc(r.asset) +
              '</span><small>' +
              esc(r.name) +
              '</small></button>'
          : ''
      }).join('') || '<div class="muted">No matching issuers.</div>'
  }
  $('find').oninput = list
  $('issuers').onclick = (e) => {
    const button = e.target.closest('[data-key]')
    if (!button) return
    key = button.dataset.key
    for (const b of $('issuers').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b === button))
    draw()
  }
  function draw(day = '') {
    const history = issuers.get(key)
    const rows = history.filter((r) => !day || r.date <= day)
    currentRows = rows
    const r = rows.at(-1),
      first = rows[0],
      nav = sum(r),
      multiple = ratio(r)
    const firstChange = rows.length > 1 ? change(group(first), group(r)) : null
    const cols = [
      'Date',
      'Units',
      'Diluted shares',
      'Units / 1M shares',
      'Token USD',
      'Stock USD',
      'Cash USD',
      'Debt USD',
      'Preferred USD',
      'Source',
    ]
    const data = rows
      .slice()
      .reverse()
      .map((o) => [
        o.date,
        o.units,
        o.shares,
        num(group(o), 8),
        o.token_usd,
        o.share_usd,
        o.cash_usd,
        o.debt_usd,
        o.preferred_usd,
        o.source,
      ])
    $('analysis').innerHTML =
      '<section><div class="row"><h2>' +
      esc(r.name) +
      '</h2><span class="id">' +
      esc(r.key) +
      ' · ' +
      esc(r.asset) +
      '</span><div class="push"></div><label>Through <select id="date">' +
      history
        .slice()
        .reverse()
        .map((h) => '<option ' + (h.date === r.date ? 'selected' : '') + '>' + h.date + '</option>')
        .join('') +
      '</select></label><button id="compare">Compare</button></div>' +
      metrics([
        ['Holdings', num(r.units, 8), r.asset],
        ['Units / 1M shares', num(group(r), 6), pct(firstChange) + ' since start'],
        ['Net treasury NAV', short(nav), cash(nav / r.shares) + ' per share'],
        [
          'Net mNAV',
          multiple === null ? '—' : num(multiple, 3) + '×',
          multiple === null ? 'NAV is not positive' : 'Diluted equity / NAV',
        ],
      ]) +
      '<div class="row"><h3>Growth since ' +
      first.date +
      '</h3><div class="push"></div><div class="legend"><span>Holdings</span><span>Units per share</span></div></div><div id="plot"></div>' +
      '<p>' +
      label +
      ' · ' +
      rows.length +
      ' observations. Lines connect recorded dates. Share counts use the supplied diluted basis.</p></section>' +
      '<div class="grid"><section><h3>Net treasury value</h3><p>' +
      label +
      ' · USD at ' +
      r.date +
      '</p>' +
      line('Token holdings', cash(r.units * r.token_usd)) +
      line('Cash', cash(r.cash_usd)) +
      line('Less debt', cash(-r.debt_usd)) +
      line('Less preferred claims', cash(-r.preferred_usd)) +
      line('Common equity residual', cash(nav), true) +
      '</section>' +
      '<section class="stress"><div class="row"><h3>Token price stress</h3><div class="push"></div><button id="neutral">Reset</button></div><p>Hypothetical · ' +
      label +
      '</p><div class="row"><label for="shock">Price change</label><div class="push"></div><output id="shockLabel" for="shock"></output></div><input type="range" id="shock" min="-100" max="100" step="5" value="-30"><div id="scenario" aria-live="polite"></div></section></div>' +
      '<section id="issuance"></section>' +
      '<details><summary>How the calculations work</summary><p>Units per million shares equals token units divided by diluted shares, multiplied by one million. Each growth line starts at zero percent on the first date. More tokens can still mean fewer tokens per share if the share count grows faster.</p><p>Net treasury NAV equals tokens at the supplied price plus cash, less debt and preferred claims. Other operating assets and liabilities are excluded. Net mNAV divides diluted shares times stock price by positive net treasury NAV. The stress test changes only the token price. It assumes no sales, taxes, financing changes or operating cash flows.</p><p>Values use floating-point arithmetic with rounding for display. Dates do not establish what was public then. These scenarios do not predict market prices.</p></details>' +
      '<section><div class="row"><h3>Observation history</h3><div class="push"></div><button id="export">Export CSV ↓</button></div><p>' +
      label +
      ' · ' +
      esc(r.key) +
      ' · ' +
      esc(r.asset) +
      ' · newest first</p><div id="records"></div></section>'
    $('date').onchange = (e) => {
      draw(e.target.value)
      $('date').focus()
    }
    $('export').onclick = () =>
      exportRows(
        (synthetic ? 'synthetic-' : '') + key + '.csv',
        fields,
        rows.map((o) => o.original),
      )
    function stress() {
      const shock = Number($('shock').value)
      const price = r.token_usd * (1 + shock / 100)
      const stressed = sum({ ...r, token_usd: price })
      $('shockLabel').textContent = pct(shock)
      $('scenario').innerHTML =
        line(r.asset + ' price', cash(price)) +
        line('Net treasury NAV', short(stressed)) +
        line('NAV per diluted share', cash(stressed / r.shares), true)
    }
    $('shock').oninput = stress
    $('neutral').onclick = () => {
      $('shock').value = 0
      stress()
    }
    stress()
    resize()
    paginate(cols, data)
    financing(r, label)/*@LESSON@*/
    $('compare').onclick = () => comparison(issuers, r, label)
  }
  list()
  draw()
}
function comparison(issuers, selected, label) {
  const rows = []
  for (const [id, records] of issuers) {
    const r = records.find((entry) => entry.date === selected.date)
    if (!r) continue
    rows.push([
      id,
      r.asset,
      num(group(r), 6),
      cash(sum(r) / r.shares),
      ratio(r) == null ? '—' : num(ratio(r), 3) + '×',
      r.source,
    ])
  }
  dialog(
    'Same-date comparison',
    '<p>' +
      esc(label) +
      ' · ' +
      selected.date +
      ' · ' +
      rows.length +
      ' of ' +
      issuers.size +
      ' issuers</p>' +
      '<p>Only exact observation dates qualify. Compare token units within an asset and check each company’s share basis. An undefined multiple means net NAV was zero or negative.</p>' +
      table(['Issuer', 'Asset', 'Units / 1M shares', 'NAV / share', 'Net mNAV', 'Source'], rows),
  )
}
function financing(r, label) {
  const host = $('issuance')
  host.innerHTML =
    '<h3>Issue stock to buy ' +
    esc(r.asset) +
    '</h3><p>Hypothetical financing · ' +
    label +
    ' · ' +
    r.date +
    '</p>' +
    '<div class="inputs"><label>Gross raise (USD)<input id="raise" type="number" min="0" max="1000000000000000" step="any" required value="10000000"></label>' +
    '<label>Issue price (USD)<input id="issue" type="number" min="0.000000000001" step="any" required value="' +
    r.share_usd +
    '"></label>' +
    '<label>Fee (%)<input id="fee" type="number" min="0" max="99.99" step="any" required value="1"></label></div>' +
    '<div id="effect" aria-live="polite"></div><p>Assumes immediate purchase at ' +
    cash(r.token_usd) +
    ' per token, with no price impact. Only the issuance fee reduces proceeds. Unlike the price stress above, this calculation holds the token price fixed.</p>'
  function recalc() {
    const inputs = [...host.querySelectorAll('input')]
    if (!inputs.every((i) => i.validity.valid && Number.isFinite(i.valueAsNumber))) {
      $('effect').textContent =
        'Enter a nonnegative raise, a positive issue price and a fee from 0 to 99.99%.'
      return
    }
    const [gross, price, fee] = inputs.map((i) => i.valueAsNumber)
    const net = gross * (1 - fee / 100),
      shares = gross / price,
      opening = sum(r) / r.shares
    const after = (sum(r) + net) / (r.shares + shares)
    const delta = after - opening
    const outcome =
      Math.abs(delta) < 1e-12 * Math.max(1, Math.abs(opening))
        ? 'No change'
        : delta > 0
          ? 'Accretive'
          : 'Dilutive'
    $('effect').innerHTML = metrics([
      ['New shares', num(shares, 3), 'At issue price'],
      ['Tokens purchased', num(net / r.token_usd, 6), r.asset + ' after fees'],
      [
        'NAV / share',
        cash(after),
        outcome + ' · ' + (opening > 0 ? pct(change(opening, after)) : cash(delta)),
      ],
      [
        'Break-even price',
        opening > 0 ? cash(opening / (1 - fee / 100)) : '—',
        opening > 0 ? 'Per new share' : 'No positive threshold',
      ],
    ])
  }
  host.oninput = recalc
  recalc()
}
function paginate(cols, rows) {
  let start = 0
  const render = () => {
    $('records').innerHTML =
      (rows.length ? table(cols, rows.slice(start, start + 25)) : '<p>No matching records.</p>') +
      (rows.length > 25
        ? '<div class="row pages"><span>' +
          (start + 1) +
          '–' +
          Math.min(start + 25, rows.length) +
          ' of ' +
          num(rows.length) +
          '</span><div class="push"></div><button id="previous" ' +
          (!start ? 'disabled' : '') +
          '>Previous</button><button id="next" ' +
          (start + 25 >= rows.length ? 'disabled' : '') +
          '>Next</button></div>'
        : '')
    if ($('previous')) {
      $('previous').onclick = () => {
        start -= 25
        render()
        $('records').scrollIntoView()
      }
      $('next').onclick = () => {
        start += 25
        render()
        $('records').scrollIntoView()
      }
    }
  }
  render()
}
function showReport(d) {
  check(
    d &&
      typeof d.title === 'string' &&
      typeof d.scope === 'string' &&
      typeof d.day === 'string' &&
      typeof d.key === 'string' &&
      Array.isArray(d.rows) &&
      d.rows.length === d.total,
    'Choose one DAT Research report JSON with its original metadata.',
  )
  check(d.rows.length <= 10000, 'Use at most 10,000 report rows.')
  const fields = new Set()
  for (const row of d.rows) {
    check(row && typeof row === 'object' && !Array.isArray(row), 'Expected an object for every report row.')
    for (const [key, v] of Object.entries(row)) {
      check(
        v === null || typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v),
        'Expected flat report values.',
      )
      fields.add(key)
    }
  }
  check(fields.size <= 256 && fields.size * d.total <= 500000, 'Choose a smaller report.')
  const cols = ['Row', ...fields]
  const rows = d.rows.map((row, i) => [
    i + 1,
    ...Array.from(fields, (k) => (Object.hasOwn(row, k) ? row[k] : null)),
  ])
  currentRows = []
  $('mode').textContent = 'Imported report'
  $('title').textContent = d.title
  $('subtitle').textContent = (d.key || 'All issuers') + ' · ' + d.day + ' · ' + num(d.total) + ' rows'
  $('workspace').innerHTML =
    '<div class="stack"><section><h2>Scope and limits</h2><p>' +
    esc(d.scope) +
    '</p>' +
    (typeof d.brief === 'string'
      ? '<details><summary>Cited examples</summary><pre>' + esc(d.brief) + '</pre></details>'
      : '') +
    '</section><section><div class="row"><h2>Evidence</h2><div class="push"></div><input type="search" id="filter" placeholder="Filter all columns" aria-label="Filter all columns"><button id="export">Export matches ↓</button></div><p id="count"></p><div id="records"></div></section></div>'
  let filtered = rows
  const filter = () => {
    const q = $('filter').value.toLowerCase().trim()
    filtered = q ? rows.filter((r) => r.join(' ').toLowerCase().includes(q)) : rows
    $('count').textContent =
      num(filtered.length) +
      ' matches · Row numbers refer to the original report. Dashes indicate missing values.'
    $('export').disabled = !filtered.length
    paginate(cols, filtered)
  }
  $('filter').oninput = filter
  $('export').onclick = () => exportRows('report-selection.csv', cols, filtered)
  filter()
}
let revision = 0
function reset() {
  revision++
  $('alert').textContent = ''
  $('alert').hidden = true
  $('reset').hidden = true
  showSeries(readSeries(sample), true)
}
$('reset').onclick = reset
$('file').onchange = async () => {
  const f = $('file').files[0]
  if (!f) return
  $('file').value = ''
  const id = ++revision
  try {
    check(f.size <= 10485760, 'Choose a file up to 10 MiB.')
    const raw = (await f.text()).replace(/^\uFEFF/, '')
    if (id !== revision) return
    check(!raw.includes('\u0000') && !raw.includes('\uFFFD'), 'Use UTF-8 text.')
    if (f.name.toLowerCase().endsWith('.json')) showReport(JSON.parse(raw))
    else showSeries(readSeries(raw), raw.trim() === sample.trim())
    $('reset').hidden = false
    $('alert').hidden = true
  } catch (e) {
    if (id !== revision) return
    $('alert').textContent =
      e instanceof SyntaxError ? 'Invalid JSON. Open an individual report file.' : e.message
    $('alert').hidden = false
  }
}
reset()
