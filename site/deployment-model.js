// USD millions, BTC units and millions of common shares. Every financing is synthetic.
const Treasury = (() => {
  const defaults = {
    face: 1000,
    issue: 100,
    coupon: 12,
    yieldPct: 4,
    floor: 100,
    reservePct: 0,
    fee: 1,
    friction: 0.5,
    step: 1,
    months: 18,
    dip: 20,
    prefDiscount: 5,
    commonDiscount: 15,
    prefMark: 98,
    commonMark: 105,
    gate: 0,
    high: 10,
    minIssue: 99,
    spot: 50000,
    drift: 0,
    vol: 55,
    seed: 42,
    assets: 5000,
    cash: 500,
    senior: 1000,
    shares: 100,
  }
  const bounds = {
    face: [1, 50000],
    issue: [10, 200],
    coupon: [0, 50],
    yieldPct: [0, 30],
    floor: [0, 50000],
    reservePct: [0, 100],
    fee: [0, 20],
    friction: [0, 20],
    step: [1, 3],
    months: [1, 24],
    dip: [0, 100],
    prefDiscount: [0, 99],
    commonDiscount: [0, 99],
    prefMark: [10, 200],
    commonMark: [10, 300],
    gate: [0, 1],
    high: [0, 100],
    minIssue: [10, 200],
    spot: [1, 10000000],
    drift: [-90, 300],
    vol: [0, 200],
    seed: [1, 2147483646],
    assets: [1, 1000000],
    cash: [0, 100000],
    senior: [0, 1000000],
    shares: [0.01, 100000],
  }
  const labels = [
    'No raise',
    'Immediate',
    '12-month DCA',
    '24-month DCA',
    'Drawdown rule',
    'Flexible treasury',
  ]
  function validate(c) {
    for (const [k, [min, max]] of Object.entries(bounds)) {
      if (!Number.isFinite(c[k]) || c[k] < min || c[k] > max)
        throw Error(k + ' is outside the allowed range.')
    }
    if (
      ![1, 3].includes(c.step) ||
      ![0, 1].includes(c.gate) ||
      !Number.isInteger(c.seed) ||
      !Number.isInteger(c.months)
    )
      throw Error('Check the schedule and seed.')
    if (c.cash < c.floor) throw Error('The reserve floor must fit inside opening cash.')
    if (c.assets + c.cash <= c.senior) throw Error('Opening common NAV must be positive.')
  }
  function historical(returns, start, spot) {
    if (!Number.isInteger(start) || start < 12 || start + 24 > returns.length)
      throw Error('Incomplete window.')
    const px = [spot]
    for (const r of returns.slice(start, start + 24)) px.push(px.at(-1) * (1 + r))
    let past = spot,
      high = spot
    for (let i = start - 1; i >= start - 12; i--) {
      past /= 1 + returns[i]
      high = Math.max(high, past)
    }
    return { px, high }
  }
  function synthetic(c) {
    validate(c)
    let seed = c.seed
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const moves = Array.from(
      { length: 24 },
      () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()),
    )
    const avg = moves.reduce((s, x) => s + x, 0) / 24
    const sd = Math.sqrt(moves.reduce((s, x) => s + (x - avg) ** 2, 0) / 24)
    const px = [c.spot]
    for (const r of moves)
      px.push(
        px.at(-1) *
          Math.exp(Math.log1p(c.drift / 100) / 12 + (((r - avg) / sd) * c.vol) / 100 / Math.sqrt(12)),
      )
    return { px, high: c.spot }
  }
  function run(c, path, id) {
    validate(c)
    const { px, high } = path
    if (
      !Number.isInteger(id) ||
      !labels[id] ||
      px[0] !== c.spot ||
      px.length !== 25 ||
      !Number.isFinite(high) ||
      high < px[0] ||
      px.some((p) => !Number.isFinite(p) || p <= 0)
    )
      throw Error('Check the price path.')
    const issued =
      id !== 0 && (!c.gate || (px[0] >= high * (1 - c.high / 100) - 1e-8 && c.issue >= c.minIssue))
    let pref = issued ? c.face : 0
    const gross = (pref * c.issue) / 100,
      net = gross * (1 - c.fee / 100),
      slip = c.friction / 100
    const deployable = net * (1 - c.reservePct / 100)
    let reserve = net - deployable
    let cash = c.cash + net,
      coins = (c.assets * 1e6) / px[0],
      shares = c.shares,
      remaining = deployable
    let peak = px[0],
      peakNav = (c.assets + c.cash - c.senior) / shares,
      drawdown = 0
    let paid = 0,
      earned = 0,
      cost = 0,
      bought = 0,
      sold = 0,
      retired = 0,
      repurchased = 0
    const months = id === 2 ? 12 : id === 3 ? 24 : c.months
    const steps = Math.ceil(months / c.step),
      tranche = deployable / steps
    const ledger = []
    for (let m = 0; m <= 24; m++) {
      const price = px[m]
      peak = Math.max(peak, price)
      const drop = 1 - price / peak
      const income = m ? (cash * c.yieldPct) / 1200 : 0,
        dividend = m ? (pref * c.coupon) / 1200 : 0
      earned += income
      cash += income - dividend
      reserve = Math.max(0, reserve - dividend)
      paid += dividend
      let sale = 0,
        buy = 0,
        commonCash = 0,
        prefCash = 0
      if (cash < c.floor) {
        sale = Math.min(coins, ((c.floor - cash) * 1e6) / (price * (1 - slip)))
        coins -= sale
        sold += sale
        cash += (sale * price * (1 - slip)) / 1e6
        if (cash < c.floor - 1e-7)
          return { id, issued, net, gross, deployable, ledger, failed: m, shortfall: c.floor - cash }
      }
      const due = id === 1 ? m === 0 : m < months && m % c.step === 0
      if (due && remaining > 1e-9) {
        const budget =
          id === 1 ? deployable : tranche * (id === 4 && drop * 100 + 1e-10 >= c.dip ? 2 : 1)
        const spend = Math.min(budget, remaining, Math.max(0, cash - c.floor - reserve))
        // Flexible marks are explicit scenario assumptions. No future prices enter the decision.
        const prefQuote = (c.prefMark / 100) * (1 - 0.25 * drop) * (1 + slip)
        const commonRatio = (c.commonMark / 100) * (1 - 0.5 * drop) * (1 + slip)
        const equity = (coins * price) / 1e6 + cash - c.senior - pref
        if (id === 5 && prefQuote <= 1 - c.prefDiscount / 100 && pref > 0) {
          prefCash = Math.min(spend, pref * prefQuote)
          const face = prefCash === pref * prefQuote ? pref : prefCash / prefQuote
          pref = Math.max(0, pref - face)
          retired += face
        } else if (id === 5 && commonRatio <= 1 - c.commonDiscount / 100 && equity > 0) {
          const mark = (equity / shares) * commonRatio
          commonCash = Math.min(spend, shares * 0.05 * mark)
          shares -= commonCash / mark
          repurchased += commonCash
        }
        const dollars = Math.max(0, spend - commonCash - prefCash)
        buy = (dollars * 1e6) / (price * (1 + slip))
        coins += buy
        bought += buy
        cost += dollars
        cash -= spend
        remaining -= spend
      }
      const equity = (coins * price) / 1e6 + cash - c.senior - pref,
        nav = equity / shares
      peakNav = Math.max(peakNav, nav)
      drawdown = Math.max(drawdown, 1 - nav / peakNav)
      const runway =
        pref * c.coupon > 0 ? Math.max(0, cash - c.floor) / ((pref * c.coupon) / 1200) : null
      ledger.push({
        m,
        price,
        cash,
        reserve,
        coins,
        shares,
        pref,
        nav,
        sats: (nav / price) * 1e8,
        buy,
        sale,
        commonCash,
        prefCash,
        income,
        dividend,
        paid,
        earned,
        retired,
        repurchased,
        runway,
        drawdown: drawdown * 100,
      })
    }
    return {
      id,
      issued,
      gross,
      net,
      deployable,
      ledger,
      cost,
      avg: bought ? (cost * 1e6) / bought : null,
      bought,
      sold,
      ...ledger.at(-1),
    }
  }
  // One lump purchase after n months. Isolate the new financing sleeve from the existing treasury.
  function hurdles(c, n = 12) {
    validate(c)
    let cash = ((c.face * c.issue) / 100) * (1 - c.fee / 100)
    const initial = cash,
      coupon = (c.face * c.coupon) / 1200
    for (let m = 0; m < n; m++) cash += (Math.max(0, cash) * c.yieldPct) / 1200 - coupon
    return {
      cash,
      drag: initial - cash,
      parChange: cash > 0 ? (cash / (1 + c.friction / 100) / c.face - 1) * 100 : null,
    }
  }
  function breakEven(row, now) {
    if (!row.bought || row.failed || now.failed || !row.issued) return null
    // Hold other ledger flows fixed, replace purchased units to equate end NAV per share.
    const required = row.bought + ((now.nav - row.nav) * row.shares * 1e6) / row.price
    return required > 0 ? (row.cost * 1e6) / required : null
  }
  function compare(c, path) {
    return labels.map((_, id) => run(c, path, id))
  }
  function rolling(c, returns, reference = 1) {
    const windows = []
    for (let i = 12; i + 24 <= returns.length; i++)
      windows.push(compare(c, historical(returns, i, c.spot)))
    return labels.map((label, id) => {
      let skipped = 0,
        failed = 0
      const differences = []
      for (const rows of windows) {
        if (!rows[1].issued) {
          skipped++
          continue
        }
        if (rows[id].failed || rows[reference].failed) {
          failed++
          continue
        }
        differences.push(rows[id].nav - rows[reference].nav)
      }
      differences.sort((a, b) => a - b)
      const n = differences.length
      const median = n
        ? (differences[Math.floor(n / 2)] + differences[Math.floor((n - 1) / 2)]) / 2
        : null
      const wins = differences.filter((x) => x > 1e-8).length
      const losses = differences.filter((x) => x < -1e-8).length
      return { label, n, wins, losses, ties: n - wins - losses, median, skipped, failed }
    })
  }
  return {
    rolling,
    defaults,
    labels,
    bounds,
    validate,
    historical,
    synthetic,
    run,
    compare,
    hurdles,
    breakEven,
  }
})()
if (typeof module !== 'undefined') module.exports = Treasury
