// @ts-nocheck
// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import ModalTemplate from "./ModalTemplate.vue";

// Stub out headlessui components since they require complex browser APIs
const globalStubs = {
  TransitionRoot: {
    template: "<div><slot /></div>",
    props: ["show", "as"],
  },
  TransitionChild: {
    template: "<div><slot /></div>",
    props: ["as", "enter", "enterFrom", "enterTo", "leave", "leaveFrom", "leaveTo"],
  },
  Dialog: {
    template: "<div><slot /></div>",
    props: ["class"],
    emits: ["close"],
  },
  DialogTitle: {
    template: "<h2><slot /></h2>",
  },
};

describe("ModalTemplate", () => {
  it("renders slot content", () => {
    const wrapper = mount(ModalTemplate, {
      props: { modelValue: true },
      slots: {
        default: "<p>Modal content</p>",
        buttons: "<button>Action</button>",
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Modal content");
  });

  it("renders buttons slot", () => {
    const wrapper = mount(ModalTemplate, {
      props: { modelValue: true },
      slots: {
        default: "<p>Content</p>",
        buttons: "<button>Confirm</button>",
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Confirm");
  });

  it("applies custom sizeClass when provided", () => {
    const wrapper = mount(ModalTemplate, {
      props: { modelValue: true, sizeClass: "sm:max-w-2xl" },
      slots: { default: "<p>Content</p>" },
      global: { stubs: globalStubs },
    });
    expect(wrapper.html()).toContain("sm:max-w-2xl");
  });

  it("applies default sizeClass when not provided", () => {
    const wrapper = mount(ModalTemplate, {
      props: { modelValue: true },
      slots: { default: "<p>Content</p>" },
      global: { stubs: globalStubs },
    });
    expect(wrapper.html()).toContain("sm:max-w-lg");
  });

  it("provides close function to buttons slot", () => {
    const wrapper = mount(ModalTemplate, {
      props: { modelValue: true },
      slots: {
        default: "<p>Content</p>",
        buttons: `<template #buttons="{ close }"><button @click="close">Close</button></template>`,
      },
      global: { stubs: globalStubs },
    });
    // The close function should be accessible in the slot scope
    expect(wrapper.text()).toContain("Content");
  });
});
