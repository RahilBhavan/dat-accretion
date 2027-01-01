"""Dated SEC and ledger reconciliation. Synthetic probes only test mechanics."""

import csv
import pytest

from dat import strategy_register as reg

# The filing cache is not in Git. check.py replays the same filings live before any release.
pytestmark = pytest.mark.skipif(not (reg.ROOT / 'data/raw/000119312526249768').is_dir(), reason='needs the local filing cache')


def test_every_reviewed_balance_and_exact_issued_bridge():
    with (reg.ROOT / "data/balances.csv").open() as f:
        weeks = [
            r
            for r in csv.DictReader(f)
            if r["firm"] == "MSTR" and reg.CLASS_A_WEEK <= r["date"] <= reg.END
        ]
    assert len(weeks) == 10
    for w in weeks:
        view = reg.register(w["date"])
        assert view["common"]["weekly_shares"] == int(w["shares_diluted"])
        assert view["preferred_face_usd"] == int(w["pref_notional"])
        assert view["notes_only_usd"] == int(w["debt"])
        assert all(e["period_end"] <= w["date"] for e in view["events"])
        assert len({e["id"] for e in view["events"]}) == len(view["events"])
    assert view["weekly_minus_issued_q3"] == {
        "STRF": 1,
        "STRC": -370317,
        "STRE": 0,
        "STRK": -4,
        "STRD": -1,
    }
    assert view["common"]["exercise_adjusted_basic"] == 455589839
    assert view["common"]["exercise_adjusted_awards"] == 3854989
    assert view["common"]["unresolved_rounded_difference"] == 115760
    assert view["secured"]["current_principal_usd"] is None
    assert view["secured"]["principal_then_usd"] + view["notes_only_usd"] == 6753553000
    assert view["cash_bridge"]["residual_usd"] == -3800000
    assert view["annual_note_interest_usd"] == 34594516.25
    assert view["annual_preferred_distributions_usd"] == 1198928412
    assert view["atm_limits_usd"]["MSTR"] == 16277000000
    first = view["preferred"][0]
    assert first["aggregate_preference_q3_usd"] - first["issued_q3"] * 100 == 45838100
    assert all(p["current_liquidation_preference"] is None for p in view["preferred"])
    assert [
        e["usd"]
        for e in view["events"]
        if e["period_end"] == "2026-12-20" and e["action"] == "carry"
    ] == [-9000000, -14300000]


def test_acceptance_boundary_and_no_leakage():
    with pytest.raises(ValueError, match="anchor"):
        reg.register("2026-10-25", "2026-11-02T22:23:09Z")
    view = reg.register("2026-10-25", "2026-11-02T22:23:10Z")
    assert all(
        r["accepted"] <= "2026-11-02T22:23:10.000Z" for r in view["sources"].values()
    )
    assert view["notices"][-1]["effective"] == "2026-11-01"
    assert all(r["effective"] <= "2026-10-25" for r in view["exercises"])
    with pytest.raises(ValueError, match="disclosure"):
        reg.register(known_at="2026-12-28T13:00:16Z")
    assert reg.register(known_at="2026-12-28T13:00:17Z")["balance"]["coins"] == "855000"
    for ts in ["2026-12-30T00:00:00Z", "2026-12-28"]:
        with pytest.raises(ValueError):
            reg.register(known_at=ts)


def test_missing_event_rejected(monkeypatch):
    original = reg.rows
    monkeypatch.setattr(
        reg,
        "rows",
        lambda name: original(name)[:-1] if name == "actions" else original(name),
    )
    with pytest.raises(ValueError, match="input changed"):
        reg.register()
