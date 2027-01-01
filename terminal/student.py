"""Build the student lab from the two public weekly tables, without a terminal database."""
import argparse
import csv
from decimal import Decimal
import io
from pathlib import Path

from . import share

ISSUERS = {"MSTR": ("Strategy", "BTC"), "BMNR": ("BitMine", "ETH"), "SBET": ("SharpLink", "ETH")}


def records(path, date):
    if path.resolve() != path.absolute():
        raise ValueError("Linked data path")
    rows = {}
    with path.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream):
            key = row["firm"], row[date]
            if key in rows or key[0] not in ISSUERS:
                raise ValueError(f"Duplicate or unknown observation {key}")
            rows[key] = row
    return rows


def series(data):
    balances = records(data / "balances.csv", "date")
    prices = records(data / "weekly.csv", "week_end")
    if not balances or balances.keys() != prices.keys():
        raise ValueError("Unmatched weekly observations")
    out = io.StringIO(newline="")
    writer = csv.writer(out)
    writer.writerow(share.FIELDS.split(","))
    for firm, day in sorted(balances):
        b, w = balances[firm, day], prices[firm, day]
        units, shares, cash, debt, pref, token, stock = map(Decimal, (
            b["coins"], b["shares_diluted"], b["usd_reserve"], b["debt"], b["pref_notional"],
            w["p"], w["s"],
        ))
        values = units, shares, token, stock, cash, debt, pref
        if any(not x.is_finite() or not 0 <= x <= 2**53 - 1 for x in values) or min(shares, token, stock) <= 0:
            raise ValueError(f"Invalid amount for {firm} {day}")
        # Reconcile the viewer's equity residual to the published net coins per share.
        net = (units + (cash - debt - pref) / token) / shares
        if abs(net - Decimal(w["n"])) > Decimal("1e-10"):
            raise ValueError(f"Net coins per share mismatch for {firm} {day}")
        source = f"Close {w['price_date']} | {b['source']}"
        writer.writerow([firm, *ISSUERS[firm], day, *(format(x, ".12f") for x in values), source])
    return out.getvalue()


def render(*, weekly=False):
    return share.render(student=True, weekly=series(share.ROOT / "data") if weekly else None)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--weekly", action="store_true", help="Include local weekly records for personal study")
    args = parser.parse_args()
    page = render(weekly=args.weekly)
    with args.destination.open("xb") as output:
        output.write(page)
