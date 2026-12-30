"""Synthetic evidence for the study verifier. Never writes to the live archive."""
from contextlib import closing
from datetime import timedelta
import json
import subprocess

import pytest

from dat import study as s, study_capture as c, study_verify as a, study_history as h


def event():
    return dict(firm="MSTR", accession="0000000000-27-000001", sha256="synthetic",
                period="2027-01-03", reported_reserve="1000", coins=10000,
                **s.schedule("2027-01-04T13:00:00Z"))


def test_cover_checks_issuer_and_date():
    body = b'''<xbrli:context id="ctx"><xbrli:identifier scheme="cik">0000000011</xbrli:identifier>
    <xbrli:instant>2026-10-31</xbrli:instant></xbrli:context>
    <ix:nonFraction contextRef="ctx" name="dei:EntityCommonStockSharesOutstanding"
    unitRef="shares" scale="0">2,300</ix:nonFraction>'''
    assert a.cover(body, 11) == [dict(date="2026-10-31", shares=2300, context="ctx")]
    assert not a.cover(body, 12)
    assert not a.cover(body.replace(b'scale="0"', b'scale="3"'), 11)


def test_legs_and_limit():
    for firm in s.PAIRS:
        legs = a.order(dict(event(), firm=firm), dict(next_common=100, next_preferred=90))
        preferred = legs["preferred_depth"]
        assert preferred["side"] == ("buy" if firm == "MSTR" else "sell")
        assert legs["common_depth"]["side"] != preferred["side"]
        record = dict(preferred, currency="USD", executable=True, complete=True,
                      levels=[[90, 9999], [95 if firm == "MSTR" else 82, 100]])
        assert a.depth(record, preferred) == "fail"
        assert a.depth(dict(record, levels=[[90,10000]]), preferred) == "pass"
        for invalid in [dict(symbol="wrong"), dict(executable=False), dict(complete=False),
                        dict(levels=[[90,5000],[90,5000]])]:
            with pytest.raises(ValueError):
                a.depth(dict(record, **invalid), preferred)


def test_invalid_controls():
    e = event()
    data = dict(as_of=e["execution"], role="controls", legs={}, legal=True, cash=True, authorization=False)
    assert a.execution(e, data, {})["authorization"] == "fail"
    for mismatch in [dict(as_of=e["exchange"]), dict(legs={"fake":1}), dict(legal="true")]:
        with pytest.raises(ValueError):
            a.execution(e, dict(data, **mismatch), {})


def test_signed_record(tmp_path):
    e = event()
    (tmp_path / "trust").mkdir()
    key = tmp_path / "synthetic"
    subprocess.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(key)], check=True)
    (tmp_path / "trust/terms.allowed_signers").write_text("MSTR-terms " + key.with_suffix(".pub").read_text())
    folder = tmp_path / "incoming" / e["accession"]
    folder.mkdir(parents=True)
    path = folder / "terms.json"
    path.write_text(json.dumps(dict(firm="MSTR", role="terms", basis="observed", source="synthetic test",
                                    accession=e["accession"], filing_sha256=e["sha256"])))
    subprocess.run(["ssh-keygen", "-Y", "sign", "-f", str(key), "-n", "dat-study-terms", str(path)], check=True)
    assert a.signed(tmp_path, e, "terms")[0]["source"] == "synthetic test"
    with pytest.raises(ValueError):
        a.signed(tmp_path, dict(e, sha256="different"), "terms")
    path.write_text(path.read_text()+" ")
    with pytest.raises(ValueError):
        a.signed(tmp_path, e, "terms")


def test_auto_freeze_and_execution(tmp_path, monkeypatch):
    e = event()
    e["sha256"] = c.digest(b"synthetic")
    before = s.instant(e["decision"]) + timedelta(hours=1)
    after = s.instant(e["execution"]) + timedelta(hours=1)
    prices = dict(coin=11000, common=100, preferred=90, next_common=100, next_preferred=90)
    legs = a.order(e, prices)
    inputs = {}
    monkeypatch.setattr(c, "checked_quotes", lambda db, quotes: None)
    monkeypatch.setattr(c, "attach", lambda ev, idx: inputs.copy())
    monkeypatch.setattr(a, "filing_checks", lambda *args: dict(filing_sha256=e["sha256"], coins=e["coins"]))
    packets = {}

    def feed(home, ev, role):
        if role in packets:
            return packets[role], json.dumps(packets[role]).encode(), b"synthetic", b"test"

    monkeypatch.setattr(a, "signed", feed)
    with closing(c.connect(tmp_path)) as db:
        row = dict(period=e["period"], coins=e["coins"], reported_reserve="1000")
        c.save(db, "filing", e["accession"], b"synthetic", dict(firm="MSTR", form="8-K",
               accepted="2027-01-04T13:00:00Z", rows=[row], accession=e["accession"]), before)
        for k, v in prices.items():
            if not k.startswith("next"):
                inputs[k] = dict(price=v, observed=before.isoformat())
        c.automate(db, tmp_path, before)
        assert not list(c.records(db, "balance"))
        terms = dict.fromkeys(s.TERMS, 0)
        terms.update(role="terms", period=e["period"], as_of=e["decision"], binding_preference=True,
                     basic_low=1000000, basic_high=1000000, preference=100, annual_rate=.12,
                     preferred_count=100000, reserve=1000, conversion_conditions="synthetic",
                     share_basis="synthetic", source="synthetic")
        packets["terms"] = terms
        for field in (dict(as_of=e["execution"]), dict(binding_preference=False), dict(reserve=500)):
            with pytest.raises(ValueError):
                a.balance(e, dict(terms, **field), c.template)
        c.automate(db, tmp_path, before)
        assert len(list(c.records(db, "balance"))) == len(list(c.records(db, "packet"))) == 1
        for k, v in prices.items():
            if k.startswith("next"):
                inputs[k] = dict(price=v, observed=after.isoformat())
        packets["controls"] = dict(role="controls", as_of=e["execution"], legs=legs,
                                   authorization=True, cash=True, legal=True, source="synthetic")
        c.automate(db, tmp_path, after)
        assert c.report(db, after)["events"][0]["result"] == "unresolved"
        packets["depth"] = dict(role="depth", as_of=e["execution"], source="synthetic")
        for k, v in legs.items():
            packets["depth"][k] = dict(v, complete=True, executable=True, currency="USD",
                                        levels=[[v["limit_usd"], v["shares"]]])
        c.automate(db, tmp_path, after)
        c.automate(db, tmp_path, after)
        assert len(list(c.records(db, "review"))) == 1
        assert c.report(db, after)["events"][0]["result"] == "positive"
        c.verify(db)


def test_retrospective_synthetic_sizes():
    for firm, q in (("MSTR", 90), ("BMNR", 120)):
        hold, post, bp = h.model(firm, 1e8, 1e6, 11000, 100, q, 365, "1")
        assert post > hold and bp > 0
        assert hold == pytest.approx(100/11000)


def test_quarter_boundary_only_counts_weekly_balance(tmp_path):
    with closing(c.connect(tmp_path)) as db:
        c.save(db, "filing", "synthetic", b"synthetic",
               dict(accepted="2027-01-04T13:00:00Z", form="8-K", firm="MSTR", accession="synthetic",
                    rows=[dict(period="2026-12-31"), dict(period="2027-01-03")]),
               s.instant("2027-01-04T14:00:00Z"))
        assert [r["status"] for r in c.events(db)] == ["quarter supplement", "eligible"]


def test_published_study_is_separate_from_live_evidence():
    import csv
    from pathlib import Path
    from dat.research import financing_study

    with Path("site/financing-filings.csv").open() as stream:
        rows = list(csv.DictReader(stream))
    assert len({r["accession"] for r in rows}) == len(rows) == 52
    for firm in s.PAIRS:
        assert sum(r["firm"] == firm for r in rows) == 26
    for row in rows:
        assert row["filing"].startswith("https://www.sec.gov/Archives/edgar/data/")
        assert row["accession"].replace("-", "") in row["filing"]
        assert s.schedule(row["accepted_utc"])["execution"] == row["execution_utc"]
        assert s.instant(row["accepted_utc"]) < s.START
    page = financing_study()
    assert "synthetic orders" in page and "Execution remains unverified" in page
    assert "24 remained positive" in page and "4 remained positive" in page
    assert "demo.html" in page and "mailto:" in page and "private/" not in page
