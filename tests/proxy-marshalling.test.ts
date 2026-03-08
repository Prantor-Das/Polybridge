import { describe, expect, it } from "vitest";
import { marshalProxyArg, marshalProxyArgs } from "../packages/sdk/src/index.ts";

describe("proxy argument marshalling", () => {
  it("converts proxy refs to wire refs", () => {
    const proxied = {
      __ref: {
        objectId: "obj_123",
        runtime: "python",
        lastAccessTime: Date.now(),
        ttlMs: 60_000,
      },
    };

    const out = marshalProxyArg(proxied);
    expect(out).toEqual({ __object_ref: "obj_123" });
  });

  it("preserves non-ref values", () => {
    const input = [1, "a", { x: 1 }, null];
    const out = marshalProxyArgs(input);
    expect(out).toEqual(input);
  });
});
