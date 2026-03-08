import type { ObjectRef, RuntimeName, SharedBufferRef, ValuePayload } from "@polybridge/protocol";
import { SharedMemoryManager } from "@polybridge/shared-memory";

export interface LanguagePlugin {
  readonly runtime: RuntimeName;
  start(): Promise<void>;
  stop(): Promise<void>;
  importLibrary(name: string): Promise<ValuePayload>;
  callMethod(objectId: string, method: string, args: unknown[]): Promise<ValuePayload>;
  getAttr(objectId: string, attr: string): Promise<ValuePayload>;
  fetchBuffer(bufferId: string): Promise<Uint8Array>;
  destroyObject(objectId: string): Promise<void>;
  touchObject(objectId: string): Promise<void>;
}

export class PluginManager {
  private readonly plugins = new Map<RuntimeName, LanguagePlugin>();

  register(plugin: LanguagePlugin): void {
    if (this.plugins.has(plugin.runtime)) {
      throw new Error(`Plugin already registered for runtime ${plugin.runtime}`);
    }
    this.plugins.set(plugin.runtime, plugin);
  }

  get(runtime: RuntimeName): LanguagePlugin {
    const plugin = this.plugins.get(runtime);
    if (!plugin) throw new Error(`No plugin for runtime: ${runtime}`);
    return plugin;
  }

  async startAll(): Promise<void> {
    for (const plugin of this.plugins.values()) {
      await plugin.start();
    }
  }

  async stopAll(): Promise<void> {
    for (const plugin of this.plugins.values()) {
      await plugin.stop();
    }
  }
}

type LeaseEntry = {
  objectId: string;
  runtime: RuntimeName;
  ttlMs: number;
  lastAccessTime: number;
};

export class LeaseRegistry {
  private readonly leases = new Map<string, LeaseEntry>();

  upsert(ref: ObjectRef): void {
    this.leases.set(ref.objectId, {
      objectId: ref.objectId,
      runtime: ref.runtime,
      ttlMs: ref.ttlMs,
      lastAccessTime: ref.lastAccessTime,
    });
  }

  touch(objectId: string): void {
    const lease = this.leases.get(objectId);
    if (!lease) return;
    lease.lastAccessTime = Date.now();
  }

  delete(objectId: string): void {
    this.leases.delete(objectId);
  }

  expired(now = Date.now()): LeaseEntry[] {
    const out: LeaseEntry[] = [];
    for (const lease of this.leases.values()) {
      if (now - lease.lastAccessTime > lease.ttlMs) out.push(lease);
    }
    return out;
  }
}

export class RuntimeScheduler {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly leases: LeaseRegistry,
    private readonly plugins: PluginManager,
    private readonly intervalMs = 5_000,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(async () => {
      await this.collectExpired().catch(() => undefined);
    }, this.intervalMs);
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }

  private async collectExpired(): Promise<void> {
    const expired = this.leases.expired();
    for (const lease of expired) {
      const plugin = this.plugins.get(lease.runtime);
      await plugin.destroyObject(lease.objectId);
      this.leases.delete(lease.objectId);
    }
  }
}

export class CoreRuntime {
  private readonly plugins = new PluginManager();
  private readonly leases = new LeaseRegistry();
  private readonly scheduler = new RuntimeScheduler(this.leases, this.plugins);
  readonly sharedMemory = new SharedMemoryManager();

  registerPlugin(plugin: LanguagePlugin): void {
    this.plugins.register(plugin);
  }

  async start(): Promise<void> {
    await this.plugins.startAll();
    this.scheduler.start();
  }

  async stop(): Promise<void> {
    this.scheduler.stop();
    await this.plugins.stopAll();
  }

  async import(runtime: RuntimeName, library: string): Promise<ValuePayload> {
    const payload = await this.plugins.get(runtime).importLibrary(library);
    this.captureLease(payload);
    return this.materializeBuffer(runtime, payload);
  }

  async call(runtime: RuntimeName, objectId: string, method: string, args: unknown[]): Promise<ValuePayload> {
    this.leases.touch(objectId);
    await this.plugins.get(runtime).touchObject(objectId);

    const payload = await this.plugins.get(runtime).callMethod(objectId, method, args);
    this.captureLease(payload);
    return this.materializeBuffer(runtime, payload);
  }

  async getAttr(runtime: RuntimeName, objectId: string, attr: string): Promise<ValuePayload> {
    this.leases.touch(objectId);
    await this.plugins.get(runtime).touchObject(objectId);

    const payload = await this.plugins.get(runtime).getAttr(objectId, attr);
    this.captureLease(payload);
    return this.materializeBuffer(runtime, payload);
  }

  async release(runtime: RuntimeName, objectId: string): Promise<void> {
    await this.plugins.get(runtime).destroyObject(objectId);
    this.leases.delete(objectId);
  }

  private captureLease(payload: ValuePayload): void {
    if (payload.type !== "object_ref") return;
    this.leases.upsert(payload.ref);
  }

  private async materializeBuffer(runtime: RuntimeName, payload: ValuePayload): Promise<ValuePayload> {
    if (payload.type !== "shared_buffer") return payload;

    const bytes = Buffer.from(await this.plugins.get(runtime).fetchBuffer(payload.bufferId));
    const meta = this.sharedMemory.allocate(bytes, payload.format);

    const rewritten: SharedBufferRef = {
      ...payload,
      bufferId: meta.id,
      byteLength: meta.byteLength,
    };

    return rewritten;
  }
}
