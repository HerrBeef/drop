// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import Launch from "./Launch.vue";

describe("GameOptions/Launch", () => {
  const createModel = (overrides = {}) => ({
    launchTemplate: "{}",
    overrideProtonPath: "",
    overrideHandler: undefined,
    enableUpdates: true,
    manualLaunchExecutable: false,
    ...overrides,
  });

  it("renders the launch template label", () => {
    const wrapper = mount(Launch, {
      props: { modelValue: createModel() },
    });
    expect(wrapper.text()).toContain("Launch string template");
  });

  it("renders a text input", () => {
    const wrapper = mount(Launch, {
      props: { modelValue: createModel() },
    });
    expect(wrapper.find('input[type="text"]').exists()).toBe(true);
  });

  it("binds input to model.launchTemplate", () => {
    const wrapper = mount(Launch, {
      props: { modelValue: createModel({ launchTemplate: "/usr/bin/game {}" }) },
    });
    const input = wrapper.find("input");
    expect((input.element as HTMLInputElement).value).toBe("/usr/bin/game {}");
  });

  it("has placeholder text", () => {
    const wrapper = mount(Launch, {
      props: { modelValue: createModel() },
    });
    expect(wrapper.find("input").attributes("placeholder")).toBe("{}");
  });

  it("renders the description text", () => {
    const wrapper = mount(Launch, {
      props: { modelValue: createModel() },
    });
    expect(wrapper.text()).toContain("Override the launch string");
  });

  it("warns about blank launch string", () => {
    const wrapper = mount(Launch, {
      props: { modelValue: createModel() },
    });
    expect(wrapper.text()).toContain("Leaving it blank will cause the game not to start");
  });

  it("updates input value on user input", async () => {
    const wrapper = mount(Launch, {
      props: { modelValue: createModel() },
    });
    const input = wrapper.find("input");
    await input.setValue("custom {}");
    expect((input.element as HTMLInputElement).value).toBe("custom {}");
  });
});
