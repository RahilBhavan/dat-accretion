"""Share prices for the investor map: data/capital/daily.csv, rebuilt from the saved SEC and IEX prices (dat/closes.py)."""
import csv
import os
import sys

from dat import closes
from dat.backers import FIRMS, OUT
from dat.closes import adjusted  # noqa: F401  (dat.capital restates deal prices with the same factors)

START = '2025-04-01'
FIELDS = ['firm', 'date', 'close', 'source']


def rows(data_dir='data'):
    book = closes.book(data_dir, START)
    if found := closes.jumps(book):
        raise ValueError(f'Possible split or bad price: {found}')
    for firm in FIRMS:
        mine = [(firm, d, price, source) for (d, t), (price, source) in sorted(book.items()) if t == firm]
        if not mine:
            raise ValueError(f'{firm}: no prices')
        yield from mine


def main(data_dir='data'):
    history = list(rows(data_dir))
    with open(os.path.join(OUT, 'daily.csv'), 'w', newline='') as file:
        writer = csv.writer(file, lineterminator='\n')
        writer.writerow(FIELDS)
        writer.writerows(history)
    print(len(history), 'daily prices through', max(r[1] for r in history))
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:2]))
