"""Compare the public routes against a reviewed deployment and check private paths stay closed."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import sys
from urllib.error import HTTPError
from urllib.request import urlopen

ROOT = Path(sys.argv[1])
ORIGIN = 'https://dat.rahilbhavan.com/'
routes = {
    str(f.relative_to(ROOT)): f for f in ROOT.rglob('*')
    if f.is_file() and not str(f.relative_to(ROOT)).startswith('.') and f.name != 'vercel.json'
}
for name in ('', '?ticker=BMNR', 'weekly/market.html'):
    routes[name] = ROOT / 'market.html'
for name in ('index.html', '?issuer=BMNR', '?model=1', '?period=0'):
    routes[name] = ROOT / 'sales.html'
routes['weekly/'] = ROOT / 'weekly/index.html'
for asset in ('dat-shell.js', 'dat-shell.css'):
    routes['weekly/' + asset] = ROOT / asset
for name in ('internal/review.csv', 'portal', 'treasuries.sqlite', 'api/lab', 'vercel.json', '.env.local', 'v1/reports'):
    routes[name] = None


def verify(name):
    target = routes[name]
    try:
        with urlopen(ORIGIN + name, timeout=25) as response:
            if target is None or not response.url.startswith(ORIGIN):
                raise ValueError(f'Unexpected routing for {name}')
            if "connect-src 'none'" not in response.headers.get('Content-Security-Policy', ''):
                raise ValueError('Missing CSP on ' + name)
            if name == 'offline.html' and response.headers.get_content_disposition() != 'attachment':
                raise ValueError('Offline demo must download as a file')
            data = response.read()
            if data != target.read_bytes():
                raise ValueError('Different response for ' + name)
            return sha256(data).hexdigest()
    except HTTPError as error:
        if target is None and error.code == 404:
            return '404'
        raise ValueError(f'{name} returned {error.code}') from error


with ThreadPoolExecutor(5) as pool:
    results = dict(zip(routes, pool.map(verify, routes)))
print(json.dumps(results, indent=2, sort_keys=True))
