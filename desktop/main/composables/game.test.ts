import { describe, it, expect, vi } from "vitest";
import type { GameStatus, RawGameStatus } from "~/types";
import { InstalledType } from "~/types";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(),
}));

import { parseStatus } from "./game";

describe("parseStatus", () => {
  it("returns the first status when present", () => {
    const first: GameStatus = { type: "Remote" };
    const second: GameStatus = { type: "Queued" };
    const raw: RawGameStatus = [first, second];
    expect(parseStatus(raw)).toBe(first);
  });

  it("returns the second status when first is null", () => {
    const second: GameStatus = { type: "Downloading" };
    const raw: RawGameStatus = [null, second];
    expect(parseStatus(raw)).toBe(second);
  });

  it("returns an Installed status with data", () => {
    const installed: GameStatus = {
      type: "Installed",
      install_type: { type: InstalledType.Installed },
      version_id: "v1",
      install_dir: "/games/my-game",
      update_available: false,
    };
    const raw: RawGameStatus = [installed, null];
    expect(parseStatus(raw)).toBe(installed);
  });

  it("throws when both statuses are null", () => {
    const raw: RawGameStatus = [null, null];
    expect(() => parseStatus(raw)).toThrow("No game status");
  });

  it("throws with a descriptive message when both are null", () => {
    const raw: RawGameStatus = [null, null];
    expect(() => parseStatus(raw)).toThrow(JSON.stringify([null, null]));
  });

  it("prefers first over second when both are present", () => {
    const first: GameStatus = { type: "Running" };
    const second: GameStatus = { type: "Remote" };
    const raw: RawGameStatus = [first, second];
    expect(parseStatus(raw)).toBe(first);
    expect(parseStatus(raw)).not.toBe(second);
  });
});
