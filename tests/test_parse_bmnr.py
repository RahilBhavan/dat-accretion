import pytest
from decimal import Decimal
from dat.parse_mstr import blocks
from dat.parse_bmnr import parse, build, check, dividends, ser, Skip, SourceRetired

# Snippets reproduce BitMine's weekly EX-99.1 prose (8-K 0001493152-26-043486 and earlier releases).
F = {'accession': '0000000000-26-000001', 'filed': '2026-09-21'}
URL = 'https://example/ex99-1.htm'


def p(*ts):
    return ''.join(f'<p>{t}</p>' for t in ts)


HOLD = ('As of September 20, 2026 at 9:00pm ET, the Company’s crypto holdings are comprised of 5,983,940 ETH at $2,688 per '
        'ETH (per Coinbase), 212 Bitcoin (BTC), $180 million stake in Beast Industries, $105 million stake in Eightco '
        'Holdings (NASDAQ: ORBS) (“moonshots”) and total cash &amp; marketable securities of $714 million. Bitmine’s ETH '
        'holdings are 4.96% of the ETH supply.')
ACQ = '“Over the past week, we acquired 27,562 ETH. Bitmine has bought ETH every week,” stated Lee.'
STAKE = ('As of September 20, 2026, Bitmine total staked ETH stands at 5,067,309 ($13.6 billion at $2,688 per ETH). '
         '“The projected ETH staking reward is $365 million on an annualized basis (using 2.62% 7-day BMNR yield),” stated Lee.')
YIELD = '“Bitmine’s own staking operations generated a 7-day yield of 2.62% (annualized),” continued Lee.'
BUY = ('“Bitmine repurchased approximately 5.5 million shares of common stock in the past week at an average price of '
       '$15.6156. We view the purchase of our common shares as accretive,” stated Lee. Since July 1, 2026, Bitmine has '
       'repurchased 5.5 million shares of common stock under the previously authorized $4 billion share repurchase program.')
PREF = ('On June 10, Bitmine closed its offering (the “offering”) registered under the Securities Act of 1933, as amended, of '
        '3,500,000 shares of 9.50% Series A Perpetual Preferred Stock (the “Series A Preferred Stock”), at a public offering '
        'price of $80.00 per share. The Company received net proceeds from the offering of approximately $273.8 million, '
        'after deducting the underwriting discounts and commissions.')


def test_weekly_release():
    r = parse(p(HOLD, ACQ, STAKE, YIELD, BUY), F, URL)
    assert r['week_end'] == '2026-09-20' and r['coins'] == 5_983_940
    assert r['cash'] == 714_000_000 and r['cash_prec'] == 1_000_000
    assert r['acquired'] == 27_562 and r['staked'] == 5_067_309 and r['yield'] == Decimal('2.62')
    assert r['buyback'] == (5_500_000, Decimal('15.6156'))
    assert r['pref'] == []


def test_early_cash_wording_and_pref_closing():
    hold = HOLD.replace('September 20', 'June 14').replace('cash &amp; marketable securities of $714', 'cash of $446')
    r = parse(p(hold, PREF), F, URL)
    assert r['week_end'] == '2026-06-14' and r['cash'] == 446_000_000
    assert r['pref'] == [('2026-06-10', 3_500_000, 80, Decimal('273.8') * 10 ** 6)]


def test_no_holdings_skips():
    with pytest.raises(Skip):
        parse(p(PREF), F, URL)


@pytest.mark.parametrize('s', [
    'Bitmine repurchased $120 million of common stock in the past week.',
    'Bitmine acquired 5,000 ETH from a treasury merger.',
    'The Company sold 2,000,000 shares of common stock under its at-the-market program.',
    'Bitmine priced a registered direct offering of 10,000,000 shares at $20.00.',
    'Over the past week, we bought 27,562 ETH.',
    'The Company issued 12,000,000 shares of common stock to investors.',
    'The Company redeemed 1,000,000 shares of Series A Preferred Stock.',
    'Bitmine raised $300 million through its equity program.',
    'Over the past week, we added 27,562 ETH.',
    'Bitmine placed 10,000,000 shares with investors for $250 million.',
])
def test_unknown_near_variant_raises(s):
    with pytest.raises(ValueError, match='unknown number'):
        parse(p(HOLD, s), F, URL)


def test_bmnp_price_context_is_known():
    """10/12 release (0001493152-26-046744): the issue price and last close are context, not a flow."""
    r = parse(p(HOLD, 'BMNP was issued at $80 and last closed at $99.53.'), F, URL)
    assert r['pref'] == []


def test_date_before_prior_week_raises():
    with pytest.raises(ValueError, match='not after prior'):
        parse(p(HOLD), F, URL, prev_week='2026-09-20')


DIV_PROSE = p('The initial dividend of $0.316667 per share will be paid on June 22, 2026 to holders of record.',
              'Bitmine declared a cash dividend of $0.1056 on the Company’s 9.50% Series A Perpetual Preferred Stock.',
              'The dividend will be paid on July 10, 2026 to holders of record as of June 30, 2026.')
DIV_TABLE = ('<table><tr><td>Div #</td><td>Record Date</td><td>Payment Date</td><td>Amount Per Share</td></tr>'
             '<tr><td>13</td><td>Tue, Sep 1, 2026</td><td>Fri, Sep 11, 2026</td><td>$0.1847</td></tr></table>')


def test_dividends_prose_and_table():
    got = [(d, a) for d, a, _, _ in dividends(blocks(DIV_PROSE + DIV_TABLE), URL, '2026-06-12')]
    assert got == [('2026-06-22', Decimal('0.316667')), ('2026-07-10', Decimal('0.1056')), ('2026-09-11', Decimal('0.1847'))]


def rel(week, coins, acquired, **kw):
    return dict({'week_end': week, 'coins': Decimal(coins), 'cash': Decimal(10 ** 8), 'cash_prec': Decimal(10 ** 6),
                 'acquired': Decimal(acquired), 'staked': Decimal(5_000_000), 'staked_date': week,
                 'yield': Decimal('2.60'), 'buyback': None, 'pref': []}, **kw)


CLOSED = ('On {}, Bitmine closed its offering (the “Offering”) of 3,500,000 shares of 9.50% Series A Perpetual Preferred Stock '
          'at a public offering price of $80.00 per share. Bitmine received net proceeds from the offering of approximately '
          '$273.8 million.')  # synthetic wording on the PREF_CLOSED and PREF_NET phrases


@pytest.mark.parametrize('day, want', [('June 10', '2026-06-10'), ('September 21', '2026-09-21'), ('December 10', '2025-12-10')])
def test_offering_closing_takes_the_last_past_year(day, want):
    # the sentence gives no year; F is filed 2026-09-21 for the week ending 9/20
    [(d, shares, price, net)] = parse(p(HOLD, CLOSED.format(day)), F, URL)['pref']
    assert (d, shares, price, net) == (want, 3_500_000, 80, 273_800_000)


def test_restated_closing_books_once_and_an_unbooked_one_raises():
    prices = [(d, t, c) for d in ('2026-06-12', '2026-06-18', '2027-06-11') for t, c in (('BMNR', 30.0), ('ETH', 2000.0))]
    deal = (3_500_000, 80, 273_800_000)
    f = {'filed': '2026-06-15'}
    rels = [(f, URL, rel('2026-06-14', 100, 10, pref=[('2026-06-10', *deal)])),
            (f, URL, rel('2026-06-21', 100, 0, pref=[('2026-06-10', *deal)])),
            (f, URL, rel('2027-06-13', 100, 0, pref=[('2027-06-10', *deal)]))]  # a year on, "June 10" reads as 2027
    acts, _, _, _ = build(rels, [], prices)
    assert [a['week_end'] for a in acts if a['action'] == 'issue_pref'] == ['2026-06-14']
    late = [rels[0], (f, URL, rel('2026-06-21', 100, 0, pref=[('2026-06-11', *deal)]))]
    with pytest.raises(ValueError, match='never booked'):
        build(late, [], prices)


def test_build_rows():
    prices = [('2026-06-12', 'BMNR', 30.0), ('2026-06-12', 'ETH', 2000.0), ('2026-06-19', 'BMNR', 31.0),
              ('2026-06-19', 'ETH', 2100.0)]
    rels = [({'filed': '2026-06-15'}, URL, rel('2026-06-14', 100, 10, pref=[('2026-06-10', 3_500_000, 80, 273_800_000)])),
            ({'filed': '2026-06-22'}, URL, rel('2026-06-21', 110, 10, buyback=(Decimal(1_000_000), None)))]
    divs = [('2026-06-19', Decimal('0.1847'), 'https://example/div.htm', '2026-06-12')]
    acts, stated, notes, stake = build(rels, divs, prices)
    by = {(a['week_end'], a['ticker']): a for a in acts}
    assert by['2026-06-14', 'ETH']['usd'] == '20000' and by['2026-06-14', 'ETH']['avg_price'] == '2000'
    assert by['2026-06-14', 'ETH']['note'] == 'usd estimated: units × ETH close'
    assert by['2026-06-14', 'BMNP'].get('note', '') == ''
    assert by['2026-06-14', 'BMNP']['units'] == '350000000' and by['2026-06-14', 'BMNP']['usd'] == '273800000'
    assert by['2026-06-21', 'DIV']['usd'] == '-646450' and by['2026-06-21', 'DIV']['filing_url'].endswith('div.htm')
    assert by['2026-06-21', 'BMNR']['usd'] == '31000000' and by['2026-06-21', 'BMNR']['action'] == 'buyback_common'
    assert by['2026-06-21', 'BMNR']['note'] == 'usd estimated: units × BMNR close'
    assert stated[1]['usd_reserve'] == '100000000' and stated[1]['usd_cash'] == ''
    assert any('BMNR close 2026-06-19' in n for n in notes)


def test_ser_reads_escaped_page_data():
    html = r'x{\"ticker\":\"BMNR\",\"currentReserve\":5847611,\"logo\":\"a\",\"snapshotDate\":\"$D2026-08-23T00:00:00.000Z\"}'
    assert ser('BMNR', html) == (5_847_611, '2026-08-23')


WOUND_DOWN = '<p>The Strategic ETH Reserve is winding down soon.</p><span>6,041,481</span>'  # page as fetched 2026-10-25


def test_ser_names_a_retired_site_and_still_fails_on_other_changes():
    with pytest.raises(SourceRetired):
        ser('BMNR', WOUND_DOWN)
    with pytest.raises(LookupError) as e:
        ser('BMNR', '<p>a redesigned page with no holdings data</p>')
    assert not isinstance(e.value, SourceRetired)


def test_check_labels_a_retired_site_and_passes(monkeypatch, capsys):
    import dat.parse_bmnr as m
    monkeypatch.setattr(m, 'ser', lambda t: ser(t, WOUND_DOWN))
    parsed = [rel('2026-08-16', 1000, 0), rel('2026-08-23', 1010, 10)]
    assert check(parsed, {}) == 0
    assert 'RETIRED' in capsys.readouterr().out.strip().splitlines()[-1]


def test_site_check_at_snapshot_week_and_age():
    parsed = [rel('2026-08-16', 1000, 0), rel('2026-08-23', 1010, 10), rel('2026-08-30', 1020, 10)]
    assert check(parsed, {}, site=(Decimal(1010), '2026-08-23')) == 0
    assert check(parsed, {}, site=(Decimal(1020), '2026-08-23')) == 1  # 0.99% off
    old = [rel('2026-08-16', 1000, 0)] + [rel(f'2026-10-{d:02d}', 1000, 0) for d in (4, 11)]
    assert check(old, {}, site=(Decimal(1000), '2026-08-16')) == 0  # 56 days stale: labeled, not failed (2026-10-14)
    assert check(old, {}, site=(Decimal(1100), '2026-08-16')) == 1  # stale and off: the tolerance still fails


def test_no_staking_carry_rows():
    # data.md staking decision (2026-09-25, revised): "acquired" already matches the stated change; estimate is print-only
    prices = [('2026-06-12', 'BMNR', 30.0), ('2026-06-12', 'ETH', 2000.0)]
    acts, _, _, stake = build([({'filed': '2026-06-15'}, URL, rel('2026-06-14', 100, 10))], [], prices)
    assert not any(a['ticker'] == 'STAKE_EST' or a['action'] == 'carry' for a in acts)
    assert stake['2026-06-14'] == pytest.approx(Decimal(5_000_000) * Decimal('0.026') * 7 / 365)


@pytest.mark.parametrize('s', ['Bitmine received $300 million from an equity financing.',
                               'This week our ETH holdings grew by 27,562 ETH.'])
def test_holdings_change_without_acquired_raises(s):
    week1 = parse(p(HOLD.replace('September 20', 'September 13').replace('5,983,940', '5,956,378')), F, URL)
    week2 = parse(p(HOLD, s), F, URL, prev_week='2026-09-13')
    assert week2['acquired'] is None
    prices = [('2026-09-11', 'BMNR', 25.0), ('2026-09-11', 'ETH', 2500.0), ('2026-09-18', 'BMNR', 26.0),
              ('2026-09-18', 'ETH', 2600.0)]
    with pytest.raises(ValueError, match='no .we acquired N ETH. sentence'):
        build([({'filed': '2026-09-14'}, URL, week1), ({'filed': '2026-09-21'}, URL, week2)], [], prices)


# 10/26 release (0001493152-26-048429): new cumulative buyback sentences, quoted from the filing.
BB_HEAD = ('Bitmine repurchased 2.04 million shares in the past week Bitmine has repurchased a cumulative 22.9 million '
           'shares so far in 2026, the largest ever crypto treasury company equity buyback executed')
BB_QUOTE = ('“Bitmine executed equity buybacks in the past week, acquiring 2.04 million shares, repurchased at an average '
            'price of $22.48. When management believes Bitmine shares are relatively undervalued, the Company intends to '
            'accretively repurchase shares, subject to market conditions and under the existing repurchase authorization.')
BB_YTD = ('In 2026, Bitmine has repurchased 22.9 million common shares, at an average price of $17.48 or an aggregate '
          'amount of $399.6 million.')


def test_cumulative_buyback_sentences_keep_the_weeks_figures():
    r = parse(p(HOLD, BB_HEAD, BB_QUOTE, BB_YTD), F, URL)
    assert r['buyback'] == (2_040_000, Decimal('22.48'))  # the week's count and price, not the year-to-date $17.48


@pytest.mark.parametrize('old, new', [
    ('acquiring 2.04 million shares', 'acquiring 2.40 million shares'),   # week's restatement disagrees with its headline
    ('repurchased 22.9 million common shares', 'repurchased 21.9 million common shares'),  # year-to-date totals disagree
    ('so far in 2026', 'so far in 2025'),
])
def test_cumulative_buyback_figures_that_disagree_raise(old, new):
    texts = [t.replace(old, new) for t in (BB_HEAD, BB_QUOTE, BB_YTD)]
    with pytest.raises(ValueError):
        parse(p(HOLD, *texts), F, URL)


def test_unrecognised_buyback_total_still_raises():
    with pytest.raises(ValueError, match='unknown number'):
        parse(p(HOLD, BB_HEAD, BB_QUOTE, BB_YTD, 'Bitmine has also repurchased 3.1 million shares this quarter.'), F, URL)


# 12/2026 release (0001493152-26-056596): the week's buyback with a rounded dollar total, quoted from the filing.
BB_TOTAL = 'Bitmine repurchased 10.266 million shares in the past week, at an average price of $11.81, or $121 million in total'
BB_OPEN = ('“In the past week, Bitmine repurchased 10.266 million shares of common stock in the open market, at an average '
           'price of $11.81, or approximately $121 million in total under the Company’s previously announced share '
           'repurchase plan.')


def test_weekly_buyback_with_dollar_total():
    assert parse(p(HOLD, BB_TOTAL, BB_OPEN), F, URL)['buyback'] == (10_266_000, Decimal('11.81'))


def test_weekly_buyback_total_allows_rounding_in_every_figure():
    # Synthetic: 10.266M shares at $11.814 is $121.28M, and the release prints the price as $11.81.
    text = [s.replace('$121 million', '$121.28 million') for s in (BB_TOTAL, BB_OPEN)]
    assert parse(p(HOLD, *text), F, URL)['buyback'] == (10_266_000, Decimal('11.81'))


def test_weekly_buyback_tolerance_follows_the_printed_price_precision():
    # Synthetic: at $11.8100 the most 10.266M shares can cost is $121.248M, so $121.28M cannot be right.
    coarse = [s.replace('$121 million', '$121.28 million') for s in (BB_TOTAL, BB_OPEN)]
    fine = [s.replace('$11.81', '$11.8100') for s in coarse]
    for text in (fine, [coarse[0], fine[1]], [fine[0], coarse[1]]):  # the most precise price decides, in either order
        with pytest.raises(ValueError, match='does not match'):
            parse(p(HOLD, *text), F, URL)


@pytest.mark.parametrize('old, new', [('$121 million', '$212 million'), ('$11.81', '$18.11'), ('10.266 million', '12.066 million')])
def test_weekly_buyback_total_that_does_not_multiply_out_raises(old, new):
    with pytest.raises(ValueError, match='does not match'):
        parse(p(HOLD, BB_TOTAL.replace(old, new), BB_OPEN.replace(old, new)), F, URL)


def test_weekly_buyback_quote_that_disagrees_with_headline_raises():
    with pytest.raises(ValueError, match='in the quote'):
        parse(p(HOLD, BB_TOTAL, BB_OPEN.replace('10.266', '10.662')), F, URL)


# 12/2026 release (0001493152-26-057580): the first BMNP buyback, quoted from the filing.
PREF_BB = ('Bitmine repurchased 10,276 shares of Bitmine 9.5% perpetual preferred stock BMNP in the past week, at an average '
           'price of $94.51, or $971,217 in total')
PREF_BB_QUOTE = ('Bitmine repurchased 10,276 shares of its 9.50% Series A Perpetual Preferred Stock, par value $0.0001 '
                 '(ticker: BMNP) in the past week, at an average price of $94.51 per share, with an aggregate purchase price '
                 'of $971,217.')


def test_preferred_buyback_is_not_a_common_buyback():
    r = parse(p(HOLD, PREF_BB, PREF_BB_QUOTE), F, URL)
    assert r['pref_buyback'] == (10_276, Decimal('94.51'), 971_217) and r['buyback'] is None
    both = parse(p(HOLD, BB_TOTAL, BB_OPEN, PREF_BB, PREF_BB_QUOTE), F, URL)  # each keeps its own average price
    assert both['buyback'] == (10_266_000, Decimal('11.81')) and both['pref_buyback'] == r['pref_buyback']


@pytest.mark.parametrize('texts, match', [
    ((PREF_BB.replace('971,217', '917,217'),), 'does not match'),
    ((PREF_BB, PREF_BB_QUOTE.replace('10,276', '10,267')), 'conflicting'),
])
def test_preferred_buyback_figures_that_disagree_raise(texts, match):
    with pytest.raises(ValueError, match=match):
        parse(p(HOLD, *texts), F, URL)


def test_preferred_buyback_retires_notional_and_lowers_later_dividends():
    prices = [(d, t, 20.0) for d in ('2026-06-12', '2026-06-19', '2026-06-26') for t in ('BMNR', 'ETH')]
    rels = [({'filed': '2026-06-15'}, URL, rel('2026-06-14', 100, 0, pref=[('2026-06-10', 3_500_000, 80, 273_800_000)])),
            ({'filed': '2026-06-22'}, URL, rel('2026-06-21', 100, 0, pref_buyback=(Decimal(10_276), Decimal('94.51'), Decimal(971_217)))),
            ({'filed': '2026-06-29'}, URL, rel('2026-06-28', 100, 0))]
    divs = [(d, Decimal('0.1'), URL, '2026-06-12') for d in ('2026-06-19', '2026-06-26')]
    acts, _, _, _ = build(rels, divs, prices)
    row, = [a for a in acts if a['action'] == 'retire_pref']
    assert (row['ticker'], row['usd'], row['units'], row['avg_price']) == ('BMNP', '971217', '1027600', '94.51')
    assert [a['usd'] for a in acts if a['ticker'] == 'DIV'] == ['-350000', '-348972.4']


# EX-99.1, accession 0001493152-26-058342. The release does not attribute the change in ETH.
DEC28 = dict(F, accession='0001493152-26-058342', filed='2026-12-28')
DEC_TEXT = p(HOLD.replace('September 20', 'December 27').replace('5,983,940', '6,117,059'),
             'Bitmine repurchased 2 million shares of its common stock (NYSE: BMNR) in the past week, at an average price of $13.48, or $27 million in total',
             'Bitmine repurchased 35.1 million shares of its common stock (NYSE: BMNR) so far in calendar year 2026, at an average price of $15.58, or $547.3 million in total',
             'Bitmine repurchased 2,266 shares of its 9.50% Series A Perpetual Preferred Stock (NYSE: BMNP) in the past week, at an average price of $96.38, or $218,387 in total',
             'Bitmine repurchased approximately 2 million shares of its common stock (NYSE: BMNR) in the past week, at an average price of $13.48 per share, with an aggregate purchase price of $26,960,700.',
             'Bitmine repurchased 2,266 shares of its 9.50% Series A Perpetual Preferred Stock, par value $0.0001 (NYSE: BMNP) in the past week, at an average price of $96.38 per share, with an aggregate purchase price of $218,387.')


def test_dec28_separates_totals_and_leaves_unexplained_eth_unbooked():
    parsed = parse(DEC_TEXT, DEC28, URL)
    assert parsed['acquired'] is None
    prev = rel('2026-12-20', 6115953, 0, pref=[('2026-06-10', 3500000, 80, 273800000)])
    prices = [(d, 'BMNR', 13.0) for d in ('2026-12-18', '2026-12-24')]
    releases = [(F, URL, prev), (DEC28, URL, parsed)]
    acts, stated, notes, _ = build(releases, [], prices)
    assert stated[-1]['coins'] == '6117059'
    assert any('1106' in n for n in notes)
    assert [(a['action'], a['units'], a['usd']) for a in acts if a['week_end'] == '2026-12-27'] == [
        ('buyback_common', '2000000', '26960700'), ('retire_pref', '226600', '218387')]
    with pytest.raises(ValueError, match='unknown source'):
        build([releases[0], (F, URL, parsed)], [], prices)


@pytest.mark.parametrize('old,new', [('26,960,700', '25,960,700'), ('27 million', '28 million'),
                                     ('calendar year 2026', 'calendar year 2025'), ('NYSE: BMNP', 'NYSE: OTHER')])
def test_dec28_rejects_conflicting_or_unrecognized_values(old, new):
    with pytest.raises(ValueError):
        parse(DEC_TEXT.replace(old, new), DEC28, URL)


@pytest.mark.parametrize('ticker', ['BMNR', 'SBET'])
@pytest.mark.parametrize('code,marker,redirect,retired', [
    (503, 'DEPLOYMENT_PAUSED', False, True),
    (503, '', False, False),
    (503, 'FUNCTION_THROTTLED', False, False),
    (502, 'DEPLOYMENT_PAUSED', False, False),
    (503, 'DEPLOYMENT_PAUSED', True, False),
])
def test_retired_provider_pause(monkeypatch, ticker, code, marker, redirect, retired):
    from email.message import Message
    from urllib.error import HTTPError
    from dat.parse_bmnr import SER_URL

    def paused(req, timeout):
        headers = Message()
        if marker:
            headers['x-vercel-error'] = marker
        raise HTTPError('https://example.org/' if redirect else SER_URL, code, 'Unavailable', headers, None)

    monkeypatch.setattr('urllib.request.urlopen', paused)
    with pytest.raises(SourceRetired if retired else HTTPError):
        ser(ticker)
