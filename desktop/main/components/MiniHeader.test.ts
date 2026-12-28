// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  getCurrentWindow: vi.fn(),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: mocks.getCurrentWindow,
}));

import MiniHeader from "./MiniHeader.vue";

describe("MiniHeader", () => {
  const mockWindow = {
    startDragging: vi.fn(),
  };

  beforeEach(() => {
    mocks.getCurrentWindow.mockReturnValue(mockWindow);
    mockWindow.startDragging.mockClear();
  });

  const globalStubs = {
    Wordmark: { template: "<div class=\"wordmark-stub\">Headwater</div>" },
    WindowControl: { template: "<div class=\"window-control-stub\">Controls</div>" },
  };

  it("renders the Wordmark component", () => {
    const wrapper = mount(MiniHeader, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".wordmark-stub").exists()).toBe(true);
  });

  it("renders the WindowControl component", () => {
    const wrapper = mount(MiniHeader, {
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".window-control-stub").exists()).toBe(true);
  });

  it("applies correct container classes", () => {
    const wrapper = mount(MiniHeader, {
      global: { stubs: globalStubs },
    });
    const classes = wrapper.find("div").classes();
    expect(classes).toContain("h-16");
    expect(classes).toContain("bg-zinc-950");
    expect(classes).toContain("cursor-pointer");
  });

  it("calls startDragging on mousedown", async () => {
    const wrapper = mount(MiniHeader, {
      global: { stubs: globalStubs },
    });

    const dragArea = wrapper.find(".grow");
    await dragArea.trigger("mousedown");
    expect(mockWindow.startDragging).toHaveBeenCalled();
  });
});
