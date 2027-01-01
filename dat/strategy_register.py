"""Strategy's reviewed terms and disclosure-time ledger. No market or private dependencies."""

import argparse
import csv
import json
from dataclasses import asdict, dataclass
from datetime import UTC, date, datetime
from hashlib import sha256
from math import isclose, isfinite
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = "MSTR/2026-12-27/v1"
END = "2026-12-27"
CUTOFF = "2026-12-29T23:59:59Z"
Q3_PERIOD = "2026-09-30"
Q3 = "000105044626000060"
Q2 = "000105044626000044"
Q3_10Q = "https://www.sec.gov/Archives/edgar/data/1050446/000105044626000060/mstr-20260930.htm"
# Cover counts, then detailed stock incentive plan tables. The BPS table has a
# separate, rounded issuer definition. Never silently swap the two at a reset.
CLASS_A, CLASS_A_WEEK = 402_714_357, "2026-10-25"
CLASS_B = 19_640_250
AWARD_UNITS = {"options": 3_123_865, "RSU": 633_296, "PSU": 115_079}
AWARDS = sum(AWARD_UNITS.values())
ISSUER_AWARDS = 3_988_000
SECURED_Q3 = 39_894_000
EURUSD = 1.147  # Historical weekly assumption, not the Q3 translation rate
STRK_CONV = 1000.0
PREF_ANCHOR_DATE = "2026-06-30"


@dataclass(frozen=True)
class Note:
    tranche: str
    face_usd: int
    strike_usd: float
    coupon_pct: float
    put_date: str
    maturity_date: str
    earliest_call: str
    unconditional_from: str


# Q3 convertible debt table, carrying-value table (principal column), notes 5–10.
NOTES = (
    Note(
        "Convert 2028",
        1010000000,
        183.19,
        0.625,
        "2027-09-15",
        "2028-09-15",
        "2027-12-20",
        "2028-03-15",
    ),
    Note(
        "Convert 2029",
        1500000000,
        672.40,
        0,
        "2028-06-01",
        "2029-12-01",
        "2026-12-04",
        "2029-06-01",
    ),
    Note(
        "Convert 2030 A",
        800000000,
        149.77,
        0.625,
        "2028-09-15",
        "2030-03-15",
        "2027-03-22",
        "2029-09-15",
    ),
    Note(
        "Convert 2030 B",
        2000000000,
        433.43,
        0,
        "2028-03-01",
        "2030-03-01",
        "2027-03-05",
        "2029-12-03",
    ),
    Note(
        "Convert 2031",
        603659000,
        232.72,
        0.875,
        "2028-09-15",
        "2031-03-15",
        "2028-03-22",
        "2030-09-15",
    ),
    Note(
        "Convert 2032",
        800000000,
        204.33,
        2.25,
        "2029-06-15",
        "2032-06-15",
        "2029-06-20",
        "2031-12-15",
    ),
)
CONVERTS = [(float(n.face_usd), n.strike_usd) for n in NOTES]


@dataclass(frozen=True)
class Preferred:
    ticker: str
    currency: str
    weekly_anchor_units: int
    issued_q3: int
    preference_q3_local: float
    aggregate_preference_q3_usd: int
    rate_pct: float
    cumulative: bool
    payment: str
    conversion_price: float | None = None


# Q2 weekly continuity basis and Q3 Note 10 in liquidation order.
PREFERRED = (
    Preferred("STRF", "USD", 12839690, 12839689, 103.57, 1329807000, 10, True, "cash"),
    Preferred("STRC", "USD", 104894705, 90964532, 100, 9096453000, 12, True, "cash"),
    Preferred("STRE", "EUR", 7750000, 7750000, 100, 879083000, 10, True, "cash"),
    Preferred(
        "STRK",
        "USD",
        14020740,
        14020744,
        100,
        1402074000,
        8,
        True,
        "cash, common or mixed",
        STRK_CONV,
    ),
    Preferred("STRD", "USD", 14024220, 14024221, 100, 1402422000, 10, False, "cash"),
)
ORDER = tuple(p.ticker for p in PREFERRED)
PREF_ANCHOR = {
    p.ticker: p.weekly_anchor_units * 100 * (EURUSD if p.currency == "EUR" else 1)
    for p in PREFERRED
}
Q3_STRC = (PREFERRED[1].issued_q3 * 100, 36_800_000)
# Dec 28 8-K, ATM Update, "Available for Issuance and Sale", USD millions.
LIMITS = {
    k: v * 1_000_000
    for k, v in zip(
        ("STRF", "STRC", "STRK", "STRD", "MSTR"),
        (1619.3, 17510.8, 2100, 4014.8, 16277),
        strict=True,
    )
}
WARNINGS = [
    "Only convertible notes enter modeled debt. Other secured principal was $39.894m on Sep 30. Its later balance and split between facilities are unverified.",
    "Preferred amounts use stated face. Current legal liquidation preferences are unknown.",
    "Detailed Q3 awards total 3,872,240. The issuer BPS table reports about 3,988,000. The difference is unresolved.",
    "Weekly preferred counts differ from Q3 issued shares by +1 STRF, −4 STRK and −1 STRD. The STRC timing gap of 370,317 shares closes by Oct 25.",
]

SIGN = {
    "issue_common": 1,
    "issue_pref": 1,
    "sell_coin": 1,
    "buy_coin": -1,
    "retire_pref": -1,
    "buyback_common": -1,
    "carry": 1,
}


def rolled(anchor, anchor_week, deltas, week):
    """Level at week from anchor at anchor_week; deltas [(week_end, change)]. Changes dated after the
    anchor and on or before week are added; changes after week up to the anchor are backed out."""
    return (
        anchor
        + sum(v for w, v in deltas if anchor_week < w <= week)
        - sum(v for w, v in deltas if week < w <= anchor_week)
    )


def pref_notional(actions, week):
    """{ticker: notional USD at week}, anchored at the 6/30 10-Q, rolled by issue_pref/retire_pref units."""
    return {
        t: rolled(
            a,
            PREF_ANCHOR_DATE,
            [
                (r["week_end"], SIGN[r["action"]] * float(r["units"]))
                for r in actions
                if r["ticker"] == t and r["action"] in ("issue_pref", "retire_pref")
            ],
            week,
        )
        for t, a in PREF_ANCHOR.items()
    }


def class_a(actions, week):
    return rolled(
        CLASS_A,
        CLASS_A_WEEK,
        [
            (r["week_end"], SIGN[r["action"]] * float(r["units"]))
            for r in actions
            if r["action"] in ("issue_common", "buyback_common")
        ],
        week,
    )


def instant(value):
    t = datetime.fromisoformat(value)
    if t.tzinfo is None:
        raise ValueError("An explicit UTC offset is required")
    return t.astimezone(UTC)


def rows(name):
    with (ROOT / f"data/{name}.csv").open(newline="") as stream:
        return [
            r
            for r in csv.DictReader(stream)
            if r["firm"] == "MSTR" and r["week_end"] <= END
        ]


def disclosure(r, filings):
    key = r["filing_url"].split("/")[-2]
    f = filings[key]
    if (
        f["filed"] != r["filed"]
        or r["filing_url"].rsplit("/", 1)[0] != f["url"].rsplit("/", 1)[0]
        or r["week_end"] > f["filed"]
    ):
        raise ValueError(f"Check disclosure {key}")
    return key, f["accepted"]


def _read_ledger(as_of, cutoff):
    sources = json.loads((ROOT / f"data/strategy/{END}.json").read_text())
    filings = {
        k: v for k, v in sources["filings"].items() if instant(v["accepted"]) <= cutoff
    }
    if Q3 not in filings or Q2 not in filings or filings[Q3]["url"] != Q3_10Q:
        raise ValueError("Quarterly anchor not available at cutoff")
    actions = rows("actions")
    statements = rows("stated")
    digests = {}
    for r in actions + statements:
        if r["week_end"] <= as_of:
            digests.setdefault(r["week_end"], sha256()).update(
                json.dumps(r, sort_keys=True).encode()
            )
    if {day: d.hexdigest() for day, d in digests.items()} != {
        day: d for day, d in sources["weekly_sha256"].items() if day <= as_of
    }:
        raise ValueError(
            "Weekly register input changed. Review the affected vintage before use."
        )
    periods = {}
    for row in statements:
        day = row["week_end"]
        if day > as_of:
            continue
        key, accepted = disclosure(row, sources["filings"])
        if key not in filings or day in periods:
            raise ValueError(f"Missing or duplicate disclosure at {day}")
        periods[day] = dict(row, accepted=accepted, accession=key)
    if as_of not in periods:
        raise ValueError("No filed balance for requested date")
    return sources, filings, periods, [r for r in actions if r["week_end"] <= as_of]


def _events(included, periods, filings, counts):
    events = []
    seen = set()
    for r in included:
        day = r["week_end"]
        key, accepted = disclosure(r, filings)
        if day not in periods or key != periods[day]["accession"]:
            raise ValueError(f"Unmatched event {key}")
        ticker, kind = r["ticker"], r["action"]
        units = int(r["units"] or 0)
        event_id = f"{key}/{day}/{kind}/{ticker}/{units}/{r['usd']}"
        if event_id in seen:
            raise ValueError(f"Duplicate event {event_id}")
        seen.add(event_id)
        if kind in ("issue_pref", "retire_pref"):
            if units <= 0 or units % 100 or ticker not in counts or ticker == "STRE":
                raise ValueError("Invalid preferred event")
            if counts[ticker] < 0:
                raise ValueError("Negative preferred balance")
        elif kind in ("issue_common", "buyback_common"):
            if ticker != "MSTR" or units <= 0:
                raise ValueError("Invalid common event")
        elif kind not in ("carry", "buy_coin", "sell_coin"):
            raise ValueError(f"Review event {kind}")
        events.append(
            {
                "id": event_id,
                "period_end": day,
                "accepted": accepted,
                "accession": key,
                "source": r["filing_url"],
                "action": kind,
                "ticker": ticker,
                "units": units,
                "unit": (
                    "face USD"
                    if kind.endswith("_pref")
                    else "shares"
                    if kind.endswith("_common")
                    else "BTC"
                    if kind.endswith("_coin")
                    else "none"
                ),
                "usd": int(r["usd"]),
                "settlement_date": None,
            }
        )
    return events


def _instruments(counts, fx, filings):
    series = [
        dict(
            **asdict(p),
            id=f"MSTR/{p.ticker}",
            shares=counts[p.ticker],
            stated_local=100,
            stated_face_local=counts[p.ticker] * 100,
            terms_date=Q3_PERIOD,
            annual_distribution_usd=counts[p.ticker]
            * p.rate_pct
            * (fx if p.currency == "EUR" else 1),
            source_table="Preferred stock terms",
            face_usd=counts[p.ticker] * 100 * (fx if p.currency == "EUR" else 1),
            current_liquidation_preference=None,
            rank=i,
            source=Q3,
            anchor_source=Q2,
            rate_basis="Q3 variable rate, see notices"
            if p.ticker == "STRC"
            else "Q3 fixed rate",
        )
        for i, p in enumerate(PREFERRED, 1)
    ]
    notes = [
        dict(
            **asdict(n),
            id="MSTR/" + n.tranche.replace(" ", ""),
            source=Q3,
            source_table="Convertible notes and outstanding principal",
            reported_date=Q3_PERIOD,
            modeled_conversion_shares=n.face_usd / n.strike_usd,
            eligibility=None,
            currency="USD",
            annual_interest_usd=n.face_usd * n.coupon_pct / 100,
        )
        for n in NOTES
    ]
    notices = [
        dict(effective=effective, through=through, rate_pct=12, source=k, **filings[k])
        for k, effective, through in (
            ("000119312526409863", "2026-10-16", None),
            ("000119312526423400", "2026-11-01", "2026-11-30"),
            ("000119312526462151", "2026-12-01", "2026-12-31"),
            ("000119312526498519", "2027-01-01", "2027-01-31"),
        )
        if k in filings
    ]
    if not all(
        isfinite(p["face_usd"]) and p["face_usd"] > 0 for p in series
    ) or not isfinite(sum(p["face_usd"] for p in series)):
        raise ValueError("Invalid preferred face")
    return series, notes, notices


def _cash_bridge(periods, events, as_of):
    previous = periods[max(d for d in periods if d < as_of)]
    current = periods[as_of]
    observed = sum(
        int(current[k]) - int(previous[k]) for k in ("usd_cash", "usd_reserve")
    )
    flow = sum(SIGN[e["action"]] * e["usd"] for e in events if e["period_end"] == as_of)
    tolerance = (
        sum(
            int(r[k])
            for r in (previous, current)
            for k in ("usd_cash_prec", "usd_reserve_prec")
        )
        / 2
    )
    if abs(observed - flow) > tolerance:
        raise ValueError("Cash movements exceed disclosed rounding")
    return {
        "previous": previous["week_end"],
        "reported_change_usd": observed,
        "net_flows_usd": flow,
        "residual_usd": observed - flow,
        "rounding_bound_usd": tolerance,
    }


def register(as_of=END, known_at=CUTOFF, fx=EURUSD):
    """Require an exact filed week. Never substitute a later week or a future anchor."""
    if not CLASS_A_WEEK <= date.fromisoformat(as_of).isoformat() <= END:
        raise ValueError("Outside reviewed register period")
    cutoff = instant(known_at)
    if cutoff > instant(CUTOFF):
        raise ValueError("Requested knowledge exceeds the reviewed vintage")
    if type(fx) not in (int, float) or not 0 < fx < float("inf"):
        raise ValueError("Invalid EUR/USD")
    sources, filings, periods, included = _read_ledger(as_of, cutoff)
    common = int(class_a(included, as_of))
    face = pref_notional(included, as_of)
    counts = {
        t: round(v / (100 * EURUSD if t == "STRE" else 100)) for t, v in face.items()
    }
    events = _events(included, periods, filings, counts)
    if (
        pref_notional(included, CLASS_A_WEEK)["STRC"]
        != (PREFERRED[1].issued_q3 - 7_050_335) * 100
    ):
        raise ValueError("STRC quarterly bridge failed")
    exercises = [
        e
        for e in sources["exercises"]
        if e["effective"] <= as_of and instant(e["accepted"]) <= cutoff
    ]
    added = sum(e["shares"] for e in exercises if e["effective"] > CLASS_A_WEEK)
    exercised = sum(e["shares"] for e in exercises)
    series, notes, notices = _instruments(counts, fx, filings)
    q3_face = pref_notional(included, Q3_PERIOD)
    bridge = {
        p.ticker: round(
            q3_face[p.ticker] / (100 * EURUSD if p.currency == "EUR" else 100)
        )
        - p.issued_q3
        for p in PREFERRED
    }
    if bridge["STRC"] != -370317:
        raise ValueError("Review STRC settlement difference")
    return {
        "version": VERSION,
        "issuer": "MSTR",
        "cash_bridge": _cash_bridge(periods, events, as_of),
        "preferred_anchor": PREF_ANCHOR_DATE,
        "weekly_minus_issued_q3": bridge,
        "as_of": as_of,
        "known_at": known_at,
        "atm_limits_usd": LIMITS.copy() if as_of == END else None,
        "atm_source": periods[as_of]["accession"] if as_of == END else None,
        "annual_note_interest_usd": sum(n["annual_interest_usd"] for n in notes),
        "annual_preferred_distributions_usd": sum(
            p["annual_distribution_usd"] for p in series
        ),
        "fx": fx,
        "fx_basis": "historical assumption" if fx == EURUSD else "scenario",
        "sources": filings,
        "balance": periods[as_of],
        "events": events,
        "exercises": exercises,
        "notices": notices,
        "common": {
            "class_a": common,
            "class_b": CLASS_B,
            "anchor": CLASS_A_WEEK,
            "class_a_anchor": CLASS_A,
            "source": Q3,
            "awards": AWARD_UNITS.copy(),
            "awards_date": Q3_PERIOD,
            "issuer_awards_rounded": ISSUER_AWARDS,
            "unresolved_rounded_difference": ISSUER_AWARDS - AWARDS,
            "weekly_shares": common + CLASS_B + AWARDS,
            "exercise_adjusted_basic": common + CLASS_B + added,
            "exercise_adjusted_awards": AWARDS - exercised,
        },
        "notes": notes,
        "preferred": series,
        "secured": {
            "source": Q3,
            "reported_date": Q3_PERIOD,
            "principal_then_usd": SECURED_Q3,
            "current_principal_usd": None,
            "facilities": [
                {
                    "id": "2022-term",
                    "maturity": "2027-06",
                    "rate": "5.2%",
                    "principal_usd": None,
                },
                {
                    "id": "2025-tranches",
                    "maturity": "2026-Q4",
                    "rate": "1Y SOFR + 4.24%",
                    "principal_usd": None,
                },
            ],
        },
        "notes_only_usd": sum(n.face_usd for n in NOTES),
        "preferred_face_usd": sum(p["face_usd"] for p in series),
        "warnings": WARNINGS.copy(),
    }


def validate_notes(notes):
    """Do not equate tranches on the basis of a matching aggregate alone."""
    by_name = {n["tranche"]: n for n in notes}
    if len(notes) != len(NOTES):
        raise ValueError("Check note count")
    for n in NOTES:
        item = by_name.get(n.tranche, {})
        if item.get("conversion_price", n.strike_usd) != n.strike_usd:
            raise ValueError("Review dilution strike")
        for key, value in asdict(n).items():
            if key != "unconditional_from" and item.get(key) != value:
                raise ValueError(f"Review {n.tranche} {key}")
        if not isclose(
            item["annual_interest_usd"],
            n.face_usd * n.coupon_pct / 100,
            rel_tol=0,
            abs_tol=0.01,
        ):
            raise ValueError("Check annual interest")


def validate_terms(notes, series):
    validate_notes(notes)
    if tuple(p["ticker"] for p in series) != ORDER:
        raise ValueError("Check preferred rank")
    for term, p in zip(PREFERRED, series, strict=True):
        if p["rate_pct"] != term.rate_pct or not isclose(
            p["annual_dividend_usd"],
            p["face_usd"] * term.rate_pct / 100,
            rel_tol=0,
            abs_tol=0.01,
        ):
            raise ValueError(f"Review {term.ticker} dividend")


def reconcile(book, week):
    view = register()
    validate_terms(book["notes"], book["series"])
    bal = view["balance"]
    if (
        book["as_of"] != END
        or week["week_end"] != END
        or week["url"] != bal["filing_url"]
        or book["sources"]["anchor"] != Q3_10Q
        or book["sources"]["filing"] != week["url"]
    ):
        raise ValueError("Register source or period mismatch")
    interest = sum(n["annual_interest_usd"] for n in book["notes"])
    dividends = sum(p["annual_dividend_usd"] for p in book["series"])
    expected = {
        "annual_interest_usd": interest,
        "total_preferred_annual_usd": dividends,
        "annual_charges_usd": interest + dividends,
        "preferred_face_usd": view["preferred_face_usd"],
        "debt_usd": view["notes_only_usd"],
        "reserve_usd": int(bal["usd_reserve"]),
        "general_cash_usd": int(bal["usd_cash"]),
        "coins": int(bal["coins"]),
        "combined_cash_usd": int(bal["usd_reserve"]) + int(bal["usd_cash"]),
    }
    for key, value in expected.items():
        if not isclose(book[key], value, abs_tol=0.01, rel_tol=0):
            raise ValueError(f"Register mismatch in {key}")
    if (
        book["combined_cash_usd"] != week["R"]
        or week["C"] != book["coins"]
        or week["common"] != view["common"]["weekly_shares"]
        or week["S"] != week["common"]
    ):
        raise ValueError("Weekly liquidity or share basis mismatch")
    for p, v in zip(book["series"], view["preferred"], strict=True):
        if (
            p["face_usd"] != v["face_usd"]
            or week["prefs"][p["ticker"]] != v["face_usd"]
            or p.get("shares", v["shares"]) != v["shares"]
            or p.get("conversion_price", v["conversion_price"]) != v["conversion_price"]
        ):
            raise ValueError(f"Preferred register mismatch for {p['ticker']}")
    return view


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--as-of", default=END)
    parser.add_argument("--known-at", default=CUTOFF)
    parser.add_argument("--fx", type=float, default=EURUSD)
    print(json.dumps(register(**vars(parser.parse_args())), indent=2, allow_nan=False))
