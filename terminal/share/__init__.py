"""Build a self-contained treasury viewer without accessing a research archive."""

import base64
import csv
import hashlib
import io
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

BASE = Path(__file__).resolve().parent
ROOT = BASE.parents[1]
FONTS = ROOT / "site/fonts"
FONT_LIST = (("sans", 400, "Plex"), ("sans", 600, "Plex"), ("mono", 400, "Mono"))
FIELDS = "key,name,asset,date,units,shares,token_usd,share_usd,cash_usd,debt_usd,preferred_usd,source"


def synthetic():
    """Chosen examples illustrate accretion, dilution, negative NAV and a flat balance."""
    stream = io.StringIO(newline="")
    writer = csv.writer(stream)
    writer.writerow(FIELDS.split(","))
    for n, (asset, units, shares, cash, debt, pref, growth, dilution) in enumerate(
        [
            ("BTC", 8200, 40, 82, 105, 32, 370, 1),
            ("ETH", 88000, 23, 31, 48, 0, 1550, 1),
            ("BTC", 2100, 12, 5, 180, 18, 0, 0),
            ("ETH", 41000, 18, 14, 0, 0, 750, 0),
        ],
        1,
    ):
        for m, step in enumerate([0, 1, 1, 3, 4, 4, 6, 7, 7, 8, 10, 11], 1):
            price = (60000 if asset == "BTC" else 2400) + [0, 6, 11, 4, 7, 3, -3, 5, 11, 16, 14, 20][
                m - 1
            ] * (500 if asset == "BTC" else 20)
            writer.writerow(
                [
                    f"SYN{n:02}",
                    f"Synthetic issuer {n}",
                    asset,
                    f"2025-{m:02}-01",
                    units + growth * step,
                    (shares + dilution * (m - 1)) * 10**6,
                    price,
                    round([15, 11, 2, 7][n - 1] * (1 + step / 40), 2),
                    cash * 10**6,
                    debt * 10**6,
                    pref * 10**6,
                    "Synthetic example",
                ]
            )
    return stream.getvalue()


def encode(raw):
    return base64.b64encode(raw).decode("ascii")


EDUCATION_NOTE = '<p class="dat-education muted" role="note">DAT Research is an independent educational research project. All models and simulations are provided for informational purposes only and do not constitute investment advice. Historical and simulated results do not guarantee future performance.</p>\n'


def render(*, legacy_v1=False, student=False, weekly=None):
    """The separately pinned launch gateway still requires the original 1.0 bytes."""
    css = (BASE / "viewer.css").read_text(encoding="utf-8")
    fonts = "".join(
        f"@font-face{{font-family:{family};font-weight:{weight};src:url(data:font/woff2;base64,{encode((FONTS / f'ibm-plex-{kind}-{weight}.woff2').read_bytes())}) format('woff2')}}"
        for kind, weight, family in FONT_LIST
    )
    licenses = "\n\n".join(
        path.read_text(encoding="utf-8")
        for path in (ROOT / "LICENSE", FONTS / "OFL-ibm-plex-sans.txt", FONTS / "OFL-ibm-plex-mono.txt")
    )
    if student:
        css += "\n" + (BASE / "student.css").read_text(encoding="utf-8")
        archivo = encode((FONTS / "archivo.woff2").read_bytes())
        fonts += f"@font-face{{font-family:Archivo;font-weight:100 900;src:url(data:font/woff2;base64,{archivo}) format('woff2')}}"
        licenses += "\n\n" + (FONTS / "OFL-archivo.txt").read_text(encoding="utf-8")
    script = (BASE / "viewer.js").read_text(encoding="utf-8")
    # Empty hooks preserve the exact bytes and script hash of the archived offline viewer.
    hooks = {
        "LABEL_ARG": ", labelOverride",
        "LABEL": "labelOverride ? labelOverride : ",
        "DEFAULT": "synthetic ? 'SYN02' : ",
        "LESSON": "\n    explainGrowth(first, r, label)",
    }
    for name, replacement in hooks.items():
        marker = f"/*@{name}@*/"
        if script.count(marker) != 1:
            raise ValueError(f"Missing or repeated student hook: {name}")
        script = script.replace(marker, replacement if student else "")
    for key, value in (("SAMPLE", synthetic()), ("LICENSES", licenses), ("FIELDS", FIELDS)):
        script = script.replace("'@" + key + "@'", json.dumps(value).replace("<", "\\u003c"))
    if (student and legacy_v1) or (weekly is not None and not student):
        raise ValueError("Student data requires the student edition")
    if student:
        script += "\n" + (BASE / "lesson.js").read_text(encoding="utf-8")
        script = script.replace("= 'Treasury analysis'", "= 'Student treasury lab'")
        script = script.replace("Compare balance growth, dilution and the value left for common shareholders.",
                                "Can holdings rise while tokens per share fall? Compare the two lines to see how dilution works.")
    if weekly is not None:
        extra = (BASE / "student.js").read_text(encoding="utf-8")
        script += "\n" + extra.replace("'@WEEKLY@'", json.dumps(weekly).replace("<", "\\u003c"))
    if "</script" in script.lower():
        raise ValueError("Unexpected script terminator")
    digest = encode(hashlib.sha256(script.encode()).digest())
    template = (BASE / "template.html").read_text(encoding="utf-8")
    if student:
        template = template.replace("DAT Research · Treasury analysis", "DAT Research · Student treasury lab")
        if weekly is not None:
            template = template.replace('<button id="help">', '<button id="weekly">Weekly data</button><button id="help">')
        template = template.replace("@NOTICE@", (
            '<p><a href="https://rahilbhavan.github.io/dat-accretion/" rel="noreferrer">Explore weekly SEC filings</a>'
            ' · <a href="https://github.com/RahilBhavan/dat-accretion/tree/main/docs/course" rel="noreferrer">Course notes</a></p>'
            '<p role="note">DAT Research is a student educational project. '
            'Scenarios are hypothetical and do not provide investment advice.</p>'
        ))
    return (
        template.replace("@NOTICE@", "" if legacy_v1 else EDUCATION_NOTE)
        .replace("@FONTS@", fonts)
        .replace("@STYLE@", css)
        .replace("@HASH@", digest)
        .replace("@SCRIPT@", script)
        .encode()
    )


def build(destination):
    files = {
        "DAT-Research.html": render(),
        "synthetic-example.csv": synthetic().encode(),
        "README.md": (BASE / "README.md").read_bytes(),
    }
    destination.mkdir(parents=True, exist_ok=False)
    with ZipFile(destination / "DAT-Research.zip", "x") as z:
        for name, data in files.items():
            (destination / name).write_bytes(data)
            z.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
    with ZipFile(destination / "DAT-Research.zip") as z:
        if any(z.read(name) != data for name, data in files.items()):
            raise ValueError("Release verification failed")
    paths = sorted(destination.iterdir())
    (destination / "SHA256SUMS").write_text(
        "".join(f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.name}\n" for p in paths)
    )
