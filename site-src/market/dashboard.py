"""Overlay a private, approved static dashboard copy before staging on Vercel."""
import json
import shutil
import sys
from pathlib import Path

site = Path(__file__).resolve().parents[2] / "site"
root = Path(sys.argv[1]).resolve()
config = root / "vercel.json"
settings = json.loads(config.read_text())
if root == site or not (root / "models.html").is_file():
    raise ValueError("Expected an isolated copy of the static financing dashboard")

# Keep old calculator URLs. Serve the Pages build so each refresh carries
# the checked balances and closes together, with connect-src still 'none'.
target = "https://rahilbhavan.github.io/dat-accretion/market.html"
rules = [
    {"source": "/", "has": [{"type": "query", "key": key}], "destination": "/sales.html"}
    for key in ("issuer", "model", "period")
] + [
    {"source": "/index.html", "destination": "/sales.html"},
    {"source": "/", "destination": target},
]
if settings.get("rewrites", rules) != rules:
    raise ValueError("Review existing rewrites before replacing them")
if (root / "index.html").exists():
    if (root / "sales.html").exists():
        raise ValueError("Conflicting calculator files")
    (root / "index.html").rename(root / "sales.html")
if not (root / "sales.html").is_file():
    raise ValueError("Missing calculator")
settings["rewrites"] = rules
config.write_text(json.dumps(settings, indent=2) + "\n")
for name in (
    "dat-shell.js", "dat-shell.css", "market.js", "market.css", "market-model.js",
    "playbook-model.js", "research-model.js", "trader-model.js", "trader-events.js",
    "trader-tape.js", "icon.svg", "fonts/ibm-plex-sans-400.woff2", "fonts/ibm-plex-sans-600.woff2",
):
    (root / name).parent.mkdir(exist_ok=True)
    shutil.copyfile(site / name, root / name)
shutil.copyfile(site / "icon.svg", root / "mark.svg")
