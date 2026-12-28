import { describe, it, expect, beforeEach } from "vitest";
import { useAppState } from "./app-state";
import { resetMockState } from "../tests/setup";
import { AppStatus } from "~/types";

describe("useAppState", () => {
  beforeEach(() => resetMockState());

  it("returns undefined by default", () => {
    const state = useAppState();
    expect(state.value).toBeUndefined();
  });

  it("returns the same ref on subsequent calls", () => {
    const a = useAppState();
    const b = useAppState();
    expect(a).toBe(b);
  });

  it("can be set and read back", () => {
    const state = useAppState();
    state.value = { status: AppStatus.SignedIn, umuState: "NotNeeded" };
    expect(state.value?.status).toBe(AppStatus.SignedIn);
    expect(state.value?.umuState).toBe("NotNeeded");
  });
});
