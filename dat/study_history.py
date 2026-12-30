"""Reconstruct the last 26 complete weeks of December 29, 2026. Synthetic orders only."""
import csv
import gzip
import sqlite3
import json
import sys
from contextlib import closing
from datetime import datetime, timedelta
from decimal import Decimal as D
from pathlib import Path

from dat import engine, study_capture as capture
from dat.playbook import RATES
from dat.study import NY, PAIRS, SIZE, instant, schedule
from dat.study_verify import filing_checks, require

START = datetime(2026, 6, 29, tzinfo=NY)
END = START + timedelta(weeks=26)
CASES = {"primary": (365, "1"), "no_dividends": (0, "1"), "90_days": (90, "1"),
         "half_cost": (365, ".5"), "double_cost": (365, "2")}
BASIS = "Retrospective, synthetic orders, reconstructed balances, execution unverified"


def model(firm, net_usd, shares, coin, common, preferred, days, multiplier):
    """Reprice the same balance. No assumed order enters the live evidence store."""
    assets, count, p, s, q = map(lambda x: D(str(x)), (net_usd, shares, coin, common, preferred))
    require(min(assets, count, p, s, q) > 0, "invalid balance or price")
    cost = D(multiplier)
    issuance, impact = D(".01") * cost, D(".005") * cost
    claim = SIZE * D(100) * (1 + D(str(RATES[firm][PAIRS[firm][0]])) * days / 365)
    if firm == "MSTR":
        cash_needed = SIZE * q * (1 + impact)
        change = cash_needed / (s * (1 - impact) * (1 - issuance))
        after = assets + claim
    else:
        proceeds = SIZE * q * (1 - impact) * (1 - issuance)
        change = -proceeds / (s * (1 + impact))
        after = assets - claim
    require(count + change > 0 and after > 0, "capacity exceeded")
    hold = assets / count / p
    trade = after / (count + change) / p
    return float(hold), float(trade), float((trade / hold - 1) * 10000)


def replay(source, data, db):
    prices = {(r["ticker"], r["date"]): float(r["close"]) for r in engine.read(str(data / "prices.csv"))}
    for firm, (pref, coin) in PAIRS.items():
        balances, weekly, stated, actions = engine.load(str(data), firm)
        states = engine.states(firm, balances, weekly, stated, actions)
        cik = capture.CIKS[firm]
        index = (source / (firm + ".json")).read_bytes()
        recent = json.loads(index)["filings"]["recent"]
        db.execute("INSERT OR IGNORE INTO raw VALUES (?,?)", (capture.digest(index), gzip.compress(index)))
        ledger = {}
        for st in stated:
            key = st["filing_url"].split("/")[-2]
            if key not in ledger or ledger[key]["week_end"] < st["week_end"]:
                ledger[key] = st
        weeks = set()
        for i, accession in enumerate(recent["accessionNumber"]):
            accepted = recent["acceptanceDateTime"][i]
            if recent["form"][i] != "8-K" or not START <= instant(accepted) < END:
                continue
            key = accession.replace("-", "")
            if key not in ledger:
                continue
            st = ledger[key]
            raw = (source / (accession + ".txt")).read_bytes()
            db.execute("INSERT OR IGNORE INTO raw VALUES (?,?)", (capture.digest(raw), gzip.compress(raw)))
            event = dict(firm=firm, accession=accession, index=capture.digest(index),
                         url=st["filing_url"], filed=st["filed"], form="8-K", accepted=accepted,
                         sha256=capture.digest(raw), **schedule(accepted))
            parsed = capture.releases(firm, event, raw)
            event.update(max(parsed, key=lambda r: r["period"]))
            filing_checks(db, event, [], cik, capture.releases, instant(event["decision"]))
            week = event["period"]
            require(week == st["week_end"] and event["coins"] == float(st["coins"]), "ledger mismatch")
            require(float(event["reported_reserve"]) == float(st["usd_reserve"]), "reserve mismatch")
            require(float(event.get("reported_cash") or 0) == float(st.get("usd_cash") or 0),
                    "cash mismatch")
            slot = (instant(accepted).astimezone(NY).date() - START.date()).days // 7
            require(slot not in weeks, "duplicate weekly release")
            weeks.add(slot)
            day, fill = event["exchange"][:10], event["execution"][:10]
            p, s, q = [prices[t, day] for t in (coin, firm, pref)]
            sn, qn = prices[firm, fill], prices[pref, fill]
            state = dict(states[week], p=p, s=s)
            net = engine.state_net(state)
            assets, count = net["net_reserve_usd"], net["S"]
            line = 100 * s * count / assets
            signal = q < line if firm == "MSTR" else q > line
            if firm == "MSTR":
                require(state["prefs"][pref] >= SIZE * 100, "insufficient preferred")
            row = dict(basis=BASIS, firm=firm, week=slot + 1, balance_date=week,
                       accession=accession, filing=st["filing_url"], sha256=event["sha256"],
                       accepted_utc=accepted, close_utc=event["exchange"], decision_utc=event["decision"],
                       execution_utc=event["execution"], coins=state["C"], usd_assets=state["R"],
                       debt=net["D"], claims=net["F"], net_assets_usd=assets, shares=count,
                       annual_rate=RATES[firm][pref], coin_price=p, common=s, preferred=q,
                       gross_threshold=line, signal=signal, next_common=sn, next_preferred=qn,
                       hold=net["n"], scenario=net["n"], feasibility="unresolved" if signal else "no signal")
            for name, (days, cost) in CASES.items():
                if signal:
                    hold, trade, bp = model(firm, assets, count, p, sn, qn, days, cost)
                    require(abs(hold / net["n"] - 1) < 1e-12, "hold mismatch")
                    if name == "primary":
                        row["scenario"] = trade
                    row[name + "_bp"] = bp
                else:
                    row[name + "_bp"] = None
            yield row
        require(weeks == set(range(26)), "incomplete weekly coverage")


def main(source, out, data=Path("data")):
    out.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("CREATE TABLE raw(hash TEXT PRIMARY KEY, body BLOB)")
        rows = sorted(replay(source, data, db), key=lambda r: (r["firm"], r["week"]))
    with (out / "replay.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    results = {"basis": BASIS}
    for firm in PAIRS:
        signals = [r for r in rows if r["firm"] == firm and r["signal"]]
        results[firm] = dict(releases=sum(r["firm"] == firm for r in rows), gross=len(signals),
                             positive={k: sum(r[k + "_bp"] > 0 for r in signals) for k in CASES},
                             unresolved=len(signals), confirmed_feasible=None)
    (out / "summary.json").write_text(json.dumps(results, indent=2) + "\n")
    print(results)


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
