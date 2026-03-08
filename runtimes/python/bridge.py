#!/usr/bin/env python3
"""PolyBridge Python runtime.

Protocol transport:
- stdin/stdout length-prefixed MessagePack frames.

Runtime behavior:
- Keeps Python objects in registry and returns object refs.
- Exposes shared Arrow buffers through buffer IDs.
- Lease cleanup runs opportunistically on each message.
"""

from __future__ import annotations

import importlib
import io
import struct
import sys
import time
import traceback
from dataclasses import dataclass
from typing import Any, Dict

import msgpack  # type: ignore

try:
    import pyarrow as pa  # type: ignore
except Exception:
    pa = None

try:
    import numpy as np  # type: ignore
except Exception:
    np = None

try:
    import pandas as pd  # type: ignore
except Exception:
    pd = None

DEFAULT_TTL_MS = 60_000


@dataclass
class ObjectLease:
    value: Any
    last_access_time: int
    ttl_ms: int


class RuntimeState:
    def __init__(self) -> None:
        self.objects: Dict[str, ObjectLease] = {}
        self.buffers: Dict[str, bytes] = {}
        self.obj_counter = 0
        self.buf_counter = 0

    def next_object_id(self) -> str:
        self.obj_counter += 1
        return f"obj_{self.obj_counter}"

    def next_buffer_id(self) -> str:
        self.buf_counter += 1
        return f"python:buffer_{self.buf_counter}"

    def now_ms(self) -> int:
        return int(time.time() * 1000)

    def store_object(self, obj: Any, ttl_ms: int = DEFAULT_TTL_MS) -> Dict[str, Any]:
        object_id = self.next_object_id()
        now = self.now_ms()
        self.objects[object_id] = ObjectLease(value=obj, last_access_time=now, ttl_ms=ttl_ms)
        return {
            "type": "object_ref",
            "ref": {
                "objectId": object_id,
                "runtime": "python",
                "lastAccessTime": now,
                "ttlMs": ttl_ms,
            },
        }

    def touch(self, object_id: str) -> None:
        lease = self.objects.get(object_id)
        if lease:
            lease.last_access_time = self.now_ms()

    def release(self, object_id: str) -> None:
        self.objects.pop(object_id, None)

    def cleanup_expired(self) -> None:
        now = self.now_ms()
        expired = [
            object_id
            for object_id, lease in self.objects.items()
            if now - lease.last_access_time > lease.ttl_ms
        ]
        for object_id in expired:
            self.objects.pop(object_id, None)


STATE = RuntimeState()


def is_primitive(value: Any) -> bool:
    return value is None or isinstance(value, (bool, int, float, str, bytes))


def to_arrow_bytes(value: Any) -> bytes | None:
    if pa is None:
        return None

    if hasattr(value, "to_pandas") and callable(value.to_pandas):
        try:
            table = pa.Table.from_pandas(value.to_pandas())
        except Exception:
            return None
    elif isinstance(value, pa.Table):
        table = value
    else:
        return None

    sink = io.BytesIO()
    with pa.ipc.new_stream(sink, table.schema) as writer:
        writer.write_table(table)
    return sink.getvalue()


def encode_result(value: Any) -> Dict[str, Any]:
    arrow_bytes = to_arrow_bytes(value)
    if arrow_bytes is not None:
        buffer_id = STATE.next_buffer_id()
        STATE.buffers[buffer_id] = arrow_bytes
        return {
            "type": "shared_buffer",
            "bufferId": buffer_id,
            "format": "arrow",
            "byteLength": len(arrow_bytes),
        }

    if is_primitive(value):
        return {"type": "primitive", "value": value}

    if isinstance(value, (list, dict, tuple)):
        return {"type": "primitive", "value": value}

    return STATE.store_object(value)


def decode_arg(arg: Any) -> Any:
    if isinstance(arg, dict) and "__object_ref" in arg:
        ref = arg["__object_ref"]
        if isinstance(ref, str):
            lease = STATE.objects.get(ref)
            if lease is None:
                raise ValueError(f"Unknown object reference: {ref}")
            STATE.touch(ref)
            return lease.value
    return arg


def dispatch(message: Dict[str, Any]) -> Dict[str, Any]:
    msg_type = message["type"]

    if msg_type == "import":
        module = importlib.import_module(message["library"])
        return encode_result(module)

    if msg_type == "call":
        object_id = message["objectId"]
        method = message["method"]
        lease = STATE.objects.get(object_id)
        if lease is None:
            raise ValueError(f"Unknown object id: {object_id}")

        STATE.touch(object_id)
        target = getattr(lease.value, method)
        args = [decode_arg(arg) for arg in message.get("args", [])]

        if callable(target):
            out = target(*args)
        else:
            if args:
                raise ValueError(f"Attribute '{method}' is not callable")
            out = target

        return encode_result(out)

    if msg_type == "get_attr":
        object_id = message["objectId"]
        attr = message["attr"]
        lease = STATE.objects.get(object_id)
        if lease is None:
            raise ValueError(f"Unknown object id: {object_id}")

        STATE.touch(object_id)
        return encode_result(getattr(lease.value, attr))

    if msg_type == "release":
        STATE.release(message["objectId"])
        return {"type": "primitive", "value": True}

    if msg_type == "touch":
        STATE.touch(message["objectId"])
        return {"type": "primitive", "value": True}

    if msg_type == "fetch_buffer":
        buffer_id = message["bufferId"]
        buf = STATE.buffers.get(buffer_id)
        if buf is None:
            raise ValueError(f"Unknown buffer id: {buffer_id}")
        return {"type": "primitive", "value": buf}

    raise ValueError(f"Unsupported message type: {msg_type}")


def read_frame() -> Dict[str, Any] | None:
    header = sys.stdin.buffer.read(4)
    if not header:
        return None
    (length,) = struct.unpack(">I", header)
    body = sys.stdin.buffer.read(length)
    if len(body) != length:
        return None
    return msgpack.unpackb(body, raw=False)


def write_frame(message: Dict[str, Any]) -> None:
    packed = msgpack.packb(message, use_bin_type=True)
    sys.stdout.buffer.write(struct.pack(">I", len(packed)))
    sys.stdout.buffer.write(packed)
    sys.stdout.buffer.flush()


def main() -> int:
    while True:
        message = read_frame()
        if message is None:
            return 0

        STATE.cleanup_expired()

        msg_id = message.get("id", "unknown")
        try:
            payload = dispatch(message)
            out = {
                "id": msg_id,
                "type": "result",
                "ok": True,
                "payload": payload,
            }
        except Exception as exc:  # pylint: disable=broad-except
            trace = traceback.format_exc(limit=3)
            out = {
                "id": msg_id,
                "type": "result",
                "ok": False,
                "error": {
                    "code": "PYTHON_RUNTIME_ERROR",
                    "message": str(exc),
                    "details": trace,
                },
            }

        write_frame(out)


if __name__ == "__main__":
    raise SystemExit(main())
