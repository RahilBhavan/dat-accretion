// Synthetic scenarios, pinned to weekly.csv at 75543090. No live quotes.
'use strict';
function threshold({issuer, fee, slip, dilution, coupon, days}) {
  const factor = (1 - fee / 100) * (1 - slip / 100) / (1 + slip / 100);
  const multiple = (issuer === 'B' ? .861239 : 1.041740) * (1 + dilution / 100);
  return multiple * (100 + coupon * days / 365) * (issuer === 'B' ? 1 / factor : factor);
}

function result(x) {
  const line = threshold(x);
  const gap = (x.price - line) * (x.issuer === 'B' ? 1 : -1);
  const direction = Math.abs(gap) < 1e-10 ? 'At break-even' :
    (gap > 0 ? 'Adds net coins per diluted share' : 'Reduces net coins per diluted share');
  const proceeds = x.price * x.size * (1 - x.fee / 100) * (1 - x.slip / 100);
  const shares = proceeds / (12.67 * (1 + x.slip / 100));
  const block = x.size > x.depth ? 'Requested size exceeds assumed depth' :
    x.issuer === 'M' && x.size > 63247127 ? 'Exceeds outstanding STRC' :
    x.issuer === 'B' && shares >= Math.min(616425462, 620373560 * (1 + x.dilution / 100)) ? 'Exhausts modeled common shares' : '';
  if (block) return block + '. No full fill modeled. Theoretical break-even $' + line.toFixed(4) + '.';
  const capacity = 'Within assumed depth. Paired proceeds only. Float, authorization and actual liquidity unknown.';
  return 'Synthetic · ' + (x.issuer === 'B' ? 'BMNP' : 'STRC') + ' break-even $' +
    line.toFixed(4) + '. ' + direction + '. ' + capacity;
}

if (typeof document === 'undefined') {
  module.exports = {threshold, result};
} else {
  const form = document.querySelector('#calc');
  const fields = form.elements;
  const output = form.querySelector('output');
  const read = () => Object.fromEntries(Array.from(new FormData(form),
    ([key, val]) => [key, key === 'issuer' ? val : Number(val)]));
  function render() {
    output.textContent = form.checkValidity() ? result(read()) :
      'Unavailable. Complete every field within its allowed range.';
  }
  form.oninput = render;
  form.onsubmit = e => e.preventDefault();
  form.onreset = () => setTimeout(render, 0);
  fields.issuer.onchange = () => {
    const bitmine = fields.issuer.value === 'B';
    fields.price.value = bitmine ? 96 : 95.08;
    fields.coupon.value = bitmine ? 9.5 : 0;
    render();
  };
  document.querySelector('#line').onclick = () => {
    if (Array.from(form.querySelectorAll('input:not([name=price])')).every(el => el.reportValidity()))
      fields.price.value = threshold(read());
    render();
  };
  document.querySelector('#gross').onclick = () => {
    for (const key of ['fee', 'slip', 'days']) fields[key].value = 0;
    render();
  };
  render();
}
