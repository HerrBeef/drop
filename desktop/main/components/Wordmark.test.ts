// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import Wordmark from "./Wordmark.vue";

describe("Wordmark", () => {
  it("renders the Headwater text", () => {
    const wrapper = mount(Wordmark, {
      global: {
        stubs: {
          Logo: { template: "<svg class=\"logo-stub\" />" },
        },
      },
    });
    expect(wrapper.text()).toContain("Headwater");
  });

  it("renders the Logo component", () => {
    const wrapper = mount(Wordmark, {
      global: {
        stubs: {
          Logo: { template: "<svg class=\"logo-stub\" />" },
        },
      },
    });
    expect(wrapper.find(".logo-stub").exists()).toBe(true);
  });

  it("applies uppercase styling to text", () => {
    const wrapper = mount(Wordmark, {
      global: {
        stubs: {
          Logo: { template: "<svg />" },
        },
      },
    });
    const span = wrapper.find("span");
    expect(span.classes()).toContain("uppercase");
  });

  it("applies font-display and bold classes", () => {
    const wrapper = mount(Wordmark, {
      global: {
        stubs: {
          Logo: { template: "<svg />" },
        },
      },
    });
    const span = wrapper.find("span");
    expect(span.classes()).toContain("font-display");
    expect(span.classes()).toContain("font-bold");
  });
});
