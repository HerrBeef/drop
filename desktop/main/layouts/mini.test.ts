// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  getCurrentWindow: vi.fn(() => ({
    startDragging: vi.fn(),
    isMinimizable: vi.fn().mockResolvedValue(true),
    close: vi.fn(),
    minimize: vi.fn(),
  })),
}));

vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: mocks.getCurrentWindow,
}));

import MiniLayout from "./mini.vue";

describe("layouts/mini", () => {
  it("renders the mini layout container", () => {
    const wrapper = mount(MiniLayout, {
      global: {
        stubs: {
          MiniHeader: { template: "<div class=\"mini-header\">Header</div>" },
        },
      },
      slots: { default: "<p>Page content</p>" },
    });
    expect(wrapper.find(".mini-header").exists()).toBe(true);
  });

  it("renders slot content", () => {
    const wrapper = mount(MiniLayout, {
      global: {
        stubs: {
          MiniHeader: { template: "<div>Header</div>" },
        },
      },
      slots: { default: "<p>Page content</p>" },
    });
    expect(wrapper.text()).toContain("Page content");
  });

  it("applies correct background class", () => {
    const wrapper = mount(MiniLayout, {
      global: {
        stubs: {
          MiniHeader: { template: "<div>Header</div>" },
        },
      },
    });
    const classes = wrapper.find("div").classes();
    expect(classes).toContain("bg-zinc-950");
    expect(classes).toContain("h-screen");
  });
});
