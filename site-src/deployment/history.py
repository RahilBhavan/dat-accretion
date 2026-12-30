"""Generate month-end BTC returns from Bitcoin History.csv, Kaggle dataset v1."""
from datetime import datetime
from calendar import monthrange
import csv
from hashlib import sha256
import json
from pathlib import Path
import sys

path = Path(sys.argv[1])
if sha256(path.read_bytes()).hexdigest() != 'befc7d2e3fa5e67df4f4489dca37a6e960691eaa8c3cdc77152969f65a76d953':
    raise ValueError('Check the source version before regenerating')
prices = {}
with path.open(encoding='utf-8-sig') as f:
    for row in csv.DictReader(f):
        d = datetime.strptime(row['Date'], '%b %d, %Y').date()
        if d.day == monthrange(d.year, d.month)[1] and d.year >= 2014:
            assert d.strftime('%Y-%m') not in prices
            prices[d.strftime('%Y-%m')] = float(row['Price'].replace(',', ''))
months = [f'{2014+i//12:04d}-{1+i%12:02d}' for i in range(121)]
assert sorted(prices) == months and min(prices.values()) > 0
changes = [round(prices[b]/prices[a]-1, 9) for a,b in zip(months, months[1:])]
Path('site/deployment-history.js').write_text(
    '// Month-end BTC returns. See site-src/deployment/README.md for source and license.\n'
    'const btcReturns = ' + json.dumps(changes) + '\n'
    'if (typeof module !== "undefined") module.exports = btcReturns\n')
