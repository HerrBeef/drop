// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

vi.stubGlobal("definePageMeta", vi.fn());

import AuthProcessingPage from "./processing.vue";

describe("pages/auth/processing", () => {
  it("renders the connecting heading", () => {
    const wrapper = mount(AuthProcessingPage);
    expect(wrapper.text()).toContain("Connecting to instance...");
  });

  it("renders the loading description", () => {
    const wrapper = mount(AuthProcessingPage);
    expect(wrapper.text()).toContain("Connecting to Headwater server");
  });

  it("renders a loading spinner", () => {
    const wrapper = mount(AuthProcessingPage);
    expect(wrapper.find('[role="status"]').exists()).toBe(true);
    expect(wrapper.find("svg").exists()).toBe(true);
  });

  it("has sr-only loading text", () => {
    const wrapper = mount(AuthProcessingPage);
    expect(wrapper.text()).toContain("Loading...");
  });

  it("calls definePageMeta with mini layout", () => {
    mount(AuthProcessingPage);
    expect(definePageMeta).toHaveBeenCalledWith({ layout: "mini" });
  });
});
