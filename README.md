# PolyBridge

Cross-language runtime bridge: JS/TS apps can use Python libraries as if native modules.

## Monorepo Structure

```text
polybridge/
  packages/
    sdk/               # Public TypeScript SDK + Proxy surface
    core/              # Language-agnostic runtime core
    plugin-python/     # Python plugin implementing LanguagePlugin
    plugin-r/          # Second language plugin (R-style runtime stub)
    shared-memory/     # Buffer registry + Arrow table access
    protocol/          # Message schema + MessagePack framing
  runtimes/
    python/
      bridge.py        # Python runtime bridge process
  examples/
    basic/
      src/index.ts     # numpy/pandas usage demo
  docs/
    architecture.md
```

## Quick Start (skeleton)

1. Install all deps: `./scripts/install_deps.sh`
2. Run example: `./scripts/run_example.sh`
3. Run tests: `pnpm test`

## Root Scripts

- `pnpm run deps:install` -> create/update `.venv`, install Python deps, install all workspace deps in every package/example.
- `pnpm run example:run` -> activate `.venv` and run the basic example.
- `pnpm test` -> run Vitest suite.

## Usage

```ts
import { python } from "polybridge"

const pandas = await python.import("pandas")
const df = await pandas.read_csv("data.csv")
console.log(await df.head())
```

## Notes

- This is an initial implementation skeleton focused on architecture boundaries and extensibility.
- Arrow pathway uses buffer IDs and an explicit buffer fetch command.
- Core runtime contains no Python-specific behavior.
