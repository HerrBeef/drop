import { describe, it, expect } from "vitest";
import { matchEmulatorSuggestion } from "./emulator-suggestions";

describe("matchEmulatorSuggestion", () => {
  describe("extension suggestions", () => {
    it("matches a lowercased extension", () => {
      expect(matchEmulatorSuggestion(".iso", "game.iso", ".iso")).toBe(true);
    });

    it("does not match a different extension", () => {
      expect(matchEmulatorSuggestion(".iso", "game.pkg", ".pkg")).toBe(false);
    });

    it("keeps the original case-sensitive comparison for extensions", () => {
      expect(matchEmulatorSuggestion(".ISO", "game.iso", ".iso")).toBe(false);
    });

    it("does not match files without extension", () => {
      expect(matchEmulatorSuggestion(".iso", "game", "")).toBe(false);
    });
  });

  describe("path suffix suggestions", () => {
    it("matches a PS3 disc dump EBOOT.BIN case-insensitively", () => {
      expect(
        matchEmulatorSuggestion(
          "ps3_game/usrdir/eboot.bin",
          "PS3_GAME/USRDIR/EBOOT.BIN",
          ".bin",
        ),
      ).toBe(true);
    });

    it("matches a PS3 disc marker file", () => {
      expect(
        matchEmulatorSuggestion("ps3_disc.sfb", "PS3_DISC.SFB", ".sfb"),
      ).toBe(true);
    });

    it("matches a nested path suffix", () => {
      expect(
        matchEmulatorSuggestion(
          "usrdir/eboot.bin",
          "MyGame/PS3_GAME/USRDIR/EBOOT.BIN",
          ".bin",
        ),
      ).toBe(true);
    });

    it("matches a root-level file exactly", () => {
      expect(matchEmulatorSuggestion("eboot.bin", "EBOOT.BIN", ".bin")).toBe(
        true,
      );
    });

    it("matches windows-style path separators", () => {
      expect(
        matchEmulatorSuggestion(
          "ps3_game/usrdir/eboot.bin",
          "PS3_GAME\\USRDIR\\EBOOT.BIN",
          ".bin",
        ),
      ).toBe(true);
    });

    it("does not match a partial name segment", () => {
      expect(matchEmulatorSuggestion("eboot.bin", "myeboot.bin", ".bin")).toBe(
        false,
      );
    });

    it("does not match a different path", () => {
      expect(
        matchEmulatorSuggestion(
          "ps3_game/usrdir/eboot.bin",
          "PS3_GAME/USRDIR/other.bin",
          ".bin",
        ),
      ).toBe(false);
    });

    it("ignores leading and trailing slashes in the suggestion", () => {
      expect(
        matchEmulatorSuggestion("/ps3_disc.sfb/", "PS3_DISC.SFB", ".sfb"),
      ).toBe(true);
    });

    it("returns false for an empty suggestion", () => {
      expect(matchEmulatorSuggestion("", "game.iso", ".iso")).toBe(false);
      expect(matchEmulatorSuggestion("/", "game.iso", ".iso")).toBe(false);
    });
  });
});
