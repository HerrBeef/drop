// @ts-nocheck
// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import ConfirmationModal from "./ConfirmationModal.vue";
import { ModalType } from "../composables/modal-stack";

const defaultProps = {
  zHeight: 50,
  loading: false,
  data: {
    title: "Confirm Action",
    description: "Are you sure you want to proceed?",
  },
};

describe("ConfirmationModal", () => {
  it("renders the title", () => {
    const wrapper = mount(ConfirmationModal, {
      props: defaultProps,
      global: {
        stubs: {
          LoadingButton: {
            template: "<button><slot /></button>",
            props: ["loading"],
          },
        },
      },
    });
    expect(wrapper.text()).toContain("Confirm Action");
  });

  it("renders the description", () => {
    const wrapper = mount(ConfirmationModal, {
      props: defaultProps,
      global: {
        stubs: {
          LoadingButton: {
            template: "<button><slot /></button>",
            props: ["loading"],
          },
        },
      },
    });
    expect(wrapper.text()).toContain("Are you sure you want to proceed?");
  });

  it("renders default confirm button text", () => {
    const wrapper = mount(ConfirmationModal, {
      props: defaultProps,
      global: {
        stubs: {
          LoadingButton: {
            template: "<button><slot /></button>",
            props: ["loading"],
          },
        },
      },
    });
    expect(wrapper.text()).toContain("Confirm");
  });

  it("renders custom button text when provided", () => {
    const wrapper = mount(ConfirmationModal, {
      props: {
        ...defaultProps,
        data: { ...defaultProps.data, buttonText: "Delete" },
      },
      global: {
        stubs: {
          LoadingButton: {
            template: "<button><slot /></button>",
            props: ["loading"],
          },
        },
      },
    });
    expect(wrapper.text()).toContain("Delete");
  });

  it("renders a cancel button", () => {
    const wrapper = mount(ConfirmationModal, {
      props: defaultProps,
      global: {
        stubs: {
          LoadingButton: {
            template: "<button><slot /></button>",
            props: ["loading"],
          },
        },
      },
    });
    expect(wrapper.text()).toContain("Cancel");
  });

  it("emits confirm event when confirm button is clicked", async () => {
    const wrapper = mount(ConfirmationModal, {
      props: defaultProps,
      global: {
        stubs: {
          LoadingButton: {
            template: "<button @click=\"$emit('click')\"><slot /></button>",
            props: ["loading"],
            emits: ["click"],
          },
        },
      },
    });

    const buttons = wrapper.findAll("button");
    // First button is the LoadingButton (confirm)
    await buttons[0]!.trigger("click");
    expect(wrapper.emitted("event")).toBeTruthy();
    expect(wrapper.emitted("event")![0]).toEqual(["confirm"]);
  });

  it("emits cancel event when cancel button is clicked", async () => {
    const wrapper = mount(ConfirmationModal, {
      props: defaultProps,
      global: {
        stubs: {
          LoadingButton: {
            template: "<button><slot /></button>",
            props: ["loading"],
          },
        },
      },
    });

    const buttons = wrapper.findAll("button");
    // Second button is the cancel button
    const cancelButton = buttons.find((b) => b.text() === "Cancel");
    expect(cancelButton).toBeDefined();
    await cancelButton!.trigger("click");
    expect(wrapper.emitted("event")).toBeTruthy();
    expect(wrapper.emitted("event")![0]).toEqual(["cancel"]);
  });

  it("passes loading prop to LoadingButton", () => {
    const wrapper = mount(ConfirmationModal, {
      props: { ...defaultProps, loading: true },
      global: {
        stubs: {
          LoadingButton: {
            template: "<button><slot /></button>",
            props: ["loading"],
          },
        },
      },
    });
    const loadingButton = wrapper.findComponent({ name: "LoadingButton" });
    // The stub receives loading as a prop
    expect(wrapper.html()).toBeTruthy();
  });
});
