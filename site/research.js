'use strict';
// design-owner: rahil-design. Shared DAT Research controls and filing links.
(() => {
  const M = window.ResearchModel,
    P = window.PlaybookModel;
  const params = new URLSearchParams(location.search);
  const pages = {
    valuation: 'Valuation',
    allocation: 'Capital allocation',
    credit: 'Credit risk',
    preferred: 'Preferreds',
    markets: 'Derivatives',
    report: 'Reports',
  };
  const scenario = ['credit', 'preferred', 'markets'];
  const current = params.get('view'),
    play = location.pathname.endsWith('playbook.html');
  const get = (id) => document.getElementById(id);
  const el = get('study'),
    nav = get('research-nav');
  const esc = (v) =>
    String(v).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const num = (v, n = 2) =>
    Number.isFinite(v)
      ? v.toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n })
      : '–';
  const usd = (v) => (Number.isFinite(v) ? (v < 0 ? '−$' : '$') + num(Math.abs(v)) : '–');
  const mm = (v) => (Number.isFinite(v) ? usd(v / 1e6) + 'M' : '–');
  const pct = (v, n = 1) => (Number.isFinite(v) ? num(v * 100, n) + '%' : '–');
  const x = (v) => (Number.isFinite(v) ? num(v) + '×' : '–');
  const link = (url, label) => `<a href="${esc(url)}">${esc(label)}</a>`;
  const page = (id) => (scenario.includes(id) ? 'playbook.html' : 'fundamentals.html');
  const href = (id, t) => page(id) + '?view=' + id + (t ? '&ticker=' + encodeURIComponent(t) : '');
  const common = ['MSTR', 'BMNR', 'SBET'];
  function navigation(t) {
    const overview = play
      ? 'playbook.html' + (common.includes(t) ? '?firm=' + t : '')
      : 'fundamentals.html' + (t ? '?ticker=' + encodeURIComponent(t) + '#statement' : '');
    nav.innerHTML =
      `<a href="${esc(overview)}" ${!Object.hasOwn(pages, current) ? 'aria-current="page"' : ''}>${play ? 'All scenarios' : 'Overview'}</a>` +
      Object.entries(pages)
        .map(([k, v]) => {
          const supported = ['allocation', 'report'].includes(k) || (common.includes(t) && k !== 'preferred');
          const target = !t || supported ? t : 'MSTR';
          return `<a href="${href(k, target)}" ${current === k ? 'aria-current="page"' : ''}>${v}${target !== t ? ' (MSTR)' : ''}</a>`;
        })
        .join('');
  }
  navigation(params.get('ticker') || params.get('firm'));
  document.addEventListener('issuerchange', event => navigation(event.detail));
  get('sim')?.elements.firm.addEventListener('change', event => navigation(event.target.value));
  if (!Object.hasOwn(pages, current)) return;
  if (play !== scenario.includes(current)) {
    location.replace(page(current) + location.search);
    return;
  }
  window.researchActive = true;
  el.hidden = false;
  document.getElementById('main').classList.add('study-open');
  const embedded = get('dashboard-data');
  const data = embedded ? JSON.parse(embedded.textContent) : null;
  const load = async (file) => (data ? data[file] : fetch(file).then((r) => r.json()));
  const note = (s) => `<p class="r-note">${s}</p>`;
  const heading = (name, description = '') => `<h2>${name}</h2>` + (description ? note(description) : '');
  const stats = (rows) =>
    `<dl class="r-stats">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
  const table = (cols, rows) =>
    `<div class="r-scroll" tabindex="0" role="region" aria-label="${esc(cols.join(', '))}"><table><thead><tr>${cols.map((c) => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows
      .map(
        (row) =>
          `<tr><th scope="row">${row[0]}</th>${row
            .slice(1)
            .map((v) => `<td>${v}</td>`)
            .join('')}</tr>`,
      )
      .join('')}</tbody></table></div>`;
  const detail = (title, html) => `<details><summary>${title}</summary>${html}</details>`;
  const field = (key, label, value, min, max, step = 'any') =>
    `<label>${label}<input type="number" required name="${key}" value="${value}" min="${min}" max="${max}" step="${step}"></label>`;
  const select = (key, label, items, value) =>
    `<label>${label}<select name="${key}">${items
      .map((i) => {
        const [v, text] = Array.isArray(i) ? i : [i, i];
        return `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(text)}</option>`;
      })
      .join('')}</select></label>`;
  const source = (w) =>
    link(w.url, 'Balance ' + w.week_end + ' · filed ' + w.filed) + ' · closes ' + w.price_date;
  const sources = () =>
    note(
      'Inputs · ' +
        link('playbook.json', 'Treasury model') +
        ' · ' +
        link('data/attribution.csv', 'Weekly contributions') +
        ' · ' +
        link('data/prices.csv', 'Prices') +
        ' · ' +
        link('index.html#method', 'Method'),
    );
  const scale = (f) => (f.coin === 'BTC' ? 1e8 : 1000);
  const units = (f) => (f.coin === 'BTC' ? 'sats per share' : 'ETH per 1,000 shares');
  const coins = (v, f) => num(v * scale(f), f.coin === 'BTC' ? 2 : 5);
  const ratio = (a, b) => (Number.isFinite(a) && b > 0 ? a / b : null);
  const last = (f) => f.weeks.at(-1);
  const q3 = 'https://www.sec.gov/Archives/edgar/data/1050446/000105044626000060/mstr-20260930.htm';
  const priceNote =
    'Price changes exclude dividends. Each issuer uses its own balance date. BitMine shares can be estimated and reserves include marketable securities. SharpLink dates are irregular.';
  const seriesNames = {
    issue_common: 'Common issuance',
    est_issuance: 'Estimated issuance',
    buyback_common: 'Common repurchase',
    retire_pref: 'Preferred retirement',
    issue_pref: 'Preferred issuance',
  };
  // Responsive vector plots with a common scale and accessible numeric tables below.
  function plot(labels, series, fmt, reference = null) {
    const width = Math.max(250, el.clientWidth - 40),
      height = 214,
      pad = width < 500 ? 68 : 86;
    const vals = series
      .flatMap((s) => s[1])
      .concat(reference)
      .filter(Number.isFinite);
    if (!vals.length || labels.length < 2) return note('Too few observations to draw a line.');
    const lo = Math.min(...vals),
      hi = Math.max(...vals),
      span = hi - lo || 1;
    const X = (i) => pad + ((width - pad - 12) * i) / (labels.length - 1),
      Y = (v) => 14 + (166 * (hi - v)) / span;
    const ticks = [hi, (hi + lo) / 2, lo];
    const grid = ticks
      .map(
        (v) =>
          `<path class="r-grid" d="M${pad} ${Y(v)} H${width - 12}"/><text x="${pad - 8}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`,
      )
      .join('');
    const lines = series
      .map(([name, list], j) => {
        const d = list
          .map((v, i) =>
            Number.isFinite(v) ? (Number.isFinite(list[i - 1]) ? 'L' : 'M') + X(i) + ' ' + Y(v) : '',
          )
          .join(' ');
        return `<path class="r-line r-${j}" d="${d}"/>`;
      })
      .join('');
    const dates = [0, labels.length - 1]
      .map((i, j) => `<text x="${X(i)}" y="205" text-anchor="${j ? 'end' : 'start'}">${labels[i]}</text>`)
      .join('');
    return `<figure class="r-plot"><figcaption>${series.map(([k, v], i) => `<span><i class="r-${i}"></i>${k} <b>${fmt(v.at(-1))}</b></span>`).join('')}</figcaption>
      <svg role="img" aria-label="${esc(series.map((s) => s[0]).join(' and '))} from ${labels[0]} to ${labels.at(-1)}" viewBox="0 0 ${width} ${height}">${grid}${reference === null ? '' : `<path class="r-ref" d="M${pad} ${Y(reference)} H${width - 12}"/>`}${lines}${dates}</svg></figure>`;
  }
  let book, financial, market, dataHistory, ticker, firm, w;
  const rank = (v, list) =>
    v == null || !list.length ? null : list.filter((n) => n <= v).length / list.length;
  function valuation({ start }) {
    const weeks = firm.weeks.slice(firm.weeks.findIndex((b) => b.week_end === start)),
      a = weeks[0],
      vs = weeks.map(M.valuation),
      v = vs.at(-1);
    const series = vs.map((v) => v.netM),
      valid = series.filter(Number.isFinite);
    return (
      stats([
        ['Net NAV per share', usd(v.nav)],
        ['Net mNAV', x(v.netM)],
        ['Premium percentile', pct(rank(v.netM, valid))],
        ['Implied ' + firm.coin, usd(v.implied)],
      ]) +
      heading('How the market multiple changed', source(w)) +
      plot(
        weeks.map((d) => d.week_end),
        [
          ['Net mNAV', series],
          ['Gross multiple', vs.map((v) => v.grossM)],
        ],
        x,
        1,
      ) +
      note(
        'Each point is a disclosure, equally spaced. The horizontal reference is 1×. The percentile counts positive-NAV observations at or below the latest multiple, including ties.',
      ) +
      table(
        [
          'Company',
          'Balance',
          'Gross multiple',
          'Net mNAV',
          'Premium',
          'Change since ' + a.week_end,
          'Equity less net treasury',
        ],
        common.map((k) => {
          const f = book.firms[k],
            b = last(f),
            z = M.valuation(b),
            first = f.weeks.find((d) => d.week_end >= a.week_end);
          return [
            link(href('valuation', k), k),
            link(b.url, b.week_end),
            x(z.grossM),
            x(z.netM),
            pct(z.netM === null ? null : z.netM - 1),
            first && first !== b && z.netM !== null && first.n > 0
              ? num((z.netM - first.m) * 100, 1) + ' pp · ' + first.week_end
              : '–',
            mm(z.gap),
          ];
        }),
      ) +
      heading('What the stock price implies') +
      note(
        `At ${usd(w.s)} per share, ${ticker} trades ${usd(Math.abs(v.gap / w.S))} ${v.gap >= 0 ? 'above' : 'below'} modeled net backing. Attributing the entire difference to the operating business implies ${mm(v.gap)}. That residual also reflects expected financing costs, future issuance and risk. Alternatively, assigning zero to everything outside the treasury implies ${usd(v.implied)} per ${firm.coin} versus ${usd(w.p)} at the reference close. These are alternative interpretations of the same gap.`,
      ) +
      detail(
        'Inspect the weekly valuation series',
        table(
          [
            'Balance',
            'Close date',
            'Stock',
            'Gross NAV',
            'Net NAV',
            'Gross multiple',
            'Net mNAV',
            'Residual',
          ],
          weeks.map((b, i) => [
            link(b.url, b.week_end),
            b.price_date,
            usd(b.s),
            usd(vs[i].gross),
            usd(vs[i].nav),
            x(vs[i].grossM),
            x(vs[i].netM),
            mm(vs[i].gap),
          ]),
        ),
      ) +
      note(
        'Gross NAV is the coin position per diluted share. Net NAV adds reserves and deducts unconverted claims. The implied coin price holds those claims and the diluted count fixed. ' +
          priceNote,
      ) +
      sources()
    );
  }
  let seven;
  const sevenFormat = (coin, v) => (coin === 'BTC' ? num(v * 1e8, 2) : num(v, 7));
  function weeklyPeer({ from, to, basis }) {
    const { coin, balances, scope, updates, terms } = seven.firms[ticker];
    const { bridge, weekly, net } = window.WeeklySeven;
    const a = balances.find((b) => b.end === from),
      b = balances.find((b) => b.end === to);
    if (!a || !b || a.end >= b.end) return note('Choose an opening balance before the closing balance.');
    const z = bridge(a, b),
      fmt = (v) => sevenFormat(coin, v),
      unit = coin === 'BTC' ? 'sats' : 'SOL';
    const weeks = weekly(seven, ticker, basis);
    const ref = (d) => link(d.url, d.end) + (d.support ? ' · ' + link(d.support, 'Units') : '');
    const other =
      ticker === 'DFDV' ? 'Pledged collateral' : ticker === 'ASST' ? 'STRC fair value' : 'Other reserves';
    const valueRows = [
      ['Opening estimate', z.start],
      ['Coin price effect', z.priceEffect],
      ['Coin balance', z.units],
      ['Cash', z.cash],
      [other, z.other],
      ['Debt', z.debt],
      ['Preferred or redemption claims', z.claims],
      ['Share count', z.shares],
      ['Closing estimate', z.end],
    ];
    const events = updates.map((u) => [
      link(u.url, u.filed),
      esc(u.label),
      Object.entries({
        units: coin,
        shares: 'shares',
        debt: 'USD principal',
        sharesChange: 'share change',
        debtChange: 'USD debt change',
      })
        .filter(([k]) => k in u)
        .map(([k, label]) => num(u[k], 0) + ' ' + label)
        .join(' · ') || 'Partial disclosure',
    ]);
    const rows = weeks.map((r, i) => [
      r.day,
      ref(r.b),
      usd(r.price),
      fmt(r.n),
      !i ? 'Opening' : r.updated ? fmt(r.change.fixed) : 'No new balance',
      i ? fmt(r.change.priceEffect) : '–',
      i ? fmt(r.change.total) : '–',
    ]);
    return (
      note('Selected treasury assets and claims per basic share · ' + esc(scope)) +
      stats([
        ['Opening ' + unit + ' / share', fmt(z.start)],
        ['Balance effect', fmt(z.fixed)],
        ['Price effect', fmt(z.priceEffect)],
        ['Closing ' + unit + ' / share', fmt(z.end)],
      ]) +
      note(
        ref(a) +
          ' to ' +
          ref(b) +
          ' · Net change ' +
          fmt(z.total) +
          ' ' +
          unit +
          ' per share. The balance effect compares both balances at ' +
          usd(b.price) +
          ' per ' +
          coin +
          '. Cash already reflects payments made. Changes in balances cannot isolate financing costs, operating flows or management skill.',
      ) +
      heading(
        'Change between reported balances',
        'Effects in ' +
          unit +
          ' per basic share. Reprice opening claims, change balances, then update shares. A negative result means the included claims exceed the selected assets. This is a partial treasury measure, not solvency or liquidation value.',
      ) +
      table(
        ['Component', unit + ' / share'],
        valueRows.map(([k, v]) => [k, fmt(v)]),
      ) +
      heading(
        'Weekly marks through ' + seven.cutoff,
        'Full history · ' +
          (basis === 'filed'
            ? 'Each UTC close uses balances available by that date. Changes appear when disclosed.'
            : 'Retrospective view. Uses balances dated by each close, even if filed later.') +
          ' Between disclosures the model holds the balance fixed. Missing weeks have no measured transaction effect. The final week is partial.',
      ) +
      plot(
        weeks.map((r) => r.day),
        [['Selected net ' + unit + ' / share', weeks.map((r) => r.n)]],
        (v) => (coin === 'BTC' ? num(v * 1e8, 0) : num(v, 4)),
      ) +
      table(
        [
          'UTC close',
          'Balance',
          coin + ' price',
          'Net / share',
          'Fixed-price change',
          'Price effect',
          'Total change',
        ],
        rows.reverse(),
      ) +
      heading(
        'Balance inputs',
        'USD amounts in millions. Availability is the latest filing date needed for each row. The share count excludes potential conversions.',
      ) +
      table(
        ['Balance', 'Available', coin, 'Basic shares', 'Cash', other, 'Debt', 'Claims'],
        balances
          .slice()
          .reverse()
          .map((d) => [
            ref(d),
            d.filed,
            num(d.units, 0),
            num(d.shares, 0),
            ...[d.cash, d.other, d.debt, d.claims].map(mm),
          ]),
      ) +
      (events.length
        ? heading(
            'Other disclosures',
            'These updates lack a matching full balance. They are excluded from the weekly marks to avoid counting only one side of a transaction.',
          ) + table(['Filed', 'Scope', 'Reported amount or modeled change'], events.reverse())
        : '') +
      note(
        link('weekly-seven.json', 'Download source inputs') +
          ' · ' +
          (coin === 'BTC'
            ? link('data/prices.csv', 'BTC daily prices')
            : link(seven.solSource, 'SOL/ETH price pool') + ' · ' + link(seven.ethSource, 'ETH/USDC price pool')) +
          (terms ? ' · ' + link(terms[0], 'SATS terms') + ' · ' + link(terms[1], 'SATA terms') : '') +
          ' · ' +
          link(href('report', ticker), 'Issuer report'),
      )
    );
  }
  function allocation({ start }) {
    const weeks = firm.weeks.slice(firm.weeks.findIndex((b) => b.week_end === start)),
      a = weeks[0],
      c = M.capital(weeks);
    if (!c) return note('Weekly contributions unavailable for this period.');
    const amounts = [
      ['Transactions before carry', c.before],
      ['Carry', c.carry],
      ['Transactions after carry', c.afterCarry],
      ['Coin repricing', c.price],
      ['Conversion changes', c.itm_flip],
      ['Unexplained residual', c.residual],
      ['Total change', w.n - a.n],
    ];
    return (
      stats([
        ['Gross coins per share', pct(c.grossChange)],
        ['Net coins per share', pct(c.netChange)],
        ['After carry · ' + units(firm), coins(c.afterCarry, firm)],
        ['Residual · same units', coins(c.residual, firm)],
      ]) +
      heading('What changed for each shareholder?', link(a.url, a.week_end) + ' to ' + source(w)) +
      table(
        ['Contribution', units(firm), 'Share of opening net backing'],
        amounts.map(([l, v]) => [l, coins(v, firm), pct(ratio(v, a.n), 2)]),
      ) +
      note(
        `Weekly residuals total ${coins(c.residualSize, firm)} ${units(firm)} in absolute terms before offsetting each other. ${c.estimated ? 'Estimated issuance contributes ' + coins(c.estimated, firm) + ' of the transaction subtotal. ' : ''}The model attributes changes in backing. A positive result alone cannot establish management skill.`,
      ) +
      heading('How efficiently did the company raise and spend cash?') +
      stats([
        ['Reported common proceeds', mm(c.raised)],
        ['Above break-even', pct(ratio(c.above, c.raised))],
        ['Surplus per $1 raised', c.perDollar == null ? '–' : num(100 * c.perDollar, 2) + '¢'],
        ['Face retired per $1 spent', x(ratio(c.retired, c.spent))],
      ]) +
      note(
        'Surplus deducts the opening net backing assigned to new shares from issue proceeds, using each trade’s pre-issue NAV. Estimated issuance is excluded. Retirement efficiency compares the primary preferred’s stated face retired with cash paid. A dash means no eligible trade.',
      ) +
      table(
        [
          'Week',
          'Action',
          'Security',
          'Amount',
          'Price / break-even',
          'Effect · ' + units(firm),
          'Per $1M · same units',
        ],
        c.decisions
          .slice()
          .reverse()
          .map((d) => [
            d.url ? link(d.url, d.date) : d.date,
            seriesNames[d.action],
            d.ticker,
            mm(d.usd),
            x(d.ratio),
            coins(d.dn, firm),
            d.usd ? coins((d.dn * 1e6) / d.usd, firm) : '–',
          ]),
      ) +
      note(
        'Common pricing uses net backing as the break-even level. Preferred pricing uses face. Issuance above 1× and repurchases below 1× add backing under the model. ' +
          link(
            'financing.html?firm=' + ticker + '&from=' + a.week_end + '&to=' + w.week_end + '#bridge',
            'Hold the coin price fixed',
          ) +
          ' · ' +
          link(
            'playbook.html?rfirm=' + ticker + '&rule=skip#replay',
            'Replay an alternative financing rule',
          ) +
          '.',
      ) +
      sources()
    );
  }

  function creditCase(v) {
    return M.credit(firm, {
      coinMove: v.move / 100,
      haircut: v.cut / 100,
      cashShare: v.available / 100,
      stock: v.stock,
      extra: v.extra * 1e6,
      cost: v.cost * 1e6,
      refi: v.roll / 100,
      refiRate: v.rate / 100,
      puts: v.calendar === 'put',
      reset: v.reset / 100,
    });
  }
  function credit(v) {
    const c = creditCase(v);
    const due = c.events.at(-1);
    return (
      stats([
        ['Annual cash charges', mm(c.annual)],
        ['Cash runway', c.run == null ? 'No draws' : num(c.run) + ' yrs'],
        ['Common exhausted below', c.threshold ? usd(c.threshold) : 'No positive level'],
        ['Diluted share change', pct(c.net.S / w.S - 1)],
      ]) +
      heading('Cash needed at each principal date', source(w)) +
      (ticker === 'MSTR'
        ? note(
            link(
              'financing.html#dilution',
              'Compare pooled cash with the reserve policy and estimate MSTR dilution',
            ),
          )
        : note(link('financing.html#staking', 'Compare BitMine and SharpLink staking income'))) +
      note(
        `${mm(c.cash)} available. Starting annual payments include ${mm(c.dividends)} of preferred distributions, ${mm(c.coupons)} of coupons and ${mm(v.cost * 1e6)} of other costs. ${due ? 'By ' + due.date + ', the funding gap is ' + mm(Math.max(0, -due.balance)) + ' before asset sales.' : 'No remaining modeled note payments.'}`,
      ) +
      (due
        ? table(
            ['Payment date', 'Principal', 'Refinanced', 'Cash paid', 'Cash after payment', 'Unfunded'],
            c.events.map((n) => [
              n.date,
              mm(n.face),
              mm(n.rolled),
              mm(n.face - n.rolled),
              mm(n.balance),
              mm(Math.max(0, -n.balance)),
            ]),
          )
        : '') +
      (c.notes.length
        ? detail(
            'All conversion terms and maturities',
            table(
              [
                'Maturity',
                'First put',
                'Coupon',
                'Face',
                'Conversion price',
                'Shares if converted',
                'Scenario',
              ],
              c.notes.map((n) => [
                n.maturity,
                n.put,
                pct(n.coupon, 3),
                mm(n.face),
                usd(n.strike),
                num(n.face / n.strike, 0),
                n.converted ? 'Converted' : 'Debt',
              ]),
            ),
          )
        : '') +
      heading(
        'Who gets paid in a liquidation?',
        `Separate immediate sale at ${usd(w.p * (1 + v.move / 100))} per ${firm.coin}, with ${pct(v.cut / 100)} off sale proceeds. Common receives the remaining ${mm(c.left)}, or ${usd(c.left / c.net.S)} per diluted share.`,
      ) +
      (c.layers.length
        ? table(
            [
              'Priority',
              'Claim',
              'Annual preferred cash',
              'Recovered',
              'Recovery',
              'Coin price for full recovery',
            ],
            c.layers.map((p, i) => [
              i + 1 + ' · ' + p.t,
              mm(p.face),
              mm(p.payment),
              mm(p.paid),
              pct(p.paid / p.face),
              usd(p.threshold),
            ]),
          )
        : note('No modeled claims above common in this scenario.')) +
      note(
        'Hypothetical. The cash budget accrues charges on actual days over 365 and assumes no operating inflows, asset sales or issuance. Replacement debt pays the entered rate beyond the schedule. Liquidation uses stated face and excludes unpaid dividends, taxes and other claims except the extra amount entered. Extra claims and sale haircuts affect only liquidation. The stock scenario converts eligible notes and STRK above strike, and adds in-the-money awards without proceeds. Conversion rights and cash settlement can differ.',
      ) +
      note(
        (ticker === 'MSTR'
          ? link(q3, '10-Q priority and note principal') +
            ' · ' +
            link('https://www.strategy.com/debt', 'Note terms, archived Dec 28, 2026') +
            ' · '
          : '') +
          link(firm.rate_url, 'Security terms') +
          ' · ' +
          firm.rate_note +
          ' ' +
          priceNote,
      ) +
      sources()
    );
  }
  function strkCase(v) {
    const m = market,
      f = book.firms.MSTR;
    return M.preferred(
      m.spot,
      f.conv.STRK,
      100 * f.rates.STRK,
      v.required / 100,
      v.years,
      m.tenYear,
      v.vol / 100,
    );
  }
  function preferred(v) {
    const m = market,
      f = book.firms.MSTR,
      model = strkCase(v);
    const quote = m.preferred.STRK.price;
    const rows = [];
    for (const k of ['MSTR', 'BMNR']) {
      const issuer = book.firms[k],
        b = last(issuer),
        r = financial.companies[k].reports[0];
      const coverage = P.cashCover(r, P.payout(b, issuer));
      for (const [i, t] of M.ranks.filter((t) => b.prefs[t]).entries()) {
        const q = m.preferred[t],
          y = ratio(issuer.rates[t] * 100, q?.price);
        rows.push([
          link(issuer.rate_url, t),
          k + ' · ' + (i + 1),
          q ? usd(q.price) + ' · ' + q.date : '–',
          pct(y, 2),
          y == null ? '–' : num(10000 * (y - v.benchmark / 100), 0) + ' bp',
          y == null ? '–' : pct(y * (1 - v.tax / 100), 2),
          link(r.url, pct(coverage?.coverage)),

        ]);
      }
    }
    return (
      stats([
        ['STRK on ' + m.preferred.STRK.date, usd(quote)],
        ['Income value', usd(model.income)],
        ['Conversion option', usd(model.embedded)],
        ['Combined less close', usd(model.total - quote)],
      ]) +
      heading(
        'Preferred income and coverage',
        `Latest free price of each series, with its date · ${link(m.treasury, 'US Treasury 10-year')} ${pct(m.tenYear, 2)}. The spread uses your selected benchmark. Rank is within each issuer, after debt.`,
      ) +
      table(
        [
          'Series',
          'Issuer · rank',
          'Close',
          'Yield',
          'Spread',
          'After tax',
          'Issuer coverage',

        ],
        rows,
      ) +
      note(
        'Coverage uses each latest SEC operating cash flow divided by modeled preferred payments over the same number of days. Negative figures mean cash use. After-tax yield assumes all payments are taxed at the entered rate. STRE has no dollar quote. ' +
          link('data/prices.csv', 'Closing prices') +
          '.',
      ) +
      heading(
        'What is the STRK conversion right worth?',
        `At ${usd(m.spot)} per MSTR share, conversion today gives ${usd(model.parity)}. The scenario instead lets the holder decide in ${v.years} years whether to keep the preferred or exchange it for 0.1 shares.`,
      ) +
      table(
        ['Required yield', 'Income alone', 'Option estimate', 'Total', 'Less market price'],
        [0.8, 1, 1.2].map((factor) => {
          const y = (factor * v.required) / 100,
            z = M.preferred(m.spot, f.conv.STRK, 100 * f.rates.STRK, y, v.years, m.tenYear, v.vol / 100);
          return [pct(y, 2), usd(z.income), usd(z.embedded), usd(z.total), usd(z.total - quote)];
        }),
      ) +
      note(
        'Hypothetical. Income value assumes an uninterrupted $8 annual perpetuity. The option is a European call on 0.1 MSTR shares with an exercise cost equal to the forgone income value. The model uses the dated 10-year rate as a flat discount rate, zero common dividends and constant volatility. It omits credit events, early exercise, issuer calls, resets and changes in required yield. Sensitivities use 80%, 100% and 120% of the selected yield.',
      ) +
      note(
        link(q3, 'Strategy priority') +
          ' · ' +
          link('market.json', 'Dated market inputs') +
          ' · ' +
          ['MSTR', 'BMNR'].map((k) => source(last(book.firms[k]))).join(' · ') +
          '. ' +
          f.rate_note,
      )
    );
  }
  function markets(v) {
    const m = market,
      stock = v.instrument,
      btc = ['MSTR', 'ASST'].includes(stock);
    const pairs = btc ? book.btc_pairs : book.eth_pairs;
    const roll = M.rolling(pairs, ['MSTR', 'BMNR'].includes(stock) ? 2 : 3, v.window);
    const r = roll.at(-1),
      coin = btc ? 'BTC' : 'ETH';
    const rv = M.realized(m.history, v.window),
      chain = M.surface(m);
    const chance = M.probabilities(m.spot, v.k, v.days / 365, v.sigma / 100, v.drift / 100);
    const end = Math.max(m.spot * 2, v.k * 1.25, v.shock);
    const prices = [...new Set([0, m.spot, v.k, v.shock, end])].sort((a, b) => a - b);
    const payoff = (z) => M.payoff(m.spot, v.k, v.premium, v.contracts, v.shares, z);
    const pl = payoff(v.shock);
    const uncovered = Math.max(0, v.contracts * 100 - v.shares);
    const collateral =
      Math.max(0, v.k > v.shock ? (v.shock * v.margin) / 100 - (v.k - v.shock) : (v.shock * v.margin) / 100) *
      uncovered;
    const points = Array.from({ length: 201 }, (_, i) => (end * i) / 200);
    return (
      heading(
        stock + ' versus ' + coin,
        'Rolling ' +
          v.window +
          ' matched returns · ' +
          link(btc ? 'data/capital/daily.csv' : 'data/prices.csv', 'Stock closes') +
          ' · ' +
          link('data/prices.csv', 'Coin closes'),
      ) +
      (r
        ? stats([
            ['Beta', x(r.beta)],
            ['Correlation', num(r.corr)],
            ['Up beta · ' + r.up.count + ' moves', x(r.up.beta)],
            ['Down beta · ' + r.down.count + ' moves', x(r.down.beta)],
          ]) +
          plot(
            roll.map((a) => a.date),
            [
              ['Beta', roll.map((a) => a.beta)],
              ['Correlation', roll.map((a) => a.corr)],
            ],
            (z) => num(z),
          ) +
          detail(
            'Inspect rolling windows',
            table(
              ['Start', 'End', 'Beta', 'Correlation', 'Up beta', 'Down beta'],
              [...roll]
                .reverse()
                .map((a) => [a.start, a.date, x(a.beta), num(a.corr), x(a.up.beta), x(a.down.beta)]),
            ),
          )
        : note('Not enough matched returns. Choose a shorter window.')) +
      note(
        'Beta is the fitted slope including an intercept. Each return runs between neighbouring dates on which both stocks have a free price, so some cover several sessions. Up and down samples use the sign of the coin return and require three observations each. Coin closes use UTC and come later than equity closes. The chart uses a shared numeric axis. Correlation is bounded by ±1.',
      ) +
      heading(
        'MSTR option term structure',
        `${m.origin || (m.imported ? 'Local import' : 'Synthetic scenario')} ${m.date} · MSTR ${usd(m.spot)} · realized volatility ${pct(rv)} over ${v.window} stock returns through ${m.history.at(-1)?.[0] ?? 'unavailable'}. The option study always uses MSTR, independently of the comparison above.`,
      ) +
      table(
        [
          'Expiry',
          'Lower put IV',
          'Near-spot call IV',
          'Upper call IV',
          'Put less upper call',
          'Near IV less realized',
          'Call input',
        ],
        chain.map((row, j) => [
          row.source ? link(row.source, row.expiry) : row.expiry,
          ...row.iv.map((value, i) => (row.legs[i] ? usd(row.legs[i][1]) + ' · ' + pct(value) : '–')),
          row.skew == null ? '–' : num(100 * row.skew, 1) + ' pp',
          row.iv[1] == null || rv == null ? '–' : num(100 * (row.iv[1] - rv), 1) + ' pp',
          row.iv[1] == null
            ? '–'
            : '<button type="button" data-term="' +
              j +
              '" aria-label="Load call for ' +
              row.expiry +
              '">Load</button>',
        ]),
      ) +
      note(
        m.imported ? 'IV and midpoints come from the local file. Missing strikes stay blank.' :
        'Synthetic calls and puts use assumed strikes and IV, zero rates and dividends. Realized volatility uses historical stock prices. Import a local chain for your own quotes.',
      ) +
      heading(
        'MSTR call at expiration',
        `Hypothetical · ${v.contracts} contract(s) · ${num(v.shares, 0)} shares from ${usd(m.spot)} · strike ${usd(v.k)}. The chart spans zero to ${usd(end)} at expiry.`,
      ) +
      stats([
        ['Touch by expiry', pct(chance.hit)],
        ['Finish above strike', pct(chance.finish)],
        ['Combined at ' + usd(v.shock), usd(pl.actual)],
        ['Collateral stress', usd(collateral)],
      ]) +
      plot(
        points.map((z) => usd(z)),
        [
          ['Naked call', points.map((z) => payoff(z).short)],
          ['Fully covered', points.map((z) => payoff(z).covered)],
        ],
        (z) => usdCompact(z),
        0,
      ) +
      table(
        ['MSTR at expiry', 'Short calls', 'Fully covered', 'With selected shares'],
        prices.map((z) => [usd(z), usd(payoff(z).short), usd(payoff(z).covered), usd(payoff(z).actual)]),
      ) +
      note(
        `Opening premium ${usd(100 * v.contracts * v.premium)}. The naked call loses without limit as MSTR rises. ${num(uncovered, 0)} shares remain uncovered in your position. Collateral stress takes the entered percentage of shocked spot less out-of-the-money distance per uncovered share, floored at zero. It excludes option market value and broker rules. It cannot predict a margin call.`,
      ) +
      note(
        'Touch and finish probabilities use continuous lognormal paths with the selected annual drift and volatility, calendar days over 365 and no jumps. Shares start at the reference close. Payoffs exclude interim exercise, interest and fees. Chart labels show outcomes at the right endpoint.',
      )
    );
  }
  const usdCompact = (z) =>
    Math.abs(z) >= 1000000 ? usd(z / 1e6) + 'M' : Math.abs(z) >= 1000 ? usd(z / 1000) + 'k' : usd(z);

  function report() {
    const c = financial.companies[ticker],
      r = c.reports[0],
      period = r.days + ' days through ' + r.end;
    const filing = link(r.url, r.form + ' filed ' + r.filed),
      coverage = firm ? P.cashCover(r, P.payout(w, firm)) : null;
    const before = r.operations + r.investing,
      liquidity = ratio(r.current, r.due);
    const revenue = r.revenue ?? r.contract;
    const gap = 'Diluted shares and senior claims are unreconciled. ';
    const parts = [];
    function add(label, text, ref) {
      parts.push(`<article><h2>${label}</h2><p>${text}</p>${note(ref)}</article>`);
    }
    add(
      'Operations and treasury',
      `${esc(c.name)} is tracked against ${esc(c.coin)}. ${Number.isFinite(revenue) ? 'Reported ' + (r.revenue != null ? 'revenue' : 'contract revenue') + ' was ' + mm(revenue) + '.' : 'No comparable revenue tag was available.'} Operations ${r.operations < 0 ? 'used' : 'generated'} ${mm(Math.abs(r.operations))} and investing cash flow was ${mm(r.investing)}. Financing contributed a net ${mm(r.financing)}. These cash flows include the whole company.`,
      filing + ' · ' + period,
    );
    add(
      'Asset backing',
      firm
        ? `Each diluted share represents ${usd((w.C * w.p) / w.S)} of gross ${firm.coin} and ${usd(w.n * w.p)} of net treasury value. The calculation includes ${mm(w.R)} in dollar reserves.`
        : gap +
            'The statement reports ' +
            mm(r.crypto) +
            ' in the crypto fair-value field and ' +
            mm(r.cash) +
            ' in cash. An absent field does not imply zero.',
      firm ? source(w) : filing,
    );
    const n = firm ? P.net(w, firm) : null;
    add(
      'Capital structure',
      `Liabilities represent ${pct(ratio(r.liabilities, r.assets))} of statement assets. ${firm ? 'The separate weekly model counts ' + mm(n.D) + ' of unconverted debt and ' + mm(n.F) + ' of preferred claims ahead of common.' : 'Preferred claims and conversion rights require a separate security review.'}`,
      filing +
        (firm
          ? ' · ' +
            link(w.url, 'Weekly balance') +
            ' · ' +
            link(href('credit', ticker), 'Stress the claim order')
          : ''),
    );
    add(
      'Financing sustainability',
      `Cash before financing was ${mm(before)}. ${coverage ? 'Prorating current preferred rates over the report span gives ' + mm(coverage.burden) + ' in modeled payments. Operating cash covers ' + pct(coverage.coverage) + ' of that amount. This is a comparison across dates, before principal payments.' : 'Current assets divided by current liabilities were ' + x(liquidity) + '. No preferred coverage ratio is available.'}`,
      filing + (coverage ? ' · ' + link(firm.rate_url, 'Dividend terms') + ' · ' + source(w) : ''),
    );
    const a = firm ? firm.weeks[0] : null,
      cap = firm ? M.capital(firm.weeks) : null;
    add(
      'Capital allocation',
      cap
        ? `Net ${firm.coin} per share changed ${pct(cap.netChange)}. Transactions after carry contributed ${coins(cap.afterCarry, firm)} ${units(firm)}. Coin repricing contributed ${coins(cap.price, firm)}, conversion changes ${coins(cap.itm_flip, firm)} and the unexplained balance ${coins(cap.residual, firm)}. This decomposition cannot establish skill.`
        : gap,
      cap
        ? link(a.url, a.week_end) +
            ' to ' +
            link(w.url, w.week_end) +
            ' · ' +
            link(href('allocation', ticker), 'Inspect transactions')
        : link(href('allocation',ticker),'Review basic-share estimates and weekly marks')+' · '+filing,
    );
    const v = firm ? M.valuation(w) : null;
    add(
      'Valuation',
      firm
        ? `The close of ${usd(w.s)} represents ${x(v.netM)} net backing. The difference between diluted market value and modeled treasury equity was ${mm(v.gap)}. Future costs and issuance can affect that gap.`
        : 'Net mNAV is unavailable. ' +
            (Number.isFinite(r.market.change)
              ? 'The stock price changed ' +
                pct(r.market.change) +
                ' from ' +
                r.market.first +
                ' to ' +
                r.market.last +
                '.'
              : 'There is no complete stock window for this report.'),
      firm
        ? link(href('valuation', ticker), 'Rebuild net mNAV') + ' · ' + source(w)
        : link('data/capital/daily.csv', 'Price history'),
    );
    add(
      'Risks and items to watch',
      firm
        ? `At fixed shares and claims a 1% ${firm.coin} move changes modeled net backing by ${pct(ratio(0.01 * w.C, n.N), 2)} in the same direction. ${ticker === 'MSTR' ? 'Watch the next STRC rate declaration, noteholder puts and the cash cost of preferred repurchases.' : ticker === 'BMNR' ? 'Reconcile estimated issuance against the next share disclosure and compare staking income with preferred payments.' : 'An irregular reporting calendar leaves gaps between share counts. Check warrant exercise and staking receipts in the next filing.'}`
        : `Compare the next disclosed ${c.coin} holdings with changes in financing, cash and diluted shares before inferring a per-share gain. Current liabilities are ${mm(r.due)} against ${mm(r.cash)} of cash.`,
      link(
        'fundamentals.html?ticker=' + ticker + '&end=' + r.end + '#statement',
        'Statement inputs and SEC tags',
      ) +
        ' · ' +
        link('capital/firms/' + ticker + '.html', 'Investor and offering history'),
    );
    return (
      stats([
        ['Operating cash', mm(r.operations)],
        ['Financing cash', mm(r.financing)],
        ['Net NAV per share', usd(v?.nav)],
        ['Net mNAV', x(v?.netM)],
      ]) +
      note(
        'Generated from dated filings and modeled balances. A dash indicates missing coverage. ' +
          (firm ? priceNote : ''),
      ) +
      '<div class="r-report">' +
      parts.join('') +
      '</div>' +
      sources()
    );
  }
  const renderers = { valuation, allocation, credit, preferred, markets, report };
  function controls() {
    if (current === 'allocation' && !firm) {
      const dates = seven.firms[ticker].balances.map((b) => b.end);
      return (
        select('from', 'Opening balance', dates.slice(0, -1), dates[0]) +
        select('to', 'Closing balance', dates.slice(1), dates.at(-1)) +
        select(
          'basis',
          'Weekly timing',
          [
            ['filed', 'As disclosed'],
            ['end', 'Retrospective'],
          ],
          'filed',
        )
      );
    }
    const starts = () =>
      select(
        'start',
        'From balance',
        firm.weeks.slice(0, -1).map((b) => b.week_end),
        firm.weeks[0].week_end,
      );
    switch (current) {
      case 'valuation':
      case 'allocation':
        return starts();
      case 'credit':
        return (
          field('move', firm.coin + ' move (%)', -50, -100, 1000) +
          field('cut', 'Sale haircut (%)', 0, 0, 99) +
          field('available', 'Reserves available (%)', 100, 0, 100) +
          field('stock', 'Stock price ($)', w.s.toFixed(2), 0, 100000) +
          field('cost', 'Other annual costs ($M)', 0, 0, 100000) +
          field('extra', 'Other priority claims ($M)', 0, 0, 100000) +
          (ticker === 'MSTR'
            ? select(
                'calendar',
                'Principal schedule',
                [
                  ['put', 'First puts'],
                  ['maturity', 'Maturities'],
                ],
                'put',
              ) +
              field('roll', 'Refinance (%)', 0, 0, 100) +
              field('rate', 'New debt rate (%)', 8, 0, 100) +
              field('reset', 'STRC rate (%)', 100 * firm.rates.STRC, 0, 100)
            : '')
        );
      case 'preferred':
        return (
          field('benchmark', 'Treasury yield (%)', (market.tenYear * 100).toFixed(2), 0, 50) +
          field('tax', 'Effective tax rate (%)', 0, 0, 100) +
          field('required', 'STRK required yield (%)', 12, 1, 100) +
          field('years', 'Conversion horizon (years)', 5, 0.1, 50) +
          field('vol', 'MSTR volatility (%)', 80, 1, 400)
        );
      case 'markets': {
        const row = market.chain[0],
          leg = row.legs[1];
        return (
          select(
            'instrument',
            'Return comparison',
            ['MSTR', 'ASST', 'BMNR', 'SBET'],
            params.get('ticker') || 'MSTR',
          ) +
          select('window', 'Return window', [21, 63, 126], 63) +
          '<div class="r-separator">MSTR call assumptions · select an expiry below to load its near-spot call</div>' +
          field('k', 'Strike ($)', leg[1], 0.01, 100000) +
          field('premium', 'Premium per share ($)', leg[2], 0, 100000) +
          field(
            'days',
            'Days to expiry',
            (Date.parse(row.expiry) - Date.parse(market.date)) / 86400000,
            1,
            3650,
            1,
          ) +
          field('sigma', 'Annual volatility (%)', (100 * M.surface(market)[0].iv[1]).toFixed(2), 1, 500) +
          field('drift', 'Annual drift (%)', 0, -100, 200) +
          field('contracts', 'Calls sold', 1, 1, 10000, 1) +
          field('shares', 'Shares held', 0, 0, 1000000, 1) +
          field('shock', 'Stress price ($)', 100, 0, 100000) +
          field('margin', 'Collateral rate (%)', 20, 0, 100)
        );
      }
      default:
        return '';
    }
  }
  // Each map uses its parent study's model and inputs. The pinned reference
  // stays fixed while the user explores cells or edits the study assumptions.
  let selectedCell, reference;
  function sensitivity(v) {
    if (current === 'valuation') {
      const moves = [-40, -25, -10, 0, 10, 25, 40];
      return {
        title: ticker + ' price versus net backing',
        description:
          'Hypothetical moves from the ' +
          w.price_date +
          ' closes. Rows change the stock and columns change ' +
          firm.coin +
          '. Conversion and dilution follow the stock price. Blank multiples indicate nonpositive backing.',
        axis: ticker + ' ↓  /  ' + firm.coin + ' →',
        rows: moves,
        cols: moves,
        unit: 'Net mNAV',
        format: x,
        pivot: 1,
        initial: [3, 3],
        at(stock, coin) {
          const state = { ...w, s: w.s * (1 + stock / 100), p: w.p * (1 + coin / 100) };
          const z = M.valuation({ ...state, ...P.net(state, firm) });
          return [
            z.netM,
            ticker + ' ' + usd(state.s) + ' · ' + firm.coin + ' ' + usd(state.p) + ' · Net NAV ' + usd(z.nav),
          ];
        },
      };
    }
    if (current === 'credit') {
      return {
        title: 'What remains for common shareholders?',
        description:
          'Hypothetical liquidation using the ' +
          w.week_end +
          ' balance. Rows set the sale haircut and columns change ' +
          firm.coin +
          '. Other inputs follow the form above.',
        axis: 'Haircut ↓  /  ' + firm.coin + ' →',
        rows: [0, 10, 20, 30, 40, 50],
        cols: [-80, -65, -50, -35, -20, 0, 20],
        unit: 'Recovery per share',
        format: usd,
        pivot: 0,
        initial: [0, 2],
        fields: ['cut', 'move'],
        at(cut, move) {
          const z = creditCase({ ...v, cut, move });
          return [
            z.left / z.net.S,
            firm.coin +
              ' ' +
              usd(w.p * (1 + move / 100)) +
              ' · Common equity ' +
              mm(z.left) +
              ' · Priority shortfall ' +
              mm(z.layers.reduce((s, l) => s + l.face - l.paid, 0)),
          ];
        },
      };
    }
    if (current === 'preferred') {
      return {
        title: 'STRK value versus its close',
        description:
          'Hypothetical value less the ' +
          usd(market.preferred.STRK.price) +
          ' close on ' +
          market.preferred.STRK.date +
          '. Rows set required yield and columns set MSTR volatility. The conversion horizon follows the form.',
        axis: 'Yield ↓  /  IV →',
        rows: [6, 8, 10, 12, 14, 16],
        cols: [40, 50, 60, 70, 80, 90, 100],
        unit: 'Difference per share',
        format: usd,
        pivot: 0,
        initial: [3, 4],
        fields: ['required', 'vol'],
        at(required, vol) {
          const z = strkCase({ ...v, required, vol });
          return [
            z.total - market.preferred.STRK.price,
            'Income ' + usd(z.income) + ' · Conversion ' + usd(z.embedded) + ' · Total ' + usd(z.total),
          ];
        },
      };
    }
    if (current === 'allocation') {
      const weeks = firm.weeks.slice(firm.weeks.findIndex((b) => b.week_end === v.start));
      const periods = weeks
        .slice(1)
        .map((week, i) => [week, M.capital([weeks[i], week])])
        .filter(([, z]) => z)
        .slice(-8)
        .reverse();
      if (!periods.length) return;
      return {
        title: 'Changes in net backing by disclosure',
        description:
          'Up to eight recent periods in the selected range, newest first. Trades include estimated issuance where applicable. Units are ' +
          units(firm) +
          '.',
        axis: 'Balance ↓',
        rows: periods.map(([week]) => week.week_end),
        cols: ['Trades', 'Carry', 'Coin price', 'Conversion', 'Residual'],
        unit: units(firm),
        format: (n) => coins(n, firm),
        pivot: 0,
        initial: [0, 0],
        historical: true,
        at(day, key, i, j) {
          const [week, z] = periods[i];
          return [
            [z.before, z.carry, z.price, z.itm_flip, z.residual][j],
            'After carry ' +
              coins(z.afterCarry, firm) +
              ' · Closing balance ' +
              coins(week.n, firm) +
              ' ' +
              units(firm),
          ];
        },
      };
    }
  }
  function mountMap(out, values, form, refresh) {
    const spec = sensitivity(values);
    if (!spec) return;
    const { rows, cols, format, pivot } = spec;
    const label = (n) => (typeof n === 'number' ? n + '%' : n);
    const cells = rows.flatMap((row, i) =>
      cols.map((col, j) => {
        const [value, detail] = spec.at(row, col, i, j);
        return { row, col, value, detail, name: label(row) + ' / ' + label(col) };
      }),
    );
    const bound = Math.max(
      1e-12,
      ...cells.filter((a) => Number.isFinite(a.value)).map((a) => Math.abs(a.value - pivot)),
    );
    const map = document.createElement('div');
    map.className = 'r-map';
    map.innerHTML =
      '<h2>' +
      spec.title +
      '</h2>' +
      note(spec.description) +
      '<div class="r-scale"><b>' +
      spec.unit +
      '</b><span>' +
      (current === 'credit'
        ? 'Darker blue means higher recovery'
        : 'Amber below ' + format(pivot) + ' · Blue above') +
      '</span></div>' +
      '<div class="r-pan"><div class="r-tiles" role="group" aria-label="' +
      esc(spec.title) +
      '" style="--cols:' +
      cols.length +
      '">' +
      '<span>' +
      spec.axis +
      '</span>' +
      cols.map((k) => '<span>' + label(k) + '</span>').join('') +
      cells
        .map(({ row, value, name }, i) => {
          const valid = Number.isFinite(value);
          const intensity = valid ? Math.sqrt(Math.abs(value - pivot) / bound) : 0;
          const shade = Math.round(intensity < 0.65 ? intensity * 56 : 77 + (intensity - 0.65) * 65);
          return (
            (i % cols.length ? '' : '<span>' + label(row) + '</span>') +
            '<button type="button" data-cell="' +
            i +
            '" tabindex="-1" aria-label="' +
            esc(name + ' · ' + spec.unit + ' ' + format(value)) +
            '" style="--shade:' +
            shade +
            '%;--tone:' +
            (value < pivot ? '#975111' : '#234e9b') +
            ';--text:' +
            (shade > 48 ? 'white' : '#14213b') +
            '">' +
            (valid ? format(value) : '–') +
            '</button>'
          );
        })
        .join('') +
      '</div></div>' +
      '<div class="r-map-bottom"><div aria-live="polite"><strong></strong><p></p><small></small></div><div><button type="button" data-pin></button>' +
      (spec.fields ? '<button type="button" data-apply>Apply to form</button>' : '') +
      '</div></div>';
    const tiles = [...map.querySelectorAll('[data-cell]')],
      pin = map.querySelector('[data-pin]');
    const footer = map.querySelector('.r-map-bottom');
    function selectCell(index, focus = false) {
      selectedCell = cells[index];
      const a = selectedCell;
      tiles.forEach((b, i) => {
        b.tabIndex = i === index ? 0 : -1;
        b.setAttribute('aria-pressed', i === index);
      });
      if (focus) tiles[index].focus();
      footer.querySelector('strong').textContent = a.name + ' · ' + spec.unit + ' ' + format(a.value);
      footer.querySelector('p').textContent = a.detail;
      const delta = reference && Number.isFinite(a.value) ? a.value - reference.value : null;
      footer.querySelector('small').textContent = reference
        ? 'Pinned ' +
          reference.name +
          ' · ' +
          format(reference.value) +
          (delta === null ? '' : ' · Difference ' + (delta > 0 ? '+' : '') + format(delta))
        : '';
      pin.textContent = reference ? 'Clear comparison' : 'Pin to compare';
      pin.disabled = !reference && !Number.isFinite(a.value);
    }
    const saved = cells.findIndex((a) => a.name === selectedCell?.name);
    const initial =
      !selectedCell && spec.fields
        ? cells.findIndex((a) => a.row === values[spec.fields[0]] && a.col === values[spec.fields[1]])
        : -1;
    selectCell(initial >= 0 ? initial : saved >= 0 ? saved : spec.initial[0] * cols.length + spec.initial[1]);
    tiles.forEach((b, i) => {
      b.onclick = () => selectCell(i);
      b.onkeydown = (e) => {
        const direction = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: cols.length, ArrowUp: -cols.length }[
          e.key
        ];
        if (!direction) return;
        e.preventDefault();
        const next = i + direction;
        if (
          tiles[next] &&
          (Math.abs(direction) > 1 || Math.floor(next / cols.length) === Math.floor(i / cols.length))
        )
          selectCell(next, true);
      };
    });
    pin.onclick = () => {
      reference = reference ? null : selectedCell;
      selectCell(cells.indexOf(selectedCell));
    };
    if (spec.fields)
      map.querySelector('[data-apply]').onclick = () => {
        form.elements[spec.fields[0]].value = selectedCell.row;
        form.elements[spec.fields[1]].value = selectedCell.col;
        refresh();
        out.querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
      };
    const stats = out.querySelector('.r-stats');
    if (stats) {
      stats.after(map);
      const pan = map.querySelector('.r-pan');
      const active = map.querySelector('[aria-pressed=true]');
      const width = active.getBoundingClientRect().width;
      const frozen = map.querySelector('.r-tiles span').offsetWidth;
      pan.scrollLeft =
        active.getBoundingClientRect().left -
        pan.getBoundingClientRect().left -
        frozen -
        Math.floor((pan.clientWidth - frozen) / (2 * (width + 4))) * (width + 4);
    }
  }

  // Synthetic short-call examples only. No third-party chain is bundled.
  function syntheticMarket(history) {
    const date='2026-12-29', spot=62;
    const chain=['2027-01-08','2027-01-29','2027-02-19','2027-04-16'].map((expiry,i)=>{
      const t=(Date.parse(expiry)-Date.parse(date))/86400000/365;
      const iv=[.98,.92,.95].map(v=>v-.02*i);
      return {expiry,iv,legs:[56,62,68].map((k,j)=>{
        const side=j?'C':'P';
        return [side,k,M.option(spot,k,t,0,iv[j],side)];
      })};
    });
    return {date,spot,history,chain,origin:'Synthetic scenario'};
  }
  function mount() {
    const issuers = ['report','allocation'].includes(current) ? Object.keys(financial.companies) : common;
    ticker = issuers.includes(params.get('ticker')) ? params.get('ticker') : 'MSTR';
    if (current === 'preferred') ticker = 'MSTR';
    firm = book.firms[ticker];
    w = firm && last(firm);
    const title = {
      valuation: 'Treasury value and market price',
      allocation: 'Capital allocation per share',
      credit: 'Cash runway and liquidation priority',
      preferred: 'Income and conversion value',
      markets: 'Market sensitivity and MSTR options',
      report: financial.companies[ticker].name + ' (' + ticker + ') research report',
    }[current];
    document.title = title + ' · DAT Research';
    const chooser = ['markets', 'preferred'].includes(current)
      ? ''
      : select(
          'ticker',
          'Company',
          issuers.map((t) => [t, t + ' · ' + financial.companies[t].name]),
          ticker,
        );
    const upload =
      current === 'markets'
        ? '<details id="r-import"><summary>Import an MSTR chain</summary><p class="r-note">Local JSON only. Supply symbol MSTR, asof (YYYY-MM-DD), spot and quotes. Each quote is [expiry, strike, C or P, IV percent, bid, ask, optional prior IV percent]. At most 5,000 rows, 100 strikes and 40 expiries. No interpolation. Imports stay on this page. Reload to restore the synthetic example.</p><label>Snapshot file <input id="r-upload" type="file" accept=".json"></label><p role="status" id="r-status"></p></details>'
        : '';
    el.innerHTML = `<div class="r-top"><div><p class="r-kicker">${scenario.includes(current) ? 'Hypothetical scenarios · editable assumptions' : 'Filed data and model estimates'}</p><h1>${esc(title)}</h1></div><button type="button" id="r-print">Print / save PDF</button></div>
      ${current === 'markets' ? '<mstr-surface id="surface"></mstr-surface><h2>Short-call model</h2><p class="r-note" id="call-basis"></p>' : ''}
      ${upload}<form id="r-form">${chooser}${controls()}<button type="reset">Reset</button></form><p id="r-error" role="alert"></p><div id="r-output"></div>`;
    const form = get('r-form'),
      out = get('r-output');
    navigation(ticker);
    for (const input of form.elements)
      if (input.name && params.has(input.name)) {
        const old = input.value;
        input.value = params.get(input.name);
        if (!input.value || !input.checkValidity()) input.value = old;
      }
    function update() {
      const values = {},
        query = new URLSearchParams({ view: current });
      for (const input of form.elements)
        if (input.name) {
          if (!input.checkValidity()) {
            get('r-error').textContent =
              input.labels[0].firstChild.textContent + ' · ' + input.validationMessage;
            out.replaceChildren();
            return;
          }
          values[input.name] =
            input.type === 'number' || input.name === 'window' ? Number(input.value) : input.value;
          query.set(input.name, input.value);
        }
      get('r-error').textContent = '';
      if (current === 'markets') navigation(values.instrument);
      if (!market.imported) history.replaceState(null, '', '?' + query + location.hash);
      try {
        if(current==='allocation'&&!firm){
          out.innerHTML=weeklyPeer(values);
          return;
        }
        out.innerHTML = renderers[current](values);
        mountMap(out, values, form, update);
      } catch (e) {
        out.replaceChildren();
        get('r-error').textContent = e.message;
        console.error(e);
      }
    }
    if (current === 'markets') {
      const upload = get('r-upload'),
        explorer = get('surface');
      function basis(label) {
        get('call-basis').textContent =
          label +
          ' · MSTR ' +
          usd(market.spot) +
          ' on ' +
          market.date +
          '. The model sells calls. Use a single call from the surface to replace these inputs.';
      }
      basis(market.origin);
      explorer.addEventListener('select-call', ({ detail: a }) => {
        const constraints = { k: a.strike, premium: a.premium, days: a.days, sigma: a.iv };
        for (const [key, value] of Object.entries(constraints)) {
          const field = form.elements[key];
          if (value < Number(field.min) || value > Number(field.max)) {
            get('call-basis').textContent =
              'Selected contract exceeds the short-call model limits. Previous inputs retained.';
            return;
          }
        }
        market = a.synthetic ? syntheticMarket(dataHistory) : M.snapshot(a.snapshot, dataHistory);
        market.origin = a.synthetic ? 'Synthetic scenario' : 'Local import';
        for (const [key, value] of Object.entries(constraints)) form.elements[key].value = +value.toFixed(6);
        basis(market.origin + ' · ' + a.expiry + ' call');
        get('r-status').textContent = '';
        update();
        form.elements.k.focus();
      });
      if (location.hash === '#surface') requestAnimationFrame(() => explorer.scrollIntoView());
      function applyLeg(row) {
        const leg = row.legs[1];
        if (!leg || row.iv[1] == null) return;
        basis(
          (market.origin || (market.imported ? 'Local import' : 'Synthetic scenario')) +
            ' · ' +
            row.expiry +
            ' call',
        );
        form.elements.k.value = leg[1];
        form.elements.premium.value = leg[2];
        form.elements.days.value = (Date.parse(row.expiry) - Date.parse(market.date)) / 86400000;
        form.elements.sigma.value = (row.iv[1] * 100).toFixed(2);
        update();
      }
      upload.onchange = async () => {
        const file = upload.files[0];
        if (!file) return;
        try {
          if (file.size > 2000000) throw Error('Use a JSON file smaller than 2 MB.');
          const raw = JSON.parse(await file.text());
          const imported = M.snapshot(raw, dataHistory);
          explorer.importSnapshot(raw);
          market = imported;
          basis('Local import');
          const row = M.surface(market).find((r) => r.legs[1]);
          if (row) applyLeg(row);
          else update();
          get('r-status').textContent =
            'Local import · ' +
            market.date +
            ' · ' +
            market.chain.length +
            ' expiries. ' +
            (row
              ? 'Call inputs reset to the ' + row.expiry + ' near-spot midpoint.'
              : 'No near-spot calls. Existing call inputs remain hypothetical.');
        } catch (e) {
          get('r-status').textContent =
            'Previous data retained. ' + (e instanceof SyntaxError ? 'Invalid JSON.' : e.message);
        } finally {
          upload.value = '';
        }
      };
      out.onclick = (e) => {
        const b = e.target.closest('button[data-term]');
        if (b) {
          applyLeg(M.surface(market)[Number(b.dataset.term)]);
          form.elements.k.focus();
        }
      };
    }
    form.oninput = (event) => {
      if (event.target.name === 'ticker') {
        location.href = href(current, event.target.value);
        return;
      }
      if (['cut', 'move', 'required', 'vol'].includes(event.target.name)) selectedCell = null;
      update();
    };
    form.onsubmit = (e) => e.preventDefault();
    form.onreset = (e) => {
      e.preventDefault();
      location.href = href(current, ticker);
    };
    get('r-print').onclick = () => window.print();
    let width = el.clientWidth;
    new ResizeObserver(() => {
      if (width !== el.clientWidth) {
        width = el.clientWidth;
        update();
      }
    }).observe(el);
    update();
  }
  el.textContent = 'Loading research inputs…';
  Promise.all(['playbook.json', 'fundamentals.json', 'market.json', ...(current==='allocation'?['weekly-seven.json']:[])].map(load))
    .then((values) => {
      [book, financial, market, seven] = values;
      dataHistory = market.history;
      if(current==='markets')market=syntheticMarket(dataHistory);
      mount();
    })
    .catch((e) => {
      el.textContent = 'Research inputs did not load. Reload the dashboard to try again.';
      console.error(e);
    });
})();
