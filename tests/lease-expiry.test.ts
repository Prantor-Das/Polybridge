import { describe, expect, it } from "vitest";
import { LeaseRegistry, PluginManager, RuntimeScheduler, type LanguagePlugin } from "../packages/core/src/index.ts";
import type { ValuePayload } from "../packages/protocol/src/index.ts";

class MockPlugin implements LanguagePlugin {
  readonly runtime = "python" as const;
  destroyed: string[] = [];

  async start(): Promise<void> {}
  async stop(): Promise<void> {}
  async importLibrary(_name: string): Promise<ValuePayload> {
    return { type: "primitive", value: null };
  }
  async callMethod(_objectId: string, _method: string, _args: unknown[]): Promise<ValuePayload> {
    return { type: "primitive", value: null };
  }
  async getAttr(_objectId: string, _attr: string): Promise<ValuePayload> {
    return { type: "primitive", value: null };
  }
  async fetchBuffer(_bufferId: string): Promise<Uint8Array> {
    return new Uint8Array();
  }
  async destroyObject(objectId: string): Promise<void> {
    this.destroyed.push(objectId);
  }
  async touchObject(_objectId: string): Promise<void> {}
}

describe("lease expiry", () => {
  it("reaps expired leases", async () => {
    const leases = new LeaseRegistry();
    const plugins = new PluginManager();
    const plugin = new MockPlugin();
    plugins.register(plugin);

    leases.upsert({
      objectId: "obj_lease",
      runtime: "python",
      lastAccessTime: Date.now() - 1_000,
      ttlMs: 10,
    });

    const scheduler = new RuntimeScheduler(leases, plugins, 10);
    scheduler.start();

    await new Promise((resolve) => setTimeout(resolve, 50));
    scheduler.stop();

    expect(plugin.destroyed).toEqual(["obj_lease"]);
  });
});
