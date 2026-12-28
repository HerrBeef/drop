// @ts-nocheck
import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetMockState } from "../tests/setup";

vi.mock("../components/ConfirmationModal.vue", () => ({
  default: { name: "ConfirmationModal" },
}));
vi.mock("../components/NotificationModal.vue", () => ({
  default: { name: "NotificationModal" },
}));
vi.mock("../components/TextInputModal.vue", () => ({
  default: { name: "TextInputModal" },
}));

describe("modal-stack", () => {
  beforeEach(() => {
    vi.resetModules();
    resetMockState();
  });

  describe("ModalType enum", () => {
    it("has Confirmation, Notification, and TextInput values", async () => {
      const { ModalType } = await import("./modal-stack");
      expect(ModalType.Confirmation).toBe(0);
      expect(ModalType.Notification).toBe(1);
      expect(ModalType.TextInput).toBe(2);
    });
  });

  describe("useModalStack", () => {
    it("returns an empty array by default", async () => {
      const { useModalStack } = await import("./modal-stack");
      const stack = useModalStack();
      expect(stack.value).toEqual([]);
    });

    it("returns the same ref on subsequent calls", async () => {
      const { useModalStack } = await import("./modal-stack");
      const a = useModalStack();
      const b = useModalStack();
      expect(a).toBe(b);
    });
  });

  describe("createModal", () => {
    it("pushes a confirmation modal onto the stack", async () => {
      const { createModal, useModalStack, ModalType } = await import(
        "./modal-stack"
      );
      const callback = vi.fn();

      createModal(
        ModalType.Confirmation,
        { title: "Confirm?", description: "Are you sure?" },
        callback,
      );

      const stack = useModalStack();
      expect(stack.value).toHaveLength(1);
      expect(stack.value[0].type).toBe(ModalType.Confirmation);
      expect(stack.value[0].data.title).toBe("Confirm?");
      expect(stack.value[0].data.description).toBe("Are you sure?");
      expect(stack.value[0].callback).toBe(callback);
      // Vue unwraps refs in reactive objects, so loading is the raw boolean
      expect(stack.value[0].loading).toBe(false);
      expect(stack.value[0].component).toEqual({ name: "ConfirmationModal" });
    });

    it("pushes a notification modal onto the stack", async () => {
      const { createModal, useModalStack, ModalType } = await import(
        "./modal-stack"
      );
      const callback = vi.fn();

      createModal(
        ModalType.Notification,
        { title: "Notice", description: "Something happened" },
        callback,
      );

      const stack = useModalStack();
      expect(stack.value).toHaveLength(1);
      expect(stack.value[0].type).toBe(ModalType.Notification);
      expect(stack.value[0].component).toEqual({ name: "NotificationModal" });
    });

    it("pushes a text input modal onto the stack", async () => {
      const { createModal, useModalStack, ModalType } = await import(
        "./modal-stack"
      );
      const callback = vi.fn();

      createModal(
        ModalType.TextInput,
        {
          title: "Enter name",
          description: "Type your name",
          placeholder: "Name...",
          dft: "default",
        },
        callback,
      );

      const stack = useModalStack();
      expect(stack.value).toHaveLength(1);
      expect(stack.value[0].type).toBe(ModalType.TextInput);
      expect(stack.value[0].data.placeholder).toBe("Name...");
      expect(stack.value[0].data.dft).toBe("default");
      expect(stack.value[0].component).toEqual({ name: "TextInputModal" });
    });

    it("pushes multiple modals onto the stack", async () => {
      const { createModal, useModalStack, ModalType } = await import(
        "./modal-stack"
      );

      createModal(
        ModalType.Notification,
        { title: "First", description: "First modal" },
        vi.fn(),
      );
      createModal(
        ModalType.Confirmation,
        { title: "Second", description: "Second modal" },
        vi.fn(),
      );

      const stack = useModalStack();
      expect(stack.value).toHaveLength(2);
      expect(stack.value[0].data.title).toBe("First");
      expect(stack.value[1].data.title).toBe("Second");
    });

    it("preserves optional buttonText in data", async () => {
      const { createModal, useModalStack, ModalType } = await import(
        "./modal-stack"
      );

      createModal(
        ModalType.Confirmation,
        {
          title: "Delete?",
          description: "This cannot be undone",
          buttonText: "Delete",
        },
        vi.fn(),
      );

      const stack = useModalStack();
      expect(stack.value[0].data.buttonText).toBe("Delete");
    });

    it("initializes loading as false", async () => {
      const { createModal, useModalStack, ModalType } = await import(
        "./modal-stack"
      );

      createModal(
        ModalType.Notification,
        { title: "Test", description: "Test" },
        vi.fn(),
      );

      const stack = useModalStack();
      const modal = stack.value[0];
      // Vue unwraps refs in reactive objects, so loading is the raw boolean
      expect(modal.loading).toBe(false);
    });
  });
});
