import { describe, it, expect, afterEach } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { recursivelyReaddir } from "./recursivedirs";

const tempDirs: string[] = [];

function makeTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "drop-recursivedirs-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("recursivelyReaddir", () => {
  it("returns an empty array for an empty directory", () => {
    const dir = makeTempDir();
    expect(recursivelyReaddir(dir)).toEqual([]);
  });

  it("lists top-level files with their full paths", () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, "a.txt"), "a");
    fs.writeFileSync(path.join(dir, "b.txt"), "b");

    const result = recursivelyReaddir(dir);

    expect(result.sort()).toEqual(
      [path.join(dir, "a.txt"), path.join(dir, "b.txt")].sort(),
    );
  });

  it("recurses into nested directories", () => {
    const dir = makeTempDir();
    const nested = path.join(dir, "sub", "deeper");
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(dir, "top.txt"), "top");
    fs.writeFileSync(path.join(nested, "deep.txt"), "deep");

    const result = recursivelyReaddir(dir);

    expect(result.sort()).toEqual(
      [path.join(dir, "top.txt"), path.join(nested, "deep.txt")].sort(),
    );
  });

  it("does not include directory paths in the result", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "sub"));
    fs.writeFileSync(path.join(dir, "sub", "file.txt"), "x");

    const result = recursivelyReaddir(dir);

    expect(result).toHaveLength(1);
    expect(result[0]).toBe(path.join(dir, "sub", "file.txt"));
  });

  it("returns an empty array when depth is 0", () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, "a.txt"), "a");

    expect(recursivelyReaddir(dir, 0)).toEqual([]);
  });

  it("does not descend into subdirectories when depth is 1", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "sub"));
    fs.writeFileSync(path.join(dir, "top.txt"), "top");
    fs.writeFileSync(path.join(dir, "sub", "deep.txt"), "deep");

    const result = recursivelyReaddir(dir, 1);

    expect(result).toEqual([path.join(dir, "top.txt")]);
  });

  it("respects deeper depth limits", () => {
    const dir = makeTempDir();
    const level1 = path.join(dir, "l1");
    const level2 = path.join(level1, "l2");
    fs.mkdirSync(level2, { recursive: true });
    fs.writeFileSync(path.join(level2, "deep.txt"), "deep");

    expect(recursivelyReaddir(dir, 1)).toEqual([]);
    expect(recursivelyReaddir(dir, 2)).toEqual([]);
    expect(recursivelyReaddir(dir, 3)).toEqual([path.join(level2, "deep.txt")]);
  });
});
