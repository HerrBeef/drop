import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NavigationItem } from "~/types";
import { resetMockState } from "../tests/setup";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  afterEach: vi.fn(),
  fullPath: "/",
}));

(globalThis as Record<string, unknown>).useRouter = () => ({
  push: mocks.push,
  afterEach: mocks.afterEach,
});
(globalThis as Record<string, unknown>).useRoute = () => ({
  get fullPath() {
    return mocks.fullPath;
  },
});

import { useCurrentNavigationIndex } from "./current-page-engine";

const navigation: NavigationItem[] = [
  { prefix: "/", route: "/", label: "Home" },
  { prefix: "/library", route: "/library", label: "Library" },
  { prefix: "/library/game", route: "/library/game", label: "Game" },
  { prefix: "/settings", route: "/settings", label: "Settings" },
];

describe("useCurrentNavigationIndex", () => {
  beforeEach(() => {
    resetMockState();
    mocks.fullPath = "/";
    mocks.push.mockClear();
    mocks.afterEach.mockClear();
  });

  it("returns -1 when no navigation matches", () => {
    mocks.fullPath = "/nonexistent";
    const { currentNavigation } = useCurrentNavigationIndex([]);
    expect(currentNavigation.value).toBe(-1);
  });

  it("matches the root path", () => {
    mocks.fullPath = "/";
    const { currentNavigation } = useCurrentNavigationIndex(navigation);
    expect(currentNavigation.value).toBe(0);
  });

  it("matches a specific prefix", () => {
    mocks.fullPath = "/library";
    const { currentNavigation } = useCurrentNavigationIndex(navigation);
    expect(currentNavigation.value).toBe(1);
  });

  it("prefers the longest matching route", () => {
    mocks.fullPath = "/library/game/123";
    const { currentNavigation } = useCurrentNavigationIndex(navigation);
    expect(currentNavigation.value).toBe(2);
  });

  it("matches settings page", () => {
    mocks.fullPath = "/settings";
    const { currentNavigation } = useCurrentNavigationIndex(navigation);
    expect(currentNavigation.value).toBe(3);
  });

  it("registers an afterEach hook on the router", () => {
    mocks.fullPath = "/";
    useCurrentNavigationIndex(navigation);
    expect(mocks.afterEach).toHaveBeenCalledOnce();
  });

  it("recalculateNavigation updates the index", () => {
    mocks.fullPath = "/";
    const { currentNavigation, recalculateNavigation } =
      useCurrentNavigationIndex(navigation);
    expect(currentNavigation.value).toBe(0);

    mocks.fullPath = "/settings";
    recalculateNavigation();
    expect(currentNavigation.value).toBe(3);
  });
});
