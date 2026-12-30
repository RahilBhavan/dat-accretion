// Offline regression cases use the site's public snapshots. Mutation cases drop
// required fields or substitute another observed balance to test review behavior.
const assert = require('node:assert/strict')
const {test} = require('node:test')
const {collect, signature, unread, render} = require('../../site/trader-events.js')
const data = {
  'playbook.json': require('../../site/playbook.json'),
  'weekly-seven.json': require('../../site/weekly-seven.json'),
}
const events = collect(data)
const get = (ticker, filed) => events.find(e => e.ticker === ticker && e.filed === filed)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' differs from ' + b)

test('Every source row survives, one record per ticker, filing and date', () => {
  const book = Object.values(data['playbook.json'].firms)
  const seven = Object.values(data['weekly-seven.json'].firms)
  assert.equal(events.flatMap(e => e.balances).length,
    book.flatMap(f => f.weeks).length + seven.flatMap(f => f.balances).length)
  assert.equal(events.flatMap(e => e.updates).length, seven.flatMap(f => f.updates).length)
  assert.equal(new Set(events.map(e => e.id)).size, events.length)
  for (const e of events) {
    if (e.prior) {
      assert.ok(e.prior.end < e.last.end && e.prior.filed <= e.filed)
      if (e.prior.filed === e.filed) assert.equal(e.prior.url, e.url)
    }
    if (e.last) assert.ok(e.last.end <= e.filed)
    assert.match(e.url, /^https:\/\/www\.sec\.gov\/Archives\//)
  }
})

test('A combined filing compares with the preceding filing, or its own opening column for the first release', () => {
  assert.equal(get('MSTR', '2026-10-05').prior.end, '2026-09-27')
  assert.equal(get('MSTR', '2026-10-05').last.end, '2026-10-04')
  assert.equal(get('SBET', '2026-11-09').prior.end, '2026-08-03')
  assert.equal(get('ASST', '2026-07-06').prior.end, '2026-06-26')
  assert.equal(get('ASST', '2026-07-06').last.end, '2026-07-02')
})

test('Net bridge reconciles to each pair of filing endpoints, gross moves with the denominator', () => {
  for (const e of events.filter(e => e.ledger && e.prior)) {
    near(Object.values(e.parts).reduce((s, x) => s + x, 0),
      (e.last.net / e.prior.net - 1) * 10000)
    near(e.change.gross, (1 + e.change.units) / (1 + e.change.shares) - 1)
  }
  const m = get('MSTR', '2026-12-28')
  assert.equal(m.change.units, 0)
  assert.ok(m.change.gross < 0 && m.change.net > 0 && m.parts.price > 10000 * m.change.net)
  const a = get('ASST', '2026-12-28')
  near(a.change.gross, (44444 / 131857778) / (44350 / 129445329) - 1)
  assert.equal(a.change.net, null)
})

test('A warrant exchange or a broader equivalent series never overrides a matched balance', () => {
  const u = get('UPXI', '2026-12-23')
  assert.equal(u.updates[0].sharesChange, 33049854)
  assert.equal(u.change, undefined)
  const d = events.filter(e => e.ticker === 'DFDV' && e.filed === '2026-11-12')
  assert.equal(d.length, 2)
  assert.equal(d.find(e => e.last).last.units, 999000)
  assert.equal(d.find(e => !e.last).updates[0].units, 2549137)
})

test('Missing shares or attribution withhold dependent outputs, revisions and backfills reopen the review', () => {
  const original = get('MSTR', '2026-12-28')
  const reviewed = {[original.id]: signature(original)}
  assert.ok(!unread(original, reviewed))
  assert.ok(unread(get('MSTR', '2026-10-05'), reviewed))
  const edited = structuredClone(data)
  const row = edited['playbook.json'].firms.MSTR.weeks.find(r => r.week_end === '2026-12-27')
  row.S = null
  row.effects = null
  const revised = collect(edited).find(e => e.id === original.id)
  assert.equal(revised.change.gross, null)
  assert.equal(revised.change.shares, null)
  assert.equal(revised.parts, null)
  assert.ok(unread(revised, reviewed))
  assert.equal(get('MSTR', '2026-06-01').change.gross, null)
  const root = {}
  render(root, {data:{}})
  assert.match(root.innerHTML, /unavailable/)
})

test('Each weekly document has an offline copy with the corresponding SEC source', () => {
  const {readFileSync} = require('node:fs')
  const {join} = require('node:path')
  for (const e of events.filter(e => e.ledger)) {
    const path = data['playbook.json'].pages[e.url]
    assert.match(path, /^filings\/[a-z0-9_-]+\.html$/i)
    assert.ok(readFileSync(join(__dirname, '../../site', path), 'utf8').includes(e.url))
  }
})
