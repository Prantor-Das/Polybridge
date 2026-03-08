# PolyBridge Architecture

## 1) System Architecture Map

```mermaid
flowchart TD
  A[Developer App\nJS/TS] --> B[PolyBridge SDK\npackages/sdk]
  B --> C[Core Runtime\npackages/core]
  C --> D[Plugin Manager\nLanguagePlugin registry]
  D --> E[Python Plugin\npackages/plugin-python]
  E --> F[Python Runtime\nruntimes/python/bridge.py]
  F --> G[Python Libraries\npandas/numpy/torch]

  C --> H[Shared Memory Manager\npackages/shared-memory]
  C --> I[Serialization Layer\nMessagePack + Arrow]
```

Language-specific logic is isolated in plugins and runtime scripts. Core runtime remains language-agnostic.

## 2) Core Runtime Responsibilities

- Plugin loading and lifecycle.
- Message routing to language plugins.
- Object reference lease tracking and TTL-based cleanup.
- Shared memory buffer registration and lookup.
- Scheduling (periodic lease cleanup).
- Serialization boundary delegation (MessagePack framing + Arrow payload descriptors).

## 3) Object Reference & Memory Safety

Remote objects are stored in the Python runtime registry:

- `obj_1 -> pandas.DataFrame`
- `obj_2 -> numpy.ndarray`

JS receives:

```json
{
  "type": "object_ref",
  "ref": {
    "objectId": "obj_1",
    "runtime": "python",
    "lastAccessTime": 1700000000000,
    "ttlMs": 60000
  }
}
```

Lease policy:

- Every reference has `lastAccessTime` + `ttlMs`.
- Access updates touch time on both core and Python runtime.
- Background scheduler releases expired objects.

## 4) Serialization Protocol

Transport: length-prefixed MessagePack frames over stdin/stdout.

Small payloads:

- `primitive` values (bool/number/string/small list/dict)

Large structured payloads:

- `shared_buffer` payload with Arrow format and `bufferId`
- Buffer bytes fetched on demand with `fetch_buffer` command
- Core stores local buffers in shared memory manager and returns local `bufferId`

## 5) Shared Memory / Arrow Flow

1. Python runtime converts DataFrame/ndarray to Arrow IPC bytes (PyArrow).
2. Python runtime stores bytes at `python:buffer_n`.
3. Result payload returns `{ type: "shared_buffer", bufferId: "python:buffer_n", format: "arrow" }`.
4. Core requests `fetch_buffer` by ID from plugin.
5. Core registers bytes in local `SharedMemoryManager` as `buffer_n`.
6. SDK reads local Arrow buffer via Apache Arrow JS.

## 6) Plugin Architecture

Each language implements `LanguagePlugin` interface:

- `start`, `stop`
- `importLibrary`
- `callMethod`
- `getAttr`
- `fetchBuffer`
- `destroyObject`
- `touchObject`

To add a new language:

1. Implement a new plugin package (`packages/plugin-<lang>`).
2. Provide language runtime process with same protocol contract.
3. Register plugin with core runtime.

Current proof of extensibility:

- `@polybridge/plugin-python`: process-based Python bridge.
- `@polybridge/plugin-r`: in-memory R-style plugin skeleton that implements the same interface.
