'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const fmt = (x, decimals = 0) => x == null ? 'Unavailable' : x.toLocaleString('en-US',
    { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  const dollars = x => '$' + fmt(x, x < 1000 ? 2 : 0);
  const signed = x => (x > 0 ? '+' : '') + fmt(x);
  const million = x => x == null ? '—' : '$' + fmt(x / 1e6, 1) + 'M';
  const sats = x => x == null ? '—' : fmt(x * 1e8);
  const filing = w => '<a href="' + encodeURI(w.url) + '">' + w.week_end + '</a>';
  const table = (label, heads, rows) =>
    '<div class="scroll-x" tabindex="0" role="region" aria-label="' + label + '"><table class="compare"><thead><tr>' +
    heads.map(h => '<th scope="col">' + h + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(([h,...rest]) => '<tr><th scope="row">' + h + '</th>' +
      rest.map(x => '<td>' + x + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  const labels = { issue_common:'Common issued', buyback_common:'Common repurchased', issue_pref:'Preferred issued',
    retire_pref:'Preferred retired', buy_coin:'Coin purchases', sell_coin:'Coin sales', est_issuance:'Estimated issuance',
    carry:'Net carry', itm_flip:'Conversion changes', price:'Coin repricing', residual:'Residual' };

  function waterfall(period, factor) {
    const result = PlaybookModel.attribution(period);
    if (!result) return 'Attribution unavailable for this interval.';
    const exclude = $('exclude').checked;
    const rows = [];
    let total = 0;
    for (const [key, value] of Object.entries({ ...result.trades, carry: result.carry, itm_flip: result.itm_flip,
      price: result.price, residual: result.residual })) {
      if (exclude && key === 'price') continue;
      if (!value && key === 'itm_flip') continue;
      const start = total;
      total += value * factor;
      rows.push([labels[key] || key, start, total]);
    }
    rows.push([exclude ? 'Excluding price' : 'Total change', 0, total]);
    const lo = Math.min(...rows.map(r => r[2]), 0), hi = Math.max(...rows.map(r => r[2]), 0);
    const pos = x => (x - lo) / (hi - lo || 1) * 96 + 2;
    return rows.map(([name,a,b]) => '<div class="step-row"><span>' + name + '</span>' +
      '<svg aria-hidden="true" width="100%" height="30"><line x1="' + pos(0) + '%" x2="' + pos(0) +
      '%" y1="0" y2="30" stroke="currentColor"/><rect x="' + pos(Math.min(a,b)) +
      '%" y="6" width="' + Math.abs(pos(b)-pos(a)) + '%" height="18"/></svg><strong>' +
      signed(b-a) + '</strong></div>').join('');
  }

  function showMarket(firm, last) {
    const weeks = firm.weeks.filter(w => w.market && w.week_end <= last.week_end).reverse();
    const pct = m => m.volume ? fmt(100*m.retired/m.volume,1) + '%' : 'Unavailable';
    const latest = weeks[0];
    $('activity').textContent = latest ? latest.week_end + ' · ' + fmt(latest.market.retired) +
      ' shares repurchased' + (latest.market.volume ? ' against ' + fmt(latest.market.volume) +
        ' shares traded (' + pct(latest.market) + ').' : '. Trading volume unavailable.') : 'No complete interval yet.';
    $('streak').textContent = latest ? 'Consecutive weeks issuing near par: ' + latest.market.streak + '.' : '';
    const pairs = weeks.slice(1).map((w,i) => [w,weeks[i]]);
    const near = pairs.filter(([w]) => w.q >= .99 && w.q <= 1.01);
    const followed = near.filter(([,next]) => next.market.issued > 0);
    $('follow').textContent = near.length ? 'Through ' + latest.week_end + ', ' + near.length +
      ' weekly closes were within $1 of par and had a subsequent observation. Strategy repurchased shares in ' +
      near.filter(([w])=>w.market.retired>0).length + ' of those weeks. ' + (followed.length ?
        'It issued shares in ' + followed.length + ' subsequent intervals.' : 'No issuance followed in the next interval.') : 'No near-par close with a subsequent observation yet.';
    $('monitor').innerHTML = table('STRC share activity', ['Week / filing','Retired / vol.','Close','From par','Issued','Retired','Net shares',
      'Volume','Rate','Annual STRC dividends'], weeks.map(w => {
      const m = w.market;
      return [filing(w), pct(m), dollars(w.q*100), fmt(100*(w.q-1),2) + '%', fmt(m.issued), fmt(m.retired), signed(m.issued-m.retired),
        fmt(m.volume), m.rate ? '<a href="' + m.notice + '">' + fmt(100*m.rate,2) + '%</a>' : 'Unknown',
        m.rate ? million(w.prefs.STRC*m.rate) : 'Unknown'];
    }));
    $('terms').textContent = 'Annualized using the linked STRC dividend notices. Near par means $99–101 in net proceeds per share. Volume uses Yahoo Finance daily STRC shares on MSTR trading dates. Quarter splits are combined. Incomplete coverage is unavailable.';
    const raised = weeks.reduce((sum,w) => sum + w.market.proceeds,0);
    $('funding').innerHTML = (weeks.length && !raised ? '<p>No new STRC sale proceeds in these intervals. No same-period BTC purchases could have used new STRC proceeds.</p>' : '') + table('STRC financing', ['Week','Net price','STRC proceeds','BTC purchases','Possible overlap'],
      weeks.map(w => {
        const m = w.market;
        return [filing(w), m.netPrice ? dollars(m.netPrice) : 'None', million(m.proceeds), million(m.buys),
          million(Math.min(m.buys,m.proceeds))];
      }));
  }

  function showHistory(weeks, firm) {
    const last = weeks.at(-1);
    $('dates').textContent = weeks[0].week_end + ' to ' + last.week_end + ' · Hypothetical alternatives at weekly marks. Closing BTC ' + dollars(last.p) + '.';
    $('dates').textContent += ' STRC at ' + fmt(firm.rates.STRC*100,2) + '% for comparison, stated through ' + firm.rate_until + '.';
    $('history-results').innerHTML = table('Historical alternatives', ['Policy','Net sats','Gross sats','Annual dividends','Cash','Coverage, years','BTC −20%, Δ sats'],
      Financing.replay(weeks,firm).map(r => r.failed ? [r.policy, 'Stopped ' + r.failed,'—','—','—','—','—'] :
        [r.policy,sats(r.n),sats(r.gross),million(r.annual),million(r.cash),fmt(r.runway,2),signed(r.down*1e8)]));
    $('anchor').textContent = 'Synthetic paths from ' + last.week_end + ' · ' + sats(last.n) + ' starting net sats per share. Inputs are assumptions.';
    clearPaths();
  }

  function clearPaths() {
    $('paths').replaceChildren();
    $('simulation-status').textContent = 'Run the paths to compare outcomes under these assumptions.';
  }

  function setup({ firms }) {
    const params = new URLSearchParams(location.search || document.body.dataset.defaults);
    const select = $('firm'), from = $('from'), to = $('to'), price = $('price');
    const strategy = firms.MSTR;
    $('sources').innerHTML = 'SEC filings by period end · ' + strategy.weeks.filter(w =>
      w.week_end >= '2026-11-29' && w.week_end <= '2026-12-27').map(filing).join(' · ');
    for (const [k,f] of Object.entries(firms)) select.add(new Option(f.name,k));
    select.value = Object.hasOwn(firms,params.get('firm')) ? params.get('firm') : 'MSTR';
    const firm = () => firms[select.value];
    const selected = () => firm().weeks.filter(w => w.week_end >= from.value && w.week_end <= to.value);
    function dates(initial) {
      const weeks = firm().weeks;
      const options = arr => arr.map(w => new Option(w.week_end,w.week_end));
      from.replaceChildren(...options(weeks.slice(0,-1)));
      to.replaceChildren(...options(weeks.slice(1)));
      const start = weeks.filter(w => !w.partial).slice(-5)[0] || weeks[0];
      from.value = start.week_end;
      to.value = weeks.at(-1).week_end;
      for (const el of [from,to]) {
        if (initial && Array.from(el.options).some(o => o.value === params.get(el.id))) el.value = params.get(el.id);
      }
      if (from.value >= to.value) from.value = weeks[0].week_end;
      $('coin').textContent = firm().coin + ' price, $';
      price.value = initial && params.has('price') ? params.get('price') : Math.round(selected().at(-1).p);
      if (!price.validity.valid) price.value = Math.round(selected().at(-1).p);
      render();
    }

    function comparison() {
      const weeks = selected(), a = weeks[0], b = weeks.at(-1), f = firm(), p = price.valueAsNumber;
      const mstr = f === strategy, scale = mstr ? 1e8 : 1e6, unit = mstr ? 'sats' : 'µETH';
      const valid = price.validity.valid;
      $('status').textContent = valid ? '' : 'Enter a price between $0.01 and $100,000,000.';
      $('comparison').hidden = $('weekly').hidden = !valid;
      if (!valid) return;
      const r = Financing.compare(a,b,p,f);
      const fixed = signed(r.delta*scale);
      const threshold = r.cross ? dollars(r.cross) : r.gross || r.claims ? 'No crossing' : 'All prices';
      const side = r.cross ? 'Closing net holdings per share are higher ' + (r.gross < 0 ? 'below ' : 'above ') +
        threshold + ' and lower on the other side.' : 'The ordering stays the same for every positive price.';
      const carry = weeks.slice(1).flatMap(w => w.flows || []).reduce((v,a) => v + (a.action === 'carry' ? a.usd : 0),0);
      const hold = mstr && a.R + carry >= 0 ? Financing.compare({...a, R:a.R+carry,s:b.s},b,p,f) : null;
      $('comparison').innerHTML = '<div class="reading"><div>Fixed-price change<strong>' + fixed + '</strong>' +
        unit + ' per share at ' + dollars(p) + '</div><div>Break-even ' + f.coin + '<strong>' + threshold +
        '</strong>Opening vs. closing balance</div></div><p>' + side + '</p>' +
        (hold ? '<p>Against holding the opening assets and paying the same net carry from cash, the closing balance differs by <b>' +
          signed(hold.delta*scale) + ' sats per share</b>. ' + (hold.cross ? 'That comparison breaks even at <b>' + dollars(hold.cross) + '</b>.' : 'There is no unique positive crossing.') + '</p>' : '');
      $('weekly').innerHTML = table('Balance and weekly attribution in ' + unit + ' per share', ['Date / filing','Coin mark','Gross','Net','Fixed net','Break-even vs. start','Trades¹','Carry','Price','Conversions','Residual'],
        weeks.map((w,i) => {
          const line = Financing.compare(a,w,p,f), x = line.end, v = PlaybookModel.attribution([w]);
          return [filing(w),dollars(w.p),fmt(x.gross*scale),fmt(w.n*scale),fmt(x.fixed*scale), line.cross ? dollars(line.cross) : '—',
            ...(i && v ? [v.afterCarry-v.carry,v.carry,v.price,v.itm_flip,v.residual].map(y=>signed(y*scale)) : Array(5).fill('—'))];
        })) + '<p class="note">¹ Includes estimated issuance where applicable. All per-share amounts in ' + unit + '. The first row is the opening balance.</p>';
      const url = new URL(location.href);
      for (const el of [select,from,to,price]) url.searchParams.set(el.id,el.value);
      if (location.protocol !== 'file:') history.replaceState(null,'',url);
    }

    function render() {
      if (from.value >= to.value) to.value = firm().weeks.find(w => w.week_end > from.value).week_end;
      for (const o of to.options) o.disabled = o.value <= from.value;
      const weeks = selected(), a = weeks[0], b = weeks.at(-1), mstr = firm() === strategy;
      const scale = mstr ? 1e8 : 1e6;
      const actions = $('finance-actions');
      actions.hidden = false;
      actions.innerHTML = '<strong>' + select.value + '</strong>' +
        '<a href="index.html?firm=' + select.value + '&week=' + b.week_end + '#week">Closing trades · ' + b.week_end + '</a>' +
        '<a href="fundamentals.html?ticker=' + select.value + '#statement">Financial statements</a>' +
        '<a href="playbook.html?firm=' + select.value + '#simulate">Simulate from latest balance</a>';
      $('basis').textContent = 'Hypothetical fixed price. Each date retains its stock price and conversion status. Gross and net use the same diluted count. ' +
        ({ MSTR:'DAT rolls filed shares forward. Gross figures can differ from Strategy’s published measure.',
           BMNR:'BitMine shares are estimated between filings. µETH means millionths of ETH.',
           SBET:'SharpLink uses irregular disclosure dates. µETH means millionths of ETH.' })[select.value];
      $('period').textContent = firm().name + ' · ' + a.week_end + ' to ' + b.week_end + ' · ' +
        fmt(a.n*scale) + ' to ' + fmt(b.n*scale) + (mstr ? ' net sats' : ' net µETH') + ' per share at observed marks.';
      const draw = () => { $('waterfall').innerHTML = waterfall(weeks.slice(1),scale); };
      $('exclude').onchange = draw;
      draw();
      for (const id of ['demand','policies','forward']) {
        $(id).hidden = !mstr;
        document.querySelector('.jump a[href="#'+id+'"]').hidden = !mstr;
      }
      if (mstr) { showMarket(strategy,b); showHistory(weeks,strategy); }
      comparison();
    }
    select.onchange = () => dates(false);
    from.onchange = to.onchange = render;
    price.oninput = comparison;
    $('window').onsubmit = e => e.preventDefault();
    $('assumptions').oninput = clearPaths;
    $('assumptions').onsubmit = e => {
      e.preventDefault();
      const config = {};
      for (const [key,value] of new FormData(e.target)) {
        config[key] = Number(value) * (['common','preferred','other'].includes(key) ? 1e6 : key === 'quote' ? 1 : .01);
      }
      const results = Financing.simulate(selected().at(-1),strategy,config);
      $('simulation-status').textContent = 'Synthetic · 2,000 paired paths per policy. Net and gross in sats per share. Higher means completed with more net sats than at the start.';
      $('paths').innerHTML = table('One-year synthetic outcomes', ['Policy','Completed','Higher','Net P10','Median net','Net P90','Median gross','Median dividends/yr','Median cash'],
        results.map(r=>[r.policy,fmt(r.completed),fmt(r.improved),sats(r.low),sats(r.median),sats(r.high),sats(r.gross),million(r.annual),million(r.cash)]));
    };
    dates(true);
    window.mountPathways(firms, {table,fmt,million,dollars});
    const target = document.getElementById(location.hash.slice(1));
    if (target) target.scrollIntoView();
  }

  async function load() {
    const block = $('dashboard-data');
    const data = block ? JSON.parse(block.textContent)['playbook.json'] : await (await fetch('playbook.json')).json();
    setup(data);
  }
  load().catch(err => { $('status').textContent = 'Unable to load the financing data. Reload the weekly dashboard.'; console.error(err); });
})();
