// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

import InstallDirectorySelector from "./InstallDirectorySelector.vue";

describe("InstallDirectorySelector", () => {
  const globalStubs = {
    Listbox: {
      template: "<div><slot /></div>",
      props: ["modelValue"],
    },
    ListboxLabel: { template: "<label><slot /></label>" },
    ListboxButton: { template: "<button><slot /></button>" },
    ListboxOptions: { template: "<div><slot /></div>" },
    ListboxOption: {
      template: "<div><slot :active=\"false\" :selected=\"false\" /></div>",
      props: ["value"],
    },
    ChevronUpDownIcon: { template: "<svg />" },
    CheckIcon: { template: "<svg />" },
  };

  it("renders the label", () => {
    const wrapper = mount(InstallDirectorySelector, {
      props: {
        installDirs: ["/games", "/mnt/games"],
        modelValue: 0,
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Install to");
  });

  it("displays the selected directory", () => {
    const wrapper = mount(InstallDirectorySelector, {
      props: {
        installDirs: ["/games", "/mnt/games"],
        modelValue: 0,
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("/games");
  });

  it("displays the second directory when modelValue is 1", () => {
    const wrapper = mount(InstallDirectorySelector, {
      props: {
        installDirs: ["/games", "/mnt/games"],
        modelValue: 1,
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("/mnt/games");
  });
});
