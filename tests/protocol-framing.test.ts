import { describe, expect, it } from "vitest";
import { encodeFrame, LengthPrefixedDecoder, type BridgeMessage } from "../packages/protocol/src/index.ts";

describe("protocol framing", () => {
  it("decodes split frames", () => {
    const m1: BridgeMessage = {
      id: "1",
      type: "import",
      runtime: "python",
      library: "numpy",
    };
    const m2: BridgeMessage = {
      id: "2",
      type: "call",
      runtime: "python",
      objectId: "obj_1",
      method: "mean",
      args: [1, 2, 3],
    };

    const f1 = encodeFrame(m1);
    const f2 = encodeFrame(m2);
    const combined = Buffer.concat([f1, f2]);

    const decoder = new LengthPrefixedDecoder();
    const part1 = combined.subarray(0, 5);
    const part2 = combined.subarray(5, f1.length + 2);
    const part3 = combined.subarray(f1.length + 2);

    expect(decoder.push(part1)).toEqual([]);
    expect(decoder.push(part2)).toEqual([m1]);
    expect(decoder.push(part3)).toEqual([m2]);
  });
});
