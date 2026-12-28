// @vitest-environment happy-dom
import { describe, it, expect, vi } from "vitest";
import { mount } from "@vue/test-utils";

import ErrorPage from "./error.vue";

describe("error.vue", () => {
  const globalStubs = {
    NuxtLayout: { template: "<div><slot /></div>", props: ["name"] },
    NuxtLink: { template: "<a><slot /></a>" },
    Logo: { template: "<svg class=\"logo\" />" },
  };

  it("renders the error status code", () => {
    const wrapper = mount(ErrorPage, {
      props: {
        error: { statusCode: 404, statusMessage: "Not Found" },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("404");
  });

  it("renders the Oh no! heading", () => {
    const wrapper = mount(ErrorPage, {
      props: {
        error: { statusCode: 500, statusMessage: "Server Error" },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Oh no!");
  });

  it("displays statusMessage when provided", () => {
    const wrapper = mount(ErrorPage, {
      props: {
        error: { statusCode: 500, statusMessage: "Custom error message" },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Custom error message");
  });

  it("displays message when statusMessage is not provided", () => {
    const wrapper = mount(ErrorPage, {
      props: {
        error: { statusCode: 500, message: "Error message" },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Error message");
  });

  it("displays default message when neither is provided", () => {
    const wrapper = mount(ErrorPage, {
      props: {
        error: { statusCode: 500 },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("An unknown error occurred");
  });

  it("renders a back to store link", () => {
    const wrapper = mount(ErrorPage, {
      props: {
        error: { statusCode: 500, statusMessage: "Error" },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Back to store");
  });

  it("renders the Logo", () => {
    const wrapper = mount(ErrorPage, {
      props: {
        error: { statusCode: 500, statusMessage: "Error" },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.find(".logo").exists()).toBe(true);
  });

  it("renders documentation link in footer", () => {
    const wrapper = mount(ErrorPage, {
      props: {
        error: { statusCode: 500, statusMessage: "Error" },
      },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Documentation");
  });

  it("handles undefined error gracefully", () => {
    const wrapper = mount(ErrorPage, {
      props: { error: undefined },
      global: { stubs: globalStubs },
    });
    expect(wrapper.text()).toContain("Oh no!");
    expect(wrapper.text()).toContain("An unknown error occurred");
  });
});
