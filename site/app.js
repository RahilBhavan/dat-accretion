'use strict';
// design-owner: rahil-design because this is Rahil's public research page (Proofline).
// One state, { firm, week }, drives the week, the price ruler and every chart, and is kept in the URL.
// Charts are hand-drawn inline SVG at the container's pixel width, so text stays 14px on phones; no chart library.
// Every figure comes from data.json (dat/build_site.py). Facts only: how a trade moved coins per share, never a verdict.

let DATA = null;
const STATE = { firm: 'MSTR', week: null };
const FIRMS = ['MSTR', 'BMNR', 'SBET'];
const FIRM = {
  MSTR: { name: 'Strategy', coin: 'BTC', coinName: 'bitcoin', pref: 'STRC', per: 1e8, unit: 'sats per share', digits: 0, rotation: 'sell common, retire STRC', side: 'below' },
  BMNR: { name: 'BitMine', coin: 'ETH', coinName: 'ether', pref: 'BMNP', per: 1000, unit: 'ETH per 1,000 shares', digits: 3, rotation: 'sell BMNP, buy back common', side: 'above' },
  SBET: { name: 'SharpLink', coin: 'ETH', coinName: 'ether', pref: null, per: 1000, unit: 'ETH per 1,000 shares', digits: 3 },
};
// Bar causes in stacking order: [key, legend label, fill class]. Common is ink, preferred citrus, the rest quiet or hatched.
const CAUSES = [['common', 'Common stock', 'common'], ['est', 'Common, estimated (BitMine)', 'est'], ['pref', 'Preferred stock', 'pref'], ['coins', 'Coin trades', 'coins'],
  ['carry', 'Dividends, interest, staking', 'carry'], ['residual', 'Unexplained by filings', 'residual']];
const MINUS = '−';
const $ = id => document.getElementById(id);

// ---- formatting ----
function esc(s) {
  return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
const sign = (x, plus) => (x < 0 ? MINUS : plus && x > 0 ? '+' : '');
function usd(x, plus) {
  if (x == null || isNaN(x)) return '-';
  const a = Math.abs(x), [div, unit] = a >= 999.95e6 ? [1e9, 'B'] : a >= 999.95e3 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'k'] : [1, ''];
  return sign(x, plus) + '$' + (a / div).toFixed(unit ? (unit === 'M' && a < 10e6 ? 2 : 1) : 0) + unit;
}
// Two decimals under 1 bp, so a small filed trade never prints as zero.
function bps(x) {
  if (x == null || isNaN(x)) return '-';
  const a = Math.abs(x), t = a.toFixed(a >= 100 ? 0 : a >= 1 ? 1 : 2);
  return (+t === 0 ? '' : sign(x, true)) + t + ' bp';
}
const num = (x, d = 0) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const price = x => '$' + num(x, 2);
const dateOf = (iso, o) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { ...o, timeZone: 'UTC' });
const longDate = iso => dateOf(iso, { month: 'short', day: 'numeric', year: 'numeric' });
const shortDate = iso => dateOf(iso, { month: 'short', day: 'numeric' });
const daysAgo = iso => Math.floor((Date.now() - Date.parse(iso + 'T00:00:00Z')) / 864e5);
const cap = s => s[0].toUpperCase() + s.slice(1);
const T = iso => Date.parse(iso + 'T00:00:00Z');
const listed = xs => xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
// The restyled copy of a filing (dat/filings.py) when built, else the document on sec.gov.
const doc = u => (DATA.pages && DATA.pages[u]) || u;
const link = (u, text, label) => '<a href="' + esc(doc(u)) + '" target="_blank" rel="noopener"' + (label ? ' aria-label="' + esc(label) + '"' : '') + '>' + text + '</a>';

// ---- weeks ----
const weeksOf = firm => DATA.weeks.filter(w => w.firm === firm);
const latest = firm => weeksOf(firm).pop();
const current = () => weeksOf(STATE.firm).find(w => w.week_end === STATE.week);
// A row dated the last day of a quarter comes from a 10-Q or a split 8-K and covers part of a week.
const partial = iso => /-(03-31|06-30|09-30|12-31)$/.test(iso) && new Date(iso + 'T00:00:00Z').getUTCDay() !== 0;
const span = iso => partial(iso) ? 'part week to ' : 'week ending ';
const whenText = w => (w.firm === 'SBET' ? 'filed for ' : span(w.week_end)) + longDate(w.week_end) + ', prices ' + longDate(w.price_date)
  + (w.q_date && w.q_date !== w.price_date ? ' (' + FIRM[w.firm].pref + ' ' + shortDate(w.q_date) + ')' : '');
const toBp = w => 1e4 / (w.n * w.S * w.p);  // dollars of value to common -> basis points of that week's n
const breakEven = w => 100 * w.m;
const close = w => w.q == null ? null : 100 * w.q;
// Filed trades: common, preferred and coin rows as filed. Carry, estimated issuance, price and the residual are apart.
const trades = w => w.items.filter(i => i.action !== 'carry');
const tradesBp = w => trades(w).reduce((a, i) => a + i.bp, 0);
function parts(w) {
  const k = toBp(w), v = w.value, est = w.est_issuance || 0;
  return { common: (v.issue_common + v.buyback_common - est) * k, est: est * k, pref: (v.issue_pref + v.retire_pref) * k, coins: v.coins * k, carry: v.carry * k, residual: v.residual * k };
}
const addsAt = w => w.firm === 'SBET' ? w.m < 1 : w.q == null || w.preferred_source === 'issue' ? null : w.firm === 'MSTR' ? w.m > w.q : w.m < w.q;

// ---- the week in words ----
// actions.csv notes say where a row's dollars are not the 8-K's own: estimated at a close, or taken from the 10-Q.
const isEst = i => /estimated/.test(i.note || '');
const tenQ = i => ((i.note || '').match(/10-Q[^(]*\((https:[^)]+)\)/) || [])[1];
function tradeWords(w) {
  const by = {};
  for (const i of trades(w)) {
    const g = by[i.action + i.ticker] = by[i.action + i.ticker] || { ...i, firm: w.firm, usd: 0, units: 0 };
    g.usd += i.usd; g.units += i.units;
  }
  const say = { issue_common: g => 'sold ' + usd(g.usd) + ' of common stock', buyback_common: g => 'bought back ' + (isEst(g) ? num(g.units) + ' shares of common stock (about ' + usd(g.usd) + ', estimated)' : usd(g.usd) + ' of common stock'),
    issue_pref: g => 'sold ' + usd(g.usd) + ' of ' + g.ticker + ' preferred', retire_pref: g => 'retired ' + usd(g.units) + ' of ' + g.ticker + ' preferred for ' + usd(g.usd),
    buy_coin: g => (g.firm === 'BMNR' ? 'acquired ' : 'bought ') + num(g.units) + ' ' + g.ticker, sell_coin: g => 'sold ' + num(g.units) + ' ' + g.ticker };
  return ['issue_common', 'issue_pref', 'buyback_common', 'retire_pref', 'buy_coin', 'sell_coin'].flatMap(a => Object.values(by).filter(g => g.action === a).map(say[a]));
}
function statement(w) {
  const words = tradeWords(w), name = FIRM[w.firm].name;
  return words.length ? name + ' ' + listed(words) + '.' : name + ' filed no stock or coin trades.';
}

function rowsOf(w) {
  const rows = [], k = toBp(w), nm = FIRM[w.firm];
  const what = { issue_common: 'Sold common stock', buyback_common: 'Bought back common', issue_pref: 'Sold ' + nm.pref, retire_pref: 'Retired ' + nm.pref, buy_coin: (w.firm === 'BMNR' ? 'Acquired ' : 'Bought ') + nm.coinName, sell_coin: 'Sold ' + nm.coinName };
  const order = i => /common/.test(i.action) ? 0 : /pref/.test(i.action) ? 1 : 2;
  for (const i of trades(w).sort((a, b) => order(a) - order(b))) {
    const common = /common/.test(i.action), pref = /pref/.test(i.action);
    // Why the row adds or subtracts: what was paid or received per $1 of net coins, or per $100 of claim.
    const how = common ? num(i.units) + ' shares at ' + (isEst(i) ? 'the ' + price(i.price) + ' close (dollars estimated)' : price(i.price)) + (i.m ? ', or $' + i.m.toFixed(2) + ' per $1 of net coins' : '')
      : pref ? usd(i.units) + ' of claims at ' + price(i.price) + ' per $100'
      : num(i.units) + ' ' + i.ticker + ' at ' + price(i.price) + (isEst(i) ? ' (estimated)' : '') + ', valued at the week\'s close' + (w.firm === 'BMNR' ? '. Staking rewards are not separated' : '');
    rows.push({ per100: i.per100, received: i.action.startsWith('issue_') || i.action === 'sell_coin', what: what[i.action] + ' · ' + usd(i.usd), how, bp: i.bp, cls: common ? 'common' : pref ? 'pref' : 'coins', urls: [i.url], tenQ: tenQ(i) });
  }
  if (Math.abs(w.est_issuance || 0) >= 0.5) rows.push({ what: 'Estimated share issuance', how: 'Not disclosed weekly; inferred from the change in cash', bp: w.est_issuance * k, cls: 'est', urls: [] });
  const carry = w.items.filter(i => i.action === 'carry');
  if (carry.length) {
    const cash = carry.reduce((a, i) => a + i.usd, 0), stake = carry.reduce((a, i) => a + i.units, 0);
    rows.push({ what: stake ? 'Staking rewards' : cash > 0 ? 'Interest received, net' : w.firm === 'MSTR' ? 'Dividends and interest' : 'Preferred dividends',
      how: stake ? num(stake) + ' ETH, inferred from stated holdings' : usd(Math.abs(cash)) + (cash > 0 ? ' received' : ' paid'), bp: carry.reduce((a, i) => a + i.bp, 0), cls: 'carry', urls: [...new Set(carry.map(i => i.url))] });
  }
  rows.push({ what: 'Unexplained by the filings', how: 'The residual: not a trade', bp: w.value.residual * k, cls: 'residual', urls: [] });
  return rows;
}

function drawDaily(w, f) {
  const box = $('daily'), rows = DATA.daily?.[w.firm];
  box.hidden = true;
  box.replaceChildren();
  if (w !== latest(w.firm) || !rows) return;
  box.hidden = false;
  if (!rows.length) {
    box.textContent = 'No complete set of later closes is available. ' + DATA.daily_status[w.firm];
    return;
  }
  const last = rows.at(-1), be = breakEven(last), gap = last.close - be;
  const tight = w.firm === 'BMNR' && gap * (last.close - be * w.refit_m / w.m) < 0;
  const where = Math.abs(gap) < 0.005 ? 'within half a cent of' : price(Math.abs(gap)) + (gap < 0 ? ' below' : ' above');
  box.innerHTML = '<h3>After the filing period</h3><p>At the ' + longDate(last.date) + ' close, ' + f.pref + ' was <b>'
    + price(last.close) + '</b>, ' + where + ' the updated break-even of <b>' + price(be) + '</b>.</p>'
    + '<p class="note">This estimate holds the balance sheet fixed at ' + longDate(w.week_end) + '.'
    + (w.firm === 'BMNR' ? ' BitMine’s share count is estimated.' : '') + (tight ? ' The estimate could change which side the close falls on.' : '') + '</p>'
    + '<p class="note">Daily repricing is separate from weekly checks. ' + esc(DATA.daily_status[w.firm]) + '</p>'
    + '<details class="fold"><summary>Daily closes and inputs</summary><table aria-label="Closes since the last balance, in US dollars">'
    + '<thead><tr><th>Date</th><th>' + f.pref + '</th><th>Break-even</th></tr></thead>'
    + rows.slice().reverse().map(r => '<tbody><tr><th scope="row">' + shortDate(r.date) + '</th><td>' + price(r.close)
      + '</td><td>' + price(breakEven(r)) + '</td></tr><tr><td colspan="3">' + w.firm + ' ' + price(r.s) + ' · '
      + f.coin + ' ' + price(r.p) + ' · m ' + r.m.toFixed(3) + '</td></tr></tbody>').join('')
    + '</table><p class="note">IEX last trades or SEC closes, and Uniswap coin averages at 00:00 UTC after the same date. Break-even uses unrounded net mNAV.</p></details>';
}

function drawWeek() {
  const w = current(), f = FIRM[w.firm];
  drawDaily(w, f);
  const primary = w.filing_urls[0];
  $('week-when').innerHTML = f.name + ', ' + whenText(w) + '. Source: ' + link(primary, 'SEC filing') + (w.filing_urls.length > 1 ? ' and ' + (w.filing_urls.length - 1) + ' more, linked by row' : '') + '.';
  if (!w.value) {
    $('week-title').textContent = 'First week measured. Changes are counted from here.';
    $('answer').textContent = f.name + ' starts at ' + num(w.n * f.per, f.digits) + ' ' + f.unit + ', net of debt and preferred.';
    $('receipt').innerHTML = '';
    return drawGauge(w);
  }
  $('week-title').textContent = statement(w);
  const t = tradesBp(w), native = w.n * t / 1e4 * f.per, has = trades(w).length;
  $('answer').innerHTML = has ? '<mark>' + bps(t) + '</mark> from filed trades: ' + (Math.abs(native) < 0.5 / 10 ** f.digits ? 'under ' + (1 / 10 ** f.digits).toFixed(f.digits) : sign(native, true) + num(Math.abs(native), f.digits))
    + ' ' + f.unit + ', on ' + num(w.n * f.per, f.digits) + ' net.' : 'With no trades, the change came from the rows below.';
  $('answer').append(' Filed effect ' + usd(w.filed_effect, true) + '. Unexplained ' + usd(w.value.residual || 0, true) + ' (' + w.control + ').');
  const rows = rowsOf(w), lo = Math.min(0, ...rows.map(r => r.bp)), hi = Math.max(0, ...rows.map(r => r.bp)), span = hi - lo || 1;
  const pct = v => (v - lo) / span * 100, net = rows.reduce((a, r) => a + r.bp, 0), k = toBp(w);
  const other = [['the ' + f.coinName + ' price move', w.price * k], [w.firm === 'MSTR' ? 'converts crossing their conversion price' : 'warrants and options crossing their exercise price', w.itm_flip * k]].filter(x => Math.abs(x[1]) >= 0.05);
  $('receipt').innerHTML = '<ul class="rc" style="--zero:' + pct(0).toFixed(2) + '%">' + rows.map(r => '<li><span class="what">' + esc(r.what) + '<span class="how">' + esc(r.how)
    + r.urls.map((u, j) => ' · ' + link(u, 'filing' + (r.urls.length > 1 ? ' ' + (j + 1) : ''), 'Filing for: ' + r.what)).join('') + (r.tenQ ? ' · dollars from the ' + link(r.tenQ, '10-Q', '10-Q for: ' + r.what) : '')
    + (r.per100 == null ? '' : '<strong class="rate">' + cash2(r.per100) + ' to common holders per $100 ' + (r.received ? 'received' : 'spent') + '</strong>')
    + '</span></span><span class="bar" aria-hidden="true"><i class="fill-' + r.cls + '" style="left:' + pct(Math.min(0, r.bp)).toFixed(2)
    + '%;width:max(2px,' + (Math.abs(r.bp) / span * 100).toFixed(2) + '%)"></i></span><span class="bp">' + bps(r.bp) + '</span></li>').join('')
    + '<li class="sum"><span class="what">Net, before coin price</span><span class="bar"></span><span class="bp">' + bps(net) + '</span></li></ul>'
    + '<p class="after">' + (other.length ? 'Not drawn: ' + listed(other.map(x => x[0] + ' (' + bps(x[1]) + ')')) + '. ' : '') + 'Total change in net coins per share: <b>' + bps(w.observed * k) + '</b>. '
    + 'Ledger order allocates interactions between trades. ' + (has ? 'Each $100 figure values the change in net coins per share across all diluted shares at the period’s closing coin price. ' : '')
    + '1 bp is 0.01%. Bars use this week\'s own scale.</p>';
  drawGauge(w);
}

// ---- the price ruler: where the preferred closed against break-even, on one dollar scale for both preferreds ----
let RULER = null;
function domains() {
  const ps = DATA.weeks.filter(w => (w.q != null && w.preferred_source !== 'issue') && w.m != null).flatMap(w => [close(w), breakEven(w)]), ms = weeksOf('SBET').map(w => w.m).concat(1);
  const all = DATA.weeks.map(w => T(w.week_end));
  RULER = { lo: Math.floor(Math.min(...ps) / 10) * 10, hi: Math.ceil(Math.max(...ps) / 10) * 10, mlo: Math.floor(Math.min(...ms) * 10) / 10, mhi: Math.ceil(Math.max(...ms, 1.1) * 10) / 10, t0: Math.min(...all), t1: Math.max(...all) };
}
function drawGauge(w) {
  const f = FIRM[w.firm], el = $('gauge'), sbet = w.firm === 'SBET';
  if (w.preferred_source === 'issue') {
    $('gauge-title').textContent = 'BMNP issued at $80';
    el.replaceChildren();
    $('gauge-note').textContent = 'Offering price only. No exchange close for this week.';
    return;
  }
  if (!sbet && w.q == null) {
    const unissued = w.firm === 'BMNR' && w.week_end < '2026-06-14', head = DATA.headline.find(h => h.firm === w.firm);
    $('gauge-title').textContent = unissued ? f.pref + ' had not been issued yet' : 'Break-even is ' + price(breakEven(w)) + '. ' + f.pref + ' has no free price for this week';
    el.innerHTML = '';
    $('gauge-note').textContent = unissued ? 'No preferred price, so no break-even for this week.'
      : 'The SEC posts closing prices two to four weeks late and skips some days.' + (w === latest(w.firm) && head.pref_date ? ' The latest one is ' + price(head.pref_close) + ' on ' + longDate(head.pref_date) + '.' : '');
    return;
  }
  const be = sbet ? 1 : breakEven(w), at = sbet ? w.m : close(w), [lo, hi] = sbet ? [RULER.mlo, RULER.mhi] : [RULER.lo, RULER.hi];
  const show = v => sbet ? v.toFixed(3) : price(v), below = sbet || f.side === 'below', gap = Math.abs(at - be);
  $('gauge-title').textContent = sbet ? 'A buyback adds while net mNAV is below 1' : 'At closing prices, ' + f.name + ' adds net coins per share when ' + f.pref + ' is ' + f.side + ' ' + price(be);
  const W = el.clientWidth || 400, H = 122, M = 6, X = v => M + (v - lo) / (hi - lo) * (W - 2 * M), y = 44, h = 26;
  const text = (x, yy, s, cls) => { const half = s.length * 3.8, cx = Math.max(half, Math.min(W - half, x)); return '<text class="' + cls + '" x="' + cx.toFixed(1) + '" y="' + yy + '" text-anchor="middle">' + s + '</text>'; };
  const [a, b] = below ? [X(lo), X(be)] : [X(be), X(hi)];
  el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc((sbet ? 'Net mNAV ' : f.pref + ' closed at ') + show(at) + '; break-even ' + show(be) + '. The trade adds ' + (below ? 'below' : 'above') + ' break-even.') + '">'
    + '<rect class="track" x="' + X(lo) + '" y="' + y + '" width="' + (X(hi) - X(lo)) + '" height="' + h + '"/><rect class="side" x="' + a + '" y="' + y + '" width="' + (b - a) + '" height="' + h + '"/>'
    + '<line class="be" x1="' + X(be) + '" x2="' + X(be) + '" y1="' + (y - 14) + '" y2="' + (y + h) + '"/>' + text(X(be), y - 22, 'Break-even ' + (sbet ? '1' : price(be)), 'strong')
    + '<circle class="dot" cx="' + X(at) + '" cy="' + (y + h / 2) + '" r="8"/><line class="cursor" x1="' + X(at) + '" x2="' + X(at) + '" y1="' + (y + h / 2 + 8) + '" y2="' + (y + h + 12) + '"/>' + text(X(at), y + h + 28, (sbet ? 'Net mNAV ' : 'Closed ') + show(at), 'strong')
    + text(X(lo), H - 2, sbet ? lo.toFixed(1) : '$' + lo, '') + text(X(hi), H - 2, sbet ? hi.toFixed(1) : '$' + hi, '') + '</svg>';
  const sale = trades(w).find(i => i.action === 'issue_common' && i.m != null);
  const execution = sale ? ' The filed common sale raised ' + price(sale.m) + ' per $1 of net coins, compared with ' + price(w.m) + ' at the close.' : '';
  // Compare the two independently anchored paths for this observation.
  const tight = (w.m - w.q) * (w.refit_m - w.q) < 0;
  $('gauge-note').textContent = (sbet ? 'Net mNAV was ' + show(at) + ' at the ' + shortDate(w.price_date) + ' close. SharpLink has no preferred stock.'
    : 'It closed at ' + show(at) + ' on ' + shortDate(w.q_date) + ', ' + price(gap) + (gap < 1e-10 ? ' from break-even' : at < be ? ' below' : ' above') + '. The rotation: ' + f.rotation + '. Break-even is $100 × net mNAV (' + w.m.toFixed(3) + ').')
    + (sbet ? '' : ' This is a hypothetical trade at closing prices.' + execution)
    + (w.refit_m ? ' Reclassifying estimated staking rewards and refitting shares moves m from ' + w.m.toFixed(6) + ' to ' + w.refit_m.toFixed(6) + '.' : '')
    + (tight ? ' The refit reverses the direction.' : '');
}

// A week with no preferred price shows the latest one under its own date.
function latestPref(w) {
  const h = DATA.headline.find(h => h.firm === w.firm);
  return w.q != null ? price(close(w)) : h?.pref_date ? price(h.pref_close) + ' on ' + shortDate(h.pref_date) : 'has no free price';
}

// The latest trade effect excludes carry and revaluation. The history shows levels.
function overview() {
  const matched = DATA.shared_dates?.at(-1);
  const comparison = matched ? 'Last shared holdings date: ' + longDate(matched.holdings)
    + ' (prices ' + longDate(matched.prices) + '). ' : 'Shared observation unavailable. ';
  $('overview').innerHTML = '<div class="ledger-head"><h2>Latest filings</h2><span>Trade effect</span></div>' +
    FIRMS.map(firm => {
      const w = latest(firm), f = FIRM[firm];
      const where = !f.pref ? 'Buybacks add below 1× net mNAV' :
        f.pref + ' ' + latestPref(w) + ' · Adds ' + f.side + ' ' + price(breakEven(w)) + ' at close';
      return '<button type="button" class="issuer" data-firm="' + firm + '"><span class="issuer-name">' + f.name +
        ' <small>' + firm + '</small></span><strong>' + (trades(w).length ? bps(tradesBp(w)) : 'No trades') +
        '</strong><span>' + shortDate(w.week_end) + ' · ' + w.m.toFixed(3) + '× net mNAV</span><span>' + where + '</span></button>';
    }).join('') + '<p class="note">' + comparison + 'Trade effects are in basis points of net coins per share. 100 bp equals 1%. BitMine’s share count is <a href="#estimated">estimated</a> between filings.</p>';
  $('overview').onclick = ev => {
    const button = ev.target.closest('.issuer');
    if (!button) return;
    const firm = button.dataset.firm;
    select(firm, latest(firm).week_end);
    if (matchMedia('(max-width: 900px)').matches) document.querySelector('.trace').scrollIntoView({block:'nearest'});
  };
  $('trace-stock').onchange = e => select(e.target.value,latest(e.target.value).week_end);
  for (const button of document.querySelectorAll('.metrics button')) button.onclick = () => {
    field = button.dataset.field;
    drawTrace();
  };
}

let field = 'n';
function drawTrace() {
  const firm = STATE.firm, f = FIRM[firm], ws = weeksOf(firm), active = ws.indexOf(current());
  $('trace-stock').value = firm;
  $('stock-moves').href = 'trader.html?ticker=' + firm;
  for (const b of document.querySelectorAll('.metrics button')) b.setAttribute('aria-pressed',b.dataset.field === field);
  for (const b of document.querySelectorAll('.issuer')) b.setAttribute('aria-pressed',b.dataset.firm === firm && STATE.week === latest(firm).week_end);
  const unit = field === 'n' ? 'net ' + f.unit : field === 'm' ? 'net mNAV' : firm + ' close on reported dates';
  const fmt = val => field === 'n' ? num(val*f.per,f.digits) : field === 'm' ? val.toFixed(3)+'×' : price(val);
  const plot = $('trace-plot'), W = plot.clientWidth, H = W < 430 ? 145 : 190;
  if (!W) return;
  const vals = ws.map(w => w[field]), lo = Math.min(...vals), hi = Math.max(...vals);
  const left = 9, right = W - (field === 's' || firm === 'MSTR' ? 74 : 62), bottom = H-33;
  const date = w => field === 's' ? w.price_date : w.week_end;
  const start = T(date(ws[0])), end = T(date(ws.at(-1)));
  const x = date => left + (date-start) / (end-start || 1) * (right-left);
  const y = v => 12+(hi-v)/(hi-lo || 1)*(bottom-12);
  const xs = ws.map(w=>x(T(date(w)))), points = vals.map((v,i)=>xs[i]+','+y(v)).join(' ');
  const labels = [lo,(lo+hi)/2,hi].map(v=>'<path class="trace-rule" d="M'+left+' '+y(v)+'H'+right+'"/><text x="'+(W-1)+'" y="'+(y(v)+5)+'" text-anchor="end">'+fmt(v)+'</text>').join('');
  const count = W < 420 ? 2 : 4;
  const ticks = Array.from({length:count+1},(_,i)=>{
    const d = start + (end-start)*i/count;
    return '<text x="'+x(d)+'" y="'+(H-5)+'" text-anchor="'+(!i?'start':i===count?'end':'middle')+'">'+shortDate(new Date(d).toISOString().slice(0,10))+'</text>';
  }).join('');
  plot.innerHTML = '<svg aria-hidden="true" viewBox="0 0 '+W+' '+H+'"><defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="var(--signal)" stop-opacity=".18"/><stop offset="1" stop-color="var(--signal)" stop-opacity="0"/></linearGradient></defs>' +
    labels + ticks + (firm === 'SBET' ? '' : '<polygon fill="url(#wash)" points="'+left+','+bottom+' '+points+' '+right+','+bottom+'"/>' +
    '<polyline points="'+points+'" fill="none" stroke="var(--signal)" stroke-width="2.5" stroke-linejoin="round"/>') +
    vals.map((v,i)=>'<circle cx="'+xs[i]+'" cy="'+y(v)+'" r="'+(firm==='SBET'?4:2.2)+'" fill="var(--signal)"/>').join('') +
    '<path class="trace-guide" stroke-dasharray="3 4" stroke="var(--on-field)"/><circle class="trace-dot" r="6" stroke-width="3" stroke="var(--field)" fill="var(--signal)"/></svg>';
  const fmtDelta = v => sign(v,true) + fmt(Math.abs(v));
  function show(i) {
    const w=ws[i], change = (vals[i]/vals[0]-1)*100;
    $('trace-value').textContent = fmt(vals[i]);
    $('trace-unit').textContent = unit;
    $('trace-delta').innerHTML = sign(change,true)+num(Math.abs(change),1)+'%<small>since '+ shortDate(date(ws[0]))+'</small>';
    const effect = trades(w).length ? 'Trades '+bps(tradesBp(w)) : 'No trades';
    const move = field === 'n' ? shortDate(w.week_end)+' · Total '+bps(w.observed * toBp(w))+' · '+effect :
      'Change since '+shortDate(date(ws[i-1] || w))+' · '+fmtDelta(vals[i] - vals[Math.max(0,i-1)]);
    $('trace-caption').textContent = i ? move : 'First observation in this series';
    $('trace-source').innerHTML = link(w.filing_urls[0], 'SEC filing') + ' · ' + longDate(field==='s'?w.price_date:w.week_end);
    plot.querySelector('.trace-guide').setAttribute('d','M'+xs[i]+' 6V'+bottom);
    const dot = plot.querySelector('.trace-dot');
    dot.setAttribute('cx',xs[i]); dot.setAttribute('cy',y(vals[i]));
  }
  show(active);
  scrub(plot,firm,ws,xs,firm+' '+unit+', select a filing date',w=>longDate(date(w))+', '+fmt(w[field])+' '+unit+', '+$('trace-caption').textContent);
  plot.onpointermove = ev => {
    if (ev.pointerType !== 'mouse') return;
    const at = ev.clientX - plot.getBoundingClientRect().left;
    show(xs.reduce((best,v,i)=>Math.abs(v-at)<Math.abs(xs[best]-at)?i:best,0));
  };
  plot.onpointerleave = () => show(active);
}
function asof() {
  const weekly = ['MSTR', 'BMNR'].map(latest), held = DATA.behind || [], through = weekly.map(w => w.week_end).sort()[0];
  const rest = weekly.filter(w => !held.some(b => b.firm === w.firm)).map(w => w.week_end).sort()[0];
  let s = '<a href="filings/index.html">SEC filings</a> through <b>' + longDate(through) + '</b>';
  s += held.map(b => ' <strong class="stale">' + esc(b.name) + ' is shown as of ' + longDate(b.last_week) + ': ' + (b.url ? '<a href="' + esc(b.url) + '" target="_blank" rel="noopener">a later filing</a>' : 'a later filing') + ' is not yet included.</strong>').join('');
  // Weekly filers report on Mondays for the week ending Sunday: more than 9 days means a missed refresh.
  if (rest && daysAgo(rest) > 9) s += ' <strong class="stale">Behind: filings after ' + longDate(rest) + ' are not yet included.</strong>';
  $('asof').innerHTML = s;
}

// ---- charts: shared helpers ----
function months(X, y) {
  let s = '';
  const d = new Date(RULER.t0);
  for (let m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); +m <= RULER.t1; m.setUTCMonth(m.getUTCMonth() + 1)) {
    s += '<line class="axis" x1="' + X(+m) + '" x2="' + X(+m) + '" y1="' + y + '" y2="' + (y + 6) + '"/><text x="' + X(+m) + '" y="' + (y + 21) + '" text-anchor="middle">' + m.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) + '</text>';
  }
  return s;
}
// A chart is one slider: click or tap picks the nearest week, arrow keys step, and the value is read out in words.
function scrub(el, firm, weeks, xs, label, valueText) {
  const i = Math.max(0, weeks.findIndex(w => w.week_end === STATE.week));
  const on = firm === STATE.firm && weeks[i].week_end === STATE.week, at = on ? i : weeks.length - 1;
  const set = { role: 'slider', tabindex: 0, 'aria-label': label, 'aria-valuemin': 1, 'aria-valuemax': weeks.length, 'aria-valuenow': at + 1, 'aria-valuetext': valueText(weeks[at]) };
  for (const [k, v] of Object.entries(set)) el.setAttribute(k, v);
  el.onclick = ev => {
    const x = ev.clientX - el.getBoundingClientRect().left;
    let best = 0;
    xs.forEach((v, j) => { if (Math.abs(v - x) < Math.abs(xs[best] - x)) best = j; });
    select(firm, weeks[best].week_end);
  };
  el.onkeydown = ev => {
    const d = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: weeks.length - 1 }[ev.key];
    if (d == null) return;
    ev.preventDefault();
    select(firm, weeks[Math.max(0, Math.min(weeks.length - 1, d))].week_end);
  };
}
const shown = el => el.offsetParent !== null && el.clientWidth > 0;

// ---- causes by week: three firms, one scale in basis points ----
let BARS = null;
function barDomain() {
  let lo = 0, hi = 0;
  for (const w of DATA.weeks.filter(x => x.value)) {
    const v = Object.values(parts(w));
    hi = Math.max(hi, v.reduce((a, x) => a + Math.max(x, 0), 0));
    lo = Math.min(lo, v.reduce((a, x) => a + Math.min(x, 0), 0));
  }
  BARS = { lo: lo * 1.04, hi: hi * 1.04 };
}
const hatch = (id, color, angle, w) => '<pattern id="' + id + '" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(' + angle + ')"><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(' + color + ');stroke-width:' + w + '"/></pattern>';
function drawBars(firm) {
  const el = $('bars-' + firm);
  if (!shown(el)) return;
  const weeks = weeksOf(firm).filter(w => w.value), W = el.clientWidth, last = firm === 'SBET' || innerWidth <= 760, plot = 168, H = plot + (last ? 26 : 4), L = 48;
  const Y = v => 4 + (BARS.hi - v) / (BARS.hi - BARS.lo) * (plot - 8), day = (W - L - 32) / ((RULER.t1 - RULER.t0) / 864e5), full = Math.max(4, Math.min(30, day * 4.6));
  const X = t => L + 12 + (t - RULER.t0) / 864e5 * day, xs = weeks.map(w => X(T(w.week_end)));
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><defs>' + hatch('r-' + firm, '--muted', -45, 1.4) + hatch('e-' + firm, '--fg', 45, 3) + '</defs>';
  weeks.forEach((w, i) => { if (firm === STATE.firm && w.week_end === STATE.week) s += '<rect class="sel" x="' + (xs[i] - full / 2 - 5) + '" y="0" width="' + (full + 10) + '" height="' + plot + '"/>'; });
  for (const t of [50, 0, -100]) if (t > BARS.lo && t < BARS.hi) s += '<text x="' + (L - 8) + '" y="' + (Y(t) + 5) + '" text-anchor="end">' + sign(t, true) + Math.abs(t) + '</text>' + (t ? '<line class="axis" x1="' + (L - 4) + '" x2="' + L + '" y1="' + Y(t) + '" y2="' + Y(t) + '"/>' : '');
  weeks.forEach((w, i) => {
    const near = Math.min(i ? xs[i] - xs[i - 1] : 99, i < xs.length - 1 ? xs[i + 1] - xs[i] : 99), bw = Math.max(2.5, Math.min(full, near * 0.8)), p = parts(w);
    let up = 0, dn = 0;
    for (const [key, , cls] of CAUSES) {
      const v = p[key];
      if (Math.abs(v) < 0.02) continue;
      const a = v > 0 ? up : dn, b = a + v;
      if (v > 0) up = b; else dn = b;
      const fill = cls === 'residual' ? ' style="fill:url(#r-' + firm + ')"' : cls === 'est' ? ' style="fill:url(#e-' + firm + ')"' : ' class="seg-' + cls + '"';
      s += '<rect' + fill + ' x="' + (xs[i] - bw / 2).toFixed(1) + '" y="' + Math.min(Y(a), Y(b)).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.abs(Y(a) - Y(b)).toFixed(1) + '"/>';
    }
    s += '<line class="net" x1="' + (xs[i] - bw / 2 - 3) + '" x2="' + (xs[i] + bw / 2 + 3) + '" y1="' + Y(up + dn) + '" y2="' + Y(up + dn) + '"/>';
  });
  s += '<line class="zero" x1="' + L + '" x2="' + W + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>' + (last ? months(X, plot) : '');
  el.innerHTML = s + '</svg>';
  scrub(el, firm, weeks, xs, FIRM[firm].name + ': change in net coins per share by cause', w => whenText(w) + ': filed trades ' + bps(tradesBp(w)) + ', net before coin price ' + bps(Object.values(parts(w)).reduce((a, x) => a + x, 0)));
}
function barsRead() {
  const w = current(), f = FIRM[w.firm];
  $('bars-read').innerHTML = '<b>' + f.name + ', ' + whenText(w) + '.</b> ' + (w.value ? esc(statement(w)) + ' Filed trades <b>' + bps(tradesBp(w)) + '</b>. ' : 'First week measured. ') + link(w.filing_urls[0], 'Open the filing');
  document.querySelectorAll('.bar-row').forEach(r => r.classList.toggle('on', r.dataset.firm === STATE.firm));
}

// ---- preferred price against break-even, in dollars ----
function drawPrice() {
  const el = $('price'), firm = STATE.firm, f = FIRM[firm], sbet = firm === 'SBET', ws = weeksOf(firm).filter(w => sbet || (w.q != null && w.preferred_source !== 'issue')), w0 = current();
  $('price-title').textContent = sbet ? 'SharpLink\'s net mNAV against 1' : f.pref + '\'s price against ' + f.name + '\'s break-even';
  const c = ws.filter(addsAt).length;
  $('price-sub').textContent = sbet ? 'Filed dates only, with nothing drawn between them. A buyback adds in the tinted area, below 1: ' + c + ' of ' + ws.length + ' filed dates.'
    : 'Weekly closes. The rotation adds while the close is in the tinted area, ' + f.side + ' break-even: ' + c + ' of ' + ws.length + ' filed weeks. Both preferreds share this dollar scale.';
  if (!shown(el)) return;
  const W = el.clientWidth, H = 300, M = { l: 48, r: W < 600 ? 12 : 150, t: 14, b: 28 }, [lo, hi] = sbet ? [RULER.mlo, RULER.mhi] : [RULER.lo, RULER.hi];
  const X = t => M.l + 8 + (t - RULER.t0) / (RULER.t1 - RULER.t0) * (W - M.l - M.r - 8), Y = v => M.t + (hi - v) / (hi - lo) * (H - M.t - M.b), xs = ws.map(w => X(T(w.week_end)));
  const at = w => sbet ? w.m : close(w), be = w => sbet ? 1 : breakEven(w), show = v => sbet ? v.toFixed(3) : price(v);
  const pts = g => ws.map((w, i) => xs[i].toFixed(1) + ',' + Y(g(w)).toFixed(1)).join('L'), below = sbet || f.side === 'below', edge = below ? Y(lo) : Y(hi);
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">';
  const x0 = sbet ? X(RULER.t0) : xs[0], x1 = sbet ? X(RULER.t1) : xs[xs.length - 1];
  s += sbet ? '<rect class="band" x="' + x0 + '" y="' + Y(1) + '" width="' + (x1 - x0) + '" height="' + (Y(lo) - Y(1)) + '"/>' : '<path class="band" d="M' + pts(be) + 'L' + x1 + ',' + edge + 'L' + x0 + ',' + edge + 'Z"/>';
  for (const v of sbet ? [lo, 1, hi] : [lo, 100, hi]) s += '<text x="' + (M.l - 8) + '" y="' + (Y(v) + 5) + '" text-anchor="end">' + (sbet ? v.toFixed(1) : '$' + v) + '</text>';
  s += '<line class="axis" x1="' + M.l + '" x2="' + M.l + '" y1="' + Y(hi) + '" y2="' + Y(lo) + '"/>' + months(X, H - M.b);
  const i = ws.findIndex(w => w.week_end === w0.week_end);
  if (i >= 0) s += '<line class="cursor" x1="' + xs[i] + '" x2="' + xs[i] + '" y1="' + M.t + '" y2="' + (H - M.b) + '"/>';
  s += sbet ? '<line class="ref" x1="' + x0 + '" x2="' + x1 + '" y1="' + Y(1) + '" y2="' + Y(1) + '"/>' + ws.map((w, j) => '<circle class="dot" cx="' + xs[j] + '" cy="' + Y(w.m) + '" r="5"/>').join('')
    : '<path class="ref" d="M' + pts(be) + '"/><path class="line" d="M' + pts(at) + '"/>';
  if (i >= 0) s += (sbet ? '' : '<circle class="open" cx="' + xs[i] + '" cy="' + Y(be(ws[i])) + '" r="5"/>') + '<circle class="pick" cx="' + xs[i] + '" cy="' + Y(at(ws[i])) + '" r="7"/>';
  if (W >= 600) {  // end labels, pushed apart to 20px so they never overlap
    const z = ws[ws.length - 1];
    let a = Y(at(z)), b = Y(be(z));
    if (Math.abs(a - b) < 20) { const m = (a + b) / 2, d = a <= b ? -10 : 10; a = m + d; b = m - d; }
    s += '<text class="strong" x="' + (x1 + 14) + '" y="' + (a + 5) + '">' + (sbet ? 'Net mNAV ' : f.pref + ' ') + show(at(z)) + '</text><text x="' + (x1 + 14) + '" y="' + (b + 5) + '">Break-even ' + (sbet ? '1' : show(be(z))) + '</text>';
  }
  el.innerHTML = s + '</svg>';
  const say = w => whenText(w) + ': ' + (sbet ? 'net mNAV ' : f.pref + ' ') + show(at(w)) + ', break-even ' + (sbet ? '1' : show(be(w)));
  scrub(el, firm, ws, xs, $('price-title').textContent, say);
  $('price-read').innerHTML = w0.preferred_source === 'issue' ? 'BMNP issued at $80. Excluded from market closes.' : i < 0 ? 'No ' + f.pref + (w0.firm === 'BMNR' && w0.week_end < '2026-06-14' ? ' price for this week: it had not been issued.' : ' price within seven days of this week’s end.') : '<b>' + cap(whenText(ws[i])) + '.</b> '
    + (sbet ? 'Net mNAV ' : 'Solid line: ' + f.pref + ' closed at ') + '<b>' + show(at(ws[i])) + '</b>. ' + (sbet ? '' : 'Dashed line: break-even <b>' + show(be(ws[i])) + '</b>. ') + link(ws[i].filing_urls[0], 'Open the filing');
}

// ---- totals since the first week, in dollars ----
function drawTotal() {
  const x = DATA.totals[STATE.firm], f = FIRM[STATE.firm];
  $('total-title').textContent = f.name + ' since ' + longDate(x.since) + ', in dollars to common';
  const nw = v => '<span class="nw">' + usd(v, true) + '</span>';
  const since = x.residual_since ?? x.residual_checked;
  const why = x.checked_from ? nw(x.residual - since) + ' of it falls before ' + longDate(x.checked_from) + ', when the 8-Ks did not itemize cash flows. ' + nw(since) + ' falls in the weeks since. Only periods with disclosed rounding limits are tested.'
    : STATE.firm === 'BMNR' ? 'BitMine\'s releases do not itemize cash flows, so no week is checked.' : 'It is mostly shares added on filed dates that no filing ties to an action.';
  $('total-note').innerHTML = 'Change in net coins per share × shares × coin price, added up by cause. The unexplained part is ' + nw(x.residual) + '. ' + why;
  const rows = [['Filed trades', x.actions, 'common'], ...(x.est_issuance ? [['Estimated issuance', x.est_issuance, 'est']] : []), [STATE.firm === 'SBET' ? 'Staking' : 'Dividends, interest', x.carry, 'carry'], ['Unexplained', x.residual, 'residual'],
    ['Coin price', x.price, 'carry'], [STATE.firm === 'MSTR' ? 'Convert crossings' : 'Warrant crossings', x.itm_flip, 'carry'], ['Total change', x.observed, 'common']];
  const lo = Math.min(0, ...rows.map(r => r[1])), hi = Math.max(0, ...rows.map(r => r[1])), pct = v => (v - lo) / (hi - lo || 1) * 100;
  $('total').style.setProperty('--zero', pct(0).toFixed(2) + '%');
  $('total').innerHTML = rows.map(([n, v, c], i) => '<div class="strip-row' + (i === rows.length - 1 ? ' obs' : '') + '"><span>' + n + '</span><span class="strip-bar" aria-hidden="true"><i class="fill-' + c + '" style="left:' + pct(Math.min(0, v)).toFixed(2) + '%;width:max(2px,' + (Math.abs(v) / (hi - lo || 1) * 100).toFixed(2) + '%)"></i></span><span>' + usd(v, true) + '</span></div>').join('');
}

// ---- BitMine ETH per 1,000 basic shares: the estimate dashed, filed share counts named under the axis ----
function drawEth() {
  const el = $('eth'), E = DATA.eth_per_share, ws = E.weeks, a = ws[0], z = ws[ws.length - 1];
  $('eth-standfirst').textContent = a.per_1000.toFixed(2) + ' on ' + longDate(a.week_end) + ' and ' + z.per_1000.toFixed(2) + ' in the week ending ' + longDate(z.week_end)
    + '. The dashed line uses an estimated share count; the squares use counts BitMine filed in its 10-Q and 10-K. Gross: ETH only, before cash and preferred. The axis does not start at zero.';
  if (!shown(el)) return;
  const W = el.clientWidth, H = 316, M = { l: 48, r: W < 600 ? 12 : 60, t: 14, b: 72 }, vals = ws.map(r => r.per_1000).concat(...E.filed.map(f => f.per_1000));
  const lo = Math.floor((Math.min(...vals) - 0.02) * 10) / 10, hi = Math.ceil((Math.max(...vals) + 0.02) * 10) / 10, base = H - M.b;
  const X = t => M.l + 8 + (t - RULER.t0) / (RULER.t1 - RULER.t0) * (W - M.l - M.r - 8), Y = v => M.t + (hi - v) / (hi - lo) * (base - M.t), xs = ws.map(r => X(T(r.week_end)));
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><line class="axis" x1="' + M.l + '" x2="' + M.l + '" y1="' + Y(hi) + '" y2="' + base + '"/>';
  for (let k = Math.round(lo * 10); k <= Math.round(hi * 10); k += 2) s += '<text x="' + (M.l - 8) + '" y="' + (Y(k / 10) + 5) + '" text-anchor="end">' + (k / 10).toFixed(1) + '</text>';
  const i = STATE.firm === 'BMNR' ? ws.findIndex(r => r.week_end === STATE.week) : -1;
  if (i >= 0) s += '<line class="cursor" x1="' + xs[i] + '" x2="' + xs[i] + '" y1="' + M.t + '" y2="' + base + '"/>';
  s += '<path class="ref" d="M' + ws.map((r, j) => xs[j].toFixed(1) + ',' + Y(r.per_1000).toFixed(1)).join('L') + '"/>';
  let lastX = -99;
  for (const f of E.filed) {
    const crowded = X(T(f.date)) - lastX < 46;  // very narrow screens: the date alone
    lastX = X(T(f.date));
    const x = X(T(f.date)), ys = f.per_1000.map(Y), top = Math.min(...ys), tall = Math.max(10, Math.max(...ys) - top), anchor = x < 80 ? 'start' : 'middle';
    s += '<rect class="pick" x="' + (x - 5) + '" y="' + (ys.length === 1 ? ys[0] - 5 : top) + '" width="10" height="' + tall + '"/><line class="axis" x1="' + x + '" x2="' + x + '" y1="' + (base + 26) + '" y2="' + (base + 32) + '"/>'
      + '<text x="' + (anchor === 'start' ? x - 6 : x) + '" y="' + (base + 47) + '" text-anchor="' + anchor + '" class="strong">' + (crowded ? '' : esc(f.what.split(' ')[0])) + '</text><text x="' + (anchor === 'start' ? x - 6 : x) + '" y="' + (base + 64) + '" text-anchor="' + anchor + '">' + (W < 600 ? dateOf(f.date, { month: 'numeric', day: 'numeric' }) : shortDate(f.date)) + '</text>';
  }
  if (i >= 0) s += '<circle class="dot" cx="' + xs[i] + '" cy="' + Y(ws[i].per_1000) + '" r="6"/>';
  if (W >= 600) s += '<text class="strong" x="' + (xs[xs.length - 1] + 12) + '" y="' + (Y(z.per_1000) + 5) + '">' + z.per_1000.toFixed(2) + '</text>';
  el.innerHTML = s + months(X, base) + '</svg>';
  scrub(el, 'BMNR', ws, xs, 'BitMine: ETH per 1,000 basic shares', r => span(r.week_end) + longDate(r.week_end) + ': ' + r.per_1000.toFixed(2) + (r.estimated ? ', estimated share count' : ', filed share count'));
  const r = i >= 0 ? ws[i] : z;
  $('eth-read').innerHTML = '<b>' + cap(span(r.week_end)) + longDate(r.week_end) + '.</b> ' + num(r.eth) + ' ETH ÷ ' + num(r.basic) + (r.estimated ? ' estimated' : ' filed') + ' shares = <b>' + r.per_1000.toFixed(2) + '</b> per 1,000. ' + link(r.filing_url, 'Open the release');
}

// ---- map ----
function shape(firm, x, y, r, cls) {
  if (firm === 'MSTR') return '<circle class="' + cls + '" cx="' + x + '" cy="' + y + '" r="' + r + '"/>';
  if (firm === 'BMNR') return '<rect class="' + cls + '" x="' + (x - r * .9) + '" y="' + (y - r * .9) + '" width="' + r * 1.8 + '" height="' + r * 1.8 + '"/>';
  return '<path class="' + cls + '" d="M' + x + ',' + (y - r * 1.2) + 'l' + r * 1.15 + ',' + r * 2 + 'h' + -r * 2.3 + 'Z"/>';
}
function drawMap() {
  const el = $('map');
  if (!shown(el) || !current()) return;
  const pts = DATA.weeks.filter(w => w.m != null && ((w.q != null && w.preferred_source !== 'issue') || w.firm === 'SBET')).map(w => ({ w, q: w.q ?? 1, m: w.m }));
  const qlo = Math.min(...pts.map(p => p.q)) - .06, qhi = 1.1, mlo = Math.min(...pts.map(p => p.m)) - .05, mhi = Math.max(...pts.map(p => p.m)) + .05;
  // One unit of q and one of m are the same length, so m = q is a true 45 degree line; the plot is cropped to the data.
  const W = Math.min(el.clientWidth, 560), L = 48, k = (W - L - 10) / (qhi - qlo), H = (mhi - mlo) * k + 46, X = q => L + (q - qlo) * k, Y = m => 6 + (mhi - m) * k;
  const xy = pts.map(p => [X(p.q), Y(p.m)]), sel = pts.findIndex(p => p.w.firm === STATE.firm && p.w.week_end === current().week_end);
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" style="max-width:' + W + 'px;cursor:pointer" role="img" aria-label="Net mNAV against preferred price over notional, one mark per firm-week. The table below lists every value.">';
  s += '<path class="band" d="M' + L + ',6H' + (W - 10) + 'V' + Y(qhi) + 'L' + X(Math.max(qlo, mlo)) + ',' + Y(Math.max(qlo, mlo)) + 'L' + L + ',' + Y(Math.max(qlo, mlo)) + 'Z"/>';
  s += '<path class="ref" d="M' + X(Math.max(qlo, mlo)) + ',' + Y(Math.max(qlo, mlo)) + 'L' + X(qhi) + ',' + Y(qhi) + '"/>';
  for (const v of [.8, 1, 1.2, 1.4]) if (v > mlo && v < mhi) s += '<text x="' + (L - 8) + '" y="' + (Y(v) + 5) + '" text-anchor="end">' + v.toFixed(1) + '</text>';
  for (const v of [.8, .9, 1]) if (v > qlo) s += '<text x="' + X(v) + '" y="' + (H - 24) + '" text-anchor="middle">' + v.toFixed(1) + '</text>';
  s += '<text x="' + (W - 10) + '" y="' + (H - 4) + '" text-anchor="end">q: preferred close ÷ $100</text><text class="strong" x="' + (L + 8) + '" y="26">Strategy\'s rotation adds: m &gt; q</text><text class="strong" x="' + (W - 14) + '" y="' + (H - 50) + '" text-anchor="end">BitMine\'s adds: m &lt; q</text>';
  for (const firm of FIRMS.filter(f => f !== STATE.firm).concat(STATE.firm)) {
    const own = pts.map((p, i) => i).filter(i => pts[i].w.firm === firm), on = firm === STATE.firm;
    if (on) s += '<polyline class="trail on" points="' + own.map(i => xy[i].map(v => v.toFixed(1)).join(',')).join(' ') + '"/>';
    s += own.map(i => shape(firm, xy[i][0], xy[i][1], on ? 5 : 4, on ? 'open' : 'faint')).join('');
  }
  if (sel >= 0) s += shape(STATE.firm, xy[sel][0], xy[sel][1], 8, 'pick');
  el.innerHTML = s + '</svg>';
  el.onclick = ev => {
    const r = el.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top, d = xy.map(p => Math.hypot(p[0] - x, p[1] - y)), i = d.indexOf(Math.min(...d));
    if (d[i] < 28) select(pts[i].w.firm, pts[i].w.week_end);
  };
  const w = current();
  $('map-read').innerHTML = 'Circles: Strategy. Squares: BitMine. Triangles: SharpLink. <b>' + FIRM[w.firm].name + ', ' + whenText(w) + ':</b> m ' + w.m.toFixed(3) + (w.preferred_source === 'issue' ? ', $80 issue only' : w.q == null ? ', no preferred price' : ', q ' + w.q.toFixed(3)) + '. ' + link(w.filing_urls[0], 'Open the filing');
}

// ---- tables ----
const millions = (x, plus) => { if (x == null) return '-'; const t = Math.abs(x / 1e6).toFixed(1); return (t === '0.0' ? '' : sign(x, plus)) + t; };
const file = u => link(u, esc(u.split('/').pop()));
function tables() {
  const heads = { issue_common: 'issue common', buyback_common: 'buy back common', issue_pref: 'issue preferred', retire_pref: 'retire preferred', coins: 'coin trades', carry: 'carry', residual: 'residual' };
  $('week-table').innerHTML = '<thead><tr><th>firm</th><th>week ending</th><th>price date</th><th>m</th><th>q</th><th>dollars moved</th>' + DATA.categories.map(c => '<th>' + heads[c] + '</th>').join('')
    + '<th>of which estimated</th><th>coin price</th><th>in-the-money flips</th><th>observed</th><th>observed (bp)</th><th>filing</th></tr></thead><tbody>'
    + DATA.weeks.map(w => '<tr data-key="' + w.firm + w.week_end + '"><td>' + FIRM[w.firm].name + '</td><td>' + w.week_end + '</td><td>' + w.price_date + '</td><td>' + (w.m == null ? '-' : w.m.toFixed(3)) + '</td><td>' + (w.q == null ? '-' : w.preferred_source === 'issue' ? '$80 issue' : w.q.toFixed(4)) + '</td><td>' + millions(w.dollars_moved) + '</td>'
      + DATA.categories.map(c => '<td>' + (w.value ? millions(w.value[c], true) : '-') + '</td>').join('') + '<td>' + (w.est_issuance ? millions(w.est_issuance, true) : '-') + '</td><td>' + millions(w.price, true) + '</td><td>' + millions(w.itm_flip, true) + '</td><td>'
      + millions(w.observed, true) + '</td><td>' + (w.value ? bps(w.observed * toBp(w)) : '-') + '</td><td>' + w.filing_urls.map(file).join(' ') + '</td></tr>').join('') + '</tbody>';
  const E = DATA.eth_per_share;
  $('eth-table').innerHTML = '<thead><tr><th>week ending</th><th>ETH held</th><th>basic shares</th><th>count</th><th>ETH per 1,000</th><th>filed check</th><th>filing</th></tr></thead><tbody>' + E.weeks.map(r => {
    const f = E.filed.find(x => x.eth_weeks.includes(r.week_end));
    return '<tr><td>' + r.week_end + '</td><td>' + num(r.eth) + '</td><td>' + num(r.basic) + '</td><td>' + (r.estimated ? 'estimated' : 'set to the filing') + '</td><td>' + r.per_1000.toFixed(4) + '</td><td>' + (f ? link(f.share_url, esc(f.what) + ' ' + f.date + ': ' + num(f.shares)) : '') + '</td><td>' + file(r.filing_url) + '</td></tr>';
  }).join('') + '</tbody>';
}

// ---- try it: first-order formulas at any m and preferred price (method.md, "Actions") ----
const TRY = { program: 'MSTR', m: 1, price: 100 };
let BALANCE = null;
// Per $100 raised. Strategy: sell common (1 - 1/m), retire preferred (1/q - 1). BitMine: sell preferred (1 - 1/q), buy back common (1/m - 1).
function rotation(program, m, q) {
  const common = 100 * (1 - 1 / m), pref = 100 * (1 / q - 1);
  return program === 'MSTR' ? [common, pref] : [-pref, -common];
}
const cash2 = x => { const t = Math.abs(x).toFixed(2); return (t === '0.00' ? '' : sign(x, true)) + '$' + t; };
function result() {
  const f = FIRM[TRY.program], [a, b] = rotation(TRY.program, TRY.m, TRY.price / 100), be = 100 * TRY.m;
  $('try-source').textContent = 'Independent scenario · ' + f.name + ' · base week ' + TRY.base + '. Inputs can differ from the filing.';
  const source = weeksOf(TRY.program).find(w => w.week_end === TRY.base);
  if (source) $('try-source').innerHTML += ' ' + link(source.filing_urls[0], 'Base filing');
  $('result-label').textContent = 'Illustration before fees · Net mNAV ' + TRY.m.toFixed(6) + ' and ' + f.pref + ' ' + '$' + TRY.price.toFixed(6);
  $('result-num').textContent = cash2(a + b);
  const names = TRY.program === 'MSTR' ? ['Sell common stock', 'Retire STRC with the cash'] : ['Sell BMNP', 'Buy back common with the cash'];
  $('result-parts').innerHTML = [a, b].map((v, i) => '<div><dt>' + names[i] + '</dt><dd>' + cash2(v) + '</dd></div>').join('');
  $('result-be').textContent = 'This trade adds ' + f.coinName + ' per share while ' + f.pref + ' is ' + f.side + ' ' + price(be) + '.' + (Math.abs(be - TRY.price) < 1e-10 ? ' At break-even.' : '');
  $('programs').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.program === TRY.program));
}
function setTry(program, m, p) {
  Object.assign(TRY, { program, m, price: p, base: latest(program).week_end });
  if (BALANCE) BALANCE.set({ m, price: p });
  result();
}
function tryIt(q) {
  const start = w => [w.m, +(close(w) ?? DATA.headline.find(h => h.firm === w.firm).pref_close).toFixed(2)], num0 = (k, lo, hi) => { const v = parseFloat(q.get(k)); return v >= lo && v <= hi ? v : null; };
  TRY.program = q.get('trade') === 'BMNR' ? 'BMNR' : 'MSTR';
  const base = weeksOf(TRY.program).find(w => w.week_end === q.get('base') && w.preferred_source === 'close') || latest(TRY.program);
  TRY.base = base.week_end;
  const [m, p] = start(base);
  $('exact').onclick = () => { TRY.price = 100 * TRY.m; BALANCE?.set({ m: TRY.m, price: TRY.price }); result(); };
  TRY.m = num0('m', .6, 1.5) ?? m;
  TRY.price = num0('price', 60, 150) ?? p;
  if (window.Balance) {
    const tail = (m, p) => { const [a, b] = rotation(TRY.program, m, p / 100); return cash2(a + b) + ' per $100 raised, break-even ' + price(100 * m); };
    // On mount the drawing clamps to its sliders' range; the figures keep the filed values.
    $('balance').addEventListener('balancechange', ev => { if (['mount','set'].includes(ev.detail.source)) return; TRY.m = ev.detail.m; TRY.price = ev.detail.price; result(); });
    BALANCE = window.Balance.mount($('balance'), { m: TRY.m, price: TRY.price, tour: false, bare: true, priceLabel: 'Preferred price', describe: tail });
  }
  result();
  $('programs').onclick = ev => { const b = ev.target.closest('button'); if (b) setTry(b.dataset.program, ...start(latest(b.dataset.program))); };
  $('try-latest').onclick = () => setTry(TRY.program, ...start(latest(TRY.program)));
  $('try-copy').onclick = () => copy(location.origin + location.pathname + '?trade=' + TRY.program + '&m=' + TRY.m + '&price=' + TRY.price + '&base=' + TRY.base + '#try');
}
// The toy balance sheet: one $100 claim bought for $90, assets and claims on one scale. Labeled an illustration.
function sheet(after) {
  const W = 300, unit = 170 / 1090, top = 30, cols = [[[...(after ? [] : [['Cash', 90]]), ['Coins', 1000]], 4], [[['Preferred', after ? 200 : 300], ['Common', after ? 800 : 790]], 150]];
  let s = '<svg viewBox="0 0 ' + W + ' 226" role="img" aria-label="' + (after ? 'After: coins 1,000; preferred 200, common 800' : 'Before: cash 90, coins 1,000; preferred 300, common 790') + '"><text class="strong" x="0" y="14">' + (after ? 'After' : 'Before') + '</text>';
  cols.forEach(([segs, x], c) => {
    let y = top + (after ? 90 * unit : 0);
    for (const [n, v] of segs) {
      s += '<rect class="' + (n === 'Common' ? 'side' : 'track') + '" x="' + x + '" y="' + y + '" width="46" height="' + v * unit + '"/><text class="' + (n === 'Common' ? 'strong' : '') + '" x="' + (x + 53) + '" y="' + (y + v * unit / 2 + 5) + '">' + n + ' ' + num(v) + '</text>';
      y += v * unit;
    }
    s += '<text x="' + x + '" y="220">' + (c ? 'Claims' : 'Assets') + '</text>';
  });
  return s + '</svg>';
}
function example() {
  const x = DATA.example;
  $('example').innerHTML = '<div><p>One share of preferred is a $100 claim that ranks ahead of common stock. If the company buys it back for $90, its claims fall by $100 and its cash falls by $90. The $10 difference belongs to common holders.</p>'
    + '<p>The cash comes from selling common. At a net mNAV of 1.2, buyers pay $1.20 for each $1 of net coins, so the sale also leaves something with existing holders. The rotation adds until the preferred price reaches $100 × m.</p>'
    + '<p>A filed case: in the week ending ' + longDate(x.week_end) + ', Strategy paid ' + usd(x.usd) + ' to retire ' + usd(x.notional) + ' of STRC claims, which moved ' + usd(x.adds_usd) + ' to common, or ' + x.sats_per_share.toFixed(2) + ' sats per share. <a href="?firm=MSTR&amp;week=' + x.week_end + '#week">See that week</a>.</p></div>'
    + '<div><p class="note">Illustration, not filed figures</p><div class="pair chart">' + sheet(false) + sheet(true) + '</div></div>';
}

// ---- method ----
function method() {
  for (const g of ['estimate', 'coverage', 'convention']) $('notes-' + g).innerHTML = DATA.notes.filter(n => n.group === g).map(n => '<li>' + esc(n.text.replace('% of S by', '% of the diluted share count by')) + (n.url ? ' ' + link(n.url, 'Release') + '.' : '') + '</li>').join('');
  $('eth-note').textContent = DATA.eth_per_share.note;
  // check.py writes NOT COMPARED where nothing was tested; those rows are shown but never counted as passes.
  const c = DATA.check || {}, all = Array.isArray(c.checks) ? c.checks : [], ran = all.filter(x => !/^NOT COMPARED/.test(x.compared)), ok = ran.filter(x => x.ok).length;
  const api = ran.find(x => /netSatsPerShare/.test(x.name)), off = api && (api.compared.match(/([+-]\d+\.\d+)%/) || [])[1];
  const run = (c.run_at || '').slice(0, 10), newest = DATA.weeks.map(w => w.week_end).sort().pop();
  const filings = new Set(DATA.weeks.flatMap(w => w.filing_urls)).size, weeks = DATA.weeks.filter(w => w.firm !== 'SBET').length;
  $('built-grid').innerHTML = [[filings, 'SEC filings parsed. Every trade links to its filing.'], [weeks, 'firm-weeks rebuilt, with coin holdings reconciled to each filed total.'],
    ...(off ? [[off.replace('-', MINUS) + '%', 'from Strategy\'s own published net sats per share.']] : []),
    ...(ran.length ? [[ok + ' of ' + ran.length, 'data checks pass' + (all.length > ran.length ? ', ' + (all.length - ran.length) + ' not compared' : '') + (run ? ', run ' + longDate(run) + (run < newest ? ', before the latest filed week' : '') : '') + '.']] : [['Not run', 'Data checks have not run for this build.']])]
    .map(([v, t]) => '<div><b>' + v + '</b>' + t + '</div>').join('');
  $('check-summary').textContent = 'Data checks' + (ran.length ? ': ' + ok + ' of ' + ran.length + ' pass' + (all.length > ran.length ? ', ' + (all.length - ran.length) + ' not compared' : '') : ': not run');
  $('check').innerHTML = all.map(x => '<li><b>' + (/^NOT COMPARED/.test(x.compared) ? 'Not compared' : x.ok ? 'Pass' : 'Fail') + '</b>' + esc(x.name) + ': ' + esc(x.compared) + '</li>').join('') || '<li>No check record in this build.</li>';
  $('footer').textContent = 'Data through the week ending ' + longDate(['MSTR', 'BMNR'].map(f => latest(f).week_end).sort()[0]) + '. Page data built ' + longDate(DATA.generated_at.slice(0, 10)) + '.';
}

// ---- state, picker, links ----
const isDefault = () => STATE.firm === 'MSTR' && STATE.week === latest('MSTR').week_end;
function select(firm, week, quiet) {
  const ws = weeksOf(firm);
  STATE.firm = firm;
  STATE.week = week;
  const missing = $('missing');
  missing.hidden = !!current();
  for (const id of ['week', 'history']) $(id).hidden = !current();
  if (!current()) {
    missing.textContent = FIRM[firm].name + ' has no filing for ' + week + '. ';
    const prev = ws.filter(w => w.week_end < week).pop();
    if (prev) {
      const button = document.createElement('button');
      button.className = 'btn';
      button.textContent = 'Open ' + prev.week_end;
      button.onclick = () => { select(firm, prev.week_end); $('week-select').focus(); };
      missing.append(button);
    } else missing.append('Choose a filed date.');
  }
  if (!quiet) history.replaceState(null, '', location.pathname + (isDefault() ? '' : '?firm=' + STATE.firm + '&week=' + STATE.week) + (location.hash === '#try' ? '' : location.hash));
  draw();
}
function picker() {
  const ws = weeksOf(STATE.firm), i = ws.findIndex(w => w.week_end === STATE.week);
  $('firms').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.firm === STATE.firm));
  $('week-select').innerHTML = [...ws].reverse().map((w, j) => '<option value="' + w.week_end + '"' + (w.week_end === STATE.week ? ' selected' : '') + '>' + longDate(w.week_end) + (j ? '' : ' (latest)') + '</option>').join('');
  if (!current()) $('week-select').prepend(new Option('No filing', '', true, true));
  $('prev').disabled = i <= 0;
  $('next').disabled = i < 0 || i >= ws.length - 1;
  document.querySelectorAll('#week-table tr[aria-current]').forEach(r => r.removeAttribute('aria-current'));
  const row = document.querySelector('#week-table tr[data-key="' + STATE.firm + STATE.week + '"]');
  if (row) row.setAttribute('aria-current', 'true');
}
let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').classList.remove('on'); $('toast').textContent = ''; }, 2600);
}
function copy(url) {
  const failed = () => { history.replaceState(null, '', url); toast('Copy failed. The link is now in the address bar.'); };
  if (!navigator.clipboard) return failed();
  navigator.clipboard.writeText(url).then(() => toast('Link copied'), failed);
}
function wire() {
  $('firms').innerHTML = FIRMS.map(f => '<button type="button" data-firm="' + f + '">' + FIRM[f].name + '</button>').join('');
  $('firms').onclick = ev => { const b = ev.target.closest('button'); if (b) select(b.dataset.firm, STATE.week === latest(STATE.firm).week_end ? latest(b.dataset.firm).week_end : STATE.week); };
  $('week-select').onchange = ev => select(STATE.firm, ev.target.value);
  const step = d => { const ws = weeksOf(STATE.firm), i = ws.findIndex(w => w.week_end === STATE.week) + d; if (ws[i]) select(STATE.firm, ws[i].week_end); };
  $('prev').onclick = () => step(-1);
  $('next').onclick = () => step(1);
  $('copy').onclick = () => copy(location.origin + location.pathname + '?firm=' + STATE.firm + '&week=' + STATE.week + '#week');
  $('bars-legend').innerHTML = CAUSES.map(([, label, cls]) => '<span><i class="fill-' + cls + '"></i>' + label + '</span>').join('') + '<span><i class="net-key"></i>Net</span>';
  $('map-fold').addEventListener('toggle', drawMap);
}
function sectionNav() {
  const links = [...document.querySelectorAll('[data-sec]')], secs = ['week', 'history', 'try', 'method'].map($);
  const mark = () => {
    let cur = '';
    for (const s of secs) if (s.getBoundingClientRect().top <= innerHeight * .4) cur = s.id;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) cur = 'method';
    links.forEach(a => a.dataset.sec === cur ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
  };
  let raf = 0;
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; mark(); }); }, { passive: true });
  mark();
}

function weekActions() {
  const nav = $('week-actions'), w = current();
  nav.hidden = !w;
  if (!w) return;
  const rows = weeksOf(w.firm), previous = rows[rows.indexOf(w) - 1];
  const comparison = previous ? '<a href="financing.html?firm=' + w.firm + '&from=' + previous.week_end +
    '&to=' + w.week_end + '">Compare with prior filing</a>' : '';
  nav.innerHTML = '<strong>' + w.firm + ' · ' + w.week_end + '</strong>' + comparison +
    '<a href="fundamentals.html?ticker=' + w.firm + '#statement">Financial statements</a>' +
    '<a href="capital/firms/' + w.firm + '.html">Investors & terms</a>' +
    '<a href="playbook.html?firm=' + w.firm + '#simulate">Simulate from latest balance</a>';
}
function draw() {
  weekActions();
  drawTrace();
  picker();
  if (!current()) return;
  drawWeek();
  barsRead();
  FIRMS.forEach(drawBars);  // on phones the chosen firm's row has just become visible
  drawPrice();
  drawTotal();
  drawEth();
  drawMap();
}


fetch('data.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(d => {
  DATA = d;
  const q = new URLSearchParams(location.search), firm = FIRMS.includes(q.get('firm')) ? q.get('firm') : 'MSTR';
  domains();
  barDomain();
  asof();
  overview();
  for (const id of ['week-table','eth-table']) {
    const fold = $(id).closest('details');
    const open = () => {
      if (!fold.open || $(id).rows.length) return;
      tables();
      picker();
    };
    fold.addEventListener('toggle', open);
    if (fold.open) queueMicrotask(open);
  }
  example();
  method();
  wire();
  select(firm, /^\d{4}-\d\d-\d\d$/.test(q.get('week') || '') ? q.get('week') : latest(firm).week_end, true);
  tryIt(q);
  sectionNav();
  // The page was empty when the browser looked for the hash target; go there now that it has content.
  const go = () => { const t = location.hash.length > 1 && $(location.hash.slice(1)); if (t) t.scrollIntoView({ behavior: 'instant' }); };
  go();
  document.fonts.ready.then(go);
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; draw(); } });
}).catch(e => {
  document.querySelector('.market').hidden = true;
  $('asof').innerHTML = '<strong class="stale">The page data did not load (' + esc(e.message) + ').</strong> Reload, or open <a href="data/actions.csv">actions.csv</a>.';
  console.error(e);
});
