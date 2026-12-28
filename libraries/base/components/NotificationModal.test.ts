// @ts-nocheck
// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import NotificationModal from "./NotificationModal.vue";

const defaultProps = {
  zHeight: 50,
  loading: false,
  data: {
    title: "Notification",
    description: "Something happened",
  },
};

const stubs = {
  LoadingButton: {
    template: "<button @click=\"$emit('click')\"><slot /></button>",
    props: ["loading"],
    emits: ["click"],
  },
};

describe("NotificationModal", () => {
  it("renders the title", () => {
    const wrapper = mount(NotificationModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Notification");
  });

  it("renders the description", () => {
    const wrapper = mount(NotificationModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Something happened");
  });

  it("renders default button text as Close", () => {
    const wrapper = mount(NotificationModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Close");
  });

  it("renders custom button text when provided", () => {
    const wrapper = mount(NotificationModal, {
      props: {
        ...defaultProps,
        data: { ...defaultProps.data, buttonText: "Got it" },
      },
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Got it");
  });

  it("emits close event when button is clicked", async () => {
    const wrapper = mount(NotificationModal, {
      props: defaultProps,
      global: { stubs },
    });

    await wrapper.find("button").trigger("click");
    expect(wrapper.emitted("event")).toBeTruthy();
    expect(wrapper.emitted("event")![0]).toEqual(["close"]);
  });

  it("does not render a cancel button", () => {
    const wrapper = mount(NotificationModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.text()).not.toContain("Cancel");
  });
});
