import { tableFromIPC } from "apache-arrow";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CoreRuntime } from "@polybridge/core";
import { PythonPlugin } from "@polybridge/plugin-python";
import type { ObjectRef, RuntimeName, ValuePayload } from "@polybridge/protocol";

type ProxyTarget = {
  __runtime: RuntimeName;
  __ref: ObjectRef;
};

export function marshalProxyArg(input: unknown): unknown {
  if (!input || typeof input !== "object") return input;
  const ref = (input as { __ref?: ObjectRef }).__ref;
  if (!ref) return input;
  return { __object_ref: ref.objectId };
}

export function marshalProxyArgs(args: unknown[]): unknown[] {
  return args.map(marshalProxyArg);
}

export class PolyBridge {
  private readonly runtime = new CoreRuntime();
  private started = false;

  constructor() {
    const here = dirname(fileURLToPath(import.meta.url));
    const runtimeScriptPath = resolve(here, "../../../runtimes/python/bridge.py");
    this.runtime.registerPlugin(new PythonPlugin({ runtimeScriptPath }));
  }

  async start(): Promise<void> {
    if (this.started) return;
    await this.runtime.start();
    this.started = true;
  }

  async stop(): Promise<void> {
    if (!this.started) return;
    await this.runtime.stop();
    this.started = false;
  }

  python = {
    import: async (library: string): Promise<any> => {
      await this.start();
      const payload = await this.runtime.import("python", library);
      return this.unwrap("python", payload);
    },
  };

  private unwrap(runtime: RuntimeName, payload: ValuePayload): unknown {
    switch (payload.type) {
      case "primitive":
        return payload.value;
      case "shared_buffer": {
        const data = this.runtime.sharedMemory.get(payload.bufferId);
        if (!data) {
          throw new Error(`Unknown shared buffer ${payload.bufferId}`);
        }
        if (payload.format === "arrow") return tableFromIPC(data);
        return data;
      }
      case "object_ref":
        return this.createProxy(runtime, payload.ref);
      default:
        throw new Error("Unsupported payload");
    }
  }

  private createProxy(runtime: RuntimeName, ref: ObjectRef): any {
    const target: ProxyTarget = {
      __runtime: runtime,
      __ref: ref,
    };

    return new Proxy(target, {
      get: (_obj, prop) => {
        if (prop === "__ref") return ref;
        if (prop === "then") return undefined;
        if (prop === "release") {
          return () => this.runtime.release(runtime, ref.objectId);
        }

        if (typeof prop !== "string") return undefined;

        return async (...args: unknown[]) => {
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
  import: async (library: string): Promise<any> => singleton.python.import(library),
};

export default singleton;
