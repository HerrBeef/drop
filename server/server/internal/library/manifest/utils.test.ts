import { describe, it, expect } from "vitest";
import { castManifest } from "./utils";

describe("castManifest", () => {
  it("parses a JSON string manifest", () => {
    const manifest = {
      version: "2",
      size: 1024,
      key: new Array(16).fill(1),
      chunks: {
        abc: {
          files: [
            { filename: "game.exe", start: 0, length: 100, permissions: 0 },
          ],
          checksum: "sum",
          iv: new Array(16).fill(2),
        },
      },
    };

    const result = castManifest(JSON.stringify(manifest));

    expect(result).toEqual(manifest);
    expect(result.version).toBe("2");
    expect(result.chunks.abc.files[0].filename).toBe("game.exe");
  });

  it("throws on invalid JSON", () => {
    expect(() => castManifest("not json")).toThrow();
  });
});
