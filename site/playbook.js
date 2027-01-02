'use strict';
// design-owner: rahil-design because this is Rahil's public research page (Proofline).
// The Playbook page: forms in, playbook-model.js for every figure, tables and SVG out. Filed inputs come from
// playbook.json (dat/playbook.py). Hypotheticals only: what a trade does to net coins per share, never whether to make it.

const M = window.PlaybookModel;
let DATA = null;
const FIRMS = ['MSTR', 'BMNR', 'SBET'];
const UNIT = { BTC: { per: 1e8, unit: 'sats per share', digits: 0 }, ETH: { per: 1000, unit: 'ETH per 1,000 shares', digits: 3 } };
const MINUS = '−', $ = id => document.getElementById(id);

// ---- formatting ----
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (x, d = 0) => (x < 0 ? MINUS : '') + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const signed = (t, x) => (/[1-9]/.test(t) ? (x < 0 ? MINUS : '+') : '') + t;  // no sign on a figure that rounds to zero
const bps = r => { const a = Math.abs(r * 1e4); return signed(a.toLocaleString('en-US', { maximumFractionDigits: a >= 100 ? 0 : a >= 1 ? 1 : 2 }), r) + ' bp'; };
const pct = (r, d = 1) => signed(Math.abs(r * 100).toFixed(d), r) + '%';
const share = (r, d = 1) => (r < 0 ? MINUS : '') + Math.abs(r * 100).toFixed(d) + '%';
const usd = x => { const a = Math.abs(x); return (x < 0 ? MINUS : '') + '$' + (a >= 999.95e6 ? (a / 1e9).toFixed(2) + 'B' : a >= 999.95e3 ? (a / 1e6).toFixed(1) + 'M' : num(a)); };
const price = x => '$' + num(x, 2);
const years = y => y == null ? 'No dividend' : y.toFixed(1) + ' years';
const longDate = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const link = (u, text) => '<a href="' + esc(DATA.pages[u] || u) + '" target="_blank" rel="noopener">' + text + '</a>';
const last = f => f.weeks[f.weeks.length - 1];
const perShare = (f, n) => { const u = UNIT[f.coin]; return num(n * u.per, u.digits) + ' ' + u.unit; };
const estimated = f => f.name === 'BitMine' ? 'BitMine\'s share count is estimated where no filing states it. ' : '';
const rateEnded = f => f.rate_until && last(f).week_end > f.rate_until ? ' ' + f.name + '\'s stated ' + f.pref + ' rate covered dates to ' + longDate(f.rate_until) + ', so the current rate may differ.' : '';
const verb = r => Math.abs(r) < 5e-7 ? 'does not change' : r > 0 ? 'adds to' : 'subtracts from';
const rows = xs => '<dl>' + xs.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
const card = (label, big, unit, body) => '<p class="result-label">' + label + '</p><p class="result-num">' + big + '</p><p class="result-unit">' + unit + '</p>' + body;
const problem = text => '<p class="result-label">No result</p><p class="result-stop">' + text + '</p>';

// ---- forms ----
const val = (form, name) => form.elements[name].value;
const dec = (form, name) => parseFloat(form.elements[name].value);
// The first field out of range, in words; null when the form is usable.
function invalid(form) {
  for (const el of form.elements) {
    if (!el.name || el.closest('[hidden]') || el.checkValidity()) continue;
    const what = el.closest('label').firstChild.textContent.trim().replace(/, (%|\$).*$/, '');
    return what + ' must be between ' + num(+el.min, +el.min % 1 ? 2 : 0) + ' and ' + num(+el.max, +el.max % 1 ? 2 : 0) + '.';
  }
  return null;
}
function limitText(e, f) {
  return { cash: 'The firm does not hold that much cash. Use a smaller amount or another source.', coins: 'The firm does not hold that many coins.',
    common: 'That is more common stock than exists.', pref: 'That is more ' + f.pref + ' than is outstanding.' }[e.message];
}
// A firm with no preferred cannot sell or retire any; and money cannot come from the thing it pays for.
function options(form, firmName, rules) {
  const f = DATA.firms[val(form, firmName)];
  for (const [name, off] of rules) {
    const sel = form.elements[name];
    for (const o of sel.options) o.disabled = off(o.value, f);
    if (sel.selectedOptions[0].disabled) sel.value = [...sel.options].find(o => !o.disabled).value;
  }
  return f;
}

// ---- one trade ----
const SOURCE = { common: 'Selling common', pref: 'Selling preferred', coins: 'Selling coins', cash: 'Using cash' };
const USE = { common: 'Buying back common', pref: 'Retiring preferred', coins: 'Buying coins', hold: 'Holding the cash' };
function simulate() {
  const form = $('sim'), f = options(form, 'firm', [['source', (v, x) => v === 'pref' && !x.pref], ['what', (v, x) => (v === 'pref' && !x.pref) || v === val(form, 'source') || (v === 'hold' && val(form, 'source') === 'cash')]]);
  const w = M.start(f), bad = invalid(form);
  $('sim-note').innerHTML = 'Starts from ' + f.name + ' on ' + longDate(w.week_end) + ': common at ' + price(w.s) + (f.pref ? ', ' + f.pref + ' at ' + (w.q ? price(100 * w.q) : 'no free price') : '') + ', ' + f.coin + ' at ' + price(w.p) + '. ' + estimated(f) + esc(f.rate_note) + rateEnded(f) + ' ' + link(f.rate_url, 'Filing') + '.';
  $('sim-note').append(' Prices ' + w.price_date + (f.pref && w.q_date && w.q_date !== w.price_date ? ', ' + f.pref + ' ' + w.q_date : '') + ', filed ' + w.filed + '.');
  $('sim-table').innerHTML = '';
  if (bad) { $('sim-result').innerHTML = problem(bad); return; }
  const source = val(form, 'source'), what = val(form, 'what'), x = dec(form, 'usd') * 1e6;
  let r;
  try { r = M.simulate(w, f, { source, what, usd: x, cost: dec(form, 'cost') / 100 }); }
  catch (e) { if (!(e instanceof M.Limit)) throw e; $('sim-result').innerHTML = problem(limitText(e, f)); return; }
  const a = r.before, b = r.after, ch = b.n / a.n - 1;
  $('sim-result').innerHTML = card(f.name + ', ' + usd(x) + ', hypothetical', bps(ch), 'This trade ' + verb(ch) + ' net coins per share',
    rows([[SOURCE[source], bps(r.sourceDn / a.n)], [USE[what], bps(r.useDn / a.n)], ['Value to common', signed(usd(Math.abs((b.n - a.n) * b.S * w.p)), ch)]])
    + (f.pref ? '<p>Break-even: ' + f.pref + ' at ' + price(100 * a.m) + ' for a trade between common and preferred, before costs.</p>' : '<p>Break-even: common at ' + price(w.p * a.n) + ', before costs.</p>'));
  $('sim-note').append(' Changes diluted shares by ' + ((b.S / a.S - 1) * 100).toFixed(2) + '%. Share authorization and market depth unknown.');
  if (['common','pref'].includes(source) && ['common','pref'].includes(what)) {
    const c = dec(form, 'cost') / 100, factor = (1 - c) / (1 + c);
    $('sim-note').append(' After both costs, break-even is ' + price(100 * a.m * (source === 'pref' ? 1 / factor : factor)) + ' before dividends. Check issuance floors separately.');
  }
  const line = (k, g) => '<tr><th scope="row">' + k + '</th><td>' + g(a, w, r.cover[0]) + '</td><td>' + g(b, r.state, r.cover[1]) + '</td></tr>';
  $('sim-table').innerHTML = '<thead><tr><th scope="col">' + f.name + '</th><th scope="col">Before</th><th scope="col">After</th></tr></thead><tbody>'
    + line('Net coins per share', z => perShare(f, z.n)) + line('Coins held', (z, s) => num(s.C) + ' ' + f.coin) + line('Diluted shares', z => (z.S / 1e6).toFixed(1) + 'M') + line('Dollar assets', (z, s) => usd(s.R))
    + line('Debt and preferred', z => usd(z.D + z.F)) + line('Net claims, share of coin value', z => share(z.claims)) + (f.pref ? line('Dollar assets cover preferred dividends for', (z, s, c) => years(c)) : '') + '</tbody>';
}

// ---- a weekly rule ----
function replay() {
  const form = $('rep'), rule = val(form, 'rule');
  const f = options(form, 'rfirm', [['rule', (v, x) => (v === 'retire' && !x.pref) || (v === 'skip' && !x.weeks.some(w => w.sales.length))]]);
  form.querySelectorAll('[data-not]').forEach(l => { l.hidden = val(form, 'rule') === l.dataset.not; });
  if (rule !== val(form, 'rule')) return replay();
  $('decisions').replaceChildren();
  $('rep-csv').removeAttribute('href');
  $('rep-chart').innerHTML = $('rep-chart-title').textContent = $('rep-chart-note').textContent = $('rep-note').textContent = '';
  const bad = invalid(form);
  if (bad) { $('rep-result').innerHTML = problem(bad); return; }
  const limit = dec(form, 'limit'), source = val(form, 'rsource');
  const r = M.replay(f, { rule, limit, usd: dec(form, 'rusd') * 1e6, source, cost: dec(form, 'rcost') / 100 });
  const matrix = [['Firm','Balance','Quote','Filed','Rule','Source','Cost %','Limit','Signal','Shares','USD','Filed net/share','Rule net/share','Decision'],
    ...r.rows.map((x,i) => [val(form,'rfirm'),x.week_end,f.weeks[i].price_date,f.weeks[i].filed,rule,rule==='skip'?'':source,rule==='skip'?'':dec(form,'rcost'),limit,x.signal ?? '',x.quantity,x.done,x.filed,x.rule,x.reason])];
  $('decisions').innerHTML = matrix.map((row,i) => '<tr>' + row.map(x => i ? '<td>' + esc(String(x)) + '</td>' : '<th scope="col">' + x + '</th>').join('') + '</tr>').join('');
  $('rep-csv').href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(matrix.map(row => row.join(',')).join('\n'));
  const c0 = r.filed, c1 = r.end.net, count = k => num(k) + (f.pref ? ' week' : ' filed date') + (k === 1 ? '' : 's');
  const facts = rule === 'skip' ? [['Sales left out', count(r.trades) + ', ' + usd(r.spent)], ['Shares not issued', num(-r.d.common / 1e6, 1) + 'M']]
    : [['Trades made', count(r.trades) + ', ' + usd(r.spent)], rule === 'buyback' ? ['Shares bought back', num(-r.d.common / 1e6, 1) + 'M'] : [f.pref + ' retired by the rule', usd(r.retired)]];
  const coins = Math.abs(r.d.C) >= .5 ? [['Fewer coins held', num(-r.d.C) + ' ' + f.coin]] : [];
  $('rep-result').innerHTML = card(f.name + ', by ' + longDate(r.end.week_end) + ', hypothetical', pct(r.change, 2), 'net coins per share against the filed path',
    rows([...facts, ...coins, ['Net claims, share of coin value', share(c0.claims) + ' to ' + share(c1.claims)]])
    + (r.short ? '<p>In ' + count(r.short) + ' the firm did not have enough ' + (rule === 'retire' ? 'money or preferred' : source) + ' left, so no trade was made.</p>' : '')
    + (r.covered ? '<p>The firm later used some of the cash this rule spent, so ' + usd(r.covered) + ' of coins are sold to cover it.</p>' : '') + (r.trades || r.short ? '' : '<p>The limit was never met, so the rule made no trade.</p>'));
  $('rep-chart-title').textContent = f.name + ': net ' + UNIT[f.coin].unit;
  $('rep-chart-note').textContent = 'Solid: with the rule. Dashed: as filed. Marks show where the rule acted. The scale does not start at zero.';
  const k = UNIT[f.coin].per, t = x => Date.parse(x.week_end + 'T00:00:00Z');
  chart($('rep-chart'), { label: f.name + ' net coins per share, filed and with the rule', height: 300, fmt: v => num(v, UNIT[f.coin].digits ? 2 : 0), xs: r.rows.map(t), xfmt: v => new Date(v).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }), months: true,
    lines: [{ name: 'Filed', cls: 'ref', ys: r.rows.map(x => x.filed * k) }, { name: 'With rule', cls: 'line', ys: r.rows.map(x => x.rule * k), marks: r.rows.map(x => x.done > 0) }] });
  $('rep-note').textContent = estimated(f) + (rule === 'skip' ? 'Each sale left out lowers coins held by the same dollars, at that week\'s coin close.'
    : 'A buyback below net mNAV 1, or a preferred retired below $100, adds on the day by arithmetic, before costs. Later coin prices can raise or lower the result. The replay shows how much a rule would have moved, not that the rule works.')
    + ' It holds the filed history and every price fixed. It leaves out staking income on coins sold' + (f.pref ? ', dividends saved on preferred retired,' : '') + ' and any effect on the share price.' + (f.pref ? '' : ' SharpLink states its holdings only on some dates, so the rule acts on those.');
}

// ---- a price fall ----
function stress() {
  const drop = +$('drop').value / 100, fs = FIRMS.map(k => DATA.firms[k]);
  $('drop-out').textContent = Math.round(drop * 100) + '%';
  const xs = fs.map(f => M.stress(last(f), f, drop)), row = (k, g) => '<tr><th scope="row">' + k + '</th>' + fs.map((f, i) => '<td>' + g(xs[i], f) + '</td>').join('') + '</tr>';
  $('str-table').innerHTML = '<thead><tr><th scope="col">After the fall</th>' + fs.map(f => '<th scope="col">' + f.name + '</th>').join('') + '</tr></thead><tbody>'
    + row('Coin price', (x, f) => f.coin + ' ' + price(x.p)) + row('Net coins per share', x => x.n <= 0 ? 'None left' : pct(x.change)) + row('Assets per $1 of debt and preferred', x => isNaN(x.assets) ? 'No claims' : '$' + x.assets.toFixed(2))
    + row('Coin price where net coins reach zero', (x, f) => x.zero ? price(x.zero) : 'None') + row('Dollar assets cover preferred dividends for', x => years(x.cover)) + '</tbody>';
  const steps = Array.from({ length: 91 }, (_, i) => i), top = Math.max(125, 25 * Math.ceil(4 * Math.max(...fs.map(f => 1 + M.stress(last(f), f, .9).change)))), cls = ['line', 'line mid', 'ref'];
  chart($('str-chart'), { label: 'Percent of net coins per share left as the coin price falls, for each firm', height: 340, xs: steps, xfmt: v => (v ? MINUS : '') + v + '%', ticks: [0, 30, 60, 90], lo: 0, hi: top, yticks: Array.from({ length: top / 25 + 1 }, (_, i) => 25 * i), fmt: v => v + '%', cursor: drop * 100,
    lines: fs.map((f, i) => ({ name: f.name, cls: cls[i], ys: steps.map(d => { const y = 100 * (1 + M.stress(last(f), f, d / 100).change); return y < 0 ? null : y; }) })) });
  $('str-note').textContent = 'A firm with more cash than claims, such as SharpLink, rises here because its dollars are worth more coins. From ' + fs.map(f => f.name + '\'s ' + longDate(last(f).week_end)).join(', ') + ' balances. Share counts, dollar assets and which converts and warrants count as shares are held as filed. '
    + estimated(DATA.firms.BMNR) + 'Its dollar assets include marketable securities, which could fall too. Dividend cover leaves out note interest and operating costs.' + fs.map(rateEnded).join('');
}

// ---- deal terms ----
function base() {
  const k = val($('dl'), 'base');
  if (k === 'filed') { const d = DATA.deal; return { n: d.n, S: d.S, p: d.p, coin: 'ETH', name: 'SharpLink', fill: { shares: d.shares / 1e6, price: d.price, market: +d.market.toFixed(2), fee: d.fee_pct, warrants: d.warrants / 1e6, strike: d.strike },
    note: 'Terms from the ' + link(d.url, '8-K for the ' + longDate(d.signed) + ' offering') + '. Holdings as of ' + longDate(d.state) + ', ETH close on ' + longDate(d.p_date) + ', share close on ' + longDate(d.market_date) + ', the last before signing.' }; }
  const f = DATA.firms[k], w = last(f), s = +w.s.toFixed(2);
  return { n: w.n, S: w.S, p: w.p, coin: f.coin, name: f.name, fill: { shares: +(w.S / 20e6).toFixed(1), price: s, market: s, fee: 2, warrants: 0, strike: s }, note: 'Balances and closes for ' + longDate(w.week_end) + '. The opening terms are assumptions: 5% of diluted shares, at the market price, with a 2% fee.' };
}
function fillDeal() { const b = base(); for (const [k, v] of Object.entries(b.fill)) $('dl').elements[k].value = v; }
function setCoupon() {
  const form = $('funding'), f = DATA.firms[val(form, 'issuer')];
  $('rate-field').hidden = !f.pref;
  $('rate-field').firstChild.textContent = (f.pref || 'Preferred') + ' annual rate, %';
  form.elements.coupon.value = f.pref ? f.rates[f.pref] * 100 : 0;
}

function funding() {
  const form = $('funding'), f = DATA.firms[val(form, 'issuer')], w = last(f);
  $('rate-field').hidden = !f.pref;
  $('stake-field').hidden = $('reward-field').hidden = f.coin !== 'ETH';
  const error = invalid(form);
  $('funding-note').innerHTML = estimated(f) + f.name + ', ' + longDate(w.week_end) + '. ' +
    link(f.rate_url, 'Rate source') + '. ' + esc(f.rate_note) + rateEnded(f);
  if (error) { $('funding-result').innerHTML = problem(error); return; }
  const x = M.funding(w, f, {move: dec(form,'move') / 100, coupon: dec(form,'coupon') / 100,
    outflow: dec(form,'outflow') * 1e6, stake: dec(form,'stake') / 100, reward: dec(form,'reward') / 100});
  const lines = [['Starting reserves', usd(w.R)], [f.coin + ' scenario price', price(x.price)],
    ['Preferred dividends', usd(x.dividends)], ['Total payments', usd(x.payments)]];
  if (f.coin === 'ETH') lines.push(['Staking income', usd(x.rewards)],
    ['Yield needed to avoid a gap', x.required == null ? (x.gap ? 'No stake' : '0%') : share(x.required,2)]);
  if (x.gap) lines.push(['Coins needed at this price', num(x.gap / x.price,2)]);
  if (x.gap > w.C * x.price) lines.push(['Still unfunded after all coins', usd(x.gap - w.C * x.price)]);
  lines.push(['Net treasury value after payments', usd(x.remaining)]);
  $('funding-result').innerHTML = card('Hypothetical, after one year', usd(Math.abs(x.balance)),
    x.gap ? 'funding gap' : 'reserves remaining', rows(lines));
}

function deal() {
  const form = $('dl'), b = base(), bad = invalid(form), asFiled = val(form, 'base') === 'filed' && Object.entries(b.fill).every(([k, v]) => dec(form, k) === v);
  $('dl-note').innerHTML = (val(form, 'base') === 'filed' && !asFiled ? 'You changed the terms, so this is no longer the filed deal. The opening terms and prices are described here. ' : '') + b.note + ' ' + estimated(b) + ' Exercise is shown at the same coin price; holders would exercise only when the share price is above the exercise price.';
  if (bad) { $('dl-result').innerHTML = problem(bad); return; }
  const warrants = dec(form, 'warrants') * 1e6, sold = dec(form, 'price'), market = dec(form, 'market');
  const r = M.deal({ n: b.n, S: b.S, p: b.p, shares: dec(form, 'shares') * 1e6, price: sold, fee: dec(form, 'fee') / 100, warrants, strike: dec(form, 'strike') }), gap = sold / market - 1;
  $('dl-result').innerHTML = card(b.name + (asFiled ? ', terms as filed' : ', hypothetical'), bps(r.sold), 'The sale ' + verb(r.sold) + ' net coins per share',
    rows([['Net coin value per share', price(r.nav)], ['Received per share, after fees', price(r.netPrice)], ['Break-even sale price', price(r.breakEven)], ['Against the market price', Math.abs(gap) < 5e-4 ? 'At market' : share(Math.abs(gap)) + (gap < 0 ? ' discount' : ' premium')],
      ['Raised, after fees', usd(r.cash)], ['New shares, of the total after', share(r.dilution)], ...(warrants ? [['If all warrants are exercised', bps(r.exercised)], ['New shares then', share(r.full)]] : [])]));
}

// ---- disclosures ----
function disclosures() {
  $('disclose-table').innerHTML = '<table class="disc"><thead><tr><th scope="col">Item</th>' + FIRMS.map(k => '<th scope="col">' + DATA.firms[k].name + '</th>').join('') + '</tr></thead><tbody>'
    + DATA.disclosures.map(r => '<tr><th scope="row">' + esc(r.what) + '</th>' + FIRMS.map(k => { const c = r.firms[k]; return '<td data-firm="' + DATA.firms[k].name + '"><b>' + esc(c.answer) + '</b> ' + esc(c.detail) + ' ' + link(c.url, 'Source') + '</td>'; }).join('') + '</tr>').join('') + '</tbody></table>';
  $('disclose-note').textContent = 'Read from the linked filings on ' + longDate(DATA.read_on) + '. Later filings can change an answer. It covers SEC filings and the glossary linked, not every website or investor call.';
}

// ---- line chart: direct labels at the right edge, spread so they never overlap ----
function chart(el, o) {
  const W = Math.max(280, el.clientWidth), H = o.height, all = o.lines.flatMap(l => l.ys).filter(v => v != null), pad = (Math.max(...all) - Math.min(...all)) * .08 || Math.abs(all[0]) * .01;
  const lo = o.lo ?? Math.min(...all) - pad, hi = o.hi ?? Math.max(...all) + pad, L = 62, R = 82, T = 12, B = 30, x0 = o.xs[0], x1 = o.xs[o.xs.length - 1];
  const X = v => L + (v - x0) / (x1 - x0) * (W - L - R), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  // Round steps (1, 2 or 5 times a power of ten), about four to the height.
  const raw = (hi - lo) / 4, ten = 10 ** Math.floor(Math.log10(raw)), step = ten * [1, 2, 5, 10].find(k => k * ten >= raw);
  const yt = o.yticks || Array.from({ length: Math.floor(hi / step) - Math.ceil(lo / step) + 1 }, (_, i) => (Math.ceil(lo / step) + i) * step);
  let xt = o.ticks;
  if (o.months) { xt = []; for (let d = new Date(x0); ;) { d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); if (+d > x1) break; xt.push(+d); } if (W < 520) xt = xt.filter((_, i) => i % 2 === 0); }
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(o.label) + '">';
  for (const v of yt) s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text x="' + (L - 8) + '" y="' + (Y(v) + 5) + '" text-anchor="end">' + o.fmt(v) + '</text>';
  for (const v of xt) s += '<text x="' + X(v) + '" y="' + (H - 6) + '" text-anchor="middle">' + o.xfmt(v) + '</text>';
  if (o.cursor != null) s += '<line class="cursor" x1="' + X(o.cursor) + '" x2="' + X(o.cursor) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
  const ends = [];
  for (const l of o.lines) {
    const pts = l.ys.map((v, i) => v == null ? null : [X(o.xs[i]), Y(v)]).filter(Boolean);
    s += '<polyline class="' + l.cls + '" points="' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/>';
    if (l.marks) l.ys.forEach((v, i) => { if (l.marks[i]) s += '<circle class="pick" r="4" cx="' + X(o.xs[i]).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '"/>'; });
    const e = pts[pts.length - 1];
    ends.push({ name: l.name, x: e[0], y: e[1] });
  }
  ends.sort((a, b) => a.y - b.y).forEach((e, i) => { if (i && e.y - ends[i - 1].y < 18) e.y = ends[i - 1].y + 18; });
  for (const e of ends) s += '<text class="strong" x="' + (e.x + 8) + '" y="' + (e.y + 5) + '">' + e.name + '</text>';
  el.innerHTML = s + '</svg>';
}

// ---- page ----
let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text; $('toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').classList.remove('on'); $('toast').textContent = ''; }, 2600);
}
const vintage = () => FIRMS.map(k => k + '-' + last(DATA.firms[k]).week_end).join('_');
function copy(form) {
  const to = new URL(location.pathname, location.origin);
  to.search = new URLSearchParams(new FormData(form));
  to.searchParams.set('vintage', vintage());
  to.hash = form.closest('section').id;
  const url = to.href;
  const failed = () => { history.replaceState(null, '', url); toast('Copy failed. The link is now in the address bar.'); };
  if (!navigator.clipboard) return failed();
  navigator.clipboard.writeText(url).then(() => toast('Link copied'), failed);
}
// Values from a shared link; one that is unknown or out of range keeps the opening value.
function fromLink(form, q) {
  for (const el of form.elements) {
    if (!el.name || !q.has(el.name)) continue;
    const was = el.value;
    el.value = q.get(el.name);
    if (!el.value || !el.checkValidity()) el.value = was;
  }
}



if (!window.researchActive) fetch('playbook.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(d => {
  DATA = d;
  document.querySelectorAll('[data-firms]').forEach(s => { s.innerHTML = FIRMS.map(k => '<option value="' + k + '">' + d.firms[k].name + '</option>').join(''); });
  $('rep').elements.rfirm.value = 'BMNR';
  const q = new URLSearchParams(location.search), tools = { sim: simulate, rep: replay, str: stress, funding, dl: deal };
  $('vintage').textContent = (q.has('vintage') && vintage() !== q.get('vintage') ? 'Balance dates changed since this link was copied. ' : '') + 'Uses the latest available balances. Revisions can change the results.';
  $('match').onclick = () => {
    const el = $('sim').elements;
    el.firm.value = 'BMNR';
    simulate();
    el.source.value = 'pref';
    simulate();
    el.what.value = 'common';
    const factor = .99 * .995 / 1.005;
    el.cost.value = 100 * (1 - factor) / (1 + factor);
    simulate();
    $('sim-note').append(' Equivalent price threshold for a 1% fee and 0.5% slippage per leg at zero carry and unchanged dilution. The stress case uses December 20 balances.');
  };
  if (q.has('base')) fromLink({ elements: [$('dl').elements.base] }, q);
  fromLink({ elements: [$('funding').elements.issuer] }, q);
  setCoupon();
  fillDeal();
  for (const [id, run] of Object.entries(tools)) {
    const form = $(id);
    fromLink(form, q);
    form.addEventListener('input', ev => { if (ev.target.name === 'base') fillDeal(); if (ev.target.name === 'issuer') setCoupon(); run(); });
    form.addEventListener('submit', ev => ev.preventDefault());
    form.querySelectorAll('[data-copy]').forEach(b => { b.onclick = () => copy(form); });
    run();
  }
  disclosures();
  $('asof').textContent = 'Hypothetical results on filed balances: ' + FIRMS.map(k => d.firms[k].name + ' ' + longDate(last(d.firms[k]).week_end)).join(', ') + '.';
  const go = () => { const t = location.hash.length > 1 && $(location.hash.slice(1)); if (t) t.scrollIntoView({ behavior: 'instant' }); };
  go();
  document.fonts.ready.then(go);
  let width = innerWidth;
  addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; replay(); stress(); } });
}).catch(e => {
  $('asof').innerHTML = '<strong class="stale">The page data did not load (' + esc(e.message) + ').</strong> Reload, or open <a href="data/balances.csv">balances.csv</a>.';
  console.error(e);
});
