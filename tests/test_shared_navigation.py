from dat.stage import prepare


def test_staged_navigation_handles_nested_urls(tmp_path):
    for name in ('index.html', 'filings/index.html', 'capital/firms/MSTR.html'):
        page = tmp_path / name
        page.parent.mkdir(parents=True, exist_ok=True)
        prefix = '../' * name.count('/')
        page.write_text(f'<head></head><body><script src="{prefix}theme.js" defer></script></body>')
        prepare(tmp_path)
        prepare(tmp_path)
        text = page.read_text()
        assert text.count(f'href="{prefix}dat-shell.css"') == 1
        assert text.count(f'src="{prefix}dat-shell.js" data-pages defer') == 1
        assert 'theme.js' not in text
