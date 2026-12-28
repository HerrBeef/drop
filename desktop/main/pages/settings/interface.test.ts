// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import SettingsInterfacePage from "./interface.vue";

describe("pages/settings/interface", () => {
  it("renders the under construction message", () => {
    const wrapper = mount(SettingsInterfacePage);
    expect(wrapper.text()).toContain("Under construction");
  });

  it("renders the explanation text", () => {
    const wrapper = mount(SettingsInterfacePage);
    expect(wrapper.text()).toContain("This page hasn't been implemented yet.");
  });

  it("renders a wrench icon", () => {
    const wrapper = mount(SettingsInterfacePage);
    expect(wrapper.find("svg").exists()).toBe(true);
  });
});
