"""Synthetic mechanism tests only. No simulated order is evidence of a fill."""
from contextlib import closing
from datetime import UTC, datetime, timedelta
import json

import pytest

from dat import study as s, study_capture as c


def release(firm="MSTR", accepted="2027-01-04T14:05:00Z"):
    return dict(firm=firm, accepted=accepted, accession="synthetic-001", period="2027-01-03",
                form="8-K", sha256="synthetic", coins=10000, **s.schedule(accepted))


def terms(e):
    return dict(c.template(e), basic_low=1e6, basic_high=1e6, awards=0, warrants=0,
                convert_shares=0, debt=0, other_preferences=0, reserve=0, preferred_count=100000,
                preference=100, annual_rate=.10, conversion_conditions="synthetic none",
                share_basis="synthetic exact", terms_source="synthetic", depth_at=e["execution"],
                evidence=dict.fromkeys(s.CHECKS, "synthetic"), **dict.fromkeys(s.CHECKS, "pass"))


def prices():
    return dict(coin=11000, common=100, preferred=90, next_common=100, next_preferred=90)


def test_timing_and_cutoffs():
    assert s.END.isoformat() == "2027-07-05T00:00:00-04:00"
    assert s.schedule("2027-01-15T21:00:00Z")["exchange"] == "2027-01-19T21:00:00+00:00"
    assert s.schedule("2027-03-12T20:59:59Z")["execution"] == "2027-03-15T20:00:00+00:00"
    assert s.schedule("2027-07-04T20:00:00Z")["execution"] == "2027-07-07T20:00:00+00:00"
    with pytest.raises(ValueError):
        s.schedule("2027-03-12T21:00:00")
    records = [release(accepted=t) for t in ("2027-01-04T04:59:59Z", "2027-01-04T05:00:00Z",
               "2027-01-05T05:00:00Z", "2027-07-05T04:00:00Z")]
    records.append(dict(release(), form="8-K/A"))
    assert [r["status"] for r in s.classify(records[::-1])] == [
        "outside", "eligible", "amendment", "duplicate", "outside"]


def test_trade_math():
    for firm in ("BMNR", "MSTR"):
        e = release(firm)
        p = prices()
        factor = .99 * .995 / 1.005
        if firm == "BMNR":
            p.update(preferred=120, next_preferred=120)
            expected = 98900000 / (1e6 - 12000 * factor) / 11000
        else:
            expected = 101100000 / (1e6 + 9000 / factor) / 11000
        out = s.evaluate(e, terms(e), p)
        assert out["result"] == "positive"
        assert out["scenarios"]["primary"]["net_coins"][0] == pytest.approx(expected)
        assert len(out["scenarios"]) == 5
        assert out["hold"][0] == pytest.approx(100 / 11000)
        assert s.evaluate(e, terms(e), dict(p, preferred=100))["result"] == "no signal"


def test_uncertainty_and_denominators():
    e, p = release(), prices()
    t = terms(e)
    assert s.evaluate(e, dict(t, basic_low=800000), p)["result"] == "indeterminate"
    assert s.evaluate(e, dict(t, legal="fail"), p)["result"] == "blocked"
    assert s.evaluate(e, dict(t, common_depth="unknown"), p)["result"] == "unresolved"
    assert s.evaluate(e, t, dict(p, next_preferred=150))["result"] == "nonpositive"
    del p["next_common"]
    assert s.evaluate(e, t, p)["result"] == "unresolved"
    del p["coin"]
    assert s.evaluate(e, t, p)["result"] == "indeterminate"
    out = s.summary([dict(result=k) for k in ("no signal", "positive", "indeterminate", "blocked",
                                              "nonpositive", "unresolved")])
    assert out["denominator"] == 4 and out["bounds"] == [.25, .5]
    assert s.summary([])["bounds"] is None


@pytest.mark.parametrize("update", [dict(debt=float("nan")), dict(awards=-1), dict(basic_low=True),
                                   dict(terms_as_of="2027-02-01T00:00Z"), dict(evidence={}),
                                   dict(depth_at="2027-01-05T20:59:00Z")])
def test_invalid_inputs(update):
    e = release()
    with pytest.raises(ValueError):
        s.evaluate(e, dict(terms(e), **update), prices())


def test_exact_observations():
    now = datetime(2027, 1, 5, 1, tzinfo=UTC)
    ms = int(now.timestamp() * 1000)
    assert not c.bars("BTC", b'{"prices":[[1,20]]}', now)
    data = json.dumps(dict(prices=[[ms-3600000, 25], [ms, 26]]))
    assert c.bars("BTC", data, now)["2027-01-04"]["price"] == 25
    r = dict(meta=dict(currency="USD", symbol="STRC", exchangeTimezoneName="America/New_York"),
             timestamp=[int(now.timestamp())-37800], indicators=dict(quote=[dict(close=[80])]))
    data = json.dumps(dict(chart=dict(result=[r])))
    assert not c.bars("STRC", data, now - timedelta(hours=4))
    assert c.bars("STRC", data, now)["2027-01-04"]["price"] == 80
    with pytest.raises(ValueError):
        c.bars("BMNP", data, now)


def test_archive_replay_and_corrections(tmp_path):
    e = release()
    stamp = s.instant(e["decision"]) + timedelta(hours=1)
    with closing(c.connect(tmp_path)) as db:
        row = dict(period=e.pop("period"), coins=e.pop("coins"))
        e.pop("sha256")
        c.save(db, "filing", e["accession"], b"synthetic", dict(e, rows=[row]), stamp)
        for ticker, price in [("MSTR", 100), ("STRC", 90), ("BTC", 11000), ("BTC", 13000)]:
            days = {"2027-01-04": dict(price=price)}
            c.save(db, "market", ticker, str(price).encode(), dict(bars=days), stamp)
        event, = c.events(db)
        c.save(db, "review", e["accession"], b"synthetic review", terms(event), stamp)
        before = c.report(db, stamp)["events"][0]
        assert before["quotes"]["coin"]["price"] == 11000
        assert before["result"] == "unresolved"
        for ticker, price in [("MSTR", 100), ("STRC", 90)]:
            c.save(db, "market", ticker, str(price).encode(),
                   dict(bars={"2027-01-05": dict(price=price)}), stamp + timedelta(days=1))
        assert c.report(db, stamp + timedelta(days=1))["events"][0]["result"] == "positive"
        c.verify(db)
        db.execute("DELETE FROM raw")
        with pytest.raises(ValueError):
            c.verify(db)


def test_collection_does_not_silently_succeed_on_outage(tmp_path, monkeypatch):
    def fail(url):
        raise OSError("synthetic failure")
    monkeypatch.setattr(c, "END", datetime.now(UTC) + timedelta(days=1))
    with closing(c.connect(tmp_path)) as db:
        assert len(c.collect(db, fail)) == 8
        assert len(c.report(db, datetime.now(UTC))["problems"]) == 8


def test_freeze_then_execution_then_revision(tmp_path, monkeypatch):
    stamp = s.instant("2027-01-05T01:00:00Z")

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return stamp

    monkeypatch.setattr(c, "datetime", Clock)
    path = tmp_path / "review.json"
    (tmp_path / "source.txt").write_text("synthetic")
    with closing(c.connect(tmp_path)) as db:
        e = release()
        row = dict(period=e.pop("period"), coins=e.pop("coins"))
        c.save(db, "filing", e["accession"], b"synthetic", dict(e, rows=[row]), stamp)
        event, = c.events(db)
        value = dict(terms(event), files=dict.fromkeys((*s.CHECKS, "terms_source"), "source.txt"))
        path.write_text(json.dumps(value))
        with pytest.raises(ValueError, match="not yet observable"):
            c.review(db, path)
        path.write_text(json.dumps(dict(value, common_depth="unknown", preferred_depth="unknown")))
        assert c.review(db, path)[0] == "balance"
        stamp += timedelta(days=1)
        path.write_text(json.dumps(dict(value, awards=123)))
        assert c.review(db, path)[0] == "revision"
        path.write_text(json.dumps(value))
        assert c.review(db, path)[0] == "review"
        assert c.review(db, path)[0] == "revision"
        assert len(list(c.records(db, "review"))) == 1
