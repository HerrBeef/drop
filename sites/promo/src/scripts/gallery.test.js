// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  openModal,
  closeModal,
  shouldCloseOnBackdropClick,
  shouldCloseOnKeydown,
} from "./gallery.js";

describe("openModal", () => {
  let modal;
  let modalImg;

  beforeEach(() => {
    modal = {
      classList: {
        add: vi.fn(),
        remove: vi.fn(),
      },
    };
    modalImg = { src: "" };
    document.body.style.overflow = "";
  });

  it("sets the image src", () => {
    openModal(modal, modalImg, "https://example.com/image.png");
    expect(modalImg.src).toBe("https://example.com/image.png");
  });

  it("adds the open class to the modal", () => {
    openModal(modal, modalImg, "https://example.com/image.png");
    expect(modal.classList.add).toHaveBeenCalledWith("open");
  });

  it("sets body overflow to hidden", () => {
    openModal(modal, modalImg, "https://example.com/image.png");
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("returns true on success", () => {
    const result = openModal(modal, modalImg, "https://example.com/image.png");
    expect(result).toBe(true);
  });

  it("returns false when src is missing", () => {
    const result = openModal(modal, modalImg, undefined);
    expect(result).toBe(false);
    expect(modal.classList.add).not.toHaveBeenCalled();
  });

  it("returns false when src is empty string", () => {
    const result = openModal(modal, modalImg, "");
    expect(result).toBe(false);
  });

  it("returns false when modal is null", () => {
    const result = openModal(null, modalImg, "https://example.com/image.png");
    expect(result).toBe(false);
  });

  it("returns false when modalImg is null", () => {
    const result = openModal(modal, null, "https://example.com/image.png");
    expect(result).toBe(false);
  });
});

describe("closeModal", () => {
  let modal;

  beforeEach(() => {
    modal = {
      classList: {
        add: vi.fn(),
        remove: vi.fn(),
      },
    };
    document.body.style.overflow = "hidden";
  });

  it("removes the open class", () => {
    closeModal(modal);
    expect(modal.classList.remove).toHaveBeenCalledWith("open");
  });

  it("resets body overflow", () => {
    closeModal(modal);
    expect(document.body.style.overflow).toBe("");
  });

  it("handles null modal gracefully", () => {
    expect(() => closeModal(null)).not.toThrow();
  });

  it("handles undefined modal gracefully", () => {
    expect(() => closeModal(undefined)).not.toThrow();
  });
});

describe("shouldCloseOnBackdropClick", () => {
  it("returns true when target is the modal", () => {
    const modal = { id: "modal" };
    const event = { target: modal };
    expect(shouldCloseOnBackdropClick(event, modal)).toBe(true);
  });

  it("returns false when target is a child element", () => {
    const modal = { id: "modal" };
    const child = { id: "child" };
    const event = { target: child };
    expect(shouldCloseOnBackdropClick(event, modal)).toBe(false);
  });
});

describe("shouldCloseOnKeydown", () => {
  it("returns true for Escape key", () => {
    expect(shouldCloseOnKeydown({ key: "Escape" })).toBe(true);
  });

  it("returns false for other keys", () => {
    expect(shouldCloseOnKeydown({ key: "Enter" })).toBe(false);
    expect(shouldCloseOnKeydown({ key: "a" })).toBe(false);
    expect(shouldCloseOnKeydown({ key: "Tab" })).toBe(false);
  });
});
