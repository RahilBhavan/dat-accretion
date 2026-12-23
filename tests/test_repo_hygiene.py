"""Guards for the dependency pins and for numbers typed by hand into the docs."""
import re
import tomllib
from pathlib import Path

from packaging.requirements import Requirement  # installed with pytest

ROOT = Path(__file__).resolve().parents[1]


def pinned():
    pins = {}
    for line in (ROOT / 'requirements-dev.txt').read_text().splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        assert re.fullmatch(r'[A-Za-z0-9_.-]+==\d+(\.\d+)*', line), f'requirements-dev.txt line is not an exact pin: {line!r}'
        name, version = line.split('==')
        pins[name.lower()] = version
    return pins


def test_requirements_dev_satisfies_every_pyproject_requirement():
    project = tomllib.loads((ROOT / 'pyproject.toml').read_text())['project']
    pins = pinned()
    for r in map(Requirement, project['dependencies'] + project['optional-dependencies']['dev']):
        assert r.name.lower() in pins, f'{r.name} is not pinned; recompile requirements-dev.txt (see its header)'
        assert r.specifier.contains(pins[r.name.lower()]), f'pin {pins[r.name.lower()]} does not meet {r}; recompile'


def test_workflows_install_the_pinned_file_and_nothing_else():
    for wf in (ROOT / '.github' / 'workflows').glob('*.yml'):
        installs = [line.strip() for line in wf.read_text().splitlines() if 'pip install' in line and not line.lstrip().startswith('#')]
        expected = ['- run: pip install -r requirements-dev.txt'] if wf.name in ('ci.yml', 'pages.yml', 'refresh.yml') else []
        assert installs == expected, wf.name


def test_docs_carry_no_hand_typed_pytest_count():
    typed = re.compile(r'\b\d[\d,]*\s+(?:(?:offline|pytest|unit)\s+)*(?:tests?|cases|passed)\b')
    for doc in ('README.md', 'docs/overview.md'):
        hits = typed.findall((ROOT / doc).read_text())
        assert not hits, f'{doc} types a test count by hand ({hits}); the ci badge reports it'
