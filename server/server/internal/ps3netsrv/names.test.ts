import { describe, it, expect } from "vitest";
import { sanitizeIsoName, unescapeCommandPath } from "./names";

describe("sanitizeIsoName", () => {
  it("keeps plain names unchanged", () => {
    expect(sanitizeIsoName("My Game")).toBe("My Game");
  });

  it("replaces filesystem-invalid characters", () => {
    expect(sanitizeIsoName('a<b>c:d"e/f\\g|h?i*j')).toBe("a_b_c_d_e_f_g_h_i_j");
  });

  it("replaces control characters", () => {
    expect(sanitizeIsoName("game\u0000name\u001f")).toBe("game_name_");
  });

  it("trims trailing dots and spaces", () => {
    expect(sanitizeIsoName("game. ")).toBe("game");
  });

  it("falls back to a default for empty results", () => {
    expect(sanitizeIsoName("")).toBe("game");
    expect(sanitizeIsoName("???")).toBe("___");
    expect(sanitizeIsoName("   ")).toBe("game");
  });
});

describe("unescapeCommandPath", () => {
  it("passes plain paths through unchanged", () => {
    expect(unescapeCommandPath("game.iso")).toBe("game.iso");
    expect(unescapeCommandPath("PS3_GAME/USRDIR/EBOOT.BIN")).toBe(
      "PS3_GAME/USRDIR/EBOOT.BIN",
    );
  });

  it("unescapes backslash-escaped characters", () => {
    expect(unescapeCommandPath("My\\ Game.iso")).toBe("My Game.iso");
    expect(unescapeCommandPath("it\\'s.iso")).toBe("it's.iso");
    expect(unescapeCommandPath("dollar\\$sign.iso")).toBe("dollar$sign.iso");
  });

  it("strips one layer of surrounding quotes", () => {
    expect(unescapeCommandPath('"My Game.iso"')).toBe("My Game.iso");
    expect(unescapeCommandPath("'My Game.iso'")).toBe("My Game.iso");
  });

  it("trims surrounding whitespace", () => {
    expect(unescapeCommandPath("  game.iso  ")).toBe("game.iso");
  });
});
