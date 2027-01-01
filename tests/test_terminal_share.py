"""Synthetic fixture checks for the offline release and its transport."""

import base64
import csv
import hashlib
import io
import re
from zipfile import ZipFile

import pytest

from terminal import share


def test_synthetic():
    rows = list(csv.DictReader(io.StringIO(share.synthetic())))
    assert len(rows) == 48
    assert len({(r["date"], r["key"]) for r in rows}) == 48
    assert all(r["key"].startswith("SYN") and r["source"] == "Synthetic example" for r in rows)


def test_reproducible_and_isolated(monkeypatch, tmp_path):
    private = tmp_path / "secret-archive"
    private.write_bytes(b"Not for distribution")
    monkeypatch.setenv("DAT_ARCHIVE", str(private))
    monkeypatch.setenv("DAT_ACCOUNTS", str(private))
    monkeypatch.setenv("DAT_STRIPE_KEY", "sk_test_synthetic_private")
    a, b = tmp_path / "a", tmp_path / "b"
    share.build(a)
    share.build(b)
    with pytest.raises(FileExistsError):
        share.build(a)
    assert (a / "SHA256SUMS").read_bytes() == (b / "SHA256SUMS").read_bytes()
    with ZipFile(a / "DAT-Research.zip") as z:
        assert set(z.namelist()) == {"DAT-Research.html", "synthetic-example.csv", "README.md"}
        for name in z.namelist():
            content = z.read(name)
            assert content == (a / name).read_bytes()
            for marker in [
                b"Not for distribution",
                b"sk_test_synthetic_private",
                b"/home/",
                b"treasuries.sqlite",
                b"localhost:",
                b"127.0.0.1",
                b"MSTR",
                b"BMNR",
                b"SBET",
            ]:
                assert marker not in content


def test_script_and_content_policy():
    html = share.render()
    scripts = re.findall(rb"<script>(.*?)</script>", html, re.S)
    assert len(scripts) == 1
    digest = base64.b64encode(hashlib.sha256(scripts[0]).digest())
    assert b"script-src 'sha256-" + digest + b"'" in html
    assert b"connect-src 'none'" in html
    assert b"form-action 'none'" in html
    assert html.count(b"data:font/woff2;base64,") == 3
    assert not re.search(rb"@(LICENSES|SAMPLE|FIELDS|STYLE|SCRIPT|FONTS|HASH)@", html)
