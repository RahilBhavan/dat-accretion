'use strict';
// The Playbook's arithmetic, with no page code, so node can test it (site-src/playbook/model.test.mjs).
// net() is dat/balances.py net() in JavaScript; the test holds the two to the same n for every filed week.
// Every trade is an exact recompute of net coins per share, not the first-order formula.
(function (root) {
  // st: { C, R, p, s, common, prefs: {ticker: notional}, options: [[shares, strike]] }; firm: { converts, conv }.
  function net(st, firm) {
    let D = 0, F = 0, S = st.common;
    for (const [face, cp] of firm.converts) { if (st.s > cp) S += face / cp; else D += face; }
    for (const [t, v] of Object.entries(st.prefs)) { const cp = firm.conv[t]; if (cp && st.s > cp) S += v / cp; else F += v; }
    for (const [shares, strike] of st.options) if (st.s > strike) S += shares;
    const N = st.C + (st.R - D - F) / st.p, n = N / S;
    return { D, F, S, N, n, m: st.s / (st.p * n), claims: (D + F - st.R) / (st.C * st.p) };
  }
  const copy = st => ({ ...st, prefs: { ...st.prefs } });
  const payout = (st, firm) => Object.entries(st.prefs).reduce((a, [t, v]) => a + v * (firm.rates[t] || 0), 0);
  // Years the dollar assets cover the preferred dividends; null with no dividend.
  function coverage(st, firm) { const d = payout(st, firm); return d > 0 ? st.R / d : null; }

  class Limit extends Error {}
  // Raise x dollars from a source. cost is the fraction lost to fees and price impact on a stock trade. -> cash received
  function raise(st, firm, source, x, cost) {
    if (source === 'cash') { if (x > st.R) throw new Limit('cash'); return x; }  // spent below, by use()
    if (source === 'coins') { if (x > st.C * st.p) throw new Limit('coins'); st.C -= x / st.p; st.R += x; return x; }
    const got = x * (1 - cost);
    if (source === 'common') st.common += x / st.s;
    else if (source === 'pref') st.prefs[firm.pref] = (st.prefs[firm.pref] || 0) + x / st.q;
    else throw new Error('unknown source ' + source);
    st.R += got;
    return got;
  }
  // Spend y dollars. A purchase of stock pays (1 + cost) times the price.
  function use(st, firm, what, y, cost) {
    if (what === 'hold') return;
    if (y > st.R + 1e-6) throw new Limit('cash');
    if (what === 'coins') st.C += y / st.p;
    else if (what === 'common') { const u = y / (st.s * (1 + cost)); if (u >= st.common) throw new Limit('common'); st.common -= u; }
    else if (what === 'pref') { const u = y / (st.q * (1 + cost)); if (u > (st.prefs[firm.pref] || 0)) throw new Limit('pref'); st.prefs[firm.pref] -= u; }
    else throw new Error('unknown use ' + what);
    st.R -= y;
  }
  // One trade: money from `source`, spent on `what`. -> before, after, and each leg's change in n.
  function simulate(start, firm, { source, what, usd, cost }) {
    const st = copy(start), before = net(st, firm);
    const got = raise(st, firm, source, usd, cost), mid = net(st, firm);
    use(st, firm, what, got, cost);
    const after = net(st, firm);
    return { state: st, before, after, sourceDn: mid.n - before.n, useDn: after.n - mid.n, cover: [coverage(start, firm), coverage(st, firm)] };
  }

  // Replay a rule over the filed weeks. The filed history stays as it was; the rule's trades are carried as a difference
  // from it: d = coins, cash, common shares and preferred notional. Trades price at that week's close.
  //   buyback: when net mNAV is below the limit, spend usd on common.   retire: when the preferred is below limit x $100.
  //   skip: leave out filed common sales made below the limit, and hold fewer coins by the same dollars.
  function replay(firm, { rule, limit, usd, source, cost }) {
    const d = { C: 0, R: 0, common: 0, pref: 0 }, rows = [];
    let spent = 0, trades = 0, short = 0, covered = 0, retired = 0;
    for (const w of firm.weeks) {
      let st = { ...copy(w), C: w.C + d.C, R: w.R + d.R, common: w.common + d.common };
      // Preferred the rule already retired cannot be retired again: the filed purchase shrinks, and its cash stays.
      if (firm.pref && d.pref) {
        const left = (st.prefs[firm.pref] || 0) + d.pref;
        if (left < 0 && w.retired.units) st.R += Math.min(-left, w.retired.units) * w.retired.usd / w.retired.units;
        st.prefs[firm.pref] = Math.max(0, left);
      }
      // Cash the rule spent that the firm went on to use: coins are sold at this week's close to cover it.
      if (st.R < 0) { covered -= st.R; st.C += st.R / st.p; st.R = 0; }
      let done = 0, reason = 'threshold unmet', quantity = 0;
      const signal = rule === 'buyback' ? net(st, firm).m : rule === 'retire' ? (w.offering ? null : w.q) : w.sales.map(x => x.m).join('|');
      if (rule !== 'skip') {
        if (w === firm.weeks[0]) reason = 'starting balance';
        else if (w.partial) reason = 'partial period';
        else if (rule === 'retire' && (w.offering || w.q == null)) reason = 'no market close';
        else if (rule === 'retire' && !st.prefs[firm.pref]) reason = 'no claims left';
      }
      if (rule === 'skip') {
        for (const x of w.sales) if (x.m < limit) { st.common -= x.units; st.C -= x.usd / w.p; done += x.usd; quantity += x.units; }
      } else if (!w.partial && w !== firm.weeks[0]) {  // the first row is the anchor the history is counted from
        const on = rule === 'buyback' ? net(st, firm).m < limit : !w.offering && w.q != null && w.q < limit && st.prefs[firm.pref] > 0;
        if (on) {
          try { const r = simulate(st, firm, { source, what: rule === 'buyback' ? 'common' : 'pref', usd, cost }); if (rule === 'retire') retired += st.prefs[firm.pref] - r.state.prefs[firm.pref]; quantity = rule === 'retire' ? (st.prefs[firm.pref] - r.state.prefs[firm.pref]) / 100 : st.common - r.state.common;
            st = r.state; done = usd; }
          catch (e) { if (!(e instanceof Limit)) throw e; short++; reason = 'insufficient ' + e.message; }
        }
      }
      if (done) { trades++; spent += done; }
      Object.assign(d, { C: st.C - w.C, R: st.R - w.R, common: st.common - w.common, pref: firm.pref ? (st.prefs[firm.pref] || 0) - (w.prefs[firm.pref] || 0) : 0 });
      const x = net(st, firm);
      rows.push({ week_end: w.week_end, filed: w.n, rule: x.n, done, quantity, signal, reason: done ? 'modeled' : reason, state: st, net: x });
    }
    const last = firm.weeks[firm.weeks.length - 1], end = rows[rows.length - 1];
    return { rows, spent, trades, short, covered, retired, d, end, filed: net(last, firm), change: end.rule / end.filed - 1 };
  }

  // Coin price falls by `drop` (0 to 1). Which converts and warrants count as shares stays as filed.
  function stress(w, firm, drop) {
    const x = net(w, firm), p = w.p * (1 - drop), N = w.C + (w.R - x.D - x.F) / p;
    return { p, n: N / x.S, change: N / x.S / x.n - 1, assets: (w.C * p + w.R) / (x.D + x.F || NaN), zero: Math.max(0, (x.D + x.F - w.R) / w.C), cover: coverage(w, firm) };
  }

  // An offering of common with optional warrants. n, S: net coins per share and diluted shares before it; p: coin price.
  function deal({ n, S, p, shares, price, fee, warrants, strike }) {
    const N = n * S, cash = shares * price * (1 - fee), nav = p * n;
    const n1 = (N + cash / p) / (S + shares), n2 = (N + (cash + warrants * strike) / p) / (S + shares + warrants);
    return { nav, cash, netPrice: price * (1 - fee), breakEven: nav / (1 - fee), n1, n2, sold: n1 / n - 1, exercised: n2 / n - 1,
      dilution: shares / (S + shares), full: (shares + warrants) / (S + shares + warrants) };
  }
  // One-year cash budget. Only the selected preferred series changes rate.
  function funding(st, firm, {move, coupon, outflow, stake, reward}) {
    const price = st.p * (1 + move);
    const dividends = Object.entries(st.prefs).reduce((total, [t, face]) =>
      total + face * (t === firm.pref ? coupon : firm.rates[t]), 0);
    const base = firm.coin === 'ETH' ? st.C * price * stake : 0;
    const rewards = base * reward;
    const payments = outflow + dividends;
    const balance = st.R + rewards - payments;
    const gap = Math.max(0, -balance);
    const required = base > 0 ? Math.max(0, payments - st.R) / base : null;
    const remaining = st.C * price + balance - net(st, firm).D - net(st, firm).F;
    return {price, dividends, rewards, payments, balance, gap, required, remaining};
  }
  // Exact sequential attribution of the change in the common close.
  function bridge(a, b) {
    const coin = (b.p - a.p) * a.n * a.m;
    const backing = b.p * (b.n - a.n) * a.m;
    const multiple = b.p * b.n * (b.m - a.m);
    return {coin, backing, multiple, total: b.s - a.s};
  }
  function attribution(period) {
    const totals = {};
    for (const w of period) {
      if (!w.effects) return null;
      for (const [action, value] of Object.entries(w.effects)) {
        totals[action] = (totals[action] || 0) + value;
      }
    }
    const {price, itm_flip, residual, carry = 0, ...trades} = totals;
    const afterCarry = Object.values(trades).reduce((sum,v) => sum + v, carry);
    return {trades, carry, afterCarry, price, itm_flip, residual};
  }

  function cashCover(report, annual) {
    if (!Number.isFinite(report?.operations) || !(report.days > 0) || !(annual > 0)) return null;
    const burden = annual * report.days / 365;
    return {burden, coverage: report.operations / burden, difference: report.operations - burden};
  }

  function exposure(pairs, count, column) {
    if (pairs.length <= count || count < 2) return null;
    const sample = pairs.slice(-count - 1);
    const returns = sample.slice(1).map((row, i) =>
      [row[1] / sample[i][1] - 1, row[column] / sample[i][column] - 1]);
    const mean = k => returns.reduce((total, r) => total + r[k], 0) / count;
    const mx = mean(0), my = mean(1);
    let xx = 0, yy = 0, xy = 0;
    for (const [x, y] of returns) {
      xx += (x - mx) ** 2;
      yy += (y - my) ** 2;
      xy += (x - mx) * (y - my);
    }
    if (!xx || !yy) return null;
    const correlation = xy / Math.sqrt(xx * yy);
    return {beta: xy / xx, correlation, r2: correlation ** 2, start: sample[0][0], end: sample.at(-1)[0]};
  }

  // The latest balance, ready for a hypothetical trade. When the preferred has no price for that week, use its latest one;
  // the page prints that price's own date.
  function start(firm) {
    const w = firm.weeks.at(-1), quote = firm.quotes?.[firm.pref];
    return w.q == null && quote ? { ...w, q: quote / 100, q_date: firm.quote_dates?.[firm.pref] } : w;
  }

  const api = { start, exposure, cashCover, attribution, net, funding, bridge, simulate, replay, stress, deal, coverage, payout, Limit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PlaybookModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
