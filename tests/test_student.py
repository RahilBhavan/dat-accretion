"""Check the public filing-to-lab path independently of the private terminal."""
import base64
import csv
import hashlib
import io
import re
import shutil

import pytest

from terminal import share, student


def test_student_data():
    data = share.ROOT / "data"
    rows = list(csv.DictReader(io.StringIO(student.series(data))))
    with (data / "weekly.csv").open() as stream:
        prices = {(r["firm"], r["week_end"]): r for r in csv.DictReader(stream)}
    assert len(rows) == len(prices)
    assert {r["key"] for r in rows} == student.ISSUERS.keys()
    for r in rows:
        w = prices.pop((r["key"], r["date"]))
        assert w["price_date"] in r["source"]
        nav = float(r["units"]) * float(r["token_usd"]) + float(r["cash_usd"])
        nav -= float(r["debt_usd"]) + float(r["preferred_usd"])
        assert nav / float(r["shares"]) / float(r["token_usd"]) == pytest.approx(float(w["n"]), abs=1e-10)


@pytest.mark.parametrize("fault", ["linked", "missing", "duplicate", "wrong"])
def test_invalid_tables(tmp_path, fault):
    for name in ("weekly.csv", "balances.csv"):
        shutil.copy(share.ROOT / "data" / name, tmp_path)
    path = tmp_path / "weekly.csv"
    lines = path.read_text().splitlines()
    if fault == "linked":
        path.unlink()
        path.symlink_to(share.ROOT / "data/weekly.csv")
    elif fault == "missing":
        path.write_text("\n".join(lines[:-1]))
    elif fault == "duplicate":
        path.write_text("\n".join(lines + lines[-1:]))
    else:
        lines[1] = lines[1].rsplit(",", 1)[0] + ",999"
        path.write_text("\n".join(lines))
    with pytest.raises(ValueError):
        student.series(tmp_path)


def test_offline_student_page(monkeypatch):
    monkeypatch.setenv("DAT_ARCHIVE", "secret-local-path")
    public = student.render()
    assert b"Student treasury lab" in public and b"Synthetic example" in public
    assert b"MSTR" not in public and b"BMNR" not in public and b"SBET" not in public
    assert b'id="weekly"' not in public
    html = student.render(weekly=True)
    assert b"secret-local-path" not in html
    assert b"connect-src 'none'" in html
    assert b"Student treasury lab" in html
    script, = re.findall(rb"<script>(.*?)</script>", html, re.S)
    assert b"script-src 'sha256-" + base64.b64encode(hashlib.sha256(script).digest()) + b"'" in html
    assert b"MSTR" in html and b"MSTR" not in share.render()
    assert b"@WEEKLY@" not in html


def test_student_changes_preserve_pinned_downloads():
    # Release bytes from the parent commit, before adding the student lesson.
    for legacy, digest in (
        (True, "fe69cda4d5884f689f1f27321cbff8801a4b1c2e3b53d1133c6096b57061d3e2"),
        (False, "9e7ad55a66a2e5095ac0c80a7a136b3e655bfc6ef23229dfcec3eb803dce72d0"),
    ):
        assert hashlib.sha256(share.render(legacy_v1=legacy)).hexdigest() == digest
