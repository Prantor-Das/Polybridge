import type { LanguagePlugin } from "@polybridge/core";
import type { ValuePayload } from "@polybridge/protocol";
export declare class RPlugin implements LanguagePlugin {
    readonly runtime: "r";
    private readonly objects;
    private id;
    start(): Promise<void>;
    stop(): Promise<void>;
    importLibrary(name: string): Promise<ValuePayload>;
    callMethod(objectId: string, method: string, args: unknown[]): Promise<ValuePayload>;
    getAttr(objectId: string, attr: string): Promise<ValuePayload>;
    fetchBuffer(_bufferId: string): Promise<Uint8Array>;
    destroyObject(objectId: string): Promise<void>;
    touchObject(objectId: string): Promise<void>;
    private encode;
    private storeObject;
    private require;
    private touch;
}
