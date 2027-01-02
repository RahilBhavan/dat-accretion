'use strict';
// Pure functions shared by the issuer research views and Node checks.
(function (root) {
  const P = typeof module !== 'undefined' ? require('./playbook-model.js') : root.PlaybookModel;
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  const dayCount = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
  const ranks = ['STRF', 'STRC', 'STRE', 'STRK', 'STRD', 'BMNP'];
  // Strategy note terms reconciled with credit_research/coverage.md, snapshot 2026-12-28.
  const schedule = [
    [183.19, 0.00625, '2027-09-15', '2028-09-15'],
    [672.4, 0, '2028-06-01', '2029-12-01'],
    [149.77, 0.00625, '2028-09-15', '2030-03-15'],
    [433.43, 0, '2028-03-01', '2030-03-01'],
    [232.72, 0.00875, '2028-09-15', '2031-03-15'],
    [204.33, 0.0225, '2029-06-15', '2032-06-15'],
  ];
  function valuation(w) {
    const gross = (w.C * w.p) / w.S,
      nav = w.n * w.p,
      gap = (w.s - nav) * w.S;
    return { gross, nav, gap, grossM: w.s / gross, netM: nav > 0 ? w.s / nav : null, implied: w.p + gap / w.C };
  }
  function capital(weeks) {
    const start = weeks[0],
      end = weeks.at(-1),
      period = weeks.slice(1);
    const a = P.attribution(period);
    if (!a) return null;
    const decisions = period.flatMap((w) => w.decisions.map((d) => ({ ...d, date: w.week_end })));
    const sales = decisions.filter((d) => d.action === 'issue_common');
    const raised = sum(sales.map((d) => d.usd));
    const retired = sum(period.map((w) => w.retired.units)),
      spent = sum(period.map((w) => w.retired.usd));
    const before = sum(Object.values(a.trades));
    return {
      ...a,
      before,
      decisions,
      raised,
      retired,
      spent,
      above: sum(sales.filter((d) => d.ratio > 1).map((d) => d.usd)),
      perDollar: raised ? sum(sales.map((d) => d.usd * (1 - 1 / d.ratio))) / raised : null,
      grossChange: end.C / end.S / (start.C / start.S) - 1,
      netChange: start.n > 0 ? end.n / start.n - 1 : null,
      residualSize: sum(period.map((w) => Math.abs(w.effects.residual))),
      estimated: sum(period.map((w) => w.effects.est_issuance || 0)),
    };
  }
  function credit(f, { coinMove, haircut, cashShare, stock, extra, cost, refi, refiRate, puts, reset }) {
    const w = f.weeks.at(-1),
      net = P.net({ ...w, s: stock }, f);
    const notes = f.converts
      .map(([face, strike]) => {
        const terms = schedule.find((t) => t[0] === strike);
        if (!terms) throw Error('New note terms need review.');
        const [, coupon, put, maturity] = terms;
        return { face, strike, coupon, put, maturity, date: puts ? put : maturity, converted: stock > strike };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
    const prefs = Object.keys(w.prefs)
      .map((t) => {
        if (!ranks.includes(t)) throw Error('Preferred priority needs review.');
        const face = stock > f.conv[t] ? 0 : w.prefs[t];
        return { t, face, payment: face * (t === 'STRC' ? reset : f.rates[t]) };
      })
      .sort((a, b) => ranks.indexOf(a.t) - ranks.indexOf(b.t));
    const dividends = sum(prefs.map((p) => p.payment));
    const coupons = sum(notes.filter((n) => !n.converted).map((n) => n.face * n.coupon));
    const annual = dividends + coupons + cost;
    const cash = w.R * cashShare,
      units = w.C * (1 - haircut);
    let left = cash + units * w.p * (1 + coinMove),
      claims = 0;
    const layers = [{ t: 'Other priority', face: extra }, { t: 'Notes', face: net.D }, ...prefs]
      .filter((p) => p.face > 0)
      .map((p) => {
        claims += p.face;
        const paid = Math.min(left, p.face);
        left -= paid;
        return { ...p, paid, threshold: Math.max(0, claims - cash) / units };
      });
    let balance = cash,
      charge = annual,
      prev = w.week_end,
      run = null;
    const events = [];
    for (const note of notes.filter((n) => !n.converted)) {
      if (note.date <= prev && note.date <= w.week_end)
        throw Error('Note schedule expired. Review the new filing.');
      const years = dayCount(prev, note.date) / 365;
      if (run === null && charge > 0 && balance <= years * charge)
        run = dayCount(w.week_end, prev) / 365 + balance / charge;
      const rolled = note.face * refi;
      balance -= years * charge + note.face - rolled;
      if (run === null && balance <= 0) run = dayCount(w.week_end, note.date) / 365;
      events.push({ ...note, rolled, balance });
      charge += rolled * refiRate - note.face * note.coupon;
      prev = note.date;
    }
    if (run === null && charge > 0) run = dayCount(w.week_end, prev) / 365 + balance / charge;
    return {
      net,
      notes,
      prefs,
      annual,
      coupons,
      dividends,
      events,
      run,
      left,
      layers,
      cash,
      threshold: Math.max(0, claims - cash) / units,
    };
  }
  function fit(rows) {
    if (rows.length < 3) return { count: rows.length, beta: null, corr: null };
    const avg = (k) => sum(rows.map((r) => r[k])) / rows.length;
    const x = avg(0),
      y = avg(1);
    const xx = sum(rows.map((r) => (r[0] - x) ** 2)),
      yy = sum(rows.map((r) => (r[1] - y) ** 2));
    const xy = sum(rows.map((r) => (r[0] - x) * (r[1] - y)));
    return { count: rows.length, beta: xx ? xy / xx : null, corr: xx && yy ? xy / Math.sqrt(xx * yy) : null };
  }
  function rolling(pairs, column, n) {
    const returns = pairs.slice(1).map((r, i) => [r[1] / pairs[i][1] - 1, r[column] / pairs[i][column] - 1]);
    return returns.slice(n - 1).map((_, i) => {
      const sample = returns.slice(i, i + n);
      return {
        start: pairs[i][0],
        date: pairs[i + n][0],
        ...fit(sample),
        up: fit(sample.filter((r) => r[0] > 0)),
        down: fit(sample.filter((r) => r[0] < 0)),
      };
    });
  }
  function realized(history, n) {
    if (history.length <= n) return null;
    const rows = history.slice(-n - 1);
    // A third value is the session number. Scale a move that spans several sessions back to one.
    const xs = rows.slice(1).map((r, i) => Math.log(r[1] / rows[i][1]) / Math.sqrt(r[2] == null ? 1 : r[2] - rows[i][2]));
    const avg = sum(xs) / n;
    return Math.sqrt((252 * sum(xs.map((x) => (x - avg) ** 2))) / (n - 1));
  }
  // Normal CDF, Abramowitz and Stegun 26.2.17.
  function cdf(x) {
    const t = 1 / (1 + 0.2316419 * Math.abs(x));
    const tail =
      0.3989422804014327 *
      Math.exp((-x * x) / 2) *
      t *
      (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    return x < 0 ? tail : 1 - tail;
  }
  function option(s, k, t, r, v, side = 'C') {
    const z = v * Math.sqrt(t),
      d = (Math.log(s / k) + (r - (v * v) / 2) * t) / z;
    const pv = k * Math.exp(-r * t);
    return Math.max(0, side === 'C' ? s * cdf(d + z) - pv * cdf(d) : pv * cdf(-d) - s * cdf(-d - z));
  }
  function implied(s, k, t, r, price, side) {
    let lo = 0.00001,
      hi = 10;
    if (!(t > 0 && price > option(s, k, t, r, lo, side) && price < option(s, k, t, r, hi, side))) return null;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (option(s, k, t, r, mid, side) < price) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }
  function snapshot(raw, history) {
    const valid = (d) =>
      typeof d === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(d) &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().slice(0, 10) === d;
    const fail = () => {
      throw Error('Invalid MSTR chain. Check dates, duplicates, positive IV and bid/ask order.');
    };
    if (
      raw?.symbol !== 'MSTR' ||
      !valid(raw.asof) ||
      !Number.isFinite(raw.spot) ||
      raw.spot <= 0 ||
      !Array.isArray(raw.quotes) ||
      !raw.quotes.length ||
      raw.quotes.length > 5000
    )
      fail();
    const groups = new Map(),
      seen = new Set();
    for (const q of raw.quotes) {
      if (!Array.isArray(q) || ![6, 7].includes(q.length)) fail();
      const [expiry, k, side, vol, bid, ask, previous] = q;
      if (
        !valid(expiry) ||
        expiry <= raw.asof ||
        !['P', 'C'].includes(side) ||
        ![k, vol, bid, ask].every(Number.isFinite) ||
        k <= 0 ||
        vol <= 0 ||
        bid < 0 ||
        ask <= 0 ||
        ask < bid ||
        (previous != null && (!Number.isFinite(previous) || previous <= 0))
      )
        fail();
      const key = [expiry, k, side].join('/');
      if (seen.has(key)) fail();
      seen.add(key);
      if (!groups.has(expiry)) groups.set(expiry, []);
      groups.get(expiry).push({ k, side, vol: vol / 100, mid: bid / 2 + ask / 2 });
    }
    if (groups.size > 40) fail();
    const chain = [...groups.keys()].sort().map((expiry) => {
      const quotes = groups.get(expiry);
      const strikes = [0.9, 1, 1.1].map((target, i) => {
        const dist = (q) => Math.abs(q.k / raw.spot - target);
        return quotes
          .filter((q) => q.side === (i ? 'C' : 'P') && dist(q) <= 0.05)
          .sort((a, b) => dist(a) - dist(b) || a.k - b.k)[0];
      });
      if (strikes[1] === strikes[2]) strikes[2] = null;
      return {
        expiry,
        legs: strikes.map((q) => (q ? [q.side, q.k, q.mid] : null)),
        iv: strikes.map((q) => q?.vol ?? null),
      };
    });
    return {
      chain,
      spot: raw.spot,
      date: raw.asof,
      imported: true,
      history: history.filter(([date]) => date <= raw.asof),
    };
  }
  function surface(m) {
    return m.chain.map((row) => {
      const t = dayCount(m.date, row.expiry) / 365;
      const iv = row.iv ?? row.legs.map(([side, k, p]) => implied(m.spot, k, t, m.shortRate, p, side));
      return { ...row, iv, skew: iv[0] != null && iv[2] != null ? iv[0] - iv[2] : null };
    });
  }
  function probabilities(spot, strike, years, vol, drift) {
    const a = Math.log(strike / spot),
      mu = drift - (vol * vol) / 2,
      z = vol * Math.sqrt(years);
    const finish = cdf((mu * years - a) / z);
    // Combine exponents in the reflected normal tail to avoid Infinity * 0.
    const b = (mu * years + a) / z;
    const reflected =
      b > 8
        ? (Math.exp(-0.5 * ((mu * years - a) / z) ** 2) / Math.sqrt(2 * Math.PI) / b) *
          (1 - 1 / b ** 2 + 3 / b ** 4)
        : Math.exp((2 * mu * a) / (vol * vol)) * cdf(-b);
    const hit = a <= 0 ? 1 : Math.min(1, finish + reflected);
    return { finish, hit };
  }
  function payoff(s, k, p, contracts, held, end) {
    const short = (p - Math.max(0, end - k)) * 100 * contracts;
    return { short, covered: short + 100 * contracts * (end - s), actual: short + held * (end - s) };
  }
  function preferred(spot, conversion, dividend, required, years, rate, vol) {
    const income = dividend / required,
      ratio = 100 / conversion;
    // Terminal choice between keeping a constant perpetuity and exchanging it for stock.
    const embedded = ratio * option(spot, income / ratio, years, rate, vol);
    return { income, embedded, total: income + embedded, parity: ratio * spot };
  }
  const api = {
    snapshot,
    valuation,
    capital,
    credit,
    ranks,
    rolling,
    realized,
    option,
    implied,
    surface,
    probabilities,
    payoff,
    preferred,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.ResearchModel = api;
})(globalThis);
