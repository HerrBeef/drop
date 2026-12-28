// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { Suspense } from "vue";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

import QuitPage from "./quit.vue";

describe("pages/quit", () => {
  it("calls invoke with quit action on mount", async () => {
    mocks.invoke.mockResolvedValue(undefined);
    mount({
      components: { QuitPage },
      template: "<Suspense><QuitPage /></Suspense>",
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(mocks.invoke).toHaveBeenCalledWith("quit");
  });

  it("renders without errors when wrapped in Suspense", async () => {
    mocks.invoke.mockResolvedValue(undefined);
    const wrapper = mount({
      components: { QuitPage },
      template: "<Suspense><QuitPage /></Suspense>",
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(wrapper.exists()).toBe(true);
  });
});
