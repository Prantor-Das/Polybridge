#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt

CI=true pnpm install --force
CI=true pnpm -r --filter "./packages/*" --filter "./examples/*" install --force

echo "Dependencies installed (.venv + pnpm workspace dependencies across subfolders)."
