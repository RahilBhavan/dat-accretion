// Independent hypothetical shocks on a fixed USD stock notional. No compounding.
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const tape = node ? require('./trader-tape.js') : root.TraderTape;
  const windowSize = 63;
  const defaults = { side: 'long', shares: '100', budget: '500', mode: 'beta', custom: '1', bps: '0' };
  const settings = { ...defaults };
  let current = null;

  // Restore assumptions only. The ticket always re-marks on the newly selected issuer.
  // A beta rule refits at the new date. The saved position keeps its original entry hedge.
  function restore(p) {
    const mode = ['none', 'beta', 'one', 'custom'].includes(p.mode)
      ? p.mode : p.ratio < 0 ? 'beta' : p.ratio === 0 ? 'none' : 'custom';
    Object.assign(settings, defaults, {
      side: p.shares < 0 ? 'short' : 'long', shares: String(Math.abs(p.shares)),
      budget: String(p.budget), bps: String(p.bps), mode,
      custom: mode === 'custom' ? String(p.ratio) : defaults.custom,
    });
  }

  function readPosition(pairs, values) {
    if (!Array.isArray(pairs) || !tape.valid(pairs, 0, pairs.length - 1)) return { error: 'No valid matched closes. Check the source dates and prices.' };
    const { side, mode } = values;
    const shares = +values.shares, budget = +values.budget, bps = +values.bps;
    if (!['long', 'short'].includes(side) || !Number.isInteger(shares) || shares < 1 || shares > 1e9)
      return { error: 'Enter 1 to 1,000,000,000 whole shares and choose a side.' };
    if (!(budget >= 0.01 && budget <= 1e12) || +budget.toFixed(2) !== budget)
      return { error: 'Enter a USD loss budget from $0.01 to $1 trillion, with at most two decimal places.' };
    if (mode !== 'none' && (values.bps === '' || !(bps >= 0 && bps <= 10000)))
      return { error: 'Enter a coin cost from 0 to 10,000 basis points.' };
    const fit = mode === 'beta' ? tape.fit(pairs, pairs.length - 1, windowSize) : null;
    const ratio = { beta: fit?.beta, one: 1, none: 0, custom: +values.custom }[mode];
    if (mode === 'custom' && (values.custom === '' || !(ratio >= 0 && ratio <= 100)))
      return { error: 'Enter a hedge ratio from 0 to 100 dollars per dollar of stock.' };
    if (!Number.isFinite(ratio))
      return { error: 'No usable 63-return beta. Choose a fixed hedge or stock only.' };
    return { shares: side === 'long' ? shares : -shares, budget, bps: mode === 'none' ? 0 : bps, ratio, mode };
  }

  // Use the same worst dollar loss per share to calculate and verify the whole-share boundary.
  function summary(rows, key, position) {
    const shares = Math.abs(position.shares);
    const worst = rows.reduce((a, b) => a[key] <= b[key] ? a : b);
    const loss = -worst[key];
    let size = loss > 0 ? Math.floor(position.budget / loss) : null;
    if (!Number.isSafeInteger(size)) size = null;
    else if (size * loss > position.budget) size--;
    else if ((size + 1) * loss <= position.budget) size++;
    return {
      size, day: worst.end, pnl: worst[key] * shares,
      breaches: rows.filter((r) => -r[key] * shares > position.budget).length,
    };
  }

  function replay(pairs, position) {
    const { shares, ratio, bps, mode } = position;
    const price = pairs.at(-1)[2], direction = Math.sign(shares);
    const rows = [];
    // For the move from i-1 to i, leave the opening observation out of the fit.
    // Freeze the rolling fit one observation earlier. Never backfill it from today's beta.
    const first = pairs.length - windowSize;
    if (first < (mode === 'beta' ? windowSize + 2 : 1)) return null;
    for (let i = first; i < pairs.length; i++) {
      const [start, coin0, stock0] = pairs[i - 1], [end, coin1, stock1] = pairs[i];
      const fit = mode === 'beta' ? tape.fit(pairs, i - 2, windowSize) : null;
      const hedge = mode === 'beta' ? fit?.beta : ratio;
      if (!Number.isFinite(hedge)) return null;
      const stockReturn = stock1 / stock0 - 1, coinReturn = coin1 / coin0 - 1;
      const stock = direction * price * stockReturn;
      const coin = -direction * price * hedge * coinReturn;
      // Shift only the marking clock. Hold the pre-move hedge fixed.
      const later = pairs[i][3] / pairs[i - 1][3] - 1;
      const cost = price * Math.abs(hedge) * bps / 10000;
      rows.push({ start, end, stockReturn, coinReturn, hedge, fitEnd: fit?.end || '',
        stock, coin, cost, net: stock + coin - cost,
        midnight: Number.isFinite(later) ? stock - direction * price * hedge * later - cost : null });
    }
    return { rows, stock: summary(rows, 'stock', position), net: summary(rows, 'net', position),
      midnight: rows.every(r => Number.isFinite(r.midnight)) ? summary(rows, 'midnight', position) : null };
  }

  function csv(ctx, position, result) {
    const { shares, budget, bps, mode } = position;
    const [asOf, , price] = ctx.pairs.at(-1);
    const scale = Math.abs(shares);
    const columns = 'ticker,coin,as_of,stock_mark_usd,signed_shares,budget_usd,mode,coin_cost_bps,start,end,fit_through,stock_return,coin_return,hedge_ratio,stock_pnl_usd,coin_pnl_usd,cost_usd,hypothetical_net_usd,midnight_same_hedge_usd';
    return [columns, ...result.rows.map((r) => [
      ctx.ticker, ctx.coin, asOf, price, shares, budget, mode, bps, r.start, r.end, r.fitEnd,
      r.stockReturn, r.coinReturn, r.hedge, r.stock * scale, r.coin * scale, r.cost * scale, r.net * scale, r.midnight === null ? '' : r.midnight * scale,
    ].join(','))].join('\r\n') + '\r\n';
  }

  const number = (x, digits = 0) => x.toLocaleString('en-US', { maximumFractionDigits: digits });
  const money = (x) => x.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 });
  const mark = (x) => x < 1 ? '$' + x.toFixed(4) : money(x);
  const pnl = (x) => (x > 0 ? '+' : '') + money(x);
  const percent = (x) => (x > 0 ? '+' : '') + number(x * 100, 2) + '%';

  function comparison(result, p) {
    const { stock, net, rows } = result;
    const hasHedge = p.mode !== 'none';
    const size = (s) => s === null ? 'Unavailable' : number(s);
    const row = (label, fn) => '<tr><th scope="row">' + label + '</th><td>' + fn(stock) + '</td>'
      + (hasHedge ? '<td>' + fn(net) + '</td>' : '') + '</tr>';
    const worst = rows.find((r) => r.end === net.day);
    const change = net.pnl - stock.pnl;
    const delta = hasHedge && Math.abs(change) >= 0.005
      ? ' The worst result was ' + money(Math.abs(change)) + (change > 0 ? ' better' : ' worse') + ' than for the stock alone.'
      : '';
    return '<p class="risk-verdict"><b>' + number(net.breaches) + ' of ' + rows.length
      + '</b> moves exceeded the ' + money(p.budget) + ' loss budget.' + delta + '</p>'
      + '<table class="risk-summary"><thead><tr><th scope="col">Hypothetical</th><th scope="col">Stock only</th>'
      + (hasHedge ? '<th scope="col">' + (p.mode === 'beta' ? 'Rolling beta' : 'With hedge') + '</th>' : '')
      + '</tr></thead><tbody>'
      + row('Worst P&amp;L', (s) => pnl(s.pnl))
      + row('Move ended', (s) => s.day)
      + row('Over budget', (s) => s.breaches + ' / ' + rows.length)
      + row('Shares within budget¹', (s) => size(s.size)) + '</tbody></table>'
      + '<p class="risk-note">¹ Largest whole position within budget across these moves. Future losses can exceed the sample.</p>'
      + (hasHedge && result.midnight ? '<p class="risk-note">Using the later midnight UTC coin marks with the same hedge ratios, the worst result would be '
        + pnl(result.midnight.pnl) + ' on ' + result.midnight.day + '.</p>' : '')
      + '<p class="risk-example"><b>' + worst.start + ' to ' + worst.end + '</b> · Stock ' + percent(worst.stockReturn)
      + ' (' + pnl(worst.stock * Math.abs(p.shares)) + ')'
      + (hasHedge ? ' · Coin ' + percent(worst.coinReturn) + ' at ' + number(worst.hedge, 3) + '× ('
        + pnl(worst.coin * Math.abs(p.shares)) + ' before ' + money(worst.cost * Math.abs(p.shares)) + ' cost)' : '')
      + '</p>';
  }

  function render(root, ctx) {
    if (![ctx.ticker, ctx.coin].every((name) => /^[A-Z0-9]+$/.test(name))) {
      current = null;
      root.textContent = 'Unknown stock or coin.';
      root.dispatchEvent(new CustomEvent('position', { bubbles: true }));
      return;
    }
    root.classList.add('tr-risk');
    root.innerHTML = `<h2>Position risk · ${ctx.ticker}</h2>
      <div class="risk-form">
        <label>Stock side<select name="side"><option value="long">Long</option><option value="short">Short</option></select></label>
        <label>Shares<input name="shares" type="number" inputmode="numeric" min="1" max="1000000000" required></label>
        <label>Loss budget ($)<input name="budget" type="number" inputmode="decimal" min="0.01" max="1000000000000" step="0.01" required></label>
        <label>${ctx.coin} hedge<select name="mode"><option value="beta">Beta (63)</option><option value="one">1× dollars</option><option value="custom">Custom</option><option value="none">Stock only</option></select></label>
        <label hidden>Coin $ / stock $<input name="custom" type="number" inputmode="decimal" min="0" max="100" step="any" required></label>
        <label>Coin cost (bps)<input name="bps" type="number" inputmode="decimal" min="0" max="10000" step="any" required></label>
      </div>
      <div class="risk-result" aria-live="polite"></div>
      <div class="risk-actions">
        <button type="button" data-size hidden></button>
        <button type="button" data-csv hidden>Export replay CSV</button>
        <button type="button" data-reset>Reset assumptions</button>
      </div>
      <details class="risk-method"><summary>Assumptions and sources</summary>
        <p>The starting example assumes 100 long shares, a $500 loss budget and zero costs. Each interval applies observed percentage moves to the latest stock notional independently. No compounding. One basis point is 0.01% of absolute coin notional, charged once for the round trip. Stock costs, borrowing, funding, taxes, dividends and margin calls are excluded.</p>
        <p>The position uses the latest 63 matched returns for beta. The replay refits the slope with an intercept for each interval using 63 returns ending one observation before its opening date. A negative beta puts both legs on the same side. Fixed ratios stay constant.</p>
        <p>Stock closes from the SEC fails-to-deliver files, or IEX last trades for recent days, and ten-minute average coin prices from Uniswap pools at the same US session end. Each move runs between neighbouring available closes, so it can span weekends and sessions with no free price. Closing marks do not guarantee an executable fill.</p>
      </details>`;
    const form = root.querySelector('.risk-form'), out = root.querySelector('.risk-result');
    const field = (key) => form.querySelector('[name="' + key + '"]');
    const apply = root.querySelector('[data-size]'), download = root.querySelector('[data-csv]');
    function update() {
      field('custom').parentElement.hidden = settings.mode !== 'custom';
      field('custom').disabled = settings.mode !== 'custom';
      field('bps').disabled = settings.mode === 'none';
      apply.hidden = download.hidden = true;
      const p = readPosition(ctx.pairs, settings);
      current = p.error ? null : p;
      if (p.error) {
        out.textContent = p.error;
      } else {
        const [date, spot, stock] = ctx.pairs.at(-1);
        const hedgeUSD = -p.shares * stock * p.ratio;
        const result = replay(ctx.pairs, p);
        out.innerHTML = '<p class="risk-legs">Hypothetical · <b>' + money(Math.abs(p.shares) * stock)
          + ' ' + ctx.ticker + ' ' + settings.side + '</b>'
          + (hedgeUSD ? ' · <b>' + number(Math.abs(hedgeUSD / spot), 8) + ' ' + ctx.coin
            + (hedgeUSD < 0 ? ' short' : ' long') + '</b> (' + money(Math.abs(hedgeUSD))
            + ' at ' + number(p.ratio, 3) + '×)' : ' · No coin leg') + '</p>'
          + '<p class="risk-note">' + date + ' · ' + ctx.ticker + ' ' + mark(stock) + ' · '
          + ctx.coin + ' ' + mark(spot) + ' · Matched at the US close.</p>'
          + (result ? comparison(result, p) + '<p class="risk-note">63 moves between available closes from ' + result.rows[0].start + ' to ' + date + ', some over several sessions'
            + (p.mode === 'beta' ? '. Each hedge uses a fresh beta from before the move.' : '. The ratio stays fixed.') + '</p>'
            : '<p>Too few valid observations for all 63 moves. A rolling hedge needs 128 closes and a usable fit for each move.</p>');
        if (result) {
          const n = result.net.size;
          apply.hidden = !(n > 0 && n <= 1e9 && n !== Math.abs(p.shares));
          apply.textContent = 'Test ' + number(n || 0) + ' shares';
          apply.onclick = () => {
            field('shares').value = settings.shares = String(n);
            field('shares').focus();
            update();
          };
          download.hidden = false;
          download.onclick = () => {
            const a = document.createElement('a');
            a.href = URL.createObjectURL(new Blob([csv(ctx, p, result)], { type: 'text/csv' }));
            a.download = ctx.ticker + '-hypothetical-replay-' + date + '.csv';
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
          };
        }
      }
      root.dispatchEvent(new CustomEvent('position', { bubbles: true }));
    }
    function sync() {
      for (const key of Object.keys(settings)) field(key).value = settings[key];
      update();
    }
    form.oninput = ({ target }) => {
      settings[target.name] = target.value;
      update();
    };
    root.querySelector('[data-reset]').onclick = () => {
      Object.assign(settings, defaults);
      sync();
    };
    sync();
  }
  const api = { render, restore, readPosition, replay, csv, position: () => current && { ...current } };
  if (node) module.exports = api;
  else root.TraderRisk = api;
})(globalThis);
