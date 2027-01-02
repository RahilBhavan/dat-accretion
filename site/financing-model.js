// Period comparisons use the same conversion and dilution rules as the Playbook.
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const { net, payout } = node ? require('./playbook-model.js') : root.PlaybookModel;

  function compare(a, b, price, firm) {
    if (!(price > 0 && Number.isFinite(price))) throw new RangeError('Positive coin price required');
    const level = w => {
      const { S, D, F } = net(w, firm);
      const gross = w.C / S, claims = (D + F - w.R) / S;
      return { gross, claims, fixed: gross - claims / price };
    };
    const start = level(a), end = level(b);
    const gross = end.gross - start.gross, claims = end.claims - start.claims;
    const cross = claims / gross;
    return { start, end, gross, claims, delta: end.fixed - start.fixed,
      cross: Number.isFinite(cross) && cross > 0 ? cross : null };
  }

  const policies = ['Hold', 'Accumulate BTC', 'Retire STRC', 'Keep cash', 'Sell BTC'];
  const clone = w => ({ ...w, prefs: { ...w.prefs } });

  function trade(st, policy, usd, shares, payment) {
    if (policy === 'Sell BTC') {
      if (payment > st.C * st.p) return false;
      st.C -= payment / st.p;
      return true;
    }
    if (policy !== 'Hold') {
      st.common += shares;
      st.R += usd;
      if (policy === 'Accumulate BTC') {
        st.C += usd / st.p;
        st.R -= usd;
      } else if (policy === 'Retire STRC' && usd) {
        // With no STRC price that week there is no trade to model, so the proceeds stay in cash.
        const face = st.q > 0 ? Math.min(st.prefs.STRC || 0, usd / st.q) : 0;
        st.prefs.STRC -= face;
        st.R -= face * (st.q || 0);
      }
    }
    st.R -= payment;
    return st.R >= -1e-5;
  }

  function metrics(st, firm) {
    const { n, S } = net(st, firm);
    const annual = payout(st, firm);
    return { n, gross: st.C / S, annual, cash: st.R, runway: annual ? st.R / annual : null,
      down: net({ ...st, p: st.p * 0.8 }, firm).n - n };
  }

  function replay(weeks, firm) {
    // Hold the payment schedule constant across alternatives. Compare exit run rates separately.
    const rows = [{ policy: 'Filed balances', ...metrics(weeks.at(-1), firm) }];
    for (const policy of policies) {
      const st = clone(weeks[0]);
      let failed;
      for (const w of weeks.slice(1)) {
        Object.assign(st, { p: w.p, q: w.q, s: w.s });
        let usd = 0, shares = 0, payment = 0;
        for (const a of w.flows) {
          if (a.action === 'issue_common') { usd += a.usd; shares += a.units; }
          if (a.action === 'carry') {
            if (a.usd < 0) payment -= a.usd;
            else st.R += a.usd;
          }
        }
        if (!trade(st, policy, usd, shares, payment)) { failed = w.week_end; break; }
      }
      rows.push(failed ? { policy, failed } : { policy, ...metrics(st, firm) });
    }
    return rows;
  }

  // Paired synthetic paths. Each path uses the same shocks and financing prices across policies.
  function simulate(start, firm, { drift, volatility, relative = 0, common, preferred, quote, rate, other }, count = 2000) {
    let seed = 20261227;
    const uniform = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
    const shock = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
    const names = [...policies, 'Issue STRC for BTC'];
    const results = names.map(() => []);
    const base = payout(start, firm) - start.prefs.STRC * firm.rates.STRC;
    for (let path = 0; path < count; path++) {
      const states = names.map(() => clone(start));
      let p = start.p;
      for (let week = 0; week < 52; week++) {
        p *= Math.exp((drift - volatility ** 2 / 2) / 52 + volatility * shock() / Math.sqrt(52));
        for (const [i, st] of states.entries()) {
          if (!st) continue;
          st.p = p;
          st.s = start.s * p / start.p * (1 + relative * (week + 1) / 52);
          st.q = quote / 100;
          const payment = (base + st.prefs.STRC * rate + other) / 52;
          if (names[i] === 'Issue STRC for BTC') {
            st.prefs.STRC += preferred / st.q;
            st.C += preferred / p;
            st.R -= payment;
            if (st.R < 0) states[i] = null;
          } else if (!trade(st, names[i], common, common / st.s, payment)) states[i] = null;
        }
      }
      states.forEach((st, i) => {
        if (st) results[i].push(metrics(st, { ...firm, rates: { ...firm.rates, STRC: rate } }));
      });
    }
    return results.map((rows, i) => {
      function quantile(key, q = .5) {
        const values = rows.map(r => r[key]).sort((a,b) => a-b);
        return values[Math.floor((values.length - 1) * q)] ?? null;
      }
      return { policy: names[i], completed: rows.length, count,
        improved: rows.filter(r => r.n > start.n).length, low: quantile('n', .1),
        median: quantile('n'), high: quantile('n', .9), annual: quantile('annual'),
        cash: quantile('cash'), gross: quantile('gross') };
    });
  }
  const api = { compare, replay, simulate };
  if (node) module.exports = api; else root.Financing = api;
})(globalThis);
