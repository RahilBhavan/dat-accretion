"""STRC split weeks and the fixed December research exhibit."""
import datetime as dt

from dat import playbook, strc


def test_synthetic_split_week_near_par_and_gap():
    def week(day, price, partial=False):
        return dict(week_end='2026-06-' + day, partial=partial,
                    flows=[dict(action='issue_pref', ticker='STRC', units=100, usd=price)])
    rows = [week('01', 0), week('03', 98, True), week('08', 100), week('15', 101), week('22', 98)]
    strc.monitor(rows)
    assert 'market' not in rows[1]
    assert rows[2]['market']['netPrice'] == 99
    assert [r['market']['streak'] for r in rows[2:]] == [1, 2, 0]


def test_december_note_ledger():
    weeks = [w for w in playbook.build()['firms']['MSTR']['weeks']
             if '2026-11-29' < w['week_end'] <= '2026-12-27']
    assert len(weeks) == 4
    last = weeks[-1]['market']
    assert last['retired'] == 2_477_886
    assert sum(w['market']['issued'] for w in weeks) == 0
    flows = [a for w in weeks for a in w['flows']]
    def total(action, field):
        return sum(a[field] for a in flows if a['action'] == action)
    assert total('carry', 'usd') == -69_800_000
    assert total('issue_common', 'units') == 25_723_971
    assert total('issue_common', 'usd') == 1_614_100_000
    assert total('retire_pref', 'usd') == 1_170_800_000
    assert total('retire_pref', 'units') == 1_238_295_700
    assert total('buy_coin', 'units') == 2500


def test_december_note_near_par_followup():
    rows = [w for w in playbook.build()['firms']['MSTR']['weeks']
            if '2026-06-07' <= w['week_end'] <= '2026-12-27' and 'market' in w]
    pairs = [(w, after) for w, after in zip(rows, rows[1:]) if w['q'] and .99 <= w['q'] <= 1.01]
    assert len(pairs) == 6
    assert all(w['market']['retired'] and not after['market']['issued'] for w, after in pairs)
    assert all((dt.date.fromisoformat(after['week_end']) - dt.date.fromisoformat(w['week_end'])).days == 7
               for w, after in pairs)
    assert all(w['market']['rate'] == (.115 if w['week_end'] < '2026-07-01' else .12) for w in rows)


def test_latest_strc_notice_sets_the_rate_and_warns_before_it_lapses():
    import datetime as dt
    from dat import playbook, strc
    starts = [dt.date.fromisoformat(n[0]) for n in strc.NOTICES]
    ends = [dt.date.fromisoformat(n[1]) for n in strc.NOTICES]
    assert all(s - e == dt.timedelta(days=1) for e, s in zip(ends, starts[1:]))  # no gap, no overlap
    assert playbook.RATES['MSTR']['STRC'] == strc.NOTICES[-1][2]
    assert playbook.RATE_UNTIL['MSTR'] == strc.NOTICES[-1][1]
    assert strc.due(ends[-1] - dt.timedelta(days=4)) is None
    assert str(ends[-1]) in strc.due(ends[-1])
