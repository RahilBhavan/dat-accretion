'use strict';
const $ = id => document.getElementById(id);
const number = (v, digits = 2) => Number.isFinite(v)
  ? v.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits}) : '–';
const money = v => Number.isFinite(v) ? (v < 0 ? '−$' : '$') + number(Math.abs(v)) : '–';
const millions = v => Number.isFinite(v) ? money(v / 1e6) + 'M' : '–';
const ratio = (a, b) => b > 0 && Number.isFinite(a) ? a / b : null;
const multiple = v => Number.isFinite(v) ? number(v) + '×' : '–';
const percent = v => Number.isFinite(v) ? number(100 * v, 1) + '%' : '–';
const cell = (label, value) => '<td data-label="' + label + '">' + value + '</td>';
const table = (labels, body) => '<table><thead><tr>' + labels.map(l => '<th scope="col">' + l + '</th>').join('') +
  '</tr></thead><tbody>' + body + '</tbody></table>';
const summary = rows => '<dl>' + rows.map(([k,v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>';
const load = async file => {
  const response = await fetch(file);
  if (!response.ok) throw Error(file);
  return response.json();
};

function backing({firms}) {
  const tickers = ['MSTR','BMNR','SBET'];
  const stock = $('stock'), from = $('from'), to = $('to');
  const weeks = () => firms[stock.value].weeks;
  function change() {
    const a = weeks()[Number(from.value)], b = weeks()[Number(to.value)];
    const x = PlaybookModel.bridge(a,b);
    const source = w => '<a href="' + w.url + '">Filed ' + w.filed + '</a>';
    $('change').innerHTML = '<div><h3>' + stock.value + ' per share</h3>' + summary([
      ['Opening close · ' + a.price_date,money(a.s)],['Coin price effect',money(x.coin)],
      ['Net coins per share effect',money(x.backing)],['Net mNAV effect',money(x.multiple)],
      ['Ending close · ' + b.price_date,money(b.s)]]) + '</div><div><h3>Change over the period</h3>' +
      summary([['Common share price',percent(x.total/a.s)], [firms[stock.value].coin + ' price',percent(b.p/a.p-1)],
        ['Coins held',percent(b.C/a.C-1)],['Diluted shares',percent(b.S/a.S-1)],['Net coins per share',percent(b.n/a.n-1)],
        ['Net mNAV',multiple(a.m) + ' to ' + multiple(b.m)]]) + '<p>' + source(a) + ' · ' + source(b) + '</p></div>';
  }
  function endings() {
    const old = to.value;
    to.replaceChildren(...weeks().map((w,i) => new Option(w.week_end,i)).slice(Number(from.value)+1));
    to.value = Number(old) > Number(from.value) ? old : String(weeks().length-1);
    change();
  }
  function dates() {
    from.replaceChildren(...weeks().slice(0,-1).map((w,i) => new Option(w.week_end,i)));
    to.replaceChildren();
    endings();
  }
  stock.onchange = dates;
  from.onchange = endings;
  to.onchange = change;
  dates();
  const states = tickers.map(t => {
    const firm = firms[t], w = firm.weeks.at(-1), net = PlaybookModel.net(w, firm);
    const coins = w.C * w.p, nav = coins + w.R - net.D - net.F;
    return {w, firm, net, coins, nav, payout: PlaybookModel.payout(w,firm)};
  });
  const columns = ['Series','Stock close date','Face value','Annual rate','Annual payments','Close','Current yield'];
  $('series').innerHTML = table(columns,states.flatMap(({w,firm}) => Object.entries(w.prefs).map(([t,face]) => {
    const quote = firm.quotes[t], rate = firm.rates[t];
    const values = [quote ? firm.quote_dates[t] : '–',millions(face),percent(rate),millions(face*rate),
      money(quote),percent(ratio(100*rate,quote))];
    return '<tr><th scope="row"><a href="' + firm.rate_url + '">' + t + '</a></th>' +
      values.map((v,i) => cell(columns[i+1],v)).join('') + '</tr>';
  })).join(''));
  const lines = [
    ['Balance date', x => '<a href="' + x.w.url + '">' + x.w.week_end + '</a>'],
    ['Stock close date', x => x.w.price_date],
    ['Coins held', x => number(x.w.C,0) + ' ' + x.firm.coin],
    ['Coin close', x => money(x.w.p)],
    ['Coin value', x => millions(x.coins)],
    ['Plus reserves', x => millions(x.w.R)],
    ['Less debt', x => millions(x.net.D)],
    ['Less preferred claims', x => millions(x.net.F)],
    ['Net treasury value', x => millions(x.nav)],
    ['Diluted shares', x => number(x.net.S,0)],
    ['Net NAV per share', x => money(x.nav / x.net.S), true],
    ['Common close', x => money(x.w.s)],
    ['Gross multiple', x => multiple(ratio(x.w.s * x.net.S,x.coins))],
    ['Net mNAV', x => multiple(ratio(x.w.s * x.net.S,x.nav)), true],
    ['Premium or discount', x => percent(x.nav > 0 ? x.net.m - 1 : null)],
    ['NAV sensitivity to a 1% coin move', x => percent(x.nav > 0 ? .01 * x.coins / x.nav : null)],
    ['Annual preferred dividends¹', x => millions(x.payout)],
    ['Reserve cover¹', x => x.payout > 0 ? number(x.w.R / x.payout) + ' years' : 'No preferred'],
    ['Preferred close / par', x => multiple(x.w.q)],
    ['Preferred current yield¹', x => x.w.q > 0 ? percent(x.firm.rates[x.firm.pref] / x.w.q) : '–'],
  ];
  const groups = [
    ['Valuation', [0,1,10,11,13,12,14,15]],
    ['Balance sheet', [0,2,3,4,5,6,7,8,9,10]],
    ['Preferred costs', [0,16,17,18,19]],
    ['All metrics', lines.map((_,i)=>i)]
  ];
  const deviations = states.map(x => x.nav > 0 ? x.net.m - 1 : null);
  const limit = Math.max(.05,...deviations.map(v => Math.abs(v)));
  const rows = states.map(({firm,w},i) => {
    const v = deviations[i], width = 48 * Math.abs(v) / limit;
    return '<a class="premium-row" href="index.html?firm='+tickers[i]+'&week='+w.week_end+'#week">' +
      '<span><b>'+firm.name+'</b> <small>'+w.week_end+'</small></span>' +
      '<span class="range" aria-hidden="true"><i style="left:'+(v < 0 ? 50-width : 50)+'%;width:'+width+'%"></i></span>' +
      '<strong>'+(v > 0 ? '+' : '')+percent(v)+'</strong></a>';
  }).join('');
  $('backing').innerHTML = '<div class="premium"><h2>Stock price relative to net NAV</h2>' +
    '<div class="premium-row scale"><span>Balance date</span><span>Discount　 ·　 Premium</span><span>Gap</span></div>' +
    rows + '<p>The center line is net NAV. Select a company to see the filed trades for that date.</p></div>' +
    '<div class="metric-views" role="group" aria-label="Treasury metrics">'+
    groups.map(([label],i)=>'<button type="button" data-view="'+i+'">'+label+'</button>').join('')+
    '</div><div id="comparison"></div>' +
    '<p class="note">¹ Annualized at stated rates, before interest and operating costs. Yield uses ' +
    states.filter(x => x.firm.pref).map(({firm:f}) => '<a href="' + f.rate_url + '">' + f.pref + '</a>' +
      (f.rate_until ? ' (rate stated through ' + f.rate_until + ')' : '')).join(' and ') + '.</p>';
  function showGroup(index) {
    $('comparison').innerHTML = table(['Treasury',...tickers], groups[index][1].map(i => {
      const [label,fn,key] = lines[i];
      return '<tr'+(key ? ' class="key"' : '')+'><th scope="row">'+label+'</th>'+
        states.map((x,j)=>cell(tickers[j],fn(x))).join('')+'</tr>';
    }).join(''));
    for (const button of document.querySelectorAll('[data-view]')) {
      button.setAttribute('aria-pressed',Number(button.dataset.view)===index);
      button.onclick = () => showGroup(Number(button.dataset.view));
    }
  }
  showGroup(0);
}

function statements({companies, tags}) {
  const ticker = $('ticker'), period = $('period');
  const query = new URLSearchParams(location.search);
  for (const [t,c] of Object.entries(companies)) ticker.add(new Option(t + ' · ' + c.name,t));
  if (Object.hasOwn(companies,query.get('ticker'))) ticker.value = query.get('ticker');
  function list() {
    const labels = ['Company','Period end','Days','Assets','Current ratio','Liabilities / assets','Operating cash','Net financing'];
    const rows = Object.entries(companies).filter(([,c]) => !$('asset').value || c.coin === $('asset').value)
      .map(([t,c]) => {
        const r = c.reports[0];
        return {t,c,r,assets:r.assets,liquidity:ratio(r.current,r.due),leverage:ratio(r.liabilities,r.assets),
          flow:ratio(r.operations,r.days)};
      });
    const by = $('order').value;
    rows.sort((a,b) => (by === 'ticker' ? 0 : (b[by] ?? -Infinity) - (a[by] ?? -Infinity)) || a.t.localeCompare(b.t));
    $('list').innerHTML = table(labels,rows.map(({t,c,r,liquidity,leverage}) => {
      const values = [r.end,r.days ?? '–',number(r.assets/1e6),multiple(liquidity),percent(leverage),
        number(r.operations/1e6),number(r.financing/1e6)];
      return '<tr><th scope="row"><a data-firm="' + t + '" href="?ticker=' + t + '#statement">' + t +
        '</a> · ' + c.coin + '<small>' + c.name + '</small></th>' + values.map((v,i) => cell(labels[i+1],v)).join('') + '</tr>';
    }).join(''));
  }
  function report() {
    const c = companies[ticker.value], r = c.reports[period.selectedIndex];
    const t = ticker.value, weekly = ['MSTR','BMNR','SBET'].includes(t);
    const actions = $('statement-actions');
    actions.hidden = false;
    actions.innerHTML = '<strong>' + t + '</strong>' +
      '<a href="fundamentals.html?view=report&ticker=' + t + '">Company report</a>' +
      '<a href="fundamentals.html?view=allocation&ticker=' + t + '">Capital allocation</a>' +
      '<a href="trader.html?ticker=' + t + '#risk">Test a hedge</a>' +
      '<a href="capital/firms/' + t + '.html">Investors & terms</a>' +
      (weekly ? '<a href="index.html?firm=' + t + '">Latest weekly trades</a>' : '');
    document.dispatchEvent(new CustomEvent('issuerchange', {detail: t}));
    const prior = c.reports.find(p => Number(p.end.slice(0,4)) === Number(r.end.slice(0,4))-1 &&
      p.end.slice(4) === r.end.slice(4) && p.start && r.start && p.start.slice(4) === r.start.slice(4) &&
      Number(p.start.slice(0,4)) === Number(r.start.slice(0,4))-1);
    $('company').textContent = c.name + ' financial statements';
    const market = r.market;
    const before = r.operations + r.investing;
    const metrics = [
      ['Current assets / current liabilities', multiple(ratio(r.current,r.due))],
      ['Working capital', millions(r.current-r.due)],
      ['Cash / current liabilities', multiple(ratio(r.cash,r.due))],
      ['Liabilities / assets', percent(ratio(r.liabilities,r.assets))],
      ['Cash after capital spending', millions(r.operations-r.capex)],
      ['Cash before financing', millions(before)],
      ['Net financing / cash shortfall', multiple(ratio(r.financing,-before))],
      ['Operating cash less net income', millions(r.operations-r.net)],
    ];
    const balance = [['Total assets',r.assets],['Total liabilities',r.liabilities],['Current assets',r.current],
      ['Current liabilities',r.due],['Cash and equivalents',r.cash]];
    const flows = [['Reported revenues',r.revenue],['Contract revenue',r.contract],['Operating income',r.income],
      ['Net income',r.net],['Share-based compensation',r.comp],['Operating cash flow',r.operations],
      ['Capital spending',r.capex],['Investing cash flow',r.investing],['Crypto purchases',r.purchases],
      ['Crypto sale proceeds',r.sales],['Financing cash flow',r.financing]];
    const values = items => summary(items.map(([label,v]) => [label,millions(v)]));
    $('report').innerHTML = '<p><a href="' + r.url + '">' + r.form + ' filed ' + r.filed +
      '</a> · <a href="' + c.source + '">SEC Company Facts</a></p><div class="two"><div><h3>Liquidity and funding</h3>' +
      summary(metrics) + '<p class="note">The financing ratio applies only when operations and investing together used cash. A negative ratio means financing also used cash.</p></div>' +
      '<div><h3>Balance sheet on ' + r.end + '</h3>' + values(balance) + '<h3>' +
      (r.start ? r.start + ' to ' + r.end : 'No matched cash flow period') + '</h3>' + values(flows) +
      '<p class="note">Revenue tags can overlap. Do not add them. Purchases and sale proceeds can already be part of investing cash flow.</p></div></div>' +
      '<div class="two"><div><h3>Common stock risk</h3>' +
      (market.first ? '<p class="note">' + market.first + ' to ' + market.last + '</p>' +
        summary([['Last close',money(market.close)],['Price change',percent(market.change)],
          ['Largest peak-to-trough fall',percent(market.drawdown)],['Daily volatility²',percent(market.dailyVol)]]) + '<p class="note">² From ' + market.prices + ' prices. Moves across missing sessions are scaled by the square root of their length.</p>' :
        '<p class="note">Too few free prices ending near this date.</p>') +
      '</div><div><h3>Institutional holdings</h3>' +
      (market.managers != null ? summary([['13F managers',number(market.managers,0)],['Common shares reported',number(market.units,0)]]) :
        '<p class="note">No matching 13F quarter in the series.</p>') +
      '<p class="note">Long positions at period end, reported later. Short positions and swaps are excluded.</p></div></div>' +
      (prior ? '<h3>Change from the same fiscal span a year earlier</h3><p class="note"><a href="' + prior.url + '">' +
        prior.start + ' to ' + prior.end + '</a>. Fiscal results can include changes in the business or accounting basis.</p>' +
        values([['Change in operating cash',r.operations-prior.operations],['Change in financing cash',r.financing-prior.financing],
          ['Change in total liabilities',r.liabilities-prior.liabilities]]) : '<p class="note">No matching prior-year period in this series.</p>') +
      '<p class="meta"><a href="capital/firms/' + ticker.value + '.html">See ' + ticker.value + ' investors and financing terms</a></p>' +
      '<details><summary>Inspect SEC tags and exact dollar amounts</summary><p class="note">Raw tags can cover different asset groups. Crypto marks and cost tags are excluded from ratios because scope and sign vary by filer.</p>' +
      summary(Object.entries(tags).filter(([k]) => r[k] != null).map(([k,tag]) => ['<code>' + tag + '</code>',number(r[k],0)])) + '</details>';
  }
  function choose(end) {
    period.replaceChildren(...companies[ticker.value].reports.map(r => new Option(r.end + ' · ' + r.form,r.end)));
    if ([...period.options].some(o => o.value === end)) period.value = end;
    report();
  }
  function remember() {
    history.replaceState(null,'','?ticker=' + ticker.value + '&end=' + period.value + '#statement');
  }
  $('list').onclick = e => {
    const a = e.target.closest('a[data-firm]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    ticker.value = a.dataset.firm;
    choose(); remember(); ticker.focus({preventScroll:true}); $('statement').scrollIntoView();
  };
  $('order').onchange = $('asset').onchange = list;
  ticker.onchange = () => { choose(); remember(); };
  period.onchange = () => { report(); remember(); };
  list(); choose(query.get('end'));
}


if (!window.researchActive) Promise.all([['playbook.json',backing,'backing'],['fundamentals.json',statements,'list']].map(async ([file,render,id]) => {
  try { render(await load(file)); }
  catch (err) {
    $(id).textContent = 'Could not load ' + file + '. Reload to try again.';
    if (id === 'backing') $('bridge').hidden = $('preferred').hidden = true;
    if (id === 'list') {
      $('statement').hidden = true;
      document.querySelector('#peers .controls').hidden = true;
    }
    console.error(err);
  }
})).then(() => {
  if (location.hash) $(location.hash.slice(1))?.scrollIntoView();
});
