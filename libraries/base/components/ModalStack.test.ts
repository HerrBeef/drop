// @ts-nocheck
// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import { ref } from "vue";

// Mock useModalStack before importing ModalStack
const mockStack = ref<Array<{
  component: unknown;
  type: number;
  callback: (event: string, close: () => void, ...args: unknown[]) => void;
  loading: { value: boolean };
  data: Record<string, unknown>;
}>>([]);

vi.stubGlobal("useModalStack", () => mockStack);

import ModalStack from "./ModalStack.vue";

describe("ModalStack", () => {
  beforeEach(() => {
    mockStack.value = [];
  });

  it("renders nothing when stack is empty", () => {
    const wrapper = mount(ModalStack);
    expect(wrapper.find("#modalstack").exists()).toBe(true);
    expect(wrapper.findAll("[data-test-modal]").length).toBe(0);
  });

  it("renders modalstack container div", () => {
    const wrapper = mount(ModalStack);
    expect(wrapper.find("#modalstack").exists()).toBe(true);
  });

  it("renders a modal component for each item in the stack", async () => {
    const MockModal = {
      name: "MockModal",
      props: ["zHeight", "loading", "data"],
      template: "<div class=\"mock-modal\">{{ data.title }}</div>",
      emits: ["event"],
    };

    mockStack.value = [
      {
        component: MockModal,
        type: 1,
        callback: vi.fn(),
        loading: ref(false),
        data: { title: "Test Modal" },
      },
    ];

    const wrapper = mount(ModalStack);
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("Test Modal");
  });

  it("renders multiple modals", async () => {
    const MockModal = {
      name: "MockModal",
      props: ["zHeight", "loading", "data"],
      template: "<div class=\"mock-modal\">{{ data.title }}</div>",
      emits: ["event"],
    };

    mockStack.value = [
      {
        component: MockModal,
        type: 1,
        callback: vi.fn(),
        loading: ref(false),
        data: { title: "First" },
      },
      {
        component: MockModal,
        type: 0,
        callback: vi.fn(),
        loading: ref(false),
        data: { title: "Second" },
      },
    ];

    const wrapper = mount(ModalStack);
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("First");
    expect(wrapper.text()).toContain("Second");
  });

  it("passes z-height based on stack position", async () => {
    let receivedZHeight: number | undefined;
    const MockModal = {
      name: "MockModal",
      props: ["zHeight", "loading", "data"],
      template: "<div />",
      emits: ["event"],
      mounted() {
        receivedZHeight = (this as unknown as { zHeight: number }).zHeight;
      },
    };

    mockStack.value = [
      {
        component: MockModal,
        type: 1,
        callback: vi.fn(),
        loading: ref(false),
        data: { title: "Test" },
      },
    ];

    mount(ModalStack);
    await new Promise((r) => setTimeout(r, 0));
    // First modal (index 0) gets z-height (0 + 1) * 50 = 50
    expect(receivedZHeight).toBe(50);
  });

  it("calls modal callback when event is emitted", async () => {
    const callback = vi.fn();
    const MockModal = {
      name: "MockModal",
      props: ["zHeight", "loading", "data"],
      template: "<button @click=\"$emit('event', 'confirm')\">Confirm</button>",
      emits: ["event"],
    };

    mockStack.value = [
      {
        component: MockModal,
        type: 0,
        callback,
        loading: ref(false),
        data: { title: "Test" },
      },
    ];

    const wrapper = mount(ModalStack);
    await wrapper.vm.$nextTick();
    await wrapper.find("button").trigger("click");

    expect(callback).toHaveBeenCalled();
    expect(callback.mock.calls[0]?.[0]).toBe("confirm");
  });

  it("removes modal from stack when close is called", async () => {
    const MockModal = {
      name: "MockModal",
      props: ["zHeight", "loading", "data"],
      template: "<button @click=\"$emit('event', 'close')\">Close</button>",
      emits: ["event"],
    };

    mockStack.value = [
      {
        component: MockModal,
        type: 1,
        callback: (_event: string, close: () => void) => close(),
        loading: ref(false),
        data: { title: "Test" },
      },
    ];

    const wrapper = mount(ModalStack);
    await wrapper.vm.$nextTick();
    expect(mockStack.value).toHaveLength(1);

    await wrapper.find("button").trigger("click");
    await wrapper.vm.$nextTick();

    expect(mockStack.value).toHaveLength(0);
  });

  it("sets loading to true during callback execution", async () => {
    let loadingDuringCallback: boolean | undefined;
    const MockModal = {
      name: "MockModal",
      props: ["zHeight", "loading", "data"],
      template: "<button @click=\"$emit('event', 'confirm')\">Go</button>",
      emits: ["event"],
    };

    mockStack.value = [
      {
        component: MockModal,
        type: 0,
        callback: async () => {
          loadingDuringCallback = (mockStack.value[0]?.loading as unknown as boolean);
          await new Promise((r) => setTimeout(r, 10));
        },
        loading: ref(false),
        data: { title: "Test" },
      },
    ];

    const wrapper = mount(ModalStack);
    await wrapper.vm.$nextTick();
    await wrapper.find("button").trigger("click");

    // loading is set to true before callback and false after
    expect(loadingDuringCallback).toBe(true);
  });
});
