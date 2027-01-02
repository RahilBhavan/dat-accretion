"""Prepare the GitHub Pages folder. dat.rahilbhavan.com is the one site; here each page forwards to its copy there.

The data files stay, because the refresh workflow compares them with the commit it just published.
"""
import html
import json
from pathlib import Path
import re
import sys
from dat.receipt import verify

ROOT = 'https://rahilbhavan.github.io/dat-accretion/'  # the data files
SITE = 'https://dat.rahilbhavan.com/'                  # the pages
# GitHub Pages cannot send a redirect, so each page does it: first by script, which keeps the query and the #section, then by
# meta refresh for readers and crawlers without scripts.
FORWARD = '''<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>{title}</title>
<link rel="canonical" href="{target}">
<meta property="og:title" content="{title}"><meta property="og:url" content="{target}">
<script>location.replace({script})</script>
<meta http-equiv="refresh" content="1; url={target}">
</head><body><p>This page moved to <a href="{target}">{target}</a>.</p></body></html>
'''


def address(rel):
    if rel == 'market.html':
        return SITE
    return SITE + 'weekly/' + re.sub(r'(^|/)index\.html$', r'\1', rel)


def forward(root):
    """Replace every page under `root`, and catch any other address with 404.html."""
    root = Path(root)
    pages = {page.relative_to(root).as_posix(): page for page in root.rglob('*.html')}
    pages.setdefault('student.html', root / 'student.html')
    for rel, page in pages.items():
        found = re.search(r'<title>(.*?)</title>', page.read_text(), re.S) if page.exists() else None
        title = html.escape(html.unescape(found[1]).strip() if found else 'DAT Research')
        page.write_text(FORWARD.format(title=title, target=address(rel),
                                       script=json.dumps(address(rel)) + ' + location.search + location.hash'))
    rest = f"{json.dumps(SITE + 'weekly/')} + location.pathname.replace(/^\\/dat-accretion\\/?/, '') + location.search + location.hash"
    (root / '404.html').write_text(FORWARD.format(title='DAT Research', target=SITE + 'weekly/', script=rest))


if __name__ == '__main__':
    target = Path(sys.argv[1])
    payload = json.loads((target/'data.json').read_text())
    verify(payload['check'], target/'data')
    from dat.build_site import build
    rebuilt = build(str(target/'data'), site_dir=str(target))
    for key in ('weeks', 'headline', 'counts', 'shared_dates', 'totals'):
        if payload[key] != rebuilt[key]:
            raise ValueError(f'Staged {key} differ from verified input data')
    forward(target)
