// Synthetic financing. Run from the repository root with Node 24.
const T = require('../../site/deployment-model.js')
const returns = require('../../site/deployment-history.js')
const c = T.defaults
console.log('Synthetic financing on historical BTC returns')
for (const gate of [0, 1]) {
  for (const reference of [1, 0]) {
    console.log({ gate, reference: T.labels[reference] })
    console.table(T.rolling({ ...c, gate }, returns, reference))
  }
}
for (const start of [36, 94]) {
  console.log({ start })
  console.table(
    T.compare(c, T.historical(returns, start, c.spot)).map((r) => ({
      rule: T.labels[r.id],
      nav: r.nav,
      avg: r.avg,
      paid: r.paid,
      earned: r.earned,
      retired: r.retired,
    })),
  )
}
for (const coupon of [8, 12, 16]) {
  const config = { ...c, coupon }
  console.log({ coupon, ...T.hurdles(config), vsNoRaise: T.rolling(config, returns, 0)[3] })
}
