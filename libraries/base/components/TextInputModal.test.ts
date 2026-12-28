// @ts-nocheck
// @vitest-environment happy-dom
import { describe, it, expect } from "vitest";
import { mount } from "@vue/test-utils";
import TextInputModal from "./TextInputModal.vue";

const defaultProps = {
  zHeight: 50,
  loading: false,
  data: {
    title: "Enter Name",
    description: "Please enter your name",
  },
};

const stubs = {
  LoadingButton: {
    template: "<button @click=\"$emit('click')\"><slot /></button>",
    props: ["loading"],
    emits: ["click"],
  },
};

describe("TextInputModal", () => {
  it("renders the title", () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Enter Name");
  });

  it("renders the description", () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Please enter your name");
  });

  it("renders a text input", () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.find('input[type="text"]').exists()).toBe(true);
  });

  it("renders placeholder when provided", () => {
    const wrapper = mount(TextInputModal, {
      props: {
        ...defaultProps,
        data: { ...defaultProps.data, placeholder: "Type here..." },
      },
      global: { stubs },
    });
    expect(wrapper.find("input").attributes("placeholder")).toBe("Type here...");
  });

  it("uses default value when dft is provided", () => {
    const wrapper = mount(TextInputModal, {
      props: {
        ...defaultProps,
        data: { ...defaultProps.data, dft: "default value" },
      },
      global: { stubs },
    });
    expect((wrapper.find("input").element as HTMLInputElement).value).toBe(
      "default value",
    );
  });

  it("starts with empty input when no dft", () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect((wrapper.find("input").element as HTMLInputElement).value).toBe("");
  });

  it("renders default submit button text", () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Submit");
  });

  it("renders custom button text when provided", () => {
    const wrapper = mount(TextInputModal, {
      props: {
        ...defaultProps,
        data: { ...defaultProps.data, buttonText: "Save" },
      },
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Save");
  });

  it("renders a cancel button", () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });
    expect(wrapper.text()).toContain("Cancel");
  });

  it("emits submit event with input value on form submit", async () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });

    const input = wrapper.find("input");
    await input.setValue("hello world");
    await wrapper.find("form").trigger("submit");

    expect(wrapper.emitted("event")).toBeTruthy();
    const event = wrapper.emitted("event")![0];
    expect(event?.[0]).toBe("submit");
    expect(event?.[1]).toBe("hello world");
  });

  it("emits cancel event when cancel button is clicked", async () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });

    const buttons = wrapper.findAll("button");
    const cancelButton = buttons.find((b) => b.text() === "Cancel");
    expect(cancelButton).toBeDefined();
    await cancelButton!.trigger("click");

    expect(wrapper.emitted("event")).toBeTruthy();
    expect(wrapper.emitted("event")![0]).toEqual(["cancel"]);
  });

  it("updates input value reactively", async () => {
    const wrapper = mount(TextInputModal, {
      props: defaultProps,
      global: { stubs },
    });

    const input = wrapper.find("input");
    await input.setValue("test");
    expect((input.element as HTMLInputElement).value).toBe("test");
    await input.setValue("test updated");
    expect((input.element as HTMLInputElement).value).toBe("test updated");
  });
});
