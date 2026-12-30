"""Evidence checks for the prospective study. Missing evidence is never permission."""
import gzip
import hashlib
import html
import json
import math
import re
import subprocess
import tempfile
from pathlib import Path

from dat.study import CHECKS, NY, PAIRS, SIZE, TERMS, instant, positive, validate


def require(condition, message):
    if not condition:
        raise ValueError(message)


def raw(db, h):
    row = db.execute("SELECT body FROM raw WHERE hash=?", (h,)).fetchone()
    require(row, "missing archived source")
    body = gzip.decompress(row[0])
    require(hashlib.sha256(body).hexdigest() == h, "source digest mismatch")
    return body


def cover(body, cik):
    """Match tagged cover shares to issuer and instant. Never roll them forward as current."""
    text = body.decode()
    contexts = dict(re.findall(r'<xbrli:context id="([^"]+)">(.*?)</xbrli:context>', text, re.S))
    facts = []
    for tag, value in re.findall(r'<ix:nonFraction\b([^>]*)>([^<]+)</ix:nonFraction>', text):
        attrs = dict(re.findall(r'(\w+)="([^"]*)"', tag))
        if attrs.get("name") != "dei:EntityCommonStockSharesOutstanding":
            continue
        context = contexts.get(attrs["contextRef"], "")
        issuer = re.search(r'<xbrli:identifier [^>]*>(\d+)</xbrli:identifier>', context)
        day = re.search(r'<xbrli:instant>([\d-]+)</xbrli:instant>', context)
        if (not issuer or int(issuer[1]) != cik or not day or attrs.get("scale", "0") != "0"
                or attrs.get("unitRef") != "shares" or "sign" in attrs):
            continue
        facts.append(dict(date=day[1], shares=int(value.replace(",", "")), context=attrs["contextRef"]))
    return facts


def filing_checks(db, event, statements, cik, parse, cutoff):
    acc = event["accession"]
    body = raw(db, event["sha256"])
    meta = json.loads(raw(db, event["index"]))
    recent = meta["filings"]["recent"]
    i = recent["accessionNumber"].index(acc)
    stamp = instant(event["accepted"])
    require(int(meta["cik"]) == cik and recent["form"][i] == event["form"] == "8-K"
            and instant(recent["acceptanceDateTime"][i]) == stamp
            and recent["filingDate"][i] == event["filed"], "submissions index mismatch")
    header = body.split(b"</SEC-HEADER>", 1)[0].decode()
    for label, expected in (("ACCESSION NUMBER:", acc), ("CONFORMED SUBMISSION TYPE:", "8-K"),
                            ("CENTRAL INDEX KEY:", f"{cik:010d}"),
                            ("<ACCEPTANCE-DATETIME>", stamp.astimezone(NY).strftime("%Y%m%d%H%M%S"))):
        require(re.search(re.escape(label) + r"[ \t]*" + re.escape(expected) + r"\s*$", header, re.M),
                "SEC header mismatch: " + label)
    rows = [r for r in parse(event["firm"], event, body) if r["period"] == event["period"]]
    require(len(rows) == 1 and all(event.get(k) == v for k, v in rows[0].items()
                                    if k != "reported_cash" or k in event),
            "holdings or transaction replay mismatch")
    require(event["period"] <= stamp.astimezone(NY).date().isoformat(), "future balance")
    out = dict(accession=acc, filing_sha256=event["sha256"], index_sha256=event["index"],
               period=event["period"], coins=positive(event["coins"]), document=event["document"],
               reported_reserve=event["reported_reserve"], reported_cash=rows[0].get("reported_cash"),
               status="matched")
    sources = [r for r in statements if r["firm"] == event["firm"] and
               instant(r["accepted"]) <= instant(event["decision"]) and instant(r["observed"]) <= cutoff]
    out["statements"] = [r["sha256"] for r in sources]
    anchors = [s for s in sources if s["form"] in ("10-K", "10-Q")]
    if anchors:
        anchor = max(anchors, key=lambda r: instant(r["accepted"]))
        source = raw(db, anchor["sha256"])
        out["historical_cover"] = dict(url=anchor["url"], sha256=anchor["sha256"],
                                       facts=cover(source, cik))
        if event["firm"] == "BMNR":
            text = " ".join(html.unescape(re.sub("<[^>]*>", " ", source.decode())).split())
            terms = re.search(r"initial liquidation preference of \$([\d.]+) per share and carries "
                              r"cumulative dividends at an annual rate of ([\d.]+)%", text)
            if terms:
                out["historical_terms"] = dict(initial_preference=float(terms[1]),
                                                annual_rate=float(terms[2]) / 100)
    return out


def order(event, prices):
    """At the protocol's impact limit, size each leg in whole shares for the depth check."""
    retire = event["firm"] == "MSTR"
    common = positive(prices["next_common"])
    pref = positive(prices["next_preferred"])
    factor = .99 * .995 / 1.005
    units = SIZE * pref / common * (1 / factor if retire else factor)
    legs = {}
    for key, symbol, qty, price, buy in (
            ("common_depth", event["firm"], math.ceil(units), common, not retire),
            ("preferred_depth", PAIRS[event["firm"]][0], SIZE, pref, retire)):
        legs[key] = dict(symbol=symbol, side="buy" if buy else "sell", shares=qty,
                         limit_usd=price * (1.005 if buy else .995))
    return legs


def depth(record, leg):
    require(record["symbol"] == leg["symbol"] and record["side"] == leg["side"]
            and record["currency"] == "USD", "wrong depth instrument or direction")
    require(record["complete"] is True and record["executable"] is True, "incomplete book")
    # Aggregate, non-overlapping executable quantities at each distinct price.
    seen = set()
    count = 0
    for price, size in record["levels"]:
        positive(price)
        require(type(size) is int and size > 0 and price not in seen, "invalid book level")
        seen.add(price)
        if (price <= leg["limit_usd"] if leg["side"] == "buy" else price >= leg["limit_usd"]):
            count += size
    return "pass" if count >= leg["shares"] else "fail"


def signed(home, event, role):
    """Each feed has a separate, operator-provisioned OpenSSH allowed_signers file."""
    path = home / "incoming" / event["accession"] / (role + ".json")
    if not path.exists():
        return None
    policy = home / "trust" / (role + ".allowed_signers")
    require(policy.is_file(), "no trusted " + role + " signer")
    body, signature, trust = path.read_bytes(), Path(str(path) + ".sig").read_bytes(), policy.read_bytes()
    with tempfile.TemporaryDirectory(dir=home) as d:
        sig, keys = Path(d) / "sig", Path(d) / "keys"
        sig.write_bytes(signature)
        keys.write_bytes(trust)
        result = subprocess.run(["ssh-keygen", "-Y", "verify", "-f", str(keys), "-I",
                                 event["firm"] + "-" + role, "-n", "dat-study-" + role,
                                 "-s", str(sig)], input=body, capture_output=True, timeout=10)
        require(result.returncode == 0, "untrusted " + role + " signature")
    data = json.loads(body)
    require(data["firm"] == event["firm"] and data["accession"] == event["accession"]
            and data["filing_sha256"] == event["sha256"] and data["role"] == role
            and data["basis"] == "observed" and isinstance(data["source"], str)
            and data["source"].strip(), "wrong evidence scope")
    return data, body, signature, trust


def balance(event, data, template):
    require(instant(data["as_of"]) == instant(event["decision"]), "wrong terms vintage")
    require(data["binding_preference"] is True and data["period"] == event["period"],
            "unconfirmed preference or wrong balance")
    result = template(event)
    result.update({k: data[k] for k in (*TERMS, "conversion_conditions", "share_basis")})
    result["terms_source"] = data["source"]
    if event["reported_reserve"] not in (None, ""):
        assets = float(event["reported_reserve"]) + float(event.get("reported_cash") or 0)
        require(assets == result["reserve"], "reserve discrepancy")
    validate(result, event)
    return result


def execution(event, data, legs):
    require(instant(data["as_of"]) == instant(event["execution"]), "wrong execution instant")
    if data["role"] == "depth":
        return {k: depth(data[k], leg) for k, leg in legs.items()}
    require(data["role"] == "controls" and data["legs"] == legs, "wrong authorized order")
    require(all(type(data[k]) is bool for k in CHECKS[:3]), "unconfirmed control")
    return {k: "pass" if data[k] else "fail" for k in CHECKS[:3]}
