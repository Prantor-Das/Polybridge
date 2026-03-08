import type { LanguagePlugin } from "@polybridge/core";
import { type ValuePayload } from "@polybridge/protocol";
export type PythonPluginOptions = {
    pythonPath?: string;
    runtimeScriptPath?: string;
};
export declare class PythonPlugin implements LanguagePlugin {
    private readonly options;
    readonly runtime: "python";
    private proc;
    private readonly pending;
    private readonly decoder;
    constructor(options?: PythonPluginOptions);
    start(): Promise<void>;
    stop(): Promise<void>;
    importLibrary(name: string): Promise<ValuePayload>;
    callMethod(objectId: string, method: string, args: unknown[]): Promise<ValuePayload>;
    getAttr(objectId: string, attr: string): Promise<ValuePayload>;
    fetchBuffer(bufferId: string): Promise<Uint8Array>;
    destroyObject(objectId: string): Promise<void>;
    touchObject(objectId: string): Promise<void>;
    private request;
    private handleMessage;
}
