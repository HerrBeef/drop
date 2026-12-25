import { describe, expect, it } from "vitest";

import { mergeCarouselImages, toggleCarouselSelection } from "./carousel";

describe("toggleCarouselSelection", () => {
  it("adds and removes IDs without mutating the previous selection", () => {
    const original = new Set(["one"]);
    const added = toggleCarouselSelection(original, "two");
    const removed = toggleCarouselSelection(added, "one");

    expect([...original]).toEqual(["one"]);
    expect([...added]).toEqual(["one", "two"]);
    expect([...removed]).toEqual(["two"]);
  });
});

describe("mergeCarouselImages", () => {
  it("appends selected images in library order", () => {
    const selected = new Set(["third", "second"]);

    expect(
      mergeCarouselImages(["existing"], ["first", "second", "third"], selected),
    ).toEqual(["existing", "second", "third"]);
  });

  it("skips existing and duplicate IDs without changing current order", () => {
    const current = ["second", "first"];
    const library = ["first", "second", "second", "third"];

    expect(mergeCarouselImages(current, library, new Set(library))).toEqual([
      "second",
      "first",
      "third",
    ]);
    expect(current).toEqual(["second", "first"]);
  });

  it("returns the current images for an empty selection", () => {
    expect(mergeCarouselImages(["one"], ["one", "two"], new Set())).toEqual([
      "one",
    ]);
  });
});
