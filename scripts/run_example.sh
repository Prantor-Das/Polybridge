#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -d ".venv" ]; then
  echo "Missing .venv. Run scripts/install_deps.sh first." >&2
  exit 1
fi

source .venv/bin/activate
pnpm run example
