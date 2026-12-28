// Synthetic transaction checks against a direct post-trade balance sheet.
const assert = require('node:assert/strict');
const {threshold, result} = require('../../site/rotation.js');
const base = {issuer:'B', price:96, fee:1, slip:.5, dilution:0, coupon:9.5, days:365, size:10000, depth:10000};
assert.equal(threshold(base).toFixed(2), '96.22');
assert.equal(threshold({...base,days:0}).toFixed(2), '87.87');
assert.match(result({...base,days:355}), /Adds/);
assert.match(result({...base,days:356}), /Reduces/);
assert.match(result({...base,depth:0}), /No full fill/);
for (const issuer of ['M','B']) {
  const issue = issuer === 'B';
  for (const dilution of [-1,0,1]) for (const days of [0,365]) for (const fee of [0,1]) {
    const x = {...base,issuer,dilution,days,fee,coupon:issue?9.5:4};
    const line = threshold(x);
    // Scale to $1 of initial net assets per share before dilution.
    const assets = 1e8, shares = assets*(1+dilution/100);
    const common = issue ? .861239 : 1.041740;
    for (const price of [line-.01,line,line+.01]) {
      const before = assets/shares;
      const proceeds = (issue?price:common)*.995*(1-fee/100);
      const deltaShares = issue ? -proceeds/(common*1.005) : price*1.005/proceeds;
      const after = (assets+(issue?-1:1)*(100+x.coupon*days/365))/(shares+deltaShares);
      const expected = price===line ? /At break-even/ : after>before ? /Adds/ : /Reduces/;
      if (price===line) assert.ok(Math.abs(after-before)<1e-14);
      assert.match(result({...x,price}),expected);
    }
  }
}
console.log('72 synthetic balance-sheet comparisons plus carry and capacity checks passed');
assert.match(result({...base, issuer:'M', size:63247128, depth:1e8}), /Exceeds outstanding/);
assert.match(result({...base, size:1e8, depth:1e8}), /Exhausts/);
assert.doesNotMatch(result({...base,depth:0}), /Adds|Reduces/);
assert.match(result({...base, size:82000000, depth:1e8, fee:0, slip:0, dilution:50}), /Exhausts/);
