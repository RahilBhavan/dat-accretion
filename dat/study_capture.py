"""Private point-in-time collection for docs/research-protocol.md."""
import argparse
import gzip
import hashlib
import json
import os
import re
import sqlite3
import subprocess
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path

from dat import edgar, parse_bmnr, parse_mstr, study_verify as audit
from dat.observation import session
from dat.study import (CHECKS, END, NY, PAIRS, START, TERMS, classify, close, evaluate,
                       instant, positive, schedule, summary, validate)

HOME = Path.home() / ".local/share/dat-accretion/study-2027"
CIKS = {"MSTR": 1050446, "BMNR": 1829311}
COINS = {"BTC": "bitcoin", "ETH": "ethereum"}
TICKERS = ("MSTR", "STRC", "BMNR", "BMNP", "BTC", "ETH")
ROOT = Path(__file__).resolve().parents[1]


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def version():
    files = [ROOT / "dat" / (name + ".py") for name in
             ("study", "study_capture", "study_verify", "observation", "edgar", "parse_mstr", "parse_bmnr")]
    files += [ROOT / "docs/research-protocol.md"]
    return digest(b"".join(p.read_bytes() for p in files))


def connect(home):
    home.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(home / "archive.sqlite", timeout=30)
    db.executescript("""
    CREATE TABLE IF NOT EXISTS raw(hash TEXT PRIMARY KEY, body BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY, kind TEXT, key TEXT,
        observed TEXT, hash TEXT, value TEXT, version TEXT);
    CREATE INDEX IF NOT EXISTS lookup ON records(kind,key);
    """)
    return db


def save(db, kind, key, body, value, observed):
    h = digest(body)
    with db:
        db.execute("INSERT OR IGNORE INTO raw VALUES(?,?)", (h, gzip.compress(body, mtime=0)))
        db.execute("INSERT INTO records(kind,key,observed,hash,value,version) VALUES(?,?,?,?,?,?)",
                   (kind, key, observed.isoformat(), h, json.dumps(value), version()))
    return h


def records(db, kind):
    for key, stamp, h, val, code in db.execute(
            "SELECT key,observed,hash,value,version FROM records WHERE kind=? ORDER BY id", (kind,)):
        yield dict(json.loads(val), key=key, observed=stamp, sha256=h, version=code)


def market_url(symbol):
    if symbol in COINS:
        return (f"https://api.coingecko.com/api/v3/coins/{COINS[symbol]}/market_chart"
                "?vs_currency=usd&days=100&interval=daily")
    return f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1mo&interval=1d"


def bars(symbol, body, now):
    data = json.loads(body)
    if symbol in COINS:
        points = [(datetime.fromtimestamp(t / 1000, UTC), v) for t, v in data["prices"]]
    else:
        r = data["chart"]["result"][0]
        meta = r["meta"]
        if (meta["symbol"], meta["currency"], meta["exchangeTimezoneName"]) != (
                symbol, "USD", "America/New_York"):
            raise ValueError("Wrong instrument, currency or time zone")
        points = [(datetime.fromtimestamp(t, UTC), v) for t, v in zip(
            r["timestamp"], r["indicators"]["quote"][0]["close"], strict=True)]
    result = {}
    for stamp, value in points:
        if value is None or stamp > now:
            continue
        if symbol in COINS:
            if stamp.time() != datetime.min.time():
                continue
            day = stamp.date() - timedelta(days=1)
        else:
            day = stamp.astimezone(NY).date()
            if session(day.isoformat()) != day.isoformat() or now < close(day) + timedelta(minutes=30):
                continue
        key = day.isoformat()
        if key in result:
            raise ValueError(f"Ambiguous {symbol} close on {day}")
        result[key] = dict(price=positive(value), source_timestamp=stamp.isoformat(), currency="USD")
    return result


def releases(firm, filing, body):
    text = body.decode("utf-8", errors="replace")
    if filing["accession"] not in text[:512] or "</SEC-DOCUMENT>" not in text:
        raise ValueError("Incomplete or wrong SEC submission")
    result = []
    for doc in text.split("<DOCUMENT>")[1:]:
        kind = re.search(r"<TYPE>([^\r\n]+)", doc)
        name = re.search(r"<FILENAME>([^\r\n]+)", doc)
        if not kind or not name or not kind[1].startswith(("8-K", "EX-99")):
            continue
        url = filing["url"].rsplit("/", 1)[0] + "/" + name[1].strip()
        html = doc.split("<TEXT>", 1)[1].split("</TEXT>", 1)[0]
        try:
            if firm == "MSTR":
                actions, stated = parse_mstr.parse(html, dict(filing, url=url))
                for r in stated:
                    result.append(dict(period=r["week_end"], coins=float(r["coins"]),
                                       reported_reserve=r["usd_reserve"], reported_cash=r["usd_cash"],
                                       document=url, actions=actions))
            elif kind[1].startswith("EX-99"):
                r = parse_bmnr.parse(html, filing, url)
                result.append(dict(period=r["week_end"], coins=float(r["coins"]),
                                   reported_reserve=str(r["cash"]), document=url,
                                   release=json.loads(json.dumps(r, default=str))))
        except parse_mstr.Skip:
            continue
    return result


def collect(db, get=edgar.client.get):
    errors = []
    now = datetime.now(UTC)
    if now >= END + timedelta(days=10):
        return []
    done = {r["key"] for r in records(db, "filing")}
    done.update(r["key"] for r in records(db, "terms"))
    for firm, cik in CIKS.items():
        url = f"https://data.sec.gov/submissions/CIK{cik:010d}.json"
        try:
            body = get(url)
            data = json.loads(body)
            if int(data["cik"]) != cik:
                raise ValueError("Wrong registrant")
            recent = data["filings"]["recent"]
            if not recent["form"]:
                raise ValueError("Empty submissions")
            index = save(db, "index", firm, body, dict(url=url), datetime.now(UTC))
            anchored = False
            for i, form in enumerate(recent["form"]):
                acc = recent["accessionNumber"][i]
                accepted = instant(recent["acceptanceDateTime"][i])
                # Keep the actual statements, including the last pre-study anchor.
                anchor = form in ("10-Q", "10-K") and accepted < START and not anchored
                anchored |= anchor
                if anchor or (form in ("10-Q", "10-K", "10-Q/A", "10-K/A", "424B5", "424B3")
                              and accepted >= START):
                    if acc not in done:
                        doc = recent["primaryDocument"][i]
                        url = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}/{doc}"
                        try:
                            raw = get(url)
                            if b"<html" not in raw.lower() or b"</html>" not in raw.lower():
                                raise ValueError("Incomplete statement")
                            save(db, "terms", acc, raw, dict(firm=firm, form=form, index=index,
                                 accepted=accepted.isoformat(), url=url), datetime.now(UTC))
                        except Exception as exc:
                            errors.append(f"{acc}: {exc}")
                    continue
                if (form not in ("8-K", "8-K/A") or acc in done or
                        not START - timedelta(days=8) <= accepted < END + timedelta(days=10)):
                    continue
                url = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}/{acc}.txt"
                filing = dict(firm=firm, accession=acc, form=form, url=url, index=index,
                              accepted=accepted.isoformat(), filed=recent["filingDate"][i])
                try:
                    raw = get(url)
                    try:
                        rows = releases(firm, filing, raw)
                    except Exception as exc:
                        save(db, "parse_error", acc, raw, dict(filing, error=str(exc)), datetime.now(UTC))
                        raise
                    save(db, "filing", acc, raw, dict(filing, rows=rows), datetime.now(UTC))
                except Exception as exc:
                    errors.append(f"{acc}: {exc}")
        except Exception as exc:
            errors.append(f"{firm}: {exc}")
    # Poll all instruments even on SEC errors. A missed filing may be recovered later.
    for symbol in TICKERS:
        try:
            url = market_url(symbol)
            body = get(url)
            observed = datetime.now(UTC)
            points = bars(symbol, body, observed)
            save(db, "market", symbol, body, dict(url=url, bars=points), observed)
            day = observed.date() - timedelta(days=1)
            if symbol not in COINS:
                day = observed.astimezone(NY).date()
                if observed < close(day) + timedelta(minutes=30):
                    day -= timedelta(days=1)
                expected = session(day.isoformat())
            else:
                expected = day.isoformat()
            if expected not in points:
                raise ValueError(f"Missing completed close {expected}")
        except Exception as exc:
            errors.append(f"{symbol}: {exc}")
    save(db, "run", now.isoformat(), json.dumps(errors).encode(), dict(errors=errors), datetime.now(UTC))
    return errors


def events(db):
    filings = []
    for record in records(db, "filing"):
        rows = record.pop("rows") or [{}]
        # Some releases report an additional quarter boundary inside the weekly span.
        # Keep that balance in the raw filing, never count it as a second weekly order.
        latest = max((r.get("period", "") for r in rows))
        for row in rows:
            period = row.get("period", "")
            extra = period < latest and period.endswith(("-03-31", "-06-30", "-09-30", "-12-31"))
            filings.append(dict(record, **row, quarter_supplement=extra, **schedule(record["accepted"])))
    return list(classify(filings))


def quote_index(db):
    index = {}
    for record in records(db, "market"):
        for day, bar in record["bars"].items():
            key = record["key"], day
            # The first completed observation is immutable. Later pulls stay in the archive.
            index.setdefault(key, dict(bar, observed=record["observed"], sha256=record["sha256"]))
    return index


def attach(event, index):
    firm = event["firm"]
    pref, coin = PAIRS[firm]
    decision = instant(event["exchange"]).date().isoformat()
    execution = instant(event["execution"]).date().isoformat()
    requested = dict(common=(firm, decision), preferred=(pref, decision), coin=(coin, decision),
                     next_common=(firm, execution), next_preferred=(pref, execution))
    return {name: dict(index[key], symbol=key[0], session=key[1])
            for name, key in requested.items() if key in index}


def template(event):
    return dict(accession=event["accession"], filing_sha256=event["sha256"],
                terms_as_of=event["decision"], terms_source="", conversion_conditions="",
                share_basis="", depth_at=None, evidence={}, files={}, **dict.fromkeys(TERMS),
                **dict.fromkeys(CHECKS, "unknown"))


def review(db, path):
    raw = path.read_bytes()
    value = json.loads(raw)
    key = value["accession"]
    selected = [e for e in events(db) if e["accession"] == key and e["status"] == "eligible"]
    if len(selected) != 1:
        raise ValueError("Expected one eligible release for this accession")
    event = selected[0]
    now = datetime.now(UTC)
    if now < instant(event["decision"]):
        raise ValueError("Wait until decision time")
    validate(value, event)
    if now < instant(event["execution"]) and any(value[k] != "unknown" for k in CHECKS[-2:]):
        raise ValueError("Execution depth is not yet observable")
    # Attach the actual supporting files to each review, including depth when asserted.
    attachments = {}
    required = {"terms_source"} | {k for k in CHECKS if value[k] != "unknown"}
    for field in sorted(required):
        source = path.parent / value["files"][field]
        body = source.read_bytes()
        if not body:
            raise ValueError(f"Empty evidence for {field}")
        attachments[field] = save(db, "evidence", key, body, dict(field=field), now)
    value["evidence_sha256"] = attachments
    # Preserve first review. A correction is a separate sensitivity.
    if now < instant(event["execution"]):
        kind = "balance"
    else:
        kind = "review"
    if any(r["key"] == key for r in records(db, kind)):
        kind = "revision"
    frozen = next((r for r in records(db, "balance") if r["key"] == key), None)
    immutable = (*TERMS, "terms_source", "terms_as_of", "conversion_conditions", "share_basis")
    if kind == "review" and not frozen:
        kind = "revision"
    if frozen and (any(frozen[k] != value[k] for k in immutable) or
                   frozen["evidence_sha256"]["terms_source"] != attachments["terms_source"]):
        kind = "revision"
    return kind, save(db, kind, key, raw, value, now)


def checked_quotes(db, quotes):
    for point in quotes.values():
        symbol = point["symbol"]
        h = point["sha256"]
        observed = instant(point["observed"])
        expected = bars(symbol, audit.raw(db, h), observed).get(point["session"])
        audit.require(expected and all(point[k] == v for k, v in expected.items()),
                      f"{symbol} price replay mismatch")


def seal(db, kind, key, obj, now):
    body = json.dumps(obj, sort_keys=True, allow_nan=False).encode()
    return save(db, kind, key, body, obj, now)


def archive_feed(db, event, packet, now):
    data, body, signature, trust = packet
    key = event["accession"]
    return {k: save(db, "evidence", key, v, dict(role=data["role"], part=k), now)
            for k, v in (("body", body), ("signature", signature), ("signers", trust))}


def automate(db, home, now):
    """Run on collection only. Replaying a report cannot admit late evidence."""
    index = quote_index(db)
    statements = list(records(db, "terms"))
    known = {kind: {r["key"]: r for r in records(db, kind)}
             for kind in ("packet", "balance", "review", "screen", "controls", "depth")}
    all_events = events(db)
    for event in all_events:
        if event["status"] not in ("eligible", "outside") or not event.get("period"):
            continue
        key = event["accession"]
        dry = event["status"] == "outside"
        screen = dict(rehearsal=dry, issues=[])
        decision, execution = instant(event["decision"]), instant(event["execution"])
        try:
            audit.require(re.fullmatch(r"\d{10}-\d{2}-\d{6}", key), "invalid accession")
            audit.require(sum(r["accession"] == key and r["status"] == "eligible"
                              for r in all_events) <= 1, "multiple weekly periods require review")
            packet = known["packet"].get(key)
            if packet:
                original = json.loads(audit.raw(db, packet["sha256"]))
                audit.require(all(packet[k] == original[k] for k in ("filing", "quotes", "decision"))
                              and event["sha256"] == packet["filing"]["filing_sha256"]
                              and event["coins"] == packet["filing"]["coins"]
                              and event["decision"] == packet["decision"],
                              "frozen evidence mismatch")
                screen["filing"] = packet["filing"]
                screen["packet_sha256"] = packet["sha256"]
            else:
                screen["filing"] = audit.filing_checks(db, event, statements, CIKS[event["firm"]],
                                                       releases, now)
            quotes = attach(event, index)
            checked_quotes(db, quotes)
            screen["matched_quotes"] = sorted(quotes)
            before = {k: quotes[k] for k in ("common", "preferred", "coin") if k in quotes}
            if not dry and now >= decision and not packet:
                audit.require(instant(event["observed"]) < execution and all(
                    instant(v["observed"]) < execution for v in before.values()), "late primary evidence")
                audit.require(now < execution, "decision evidence missed the freeze deadline")
                audit.require(len(before) == 3, "waiting for exact decision prices")
                screen["packet_sha256"] = seal(db, "packet", key,
                    dict(filing=screen["filing"], quotes=before, decision=event["decision"]), now)
            if packet:
                audit.require(before == packet["quotes"], "decision price vintage changed")
            if "next_common" in quotes and "next_preferred" in quotes:
                screen["legs"] = audit.order(event, {k: v["price"] for k, v in quotes.items()})
            screen["sources_matched"] = True
            if not dry and now >= decision:
                frozen = known["balance"].get(key)
                if not frozen and now < execution:
                    source = audit.signed(home, event, "terms")
                    if source:
                        value = audit.balance(event, source[0], template)
                        proof = archive_feed(db, event, source, now)
                        value.update(origin="authenticated feed", proof=proof,
                                     evidence_sha256={"terms_source": proof["body"]})
                        seal(db, "balance", key, value, now)
                        frozen = value
                if not frozen:
                    screen["issues"].append("current capital structure and binding terms unverified")
                elif (now >= execution and key not in known["review"] and
                      evaluate(event, frozen, {k: v["price"] for k, v in quotes.items()})["result"]
                      not in ("no signal", "blocked")):
                    audit.require("legs" in screen, "waiting for execution prices")
                    result = dict(frozen, evidence=dict(frozen["evidence"]),
                                  evidence_sha256=dict(frozen["evidence_sha256"]))
                    for role in ("controls", "depth"):
                        prior = known[role].get(key)
                        if not prior:
                            source = audit.signed(home, event, role)
                            if not source:
                                screen["issues"].append("missing " + role + " evidence")
                                continue
                            checks = audit.execution(event, source[0], screen["legs"])
                            proof = archive_feed(db, event, source, now)
                            prior = dict(checks=checks, proof=proof, source=source[0]["source"],
                                         legs=screen["legs"], execution=event["execution"])
                            seal(db, role, key, prior, now)
                        audit.require(prior["legs"] == screen["legs"], "order changed")
                        for name, outcome in prior["checks"].items():
                            audit.require(result[name] in ("unknown", outcome), "conflicting " + name)
                            result[name] = outcome
                            result["evidence"][name] = prior["source"]
                            result["evidence_sha256"][name] = prior["proof"]["body"]
                    if not screen["issues"] or any(result[k] == "fail" for k in CHECKS):
                        screen["issues"] = []
                        for field in ("observed", "key", "version", "sha256"):
                            result.pop(field, None)
                        result.update(depth_at=event["execution"], origin="authenticated execution")
                        validate(result, event)
                        seal(db, "review", key, result, now)
        except (ValueError, OSError, KeyError, IndexError, TypeError, OverflowError,
                subprocess.SubprocessError) as exc:
            screen["issues"].append(str(exc))
            screen["rejected"] = True
        previous = known["screen"].get(key, {})
        if previous.get("screen") != screen:
            seal(db, "screen", key, dict(screen=screen), now)


def report(db, now):
    screens = {r["key"]: r["screen"] for r in records(db, "screen")}
    index = quote_index(db)
    balances = {r["key"]: r for r in records(db, "balance")}
    reviews = {**balances, **{r["key"]: r for r in records(db, "review")}}
    for role in ("depth", "controls"):
        for verified in records(db, role):
            key = verified["key"]
            if key in balances and reviews[key].get("sha256") == balances[key]["sha256"]:
                # Do not report a known failed check as unknown while awaiting the other feed.
                current = dict(reviews[key], evidence=dict(reviews[key]["evidence"]))
                for name, outcome in verified["checks"].items():
                    if current[name] == "unknown":
                        current[name] = outcome
                        current["evidence"][name] = verified["source"]
                if role == "depth":
                    current["depth_at"] = verified["execution"]
                reviews[key] = current
    rows = []
    for e in events(db):
        e["verification"] = screens.get(e["accession"])
        if e["status"] != "eligible":
            rows.append(dict(e, result=e["status"]))
            continue
        quotes = attach(e, index)
        prices = {k: v["price"] for k, v in quotes.items()}
        entry = reviews.get(e["accession"])
        details = evaluate(e, entry, prices)
        if any(instant(v["observed"]) >= instant(e["execution"]) for k, v in quotes.items()
               if not k.startswith("next_")) or instant(e["observed"]) >= instant(e["execution"]):
            details = dict(result="indeterminate", missing=["pre-execution evidence"])
        if e["verification"] and e["verification"].get("rejected") and not e["verification"].get("sources_matched"):
            details = dict(result="indeterminate", missing=e["verification"]["issues"])
        rows.append(dict(e, quotes=quotes, balance_frozen=e["accession"] in balances,
                         review=entry or template(e), **details))
    runs = list(records(db, "run"))
    last = runs[-1] if runs else None
    problems = list(last["errors"]) if last else ["No collection"]
    if last and now - instant(last["observed"]) > timedelta(hours=9) and now < END + timedelta(days=10):
        problems.append("Stale collection")
    weeks = []
    for i in range(26):
        start = START + timedelta(weeks=i)
        stop = start + timedelta(weeks=1)
        if now < stop:
            break
        for firm in PAIRS:
            if not any(r["firm"] == firm and r["status"] == "eligible" and
                       start <= instant(r["accepted"]) < stop for r in rows):
                weeks.append([firm, start.date().isoformat()])
    pending = []
    for r in rows:
        check = r.get("verification")
        if r["status"] == "eligible" and check and check.get("issues") and (
                not r["balance_frozen"] or r["result"] in ("unresolved", "indeterminate")):
            pending.append([r["accession"], *check["issues"]])
            continue
        if r["status"] == "review filing":
            pending.append([r["accession"], "check unclassified filing"])
        if r["status"] != "eligible" or now < instant(r["decision"]):
            continue
        if now < instant(r["execution"]):
            if not r["balance_frozen"]:
                pending.append([r["accession"], "freeze terms before " + r["execution"]])
        elif r["result"] in ("unresolved", "indeterminate"):
            pending.append([r["accession"], r["result"]])
    latest = {symbol: max((day for ticker, day in index if ticker == symbol), default=None)
              for symbol in TICKERS}
    return dict(as_of=now.isoformat(), calculation_sha256=version(), latest_run=last, pending=pending,
                verification_coverage=dict(checked=len(screens), rehearsals=sum(
                    bool(v["rehearsal"]) for v in screens.values()), rejected=sum(
                    bool(v.get("rejected")) for v in screens.values())),
                last_complete_session=latest,
                start=START.isoformat(), exclusive_end=END.isoformat(), problems=problems,
                weeks_to_check=weeks, events=rows, revisions=list(records(db, "revision")),
                statements=list(records(db, "terms")),
                by_issuer={f: summary([r for r in rows if r["firm"] == f and r["status"] != "outside"])
                           for f in PAIRS})


def verify(db):
    if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
        raise ValueError("Archive integrity failure")
    for h, blob in db.execute("SELECT hash,body FROM raw"):
        if digest(gzip.decompress(blob)) != h:
            raise ValueError("Damaged raw input " + h)
    if db.execute("SELECT hash FROM records EXCEPT SELECT hash FROM raw").fetchone():
        raise ValueError("Missing input")


def notice(home, result):
    # Best effort only. The persistent report and service exit status are authoritative.
    alerts = result["problems"] + result["pending"] + result["weeks_to_check"]
    state = home / "notified.json"
    message = json.dumps(alerts)
    if alerts and (not state.exists() or state.read_text() != message):
        try:
            subprocess.run(["notify-send", "DAT study needs review", message[:500]],
                           check=True, timeout=10)
        except (OSError, subprocess.SubprocessError):
            return
    state.write_text(message)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["collect", "report", "review", "verify", "backup", "extract"])
    parser.add_argument("file", nargs="?", type=Path)
    parser.add_argument("--home", type=Path, default=HOME)
    args = parser.parse_args()
    with closing(connect(args.home)) as db:
        if args.command == "extract":
            if not args.file:
                parser.error("extract requires a SHA-256")
            h = str(args.file)
            row = db.execute("SELECT body FROM raw WHERE hash=?", (h,)).fetchone()
            if not row or digest(raw := gzip.decompress(row[0])) != h:
                raise ValueError("Missing or damaged attachment")
            with (args.home / h).open("xb") as output:
                output.write(raw)
            print(args.home / h)
            return
        if args.command == "review":
            if not args.file:
                parser.error("review requires an input file")
            print(*review(db, args.file))
        if args.command == "collect":
            if datetime.now(UTC) >= END + timedelta(days=10):
                print("Collection window closed")
                return
            collect(db)
            automate(db, args.home, datetime.now(UTC))
        if args.command in ("verify", "backup"):
            verify(db)
            if args.command == "backup":
                dest = args.home / "snapshot.tmp"
                with closing(sqlite3.connect(dest)) as copy:
                    db.backup(copy)
                    verify(copy)
                dest.replace(args.home / "snapshot.sqlite")
        result = report(db, datetime.now(UTC))
        tmp = args.home / f"report-{os.getpid()}.tmp"
        tmp.write_text(json.dumps(result, indent=2, allow_nan=False) + "\n")
        tmp.replace(args.home / "report.json")
        print(json.dumps({k: result[k] for k in ("as_of", "problems", "pending", "weeks_to_check", "by_issuer")}))
        if args.command == "collect":
            notice(args.home, result)
        if result["problems"]:
            raise SystemExit(1)


if __name__ == "__main__":
    main()
