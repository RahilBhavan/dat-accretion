// Exact change in the disclosed treasury subset per basic share. No interpolated transactions.
'use strict';
(function (root) {
  const dollars = (b) => b.cash + b.other - b.debt - b.claims;
  const net = (b, price = b.price) => (b.units + dollars(b) / price) / b.shares;
  function bridge(a, b, price = b.price, opening = a.price) {
    const start = net(a, opening),
      end = net(b, price);
    const priceEffect = net(a, price) - start;
    const changes = {};
    for (const k of ['units', 'cash', 'other', 'debt', 'claims']) {
      const sign = k === 'debt' || k === 'claims' ? -1 : 1;
      changes[k] = (sign * (b[k] - a[k])) / a.shares / (k === 'units' ? 1 : price);
    }
    const shares = end - (b.units + dollars(b) / price) / a.shares;
    const fixed = Object.values(changes).reduce((x, y) => x + y, 0) + shares;
    return { start, end, priceEffect, ...changes, shares, fixed, total: end - start };
  }
  function weekly(study, ticker, basis) {
    const { balances, coin } = study.firms[ticker];
    const rows = [];
    for (const [day, price] of study.marks[coin]) {
      const b = balances.filter((x) => x[basis] <= day).at(-1);
      if (!b) continue;
      const prior = rows.at(-1);
      const change = prior ? bridge(prior.b, b, price, prior.price) : null;
      rows.push({ day, price, b, n: net(b, price), change, updated: !!prior && b !== prior.b });
    }
    return rows;
  }
  const api = { net, bridge, weekly };
  if (typeof module === 'object') module.exports = api;
  else root.WeeklySeven = api;
})(globalThis);
