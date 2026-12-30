"""Prospective financing study. No network, reconstructed share counts or assumed fills."""
from collections import Counter
from datetime import UTC, datetime, time, timedelta
from math import isfinite
from zoneinfo import ZoneInfo

from dat.observation import session

NY = ZoneInfo("America/New_York")
START = datetime(2027, 1, 4, tzinfo=NY)
END = START + timedelta(weeks=26)
PAIRS = {"MSTR": ("STRC", "BTC"), "BMNR": ("BMNP", "ETH")}
SIZE = 10_000
CHECKS = ("authorization", "cash", "legal", "common_depth", "preferred_depth")
TERMS = ("basic_low", "basic_high", "awards", "warrants", "convert_shares", "debt",
         "other_preferences", "reserve", "preferred_count", "preference", "annual_rate")


def instant(value):
    stamp = datetime.fromisoformat(value)
    if stamp.tzinfo is None:
        raise ValueError("Timestamp requires an offset")
    return stamp.astimezone(UTC)


def close(day):
    # No scheduled early closes in the protocol window, including July 6 and 7.
    while session(day.isoformat()) != day.isoformat():
        day += timedelta(days=1)
    return datetime.combine(day, time(16), NY).astimezone(UTC)


def schedule(accepted):
    stamp = instant(accepted)
    first = close(stamp.astimezone(NY).date())
    if first <= stamp:
        first = close(first.date() + timedelta(days=1))
    decision = datetime.combine(first.date() + timedelta(days=1), time(), UTC)
    return dict(exchange=first.isoformat(), crypto=decision.isoformat(),
                decision=decision.isoformat(), execution=close(decision.date()).isoformat())


def classify(records):
    seen = set()
    for r in sorted(records, key=lambda x: (instant(x["accepted"]), x["accession"])):
        key = r["firm"], r.get("period")
        if not START <= instant(r["accepted"]) < END:
            status = "outside"
        elif r["form"] == "8-K/A":
            status = "amendment"
        elif r.get("quarter_supplement"):
            status = "quarter supplement"
        elif not r.get("period"):
            status = "review filing"
        elif key in seen:
            status = "duplicate"
        else:
            seen.add(key)
            status = "eligible"
        yield dict(r, status=status)


def positive(value, zero=False):
    if type(value) not in (float, int) or not isfinite(value) or value < 0 or (not zero and not value):
        raise ValueError(f"Invalid numeric input {value!r}")
    return value


def validate(review, event):
    if review["accession"] != event["accession"] or review["filing_sha256"] != event["sha256"]:
        raise ValueError("Wrong filing")
    if instant(review["terms_as_of"]) > instant(event["decision"]):
        raise ValueError("Later information cannot enter the primary balance")
    for field in TERMS:
        positive(review[field], field not in ("basic_low", "basic_high", "preference"))
    if review["basic_low"] > review["basic_high"] or review["annual_rate"] > 1:
        raise ValueError("Check share range or decimal dividend rate")
    for field in ("terms_source", "conversion_conditions", "share_basis"):
        if not isinstance(review[field], str) or not review[field].strip():
            raise ValueError(field)
    for field in CHECKS:
        if review[field] not in ("pass", "fail", "unknown"):
            raise ValueError(field)
        if review[field] != "unknown" and not review["evidence"].get(field, "").strip():
            raise ValueError(f"Missing evidence for {field}")
    if any(review[k] != "unknown" for k in CHECKS[-2:]):
        if instant(review["depth_at"]) != instant(event["execution"]):
            raise ValueError("Depth must be for the execution close")


def evaluate(event, review, prices):
    """Terms are USD and actual shares, after applying conversions at the decision close."""
    if not review:
        return {"result": "indeterminate", "missing": ["terms"]}
    validate(review, event)
    missing = [k for k in ("coin", "common", "preferred") if k not in prices]
    if missing:
        return {"result": "indeterminate", "missing": missing}
    coin = positive(prices["coin"])
    retire = event["firm"] == "MSTR"
    preference = review["preference"]
    assets = (positive(event["coins"]) * coin + review["reserve"] - review["debt"]
              - review["other_preferences"] - review["preferred_count"] * preference)
    extra = sum(review[k] for k in ("awards", "warrants", "convert_shares"))
    shares = [review[k] + extra for k in ("basic_low", "basic_high")]
    if assets <= 0:
        return {"result": "indeterminate", "missing": ["positive net backing"]}
    line = [preference * positive(prices["common"]) * n / assets for n in shares]
    q = positive(prices["preferred"])
    signals = [q < x if retire else q > x for x in line]
    out = dict(gross_line=line, hold=[assets / n / coin for n in shares])
    if not all(signals):
        return dict(out, result="indeterminate" if any(signals) else "no signal")
    blocked = [k for k in CHECKS if review[k] == "fail"]
    if retire and review["preferred_count"] < SIZE:
        blocked.append("insufficient preferred")
    missing = [k for k in CHECKS if review[k] == "unknown"]
    missing += [k for k in ("next_common", "next_preferred") if k not in prices]
    if blocked or missing:
        return dict(out, result="blocked" if blocked else "unresolved", blocked=blocked, missing=missing)
    ratio = SIZE * positive(prices["next_preferred"]) / positive(prices["next_common"])

    def scenario(days, costs):
        factor = (1 - .01 * costs) * (1 - .005 * costs) / (1 + .005 * costs)
        delta = ratio / factor if retire else -ratio * factor
        claim = SIZE * preference * (1 + review["annual_rate"] * days / 365)
        if shares[0] + delta <= 0:
            return {"capacity": False}
        after = [(assets + (claim if retire else -claim)) / (n + delta) / coin for n in shares]
        return dict(net_coins=after, bp=[(a / b - 1) * 1e4 for a, b in zip(after, out["hold"])])

    variants = {name: scenario(days, costs) for name, days, costs in (
        ("primary", 365, 1), ("zero_days", 0, 1), ("90_days", 90, 1),
        ("half_cost", 365, .5), ("double_cost", 365, 2))}
    bp = variants["primary"].get("bp")
    result = ("blocked" if not bp else "positive" if min(bp) > 0 else
              "nonpositive" if max(bp) <= 0 else "unresolved")
    return dict(out, result=result, scenarios=variants)


def summary(rows):
    counts = Counter(r["result"] for r in rows)
    n = sum(counts[k] for k in ("positive", "nonpositive", "blocked", "unresolved"))
    wins, unknown = counts["positive"], counts["unresolved"]
    return dict(counts=dict(counts), numerator=wins, denominator=n,
                unresolved_fraction=unknown / n if n else None,
                bounds=[wins / n, (wins + unknown) / n] if n else None)
