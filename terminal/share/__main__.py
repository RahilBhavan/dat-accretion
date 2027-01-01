import argparse
from pathlib import Path

from . import build

parser = argparse.ArgumentParser(description="Create a new offline DAT Research release directory.")
parser.add_argument("destination", type=Path)
args = parser.parse_args()
build(args.destination)
print(args.destination / "DAT-Research.html")
