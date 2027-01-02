'use strict';

// Coin prices are on-chain averages ending at the equity close. This is a retrospective comparison.
// Stock prices have gaps: a session with no free price is left out, never filled. A pair's sixth value is its session
// number, so a one-session move always means one session.
(function (root) {
  const node = typeof module !== 'undefined' && module.exports;
  const model = node ? require('./playbook-model.js') : root.PlaybookModel;
  const lookback = 63;
  const periods = [1, 5, 21];
  const longest = 200;  // sessions a 63-change fit may span

  function universe(data) {
    const prices = data['trader-prices.json'];
    const firms = {...data['playbook.json'].firms, ...data['weekly-seven.json'].firms};
    return Object.entries(prices.stocks).map(([ticker, closes]) => {
      const coin = firms[ticker].coin;
      const pairs = prices.days.map((day, i) => [
        day, prices.coins[coin][i][0], closes[i], prices.coins[coin][i][1], prices.ends[i], i,
      ]).filter(row => row[2] != null);
      return {ticker, coin, pairs};
    });
  }

  function valid(pairs, first, end) {
    if (!Array.isArray(pairs) || !Number.isInteger(first) || !Number.isInteger(end) || first < 0 || end >= pairs.length || first > end) return false;
    for (let i = first; i <= end; i++) {
      if (!Array.isArray(pairs[i])) return false;
      const [date, coin, stock] = pairs[i];
      if (!Number.isFinite(coin) || coin <= 0 || !Number.isFinite(stock) || stock <= 0 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date ||
          (i > first && date <= pairs[i - 1][0])) return false;
    }
    return true;
  }

  // endIndex is inclusive. Leave the opening session out of historical fits.
  const session = (pairs, i) => pairs[i][5] ?? i;
  // The latest `count` changes between available closes. Both returns in a change cover the same dates, which can be
  // more than one session apart.
  function fit(pairs, endIndex, count = lookback) {
    if (!Number.isInteger(count) || count < 2 || !Number.isInteger(endIndex) ||
        !valid(pairs, endIndex - count, endIndex) ||
        session(pairs, endIndex) - session(pairs, endIndex - count) > longest) return null;
    return slope(pairs, endIndex, count);
  }

  function slope(pairs, end, count) {
    const result = model.exposure(pairs.slice(end - count, end + 1), count, 2);
    if (!Number.isFinite(result?.beta) || !Number.isFinite(result.r2)) return null;
    return {...result, r2: Math.min(1, result.r2)};
  }

  // The same least-squares fit at every closing position, in one pass: each new change enters the window and the oldest
  // leaves. Removing a change that held most of the variance leaves mainly rounding error, so the fit then starts again from
  // the window itself. It also does so once per window length, which stops small errors from building up.
  function fits(pairs, count = lookback) {
    const out = new Array(pairs.length).fill(null), x = [0], y = [0];
    for (let i = 1; i < pairs.length; i++) {
      x[i] = pairs[i][1] / pairs[i - 1][1] - 1;
      y[i] = pairs[i][2] / pairs[i - 1][2] - 1;
    }
    let mx, my, xx, yy, xy, most;
    const restart = i => {
      mx = my = xx = yy = xy = 0;
      for (let k = i - count + 1; k <= i; k++) { mx += x[k]; my += y[k]; }
      mx /= count; my /= count;
      for (let k = i - count + 1; k <= i; k++) {
        xx += (x[k] - mx) ** 2; yy += (y[k] - my) ** 2; xy += (x[k] - mx) * (y[k] - my);
      }
      most = [xx, yy];
    };
    for (let i = count; i < pairs.length; i++) {
      if (i % count === 0) restart(i);
      else {
        const ox = x[i - count], oy = y[i - count], px = mx, py = my;
        mx += (x[i] - ox) / count; my += (y[i] - oy) / count;
        xx += (x[i] - ox) * (x[i] - mx + ox - px);
        yy += (y[i] - oy) * (y[i] - my + oy - py);
        xy += (x[i] - mx) * (y[i] - py) - (ox - mx) * (oy - py);
        most = [Math.max(most[0], xx), Math.max(most[1], yy)];
        if (!(xx > 1e-6 * most[0] && yy > 1e-6 * most[1])) restart(i);
      }
      if (!xx || !yy || session(pairs, i) - session(pairs, i - count) > longest) continue;
      out[i] = {beta: xy / xx, r2: Math.min(1, xy * xy / (xx * yy)), start: pairs[i - count][0], end: pairs[i][0]};
    }
    return out;
  }

  // Position of the close exactly `sessions` before the one at `end`, or -1 when that day has no price.
  function opening(pairs, end, sessions) {
    const target = session(pairs, end) - sessions;
    for (let i = end - 1; i >= 0 && session(pairs, i) >= target; i--) if (session(pairs, i) === target) return i;
    return -1;
  }

  function measure(pairs, end, sessions, table) {
    const start = opening(pairs, end, sessions);
    if (start <= lookback) return null;
    const reg = table[start - 1];
    if (!reg) return null;
    const stockReturn = pairs[end][2] / pairs[start][2] - 1;
    const coinReturn = pairs[end][1] / pairs[start][1] - 1;
    const residual = stockReturn - reg.beta * coinReturn;
    if (!Number.isFinite(residual)) return null;
    const later = pairs[end][3] / pairs[start][3] - 1;
    return {closeUTC: pairs[end][4], openUTC: pairs[start][4],
      midnightGap: Number.isFinite(later) ? stockReturn - reg.beta * later : null,
      start: pairs[start][0], date: pairs[end][0], stockReturn, coinReturn, residual,
      stockStart: pairs[start][2], stockEnd: pairs[end][2], coinStart: pairs[start][1], coinEnd: pairs[end][1],
      beta: reg.beta, r2: reg.r2, fitStart: reg.start, fitEnd: reg.end};
  }

  // Only prior windows that END by the opening close enter the comparison.
  // Their own betas use the same one-session embargo. They may overlap each other.
  function scan(issuers, sessions = 1, cutoff = null) {
    if (!periods.includes(sessions)) throw new RangeError('Expected 1, 5 or 21 sessions');
    return issuers.map(({ticker, coin, pairs}) => {
      const end = cutoff ? pairs.findIndex(p => p?.[0] === cutoff) : pairs.length - 1;
      const base = {ticker, coin, date: pairs[end]?.[0] ?? null, residual: null,
        beta: null, stockReturn: null, coinReturn: null};
      if (end < 0) return {...base, reason: 'No free price that day'};
      if (!valid(pairs, 0, end)) return {...base, reason: 'Invalid marks or dates'};
      const start = opening(pairs, end, sessions);
      if (start < 0) return {...base, reason: 'No free price ' + sessions + (sessions === 1 ? ' session' : ' sessions') + ' earlier'};
      const move = {start: pairs[start][0], stockStart: pairs[start][2], stockEnd: pairs[end][2],
        stockReturn: pairs[end][2] / pairs[start][2] - 1, coinReturn: pairs[end][1] / pairs[start][1] - 1};
      const table = fits(pairs);
      const current = measure(pairs, end, sessions, table);
      if (!current) return {...base, ...move, reason: 'Too few closes for a beta'};
      let prior = 0, asLarge = 0;
      for (let i = lookback + 2; session(pairs, i) <= session(pairs, start); i++) {
        const past = measure(pairs, i, sessions, table);
        if (!past) continue;
        prior++;
        if (Math.abs(past.residual) >= Math.abs(current.residual)) asLarge++;
      }
      return {...base, ...current, prior, asLarge};
    });
  }

  // Closing dates, newest first, on which at least half the stocks have both ends of the window.
  function sharedDates(issuers, sessions) {
    const count = new Map();
    for (const {pairs} of issuers) for (let i = lookback + 2; i < pairs.length; i++)
      if (opening(pairs, i, sessions) > lookback) count.set(pairs[i][0], (count.get(pairs[i][0]) ?? 0) + 1);
    return [...count].filter(([, n]) => n >= issuers.length / 2).map(([day]) => day).sort().reverse();
  }

  function csv(rows, sessions) {
    const fields = ['ticker', 'coin', 'sessions', 'start', 'date', 'stockStart', 'stockEnd', 'coinStart',
      'coinEnd', 'stockReturn', 'coinReturn', 'beta', 'r2', 'residual', 'asLarge', 'prior',
      'fitStart', 'fitEnd', 'stockSource', 'coinSource', 'openUTC', 'closeUTC', 'midnightGap', 'reason'];
    const cell = value => {
      if (value == null) return '';
      if (typeof value === 'number') return String(value);
      const safe = /^[=+@\s-]/.test(value) ? "'" + value : value;
      return '"' + safe.replaceAll('"', '""') + '"';
    };
    const lines = rows.map(row => {
      const record = {...row, sessions, stockSource: 'Split-adjusted SEC close or IEX last trade in USD',
        coinSource: 'Uniswap 10-minute average at US stock close'};
      return fields.map(key => cell(record[key])).join(',');
    });
    return [fields.join(','), ...lines, ''].join('\r\n');
  }

  const state = new WeakMap();
  const escape = value => String(value).replace(/[&<>"']/g, c =>
    ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
  const percent = value => (value > 0 ? '+' : '') + (100 * value).toFixed(2) + '%';
  const points = value => percent(value).slice(0, -1) + ' pp';

  const price = value => '$' + value.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 5});

  function render(section, ctx) {
    const prefs = state.get(section) ?? {sessions: 1, date: '', sort: 'gap'};
    state.set(section, prefs);
    const shared = sharedDates(ctx.universe, prefs.sessions);
    if (prefs.date !== 'latest' && !shared.includes(prefs.date)) prefs.date = shared[0] ?? 'latest';
    const latest = prefs.date === 'latest';
    const rows = scan(ctx.universe, prefs.sessions, latest ? null : prefs.date);
    const selected = rows.find(r => r.ticker === ctx.ticker);
    const scale = Math.max(...rows.map(r => Math.abs(r.residual || 0))) || 1;
    const bar = gap => `<span aria-hidden="true" class="tt-bar"><i style="width:${50*Math.abs(gap)/scale}%;${gap<0?'right':'left'}:50%"></i></span>`;
    const score = r => {
      if (r.reason) return -Infinity;
      if (prefs.sort === 'high') return r.residual;
      if (prefs.sort === 'low') return -r.residual;
      if (prefs.sort === 'rare') return r.prior ? -r.asLarge / r.prior : -Infinity;
      return Math.abs(r.residual);
    };
    rows.sort((a, b) => (!latest ? 0 : (b.date || '').localeCompare(a.date || '')) ||
      score(b) - score(a) || a.ticker.localeCompare(b.ticker));
    const options = (entries, current) => entries.map(([v, label]) =>
      `<option value="${escape(v)}"${v === current ? ' selected' : ''}>${escape(label)}</option>`).join('');
    const choice = (key, label, entries) =>
      `<label>${label}<select name="tape-${key}">${options(entries, prefs[key])}</select></label>`;
    const summary = selected && !selected.reason ?
      `<b>${escape(selected.ticker)} ${points(selected.residual)}</b> from ${selected.start} to ${selected.date}.
       Stock ${percent(selected.stockReturn)}. ${escape(selected.coin)} at ${selected.beta.toFixed(2)}× beta implies ${percent(selected.beta * selected.coinReturn)}.
       ${selected.prior ? `${selected.asLarge} of ${selected.prior} prior windows had a gap at least this large in either direction.` : 'No prior comparison.'}` :
      `No comparison for ${escape(ctx.ticker)}. ${escape(selected?.reason ?? 'Missing prices')}.`;
    const detailOpen = section.querySelector('.tt details')?.open;
    section.innerHTML = `<div class="tt">
      <h2>Stock moves beyond the coin</h2>
      <div class="tt-controls">
        ${choice('sessions', 'Window', periods.map(n => [n, n + (n === 1 ? ' session' : ' sessions')]))}
        ${choice('date', 'Ending close', [['latest', 'Latest by ticker'], ...shared.map(d => [d, d])])}
        ${choice('sort', 'Order', [['gap','Largest gap'],['high','Highest first'],['low','Lowest first'],['rare','Least frequent']])}
        <button type="button" data-moves-csv>Export moves CSV</button>
      </div>
      <p class="tt-read" aria-live="polite">${summary}</p>
      <p class="tt-note">${latest ? 'Grouped by closing date, newest first.' : 'Shared closing date.'}
      Coin marks match the US stock close. Gaps are in percentage points.
      ${selected && Number.isFinite(selected.midnightGap) ? `Using midnight UTC instead gives ${points(selected.midnightGap)} for ${escape(selected.ticker)} with the same beta.` : ''}</p>
      <table aria-label="Stock returns less beta times the coin return">
        <thead><tr><th>Ticker</th><th>Gap</th>
        <th>Stock %</th><th>Coin %</th><th class="tt-extra">Beta</th><th class="tt-extra">R²</th>
        <th class="tt-extra">As large / prior</th></tr></thead>
        <tbody>${rows.map(r => `<tr${r.ticker === ctx.ticker ? ' class="tt-current"' : ''}>
          <th scope="row"><button type="button" data-issuer="${escape(r.ticker)}"
            aria-pressed="${r.ticker === ctx.ticker}">${escape(r.ticker)}</button> <small>${escape(r.coin)}</small>
            ${latest ? `<time>${escape(r.date ?? 'Missing')}</time>` : ''}</th>
          ${r.reason ? `<td colspan="6">${escape(r.reason)}</td>` : `
          <td class="tt-gap">${bar(r.residual)}<b>${points(r.residual)}</b></td><td>${percent(r.stockReturn)}</td><td>${percent(r.coinReturn)}</td>
          <td class="tt-extra">${r.beta.toFixed(2)}</td><td class="tt-extra">${r.r2.toFixed(2)}</td>
          <td class="tt-extra">${r.prior ? r.asLarge + ' / ' + r.prior : 'No history'}</td>`}
        </tr>`).join('')}</tbody>
      </table>
      <details${detailOpen ? ' open' : ''}><summary>How to read the gap and check the dates</summary>
        <p>${selected && !selected.reason ? `${escape(selected.ticker)} moved from ${price(selected.stockStart)} to ${price(selected.stockEnd)} and ${escape(selected.coin)} from ${price(selected.coinStart)} to ${price(selected.coinEnd)}. The beta uses ${selected.fitStart} through ${selected.fitEnd}.
        R² of ${selected.r2.toFixed(2)} measures how closely those daily returns fit the line.` : ''}
        We fit stock returns against coin returns with an intercept over 63 changes between available closes, ending
        before the opening close. Some changes cover more than one session, because free closing prices have gaps. Only the slope scales the full window’s coin move. The gap can reflect company
        news, different trading hours or a change in exposure. It does not isolate a change in NAV premium.</p>
        <p>Each prior window ends by the opening date and uses its own earlier beta. Prior windows can overlap.
        The count compares absolute gaps. “Least frequent” sorts the fraction as large, smallest first.
        If either end of the window has no price, the row says so. Nothing is filled in.</p>
        <p>Stock prices are closes from the <a href="https://www.sec.gov/data-research/sec-markets-data/fails-deliver-data">SEC fails-to-deliver files</a>, or for recent days the last trade on IEX, which is not the official close. They exclude dividends. Data provided for free by IEX. By accessing or using IEX Historical Data, you agree to the <a href="https://www.iex.io/legal/hist-data-terms">IEX Historical Data Terms of Use</a>. Coin prices are ten-minute averages from Uniswap pools, ending at the scheduled US stock close, including early closes.
        The midnight comparison shifts both coin marks to the following 00:00 UTC and holds beta fixed.
        <a href="trader-prices.json" download>Prices, UTC timestamps and source URLs</a>.</p>
      </details>
    </div>`;
    section.querySelector('[data-moves-csv]').onclick = () => {
      const link = document.createElement('a');
      link.download = 'stock-moves-' + prefs.sessions + '-' + prefs.date + '.csv';
      link.href = URL.createObjectURL(new Blob([csv(rows, prefs.sessions)], {type: 'text/csv'}));
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    };
    for (const el of section.querySelectorAll('.tt select')) el.onchange = () => {
      const key = el.name.slice(5);
      prefs[key] = key === 'sessions' ? Number(el.value) : el.value;
      render(section, ctx);
      section.querySelector(`select[name="${el.name}"]`).focus({preventScroll: true});
    };
    for (const el of section.querySelectorAll('.tt [data-issuer]')) el.onclick = () => {
      ctx.select(el.dataset.issuer);
      section.querySelector('.tt-current button')?.focus({preventScroll: true});
    };
    const start = selected?.start ?? '';
    const end = selected?.date ?? '';
    Object.assign(section.dataset, {
      start, end, stockReturn: selected?.stockReturn ?? '', coinReturn: selected?.coinReturn ?? '',
    });
    section.dispatchEvent(new CustomEvent('trader-window', {bubbles: true, detail: {start, end}}));
  }

  const api = {universe, valid, fit, fits, opening, scan, sharedDates, csv, render};
  if (node) module.exports = api;
  else root.TraderTape = api;
})(globalThis);
