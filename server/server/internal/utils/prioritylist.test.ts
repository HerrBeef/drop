import { describe, it, expect } from "vitest";
import { PriorityList, PriorityListIndexed } from "./prioritylist";

describe("PriorityList", () => {
  it("returns items in insertion order when priorities are equal", () => {
    const list = new PriorityList<string>();
    list.push("first", 0);
    list.push("second", 0);
    list.push("third", 0);

    expect(list.values()).toEqual(["first", "second", "third"]);
  });

  it("returns higher priority items first", () => {
    const list = new PriorityList<string>();
    list.push("low", 0);
    list.push("high", 10);
    list.push("medium", 5);

    expect(list.values()).toEqual(["high", "medium", "low"]);
  });

  it("uses insertion order as tiebreaker for equal priorities", () => {
    const list = new PriorityList<string>();
    list.push("a", 5);
    list.push("b", 10);
    list.push("c", 5);
    list.push("d", 10);

    expect(list.values()).toEqual(["b", "d", "a", "c"]);
  });

  it("caches sorted results until modified", () => {
    const list = new PriorityList<string>();
    list.push("a", 0);
    list.push("b", 1);

    const first = list.values();
    const second = list.values();
    expect(first).toBe(second);
  });

  it("invalidates cache on push", () => {
    const list = new PriorityList<string>();
    list.push("a", 0);
    const first = list.values();

    list.push("b", 1);
    const second = list.values();

    expect(first).not.toBe(second);
    expect(second).toEqual(["b", "a"]);
  });

  it("invalidates cache on pop", () => {
    const list = new PriorityList<string>();
    list.push("a", 0);
    list.push("b", 1);
    const first = list.values();

    list.pop();
    const second = list.values();

    expect(first).not.toBe(second);
  });

  it("pop removes and returns item at index", () => {
    const list = new PriorityList<string>();
    list.push("a", 0);
    list.push("b", 0);
    list.push("c", 0);

    const removed = list.pop(1);
    expect(removed.object).toBe("b");
    expect(list.values()).toEqual(["a", "c"]);
  });

  it("find returns matching item", () => {
    const list = new PriorityList<string>();
    list.push("apple", 0);
    list.push("banana", 0);
    list.push("cherry", 0);

    expect(list.find((v) => v.startsWith("b"))).toBe("banana");
  });

  it("find returns undefined when no match", () => {
    const list = new PriorityList<string>();
    list.push("apple", 0);

    expect(list.find((v) => v === "zebra")).toBeUndefined();
  });

  it("handles empty list", () => {
    const list = new PriorityList<string>();
    expect(list.values()).toEqual([]);
  });
});

describe("PriorityListIndexed", () => {
  interface Item {
    id: string;
    name: string;
  }

  it("indexes items by string property", () => {
    const list = new PriorityListIndexed<Item>("id");
    list.push({ id: "a", name: "Apple" });
    list.push({ id: "b", name: "Banana" });

    expect(list.get("a")).toEqual({ id: "a", name: "Apple" });
    expect(list.get("b")).toEqual({ id: "b", name: "Banana" });
  });

  it("indexes items by function property", () => {
    const list = new PriorityListIndexed<Item>("id");
    list.push({ id: "x", name: "X" });

    expect(list.get("x")?.name).toBe("X");
  });

  it("removes item from index on pop", () => {
    const list = new PriorityListIndexed<Item>("id");
    list.push({ id: "a", name: "Apple" });
    list.push({ id: "b", name: "Banana" });

    list.pop(0);

    expect(list.get("a")).toBeUndefined();
    expect(list.get("b")).toEqual({ id: "b", name: "Banana" });
  });

  it("returns undefined for missing index", () => {
    const list = new PriorityListIndexed<Item>("id");
    expect(list.get("nonexistent")).toBeUndefined();
  });

  it("maintains priority ordering alongside indexing", () => {
    const list = new PriorityListIndexed<Item>("id");
    list.push({ id: "low", name: "Low" }, 0);
    list.push({ id: "high", name: "High" }, 10);

    expect(list.values().map((i) => i.id)).toEqual(["high", "low"]);
    expect(list.get("low")?.name).toBe("Low");
    expect(list.get("high")?.name).toBe("High");
  });
});
