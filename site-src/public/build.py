"""Combine the two reviewed DAT static releases and public companion tools in a fresh directory."""
from base64 import b64encode
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
import shutil
import sys

HERE = Path(__file__).parent
HOST = 'https://dat.rahilbhavan.com/'
EDUCATION = 'DAT Research is an independent educational research project. All models and simulations are provided for informational purposes only and do not constitute investment advice. Historical and simulated results do not guarantee future performance.'
PAGES = 'https://rahilbhavan.github.io/'
INPUTS = {
    'index.html': ['data.json'],
    'financing.html': ['playbook.json'],
    'fundamentals.html': ['playbook.json', 'fundamentals.json', 'market.json', 'weekly-seven.json'],
    'playbook.html': ['playbook.json', 'fundamentals.json', 'market.json', 'weekly-seven.json'],
}


def inline(data):
    return json.dumps(data, separators=(',', ':'), allow_nan=False).replace('<', r'\u003c')


def search_index(out):
    """Index only reviewed public headings, never positions, uploads or edits."""
    entries = []
    # Several SEC filenames omit the symbol. Read it and the filing date from the archive.
    directory = (out / 'weekly/filings/index.html').read_text()
    filings = {}
    for symbol, block in re.findall(r'<section aria-labelledby="h-(\w+)">(.*?)</section>', directory, re.S):
        for name, date in re.findall(r'<li><a href="([^"]+)"><span class="num-m d">([^<]+)</span>', block):
            filings[name] = (symbol, date)
    for file in sorted(out.rglob('*.html')):
        route = file.relative_to(out).as_posix()
        if route in ('weekly/market.html', 'offline.html'):
            continue
        text = file.read_text()
        heading = re.search(r'<h1\b[^>]*>(.*?)</h1>', text, re.S)
        title = ' '.join(unescape(re.sub('<[^>]+>', '', heading[1])).split())
        kind, extra = 'Research', ''
        if file.parent == out and file.stem.isupper():
            kind, title = 'Company', file.stem + ' · ' + title
        elif route.startswith('weekly/capital/investors/'):
            kind = 'Investor'
        elif route.startswith('weekly/capital/firms/'):
            kind, title = 'Financing', file.stem + ' · ' + title
        elif route.startswith('weekly/filings/') and file.stem != 'index':
            symbol, date = filings[file.name]
            kind = symbol + ' filing'
            extra = re.search(r'<header class="doc-head".*?</header>', text, re.S)[0]
            extra = date + ' SEC ' + ' '.join(re.findall(r'\d{4}-\d\d-\d\d|\d{10}-\d\d-\d{6}', extra))
        else:
            extra = unescape(re.search(r'<title>(.*?)</title>', text, re.S)[1])
        dest = {'market.html': '', 'sales.html': 'index.html'}.get(route, route)
        entries.append(['/' + dest, title, kind, extra])
    return sorted(entries, key=lambda row: row[3][:10] if row[2].endswith(" filing") else "", reverse=True)


def build(root, weekly, tools, out):
    # Inputs must be isolated, reviewed public release directories, never a project checkout.
    for folder in (root, weekly, tools):
        if any(p.name.startswith('.') or p.is_symlink() for p in folder.rglob('*')):
            raise ValueError(f'Unexpected hidden file or link in {folder}')
    expected = json.loads((HERE / 'inputs.json').read_text())
    actual = {
        f'{label}/{file.relative_to(folder)}': sha256(file.read_bytes()).hexdigest()
        for label, folder in [('base', root), ('weekly', weekly), ('tools', tools)]
        for file in folder.rglob('*') if file.is_file()
    }
    if expected != actual:
        changes = sorted(key for key in expected.keys() | actual.keys() if expected.get(key) != actual.get(key))
        raise ValueError(f'Review changed public inputs before staging: {changes}')
    # The screener, hedge tool and downloads must describe the same closing session.
    for name in ('market.html', 'trader.html'):
        page = (weekly / name).read_text()
        payload = json.loads(page.split('id="dashboard-data">', 1)[1].split('</script>', 1)[0])
        for key, value in payload.items():
            if value != json.loads((weekly / key).read_bytes()):
                raise ValueError(f'{name} has different data for {key}')
    shutil.copytree(root, out)
    shutil.copytree(weekly, out / 'weekly')
    for name in ('coverage', 'reserves'):
        shutil.copytree(tools / name, out / name)
    config = json.loads((root / 'vercel.json').read_text())
    assert config['rewrites'][-1]['source'] == '/'
    config['rewrites'][-1]['destination'] = '/market.html'
    config['headers'].append({
        'source': '/offline.html',
        'headers': [{'key': 'Content-Disposition', 'value': 'attachment; filename="DAT-Research.html"'}],
    })
    config['redirects'] = [
        {'source': '/weekly', 'destination': '/weekly/index.html', 'permanent': False},
        {'source': '/weekly/market.html', 'destination': '/', 'permanent': False},
    ]
    shutil.copyfile(weekly / 'market.html', out / 'market.html')
    shell = (HERE / 'navigation.js').read_text()
    (out / 'dat-shell.js').write_text(shell.replace('/* PUBLIC_INDEX */ []', inline(search_index(out))))
    (out / 'interface.css').write_text((HERE / 'interface.css').read_text() + '\n' + (HERE / 'workspace.css').read_text())
    shutil.copyfile(HERE / 'weekly.css', out / 'weekly' / 'weekly.css')
    # The online importer permits only these exact script bytes, including shared navigation.
    digest = b64encode(sha256((out / 'dat-shell.js').read_bytes()).digest()).decode()
    for name in ('dat-shell.js', 'dat-shell.css'):
        (out / 'weekly' / name).unlink()
        config['rewrites'].insert(0, {'source': '/weekly/' + name, 'destination': '/' + name})
    (out / 'vercel.json').write_text(json.dumps(config, indent=2))
    for page in out.rglob('*'):
        if page.suffix not in ('.html', '.js'):
            continue
        rel = page.relative_to(out).as_posix()
        text = page.read_text().replace(PAGES + 'dat-accretion/', HOST + 'weekly/')
        text = text.replace(PAGES + 'strategy-preferred-coverage-model/', '/coverage/index.html')
        text = text.replace(PAGES + 'treasury-proof-of-reserves/', '/reserves/web/index.html')
        if page.name == 'market.js':
            text = (HERE / 'market.js').read_text()
        if rel == 'market.html':
            text = text.replace(' data-pages defer', ' defer')
        if rel == 'weekly/app.js' or rel == 'weekly/playbook.js':
            text = re.sub(r"fetch\('([^']+)'\).then\(r => .*?return r.json\(\); \}\)",
                          r"Promise.resolve(JSON.parse(document.getElementById('dashboard-data').textContent)['\1'])", text)
            assert 'fetch(' not in text
        if rel == 'weekly/index.html':
            start = text.index('<section id="try"')
            end = text.index('<section id="method"', start)
            text = text[:start] + (HERE / 'scenario.html').read_text() + text[end:]
            text = text.replace('balance.js?v=20261228c', 'balance.js?v=weekly-2').replace('app.js?v=20261230flows', 'app.js?v=weekly-2')
            text = text.replace('<div id="trace-plot"', '<div id="trace-plot" aria-describedby="trace-help"')
            text = text.replace('<div class="trace-foot">', '<p id="trace-help">Select a date on the chart or use the arrow keys.</p><div class="trace-foot">')
            # Keep related research after the interactive figures.
            start = text.index('<p class="meta">', text.index('<section id="history"'))
            end = text.index('<p class="lead">', start)
            links = text[start:end]
            text = (text[:start] + text[end:]).replace(
                '<details class="fold" id="map-fold">',
                '<aside class="related"><h3>Related research</h3>' + links + '</aside><details class="fold" id="map-fold">')
        if rel == 'weekly/balance.js':
            # Cover the full break-even range accepted by scenario URLs.
            text = text.replace('max: 140, step: 0.5', 'max: 150, step: 0.5')
        if rel == 'weekly/app.js':
            start = text.index('function result()')
            end = text.index('// The toy balance sheet', start)
            text = text[:start] + (HERE / 'scenario.js').read_text() + text[end:]
            # An unmatched filing date has no point. Keep the latest point available for recovery.
            text = text.replace('active = ws.indexOf(current())', 'active = current() ? ws.indexOf(current()) : ws.length - 1')
        if rel == 'weekly/rotation.js':
            # Suppress floating-point tails within the calculator's existing 1e-10 tolerance.
            text = text.replace('fields.price.value = threshold(read());',
                                'fields.price.value = Number(threshold(read()).toFixed(11));')
        if rel == 'weekly/research.js':
            # Keep the scale and its threshold. Darken the two endpoints for white tile labels.
            text = text.replace("'#975111' : '#234e9b'", "'#763c0d' : '#1d4386'")
        if rel == 'weekly/fundamentals.js':
            # The archived adapter predates the data-view attribute on the page root.
            text = text.replace("querySelectorAll('[data-view]')", "querySelectorAll('button[data-view]')")
            text = re.sub(r'const load = async file => \{.*?\n\};',
                          "const load = async file => JSON.parse($('dashboard-data').textContent)[file];",
                          text, flags=re.S)
        if rel == 'reserves/web/app.js':
            payload = inline(json.loads((tools / 'reserves/examples/bundle.json').read_bytes()))
            text = text.replace("await fetch('../examples/bundle.json')", 'new Response(JSON.stringify(' + payload + '))')
        if page.parent == out / 'weekly' and page.name in INPUTS:
            data = {key: json.loads((weekly / key).read_bytes()) for key in INPUTS[page.name]}
            assert 'id="dashboard-data"' not in text
            text = text.replace('</head>', f'<script type="application/json" id="dashboard-data">{inline(data)}</script></head>', 1)
        if page.suffix == '.html':
            text = apply_interface(rel, text, digest)
            body, end, rest = text.rpartition('</body>')
            if not end:
                raise ValueError(f'Missing closing body in {rel}')
            text = body + f'<p class="dat-education" role="note">{EDUCATION}</p>' + end + rest
        text = text.replace('href="demo.html" download=', 'href="offline.html" download=')
        if PAGES in text:
            raise ValueError(rel)
        page.write_text(text)

    # Keep the reviewed offline script, data and CSP intact.
    offline = (root / 'demo.html').read_text()
    if offline.count('<footer>') != 1:
        raise ValueError('Unexpected offline template')
    note = f'<p class="dat-education muted" role="note">{EDUCATION}</p>'
    styles = (HERE / 'offline.css').read_text()
    offline = offline.replace('</head>', f'<style>{styles}</style></head>', 1)
    (out / 'offline.html').write_text(offline.replace('<footer>', note + '\n<footer>', 1))


def apply_interface(rel, text, digest):
    """A single navigation script, stylesheet pair and identity for every online route."""
    key = rel.removesuffix('.html').replace('/', '-')
    if rel.startswith('weekly/capital/'):
        key = 'investors'
    elif rel.startswith('weekly/filings/'):
        key = 'filings'
    elif key.isupper():
        key = 'company'
        # Only the two action groups use a link list. Preserve narrative punctuation.
        text = re.sub(r'<article><h2>(?:Start with the filing|Run a model)</h2>.*?</article>',
                      lambda m: m[0].replace('</a> · <a ', '</a> <a '), text, flags=re.S)
    text = text.replace('<html ', f'<html data-view="{key}" ', 1)
    if '</head>' not in text:
        text = text.replace('<body', '</head><body', 1)
    if rel == 'demo.html':
        text = text.replace("script-src ", f"script-src 'sha256-{digest}' ", 1)
        text = text.replace("style-src ", "style-src 'self' ", 1).replace("font-src data:", "font-src 'self' data:")
        text = text.replace("img-src data:", "img-src 'self' data:")
        tools = text.split('<div class="brand">', 1)[1].split('</div>', 1)[1].split('</header>', 1)[0]
        text = re.sub(r'<header>.*?</header>', '', text, count=1, flags=re.S)
        text = text.replace('<div id="alert"', '<div class="bar">' + tools + '<div id="alert"', 1)
    if rel.startswith('coverage/'):
        # Keep workbook and chapter shortcuts, without a second masthead.
        text = text.replace('rahilbhavan.github.io/dat-accretion', 'dat.rahilbhavan.com/weekly')
        text = re.sub(r'<header[^>]*>.*?(<nav.*?</nav>)\s*</header>', r'\1', text, count=1, flags=re.S)
        if rel == 'coverage/index.html':
            shortcuts = re.search(r'<section aria-label="Treasury model dashboard".*?</section>', text, re.S)[0]
            links = ''.join(re.findall(r'<a .*?</a>', shortcuts))
            text = text.replace(shortcuts, '')
            text = text.replace('<nav aria-label="Project links">', '<nav aria-label="Project links">' + links.replace('class="button" ', ''))
            text = text.replace(' &nbsp; ', ' ', 1)
        text = text.replace('<nav class="nav"', '<nav class="dat-subnav"', 1)
        text = text.replace('<nav aria-label=', '<nav class="dat-subnav" id="model-links" aria-label=', 1)
    if rel == 'reserves/web/index.html':
        text = text.replace('<nav class="brand"', '<nav class="dat-subnav"', 1)
        text = text.replace('<span>RAHIL BHAVAN / BUILD NOTES</span>', '')
        text = text.replace('A student trynna learn · Bitcoin engineering', 'Bitcoin engineering · Local demo')
        text = text.replace('<header class="hero">', '<header class="verification-intro">')
    if rel in ('weekly/history.html', 'weekly/research.html'):
        text = text.replace('DAT Accretion</a>', 'Weekly trades</a>')
    # Use the same header on nested routes, with a single canonical asset URL.
    text = re.sub(r'<link rel="stylesheet" href="(?:\.\./)*dat-shell.css"[^>]*>', '', text)
    text = re.sub(r'<script src="(?:\.\./)*dat-shell.js"[^>]*></script>', '', text)
    integrity = f' integrity="sha256-{digest}"' if rel == 'demo.html' else ''
    text = re.sub(r'<link rel="icon" [^>]*>', '', text)
    # Install before other deferred scripts so initial ticker state can update the header.
    script = f'<script src="/dat-shell.js"{integrity} defer></script>'
    text = re.sub(r'(?=<script [^>]*\bdefer\b|</head>)', lambda _: script, text, count=1)
    shared = ('<link rel="stylesheet" href="/dat-shell.css">'
              '<link rel="stylesheet" href="/interface.css">'
              '<link rel="icon" href="/icon.svg">')
    if rel == 'weekly/index.html':
        shared += '<link rel="stylesheet" href="weekly.css">'
    return text.replace('</head>', shared + '</head>', 1)


if __name__ == '__main__':
    build(*map(Path, sys.argv[1:]))
