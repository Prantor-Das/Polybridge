import { tableFromIPC } from "apache-arrow";
import { CoreRuntime } from "@polybridge/core";
import { PythonPlugin } from "@polybridge/plugin-python";
export function marshalProxyArg(input) {
    if (!input || typeof input !== "object")
        return input;
    const ref = input.__ref;
    if (!ref)
        return input;
    return { __object_ref: ref.objectId };
}
export function marshalProxyArgs(args) {
    return args.map(marshalProxyArg);
}
export class PolyBridge {
    runtime = new CoreRuntime();
    started = false;
    constructor() {
        this.runtime.registerPlugin(new PythonPlugin());
    }
    async start() {
        if (this.started)
            return;
        await this.runtime.start();
        this.started = true;
    }
    async stop() {
        if (!this.started)
            return;
        await this.runtime.stop();
        this.started = false;
    }
    python = {
        import: async (library) => {
            await this.start();
            const payload = await this.runtime.import("python", library);
            return this.unwrap("python", payload);
        },
    };
    unwrap(runtime, payload) {
        switch (payload.type) {
            case "primitive":
                return payload.value;
            case "shared_buffer": {
                const data = this.runtime.sharedMemory.get(payload.bufferId);
                if (!data) {
                    throw new Error(`Unknown shared buffer ${payload.bufferId}`);
                }
                if (payload.format === "arrow")
                    return tableFromIPC(data);
                return data;
            }
            case "object_ref":
                return this.createProxy(runtime, payload.ref);
            default:
                throw new Error("Unsupported payload");
        }
    }
    createProxy(runtime, ref) {
        const target = {
            __runtime: runtime,
            __ref: ref,
        };
        return new Proxy(target, {
            get: (_obj, prop) => {
                if (prop === "__ref")
                    return ref;
                if (prop === "release") {
                    return () => this.runtime.release(runtime, ref.objectId);
                }
                if (typeof prop !== "string")
                    return undefined;
                return async (...args) => {
                    const encodedArgs = marshalProxyArgs(args);
                    const payload = await this.runtime.call(runtime, ref.objectId, prop, encodedArgs);
                    return this.unwrap(runtime, payload);
                };
            },
        });
    }
}
const singleton = new PolyBridge();
export const python = {
    import: async (library) => singleton.python.import(library),
};
export default singleton;
