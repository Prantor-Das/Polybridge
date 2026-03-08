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
export type ValuePayload = {
    type: "primitive";
    value: unknown;
} | {
    type: "object_ref";
    ref: ObjectRef;
} | SharedBufferRef;
export type BridgeMessage = {
    id: string;
    type: "import";
    library: string;
    runtime: RuntimeName;
} | {
    id: string;
    type: "call";
    runtime: RuntimeName;
    objectId: string;
    method: string;
    args: unknown[];
} | {
    id: string;
    type: "get_attr";
    runtime: RuntimeName;
    objectId: string;
    attr: string;
} | {
    id: string;
    type: "release";
    runtime: RuntimeName;
    objectId: string;
} | {
    id: string;
    type: "touch";
    runtime: RuntimeName;
    objectId: string;
} | {
    id: string;
    type: "fetch_buffer";
    runtime: RuntimeName;
    bufferId: string;
} | {
    id: string;
    type: "result";
    ok: true;
    payload: ValuePayload;
} | {
    id: string;
    type: "result";
    ok: false;
    error: {
        code: string;
        message: string;
        details?: unknown;
    };
};
export declare function encodeFrame(message: BridgeMessage): Buffer;
export declare function decodeFrame(frame: Buffer): BridgeMessage;
export declare class LengthPrefixedDecoder {
    private buffer;
    push(chunk: Buffer): BridgeMessage[];
}
