// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import Updates from "./Updates.vue";

describe("GameOptions/Updates", () => {
  const createModel = (overrides = {}) => ({
    launchTemplate: "{}",
    overrideProtonPath: "",
    overrideHandler: undefined,
    enableUpdates: true,
    manualLaunchExecutable: false,
    ...overrides,
  });

  const globalStubs = {
    Switch: {
      template: "<button role=\"switch\" :aria-checked=\"modelValue\"><slot /></button>",
      props: ["modelValue"],
    },
  };

  it("renders the enable updates heading", () => {
    const wrapper = mount(Updates, {
      props: { modelValue: createModel() },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Enable update checks");
  });

  it("renders the description", () => {
    const wrapper = mount(Updates, {
      props: { modelValue: createModel() },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("automatically check for updates");
  });

  it("renders a switch component", () => {
    const wrapper = mount(Updates, {
      props: { modelValue: createModel() },
      global: { stubs: globalStubs },
    });
    expect(wrapper.find('[role="switch"]').exists()).toBe(true);
  });

  it("reflects enableUpdates=true in model", () => {
    const wrapper = mount(Updates, {
      props: { modelValue: createModel({ enableUpdates: true }) },
      global: { stubs: globalStubs },
    });
    const switchEl = wrapper.find('[role="switch"]');
    expect(switchEl.attributes("aria-checked")).toBe("true");
  });

  it("reflects enableUpdates=false in model", () => {
    const wrapper = mount(Updates, {
      props: { modelValue: createModel({ enableUpdates: false }) },
      global: { stubs: globalStubs },
    });
    const switchEl = wrapper.find('[role="switch"]');
    expect(switchEl.attributes("aria-checked")).toBe("false");
  });
});
