// Display rounded inputs without rounding the scenario, its URL or the threshold comparison.
function result() {
  const f = FIRM[TRY.program], [a, b] = rotation(TRY.program, TRY.m, TRY.price / 100);
  const be = 100 * TRY.m, even = Math.abs(be - TRY.price) < 1e-10;
  const source = weeksOf(TRY.program).find(w => w.week_end === TRY.base);
  $('try-source').innerHTML = 'Week ending ' + longDate(TRY.base) +
    (source ? ' · ' + link(source.filing_urls[0], 'Base filing') : '');
  $('threshold-label').textContent = f.pref + ' break-even';
  $('threshold').textContent = price(be);
  $('result-num').textContent = cash2(a + b);
  $('result-be').textContent = even ? 'At break-even. No change in ' + f.coinName + ' per share.' :
    f.pref + ' is ' + (TRY.price < be ? 'below' : 'above') + ' break-even. This trade ' +
    (a + b > 0 ? 'adds ' : 'reduces ') + f.coinName + ' per share.';
  $('precision').textContent = 'Net mNAV ' + TRY.m.toFixed(6) + ' · ' + f.pref + ' $' +
    TRY.price.toFixed(6) + ' · Break-even $' + be.toFixed(6);
  const names = TRY.program === 'MSTR' ? ['Sell common stock', 'Retire STRC'] : ['Sell BMNP', 'Buy back common stock'];
  $('result-parts').innerHTML = [a, b].map((v, i) => '<div><dt>' + names[i] + '</dt><dd>' + cash2(v) + '</dd></div>').join('');
  $('programs').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.program === TRY.program));
  for (const input of document.querySelectorAll('#try [data-range]')) {
    const key = input.dataset.range, isPrice = key === 'price';
    const title = isPrice ? f.pref + ' price' : 'Net mNAV';
    const group = input.closest('.balance-control');
    group.querySelector('.balance-control-row label').textContent = title;
    input.setAttribute('aria-label', title);
    const value = group.querySelector('.input-value');
    value.setAttribute('aria-label', title + (isPrice ? ' in dollars' : ' multiple'));
    if (value !== document.activeElement) {
      value.value = TRY[key].toFixed(isPrice ? 2 : 4);
      value.removeAttribute('aria-invalid');
      group.querySelector('.input-error').hidden = true;
    }
    input.style.setProperty('--fill', (TRY[key] - input.min) / (input.max - input.min) * 100 + '%');
  }
}
function setTry(program, m, p, base = latest(program).week_end) {
  Object.assign(TRY, { program, m, price: p, base });
  BALANCE?.set({ m, price: p });
  result();
}
function tryIt(q) {
  const start = w => [w.m, +close(w).toFixed(2)], num0 = (k, lo, hi) => { const v = parseFloat(q.get(k)); return v >= lo && v <= hi ? v : null; };
  TRY.program = q.get('trade') === 'BMNR' ? 'BMNR' : 'MSTR';
  const base = weeksOf(TRY.program).find(w => w.week_end === q.get('base') && w.preferred_source === 'close') || latest(TRY.program);
  TRY.base = base.week_end;
  const [m, p] = start(base);
  TRY.m = num0('m', .6, 1.5) ?? m;
  TRY.price = num0('price', 60, 150) ?? p;
  if (window.Balance) {
    const tail = (m, p) => { const [a, b] = rotation(TRY.program, m, p / 100); return cash2(a + b) + ' per $100 raised, break-even ' + price(100 * m); };
    $('balance').addEventListener('balancechange', ev => {
      if (ev.detail.source !== 'user') return;
      TRY.m = ev.detail.m;
      TRY.price = ev.detail.price;
      result();
    });
    BALANCE = window.Balance.mount($('balance'), { m: TRY.m, price: TRY.price, tour: false, bare: true, describe: tail });
    const controls = $('balance').querySelector('.balance-controls');
    // Numeric entry and the drawing share one target. Keep full precision until an edit.
    for (const range of controls.querySelectorAll('[data-range]')) {
      const key = range.dataset.range, unit = key === 'price' ? '$' : '×';
      const group = document.createElement('div');
      group.className = 'balance-control';
      group.innerHTML = `<div class="balance-control-row">
        <label for="edit-${key}"></label>
        <span class="entry">${unit === '$' ? '$' : ''}<input class="input-value" id="edit-${key}"
          type="text" inputmode="decimal" aria-describedby="error-${key}">${unit === '×' ? '×' : ''}</span>
        </div><small class="input-error" id="error-${key}" hidden>Enter ${range.min} to ${range.max}.</small>`;
      range.closest('label').replaceWith(group);
      group.append(range);
      const edit = group.querySelector('input.input-value');
      edit.onfocus = () => edit.select();
      edit.oninput = () => {
        const raw = edit.value.trim(), n = Number(raw);
        const valid = /^(?:[0-9]+[.]?[0-9]*|[.][0-9]+)$/.test(raw) && n >= +range.min && n <= +range.max;
        edit.setAttribute('aria-invalid', !valid);
        group.querySelector('small').hidden = valid;
        if (!valid) return;
        TRY[key] = n;
        BALANCE.set({ m: TRY.m, price: TRY.price });
        result();
      };
      edit.onkeydown = event => {
        if (event.key === 'Enter' && edit.getAttribute('aria-invalid') !== 'true') edit.blur();
      };
      edit.onblur = () => result();
    }
    $('result-be').after(controls);
    $('balance').querySelector('svg').setAttribute('aria-label', 'The left pan represents net mNAV. The right pan represents the preferred price divided by $100. The beam is level at break-even.');
    $('balance').querySelector('.balance-head').innerHTML = '<span>Common · m</span><span>Preferred · q</span>';
  } else {
    $('balance').textContent = 'The interactive balance did not load. Reload to adjust the inputs.';
  }
  result();
  $('programs').onclick = ev => {
    const b = ev.target.closest('button');
    if (b && b.dataset.program !== TRY.program) setTry(b.dataset.program, ...start(latest(b.dataset.program)));
  };
  $('exact').onclick = () => setTry(TRY.program, TRY.m, 100 * TRY.m, TRY.base);
  $('try-latest').onclick = () => setTry(TRY.program, ...start(latest(TRY.program)));
  $('try-copy').onclick = () => copy(location.origin + location.pathname + '?trade=' + TRY.program + '&m=' + TRY.m + '&price=' + TRY.price + '&base=' + TRY.base + '#try');
}
