from dat.stage import forward


def test_every_page_forwards_to_its_copy_and_data_stays(tmp_path):
    for name in ('index.html', 'market.html', 'playbook.html', 'filings/index.html', 'capital/firms/MSTR.html'):
        page = tmp_path / name
        page.parent.mkdir(parents=True, exist_ok=True)
        page.write_text('<head><title>A &amp; B</title></head><body>old words</body>')
    (tmp_path / 'data').mkdir()
    (tmp_path / 'data/weekly.csv').write_text('a,b\n')
    forward(tmp_path)
    want = {'index.html': 'weekly/', 'market.html': '', 'playbook.html': 'weekly/playbook.html',
            'filings/index.html': 'weekly/filings/', 'capital/firms/MSTR.html': 'weekly/capital/firms/MSTR.html',
            'student.html': 'weekly/student.html'}
    assert {p.relative_to(tmp_path).as_posix() for p in tmp_path.rglob('*.html')} == {*want, '404.html'}
    for name, target in want.items():
        text = (tmp_path / name).read_text()
        url = 'https://dat.rahilbhavan.com/' + target
        assert f'<link rel="canonical" href="{url}">' in text and f'url={url}"' in text
        assert f'location.replace("{url}" + location.search + location.hash)' in text
        assert 'old words' not in text
    assert '<title>A &amp; B</title>' in (tmp_path / 'index.html').read_text()
    assert (tmp_path / 'data/weekly.csv').read_text() == 'a,b\n'
    # /dat-accretion without a slash, or any unknown path below it
    assert r"location.pathname.replace(/^\/dat-accretion\/?/, '')" in (tmp_path / '404.html').read_text()
