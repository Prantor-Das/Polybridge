import { decode, encode } from "@msgpack/msgpack";

export type RuntimeName = "python" | string;

export type ObjectRef = {
  objectId: string;
  runtime: RuntimeName;
  lastAccessTime: number;
  ttlMs: number;
};

export type SharedBufferRef = {
  type: "shared_buffer";
  bufferId: string;
  format: "arrow";
  byteLength: number;
};

export type ValuePayload =
  | { type: "primitive"; value: unknown }
  | { type: "object_ref"; ref: ObjectRef }
  | SharedBufferRef;

export type BridgeMessage =
  | {
      id: string;
      type: "import";
      library: string;
      runtime: RuntimeName;
    }
  | {
      id: string;
      type: "call";
      runtime: RuntimeName;
      objectId: string;
      method: string;
      args: unknown[];
    }
  | {
      id: string;
      type: "get_attr";
      runtime: RuntimeName;
      objectId: string;
      attr: string;
    }
  | {
      id: string;
      type: "release";
      runtime: RuntimeName;
      objectId: string;
    }
  | {
      id: string;
      type: "touch";
      runtime: RuntimeName;
      objectId: string;
    }
  | {
      id: string;
      type: "fetch_buffer";
      runtime: RuntimeName;
      bufferId: string;
    }
  | {
      id: string;
      type: "result";
      ok: true;
      payload: ValuePayload;
    }
  | {
      id: string;
      type: "result";
      ok: false;
      error: {
        code: string;
        message: string;
        details?: unknown;
      };
    };

export function encodeFrame(message: BridgeMessage): Buffer {
  const body = Buffer.from(encode(message));
  const length = Buffer.allocUnsafe(4);
  length.writeUInt32BE(body.length, 0);
  return Buffer.concat([length, body]);
}

export function decodeFrame(frame: Buffer): BridgeMessage {
  return decode(frame) as BridgeMessage;
}

export class LengthPrefixedDecoder {
  private buffer = Buffer.alloc(0);

  push(chunk: Buffer): BridgeMessage[] {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    const messages: BridgeMessage[] = [];

    while (this.buffer.length >= 4) {
      const msgLength = this.buffer.readUInt32BE(0);
      if (this.buffer.length < 4 + msgLength) break;
      const body = this.buffer.subarray(4, 4 + msgLength);
      messages.push(decodeFrame(body));
      this.buffer = this.buffer.subarray(4 + msgLength);
    }

    return messages;
  }
}
