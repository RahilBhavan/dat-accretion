"""Prepare the generated Pages directory without rewriting the archived source pages."""
import json
from pathlib import Path
import re
import sys
from dat.receipt import verify

ROOT = 'https://rahilbhavan.github.io/dat-accretion/'


def accessible(text, rel):
    if rel.startswith('filings/'):
        text = text.replace('<div class="tbl">', '<div class="tbl" tabindex="0" role="region" aria-label="Filing table">')
        text = text.replace('<aside class="sn" data-gen', '<aside class="sn" role="note" data-gen')
        text = re.sub(r'<th( [^>]*)?>\s*</th>', r'<td\1></td>', text)
    tables = iter(range(1, 10000))
    return re.sub('aria-label="(Table, scrolls sideways|Filing table)"',
                  lambda m: f'aria-label="{m[1].split(",")[0]} {next(tables)}"', text)


def prepare(root, private=False):
    root = Path(root)
    for page in root.rglob('*.html'):
        rel = page.relative_to(root).as_posix()
        text = accessible(page.read_text(), rel)
        if rel in ('trader.html', 'market.html') and 'id="dashboard-data"' not in text:
            sources = ('playbook.json', 'weekly-seven.json', 'trader-prices.json')
            if rel == 'market.html':
                sources += ('fundamentals.json',)
            data = {key: json.loads((root / key).read_bytes()) for key in sources}
            payload = json.dumps(data, allow_nan=False, separators=(',', ':')).replace('<', r'\u003c')
            block = f'<script type="application/json" id="dashboard-data">{payload}</script>'
            text = text.replace('</head>', block + '</head>', 1)
        if rel == 'rotation.html':
            text = text.replace('<nav aria-label="Study">', '<nav aria-label="Study"><a href="index.html">All firms</a>')
        # Install the same shell on generated reports, deep links and archived filings.
        prefix = "../" * rel.count("/")
        text = re.sub(r'<script src="(?:\.\./)*theme\.js"[^>]*></script>', '', text)
        metadata = [
            f'<link rel="stylesheet" href="{prefix}dat-shell.css">',
            f'<script src="{prefix}dat-shell.js" data-pages defer></script>',
        ] if 'data-pages defer' not in text else []
        if 'rel="canonical"' not in text:
            canonical = ROOT + rel
            if rel == 'market.html':
                canonical = 'https://dat.rahilbhavan.com/'
            original = re.search(r'<a href="(https://www.sec.gov/Archives/[^"]+)"[^>]*>On sec.gov</a>', text)
            if rel.startswith('filings/') and original:
                canonical = original[1]
            metadata.append(f'<link rel="canonical" href="{canonical}">')
        if (private or rel.startswith('filings/')) and 'name="robots"' not in text:
            metadata.append('<meta name="robots" content="noindex">')
        if metadata:
            text = text.replace('</head>', '\n'.join(metadata) + '\n</head>', 1)
        page.write_text(text)


if __name__ == '__main__':
    target = Path(sys.argv[1])
    payload = json.loads((target/'data.json').read_text())
    verify(payload['check'], target/'data')
    from dat.build_site import build
    rebuilt = build(str(target/'data'), site_dir=str(target))
    for key in ('weeks', 'headline', 'counts', 'shared_dates', 'totals'):
        if payload[key] != rebuilt[key]:
            raise ValueError(f'Staged {key} differ from verified input data')
    prepare(target, '--private' in sys.argv)
