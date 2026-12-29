"""Observe evidence without posting anything. Run manually with a private JSONL path."""
import csv
import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import urlopen
from zoneinfo import ZoneInfo
from dat.edgar import client
from dat.observation import session
from dat.refresh import ANCHORS

SITE = 'https://rahilbhavan.github.io/dat-accretion/data.json'


def due(filed):
    day = datetime.fromisoformat(filed).date() + timedelta(days=1)
    while session(day.isoformat()) != day.isoformat():
        day += timedelta(days=1)
    return day.isoformat()


def observe(log, records, local, public, now):
    """First observed times are upper bounds. A missed poll cannot prove a late release."""
    prior = [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []
    stamp = now.astimezone(timezone.utc).isoformat()
    day = now.astimezone(ZoneInfo('America/New_York')).date().isoformat()
    for firm, acc, filed, accepted in records:
        def matches(url):
            return '/' + acc.replace('-', '') + '/' in url
        parsed = any(r['firm'] == firm and matches(r['filing_url']) for r in local)
        visible = any(w['firm'] == firm and any(map(matches, w['filing_urls'])) for w in public['weeks'])
        held = any(r['firm'] == firm and matches(r.get('url') or '') for r in public['behind'])
        events = [e for e in prior if e['accession'] == acc]
        item = dict(firm=firm, accession=acc, accepted=accepted, due=due(filed), observed=stamp,
                    parsed=parsed, visible=visible, held=held)
        for k in ('parsed', 'visible', 'held'):
            item['first_'+k] = next((e['observed'] for e in events+[item] if e[k]), None)
        met = any((e['held'] or e['visible']) and
                  datetime.fromisoformat(e['observed']).astimezone(ZoneInfo('America/New_York')).date().isoformat() <= item['due']
                  for e in events+[item])
        item['status'] = 'observed by deadline' if met else 'unverified' if day > item['due'] else 'pending'
        with log.open('a') as stream:
            stream.write(json.dumps(item)+'\n')
        yield item


def main(path):
    records = []
    since = (datetime.now(timezone.utc).date() - timedelta(days=63)).isoformat()
    for firm, cik, _ in ANCHORS:
        r = json.loads(client.get(f'https://data.sec.gov/submissions/CIK{cik:010d}.json'))['filings']['recent']
        for i, form in enumerate(r['form']):
            if r['filingDate'][i] >= since and form in ('8-K','8-K/A'):
                records.append((firm, r['accessionNumber'][i], r['filingDate'][i], r['acceptanceDateTime'][i]))
    with open('data/stated.csv') as stream:
        local = list(csv.DictReader(stream))
    with urlopen(SITE, timeout=20) as response:
        public = json.load(response)
    for item in observe(Path(path), records, local, public, datetime.now(timezone.utc)):
        print(item['firm'], item['accession'], item['due'], item['status'])


if __name__ == '__main__':
    main(sys.argv[1])
