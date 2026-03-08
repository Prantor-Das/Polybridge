import type { LanguagePlugin } from "@polybridge/core";
import type { ObjectRef, ValuePayload } from "@polybridge/protocol";

type Lease = {
  value: unknown;
  lastAccessTime: number;
  ttlMs: number;
};

const DEFAULT_TTL_MS = 60_000;

export class RPlugin implements LanguagePlugin {
  readonly runtime = "r" as const;
  private readonly objects = new Map<string, Lease>();
  private id = 0;

  async start(): Promise<void> {}
  async stop(): Promise<void> {
    this.objects.clear();
  }

  async importLibrary(name: string): Promise<ValuePayload> {
    if (name === "base") {
      const lib = {
        sum: (...values: number[]) => values.reduce((a, b) => a + b, 0),
        mean: (...values: number[]) =>
          values.length === 0 ? NaN : values.reduce((a, b) => a + b, 0) / values.length,
        c: (...values: unknown[]) => values,
      };
      return this.storeObject(lib);
    }

    return this.storeObject({ name });
  }

  async callMethod(objectId: string, method: string, args: unknown[]): Promise<ValuePayload> {
    const lease = this.require(objectId);
    this.touch(lease);

    const target = lease.value as Record<string, unknown>;
    const fn = target[method];
    if (typeof fn === "function") {
      const out = (fn as (...a: unknown[]) => unknown)(...args);
      return this.encode(out);
    }

    return this.encode(fn);
  }

  async getAttr(objectId: string, attr: string): Promise<ValuePayload> {
    const lease = this.require(objectId);
    this.touch(lease);
    return this.encode((lease.value as Record<string, unknown>)[attr]);
  }

  async fetchBuffer(_bufferId: string): Promise<Uint8Array> {
    throw new Error("R plugin does not implement shared buffers in this skeleton");
  }

  async destroyObject(objectId: string): Promise<void> {
    this.objects.delete(objectId);
  }

  async touchObject(objectId: string): Promise<void> {
    const lease = this.objects.get(objectId);
    if (lease) this.touch(lease);
  }

  private encode(value: unknown): ValuePayload {
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean" ||
      Array.isArray(value) ||
      typeof value === "undefined"
    ) {
      return { type: "primitive", value };
    }

    return this.storeObject(value);
  }

  private storeObject(value: unknown): ValuePayload {
    const objectId = `obj_r_${++this.id}`;
    const now = Date.now();
    this.objects.set(objectId, { value, lastAccessTime: now, ttlMs: DEFAULT_TTL_MS });
    const ref: ObjectRef = {
      objectId,
      runtime: this.runtime,
      lastAccessTime: now,
      ttlMs: DEFAULT_TTL_MS,
    };
    return { type: "object_ref", ref };
  }

  private require(objectId: string): Lease {
    const lease = this.objects.get(objectId);
    if (!lease) throw new Error(`Unknown R object: ${objectId}`);
    return lease;
  }

  private touch(lease: Lease): void {
    lease.lastAccessTime = Date.now();
  }
}
