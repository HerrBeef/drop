// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: mocks.invoke,
}));

import OfflineHeaderWidget from "./OfflineHeaderWidget.vue";

describe("OfflineHeaderWidget", () => {
  it("renders a button", () => {
    const wrapper = mount(OfflineHeaderWidget);
    expect(wrapper.find("button").exists()).toBe(true);
  });

  it("displays Offline text", () => {
    const wrapper = mount(OfflineHeaderWidget);
    expect(wrapper.text()).toContain("Offline");
  });

  it("renders a cloud icon", () => {
    const wrapper = mount(OfflineHeaderWidget);
    expect(wrapper.find("svg").exists()).toBe(true);
  });

  it("applies styling classes", () => {
    const wrapper = mount(OfflineHeaderWidget);
    const classes = wrapper.find("button").classes();
    expect(classes.some((c) => c.includes("bg-zinc-900"))).toBe(true);
    expect(classes.some((c) => c.includes("text-zinc-400"))).toBe(true);
    expect(classes.some((c) => c.includes("rounded-sm"))).toBe(true);
  });

  it("calls check_online when clicked", async () => {
    mocks.invoke.mockResolvedValue(false);
    const wrapper = mount(OfflineHeaderWidget);
    await wrapper.find("button").trigger("click");
    expect(mocks.invoke).toHaveBeenCalledWith("check_online");
  });
});
