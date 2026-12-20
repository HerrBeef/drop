import { describe, it, expect } from "vitest";
import {
  COMMAND_LENGTH,
  MAX_DIR_ENTRY_NAME,
  OpCode,
  normalizeVirtualPath,
  openDirResult,
  openFileError,
  openFileResult,
  parseOpCode,
  parsePathLength,
  parseReadCD2048Params,
  parseReadFileParams,
  parseVisoMask,
  parseWriteFileLength,
  readDirEntryResult,
  readDirEntryV2Result,
  readDirResult,
  readFileResultLen,
  statFileResult,
  type VfsEntry,
} from "./protocol";

function makeCommand(opCode: number, data: Buffer = Buffer.alloc(14)): Buffer {
  const command = Buffer.alloc(COMMAND_LENGTH);
  command.writeUInt16BE(opCode, 0);
  data.copy(command, 2);
  return command;
}

const fileEntry: VfsEntry = {
  name: "game.iso",
  isDirectory: false,
  size: 123456789n,
  mtime: 1700000000n,
};

const dirEntry: VfsEntry = {
  name: "PS3ISO",
  isDirectory: true,
  size: 0n,
  mtime: 0n,
};

describe("command parsing", () => {
  it("parses the opcode", () => {
    expect(parseOpCode(makeCommand(OpCode.OpenFile))).toBe(OpCode.OpenFile);
    expect(parseOpCode(makeCommand(OpCode.ReadDir))).toBe(OpCode.ReadDir);
  });

  it("parses the path length", () => {
    const data = Buffer.alloc(14);
    data.writeUInt16BE(0x1234, 0);
    expect(parsePathLength(makeCommand(OpCode.OpenFile, data))).toBe(0x1234);
  });

  it("parses read file params", () => {
    const data = Buffer.alloc(14);
    data.writeUInt32BE(65536, 2);
    data.writeBigUInt64BE(123456789n, 6);
    const params = parseReadFileParams(makeCommand(OpCode.ReadFile, data));
    expect(params.bytesToRead).toBe(65536);
    expect(params.offset).toBe(123456789n);
  });

  it("parses read CD2048 params", () => {
    const data = Buffer.alloc(14);
    data.writeUInt32BE(7, 2);
    data.writeUInt32BE(3, 6);
    const params = parseReadCD2048Params(
      makeCommand(OpCode.ReadCD2048Critical, data),
    );
    expect(params.startSector).toBe(7);
    expect(params.sectorsToRead).toBe(3);
  });

  it("parses write file length", () => {
    const data = Buffer.alloc(14);
    data.writeUInt32BE(1024, 2);
    expect(parseWriteFileLength(makeCommand(OpCode.WriteFile, data))).toBe(
      1024,
    );
  });
});

describe("response serialization", () => {
  it("serializes openFileResult as size and mtime", () => {
    const buf = openFileResult(123456789n, 1700000000n);
    expect(buf.length).toBe(16);
    expect(buf.readBigInt64BE(0)).toBe(123456789n);
    expect(buf.readBigUInt64BE(8)).toBe(1700000000n);
  });

  it("serializes openFileError with size -1", () => {
    const buf = openFileError();
    expect(buf.length).toBe(16);
    expect(buf.readBigInt64BE(0)).toBe(-1n);
  });

  it("serializes openDirResult", () => {
    expect(openDirResult(true).readInt32BE(0)).toBe(0);
    expect(openDirResult(false).readInt32BE(0)).toBe(-1);
  });

  it("serializes readDirEntryResult for a file", () => {
    const buf = readDirEntryResult(fileEntry);
    expect(buf.length).toBe(11 + "game.iso".length);
    expect(buf.readBigInt64BE(0)).toBe(123456789n);
    expect(buf.readUInt16BE(8)).toBe("game.iso".length);
    expect(buf.readUInt8(10)).toBe(0);
    expect(buf.subarray(11).toString()).toBe("game.iso");
  });

  it("serializes readDirEntryResult for a directory with size 0", () => {
    const buf = readDirEntryResult(dirEntry);
    expect(buf.readBigInt64BE(0)).toBe(0n);
    expect(buf.readUInt8(10)).toBe(1);
    expect(buf.subarray(11).toString()).toBe("PS3ISO");
  });

  it("serializes readDirEntryResult for no more entries", () => {
    const buf = readDirEntryResult(null);
    expect(buf.length).toBe(11);
    expect(buf.readBigInt64BE(0)).toBe(-1n);
    expect(buf.readUInt16BE(8)).toBe(0);
  });

  it("serializes readDirEntryV2Result with timestamps", () => {
    const buf = readDirEntryV2Result(fileEntry);
    expect(buf.length).toBe(35 + "game.iso".length);
    expect(buf.readBigInt64BE(0)).toBe(123456789n);
    expect(buf.readBigUInt64BE(8)).toBe(1700000000n);
    expect(buf.readBigUInt64BE(16)).toBe(1700000000n);
    expect(buf.readBigUInt64BE(24)).toBe(1700000000n);
    expect(buf.readUInt16BE(32)).toBe("game.iso".length);
    expect(buf.readUInt8(34)).toBe(0);
    expect(buf.subarray(35).toString()).toBe("game.iso");
  });

  it("serializes readDirEntryV2Result for no more entries", () => {
    const buf = readDirEntryV2Result(null);
    expect(buf.length).toBe(35);
    expect(buf.readBigInt64BE(0)).toBe(-1n);
  });

  it("serializes statFileResult", () => {
    const buf = statFileResult(fileEntry);
    expect(buf.length).toBe(33);
    expect(buf.readBigInt64BE(0)).toBe(123456789n);
    expect(buf.readBigUInt64BE(8)).toBe(1700000000n);
    expect(buf.readUInt8(32)).toBe(0);
  });

  it("serializes statFileResult error with size -1", () => {
    const buf = statFileResult(null);
    expect(buf.length).toBe(33);
    expect(buf.readBigInt64BE(0)).toBe(-1n);
  });

  it("serializes readDirResult with fixed-size entries", () => {
    const buf = readDirResult([fileEntry, dirEntry]);
    expect(buf.readBigInt64BE(0)).toBe(2n);

    const entrySize = 8 + 8 + 1 + MAX_DIR_ENTRY_NAME;
    expect(buf.length).toBe(8 + 2 * entrySize);

    const first = buf.subarray(8, 8 + entrySize);
    expect(first.readBigInt64BE(0)).toBe(123456789n);
    expect(first.readBigUInt64BE(8)).toBe(1700000000n);
    expect(first.readUInt8(16)).toBe(0);
    expect(first.subarray(17, 17 + 8).toString()).toBe("game.iso");
    expect(first.subarray(17 + 8).every((b) => b === 0)).toBe(true);

    const second = buf.subarray(8 + entrySize);
    expect(second.readBigInt64BE(0)).toBe(0n);
    expect(second.readUInt8(16)).toBe(1);
    expect(second.subarray(17, 17 + 6).toString()).toBe("PS3ISO");
  });

  it("serializes readFileResultLen", () => {
    expect(readFileResultLen(42).readInt32BE(0)).toBe(42);
  });
});

describe("normalizeVirtualPath", () => {
  it("normalizes the root", () => {
    expect(normalizeVirtualPath("/")).toBe("/");
    expect(normalizeVirtualPath("")).toBe("/");
  });

  it("strips trailing and duplicate slashes", () => {
    expect(normalizeVirtualPath("/PS3ISO/")).toBe("/PS3ISO");
    expect(normalizeVirtualPath("//PS3ISO//")).toBe("/PS3ISO");
  });

  it("converts backslashes", () => {
    expect(normalizeVirtualPath("\\PS3ISO\\game.iso")).toBe("/PS3ISO/game.iso");
  });

  it("resolves dot segments", () => {
    expect(normalizeVirtualPath("/PS3ISO/./game.iso")).toBe("/PS3ISO/game.iso");
    expect(normalizeVirtualPath("/PS3ISO/sub/../game.iso")).toBe(
      "/PS3ISO/game.iso",
    );
  });

  it("rejects paths escaping the root", () => {
    expect(normalizeVirtualPath("/../etc/passwd")).toBeUndefined();
    expect(normalizeVirtualPath("/PS3ISO/../../etc/passwd")).toBeUndefined();
    expect(normalizeVirtualPath("..")).toBeUndefined();
  });
});

describe("parseVisoMask", () => {
  it("detects the PS3 mask", () => {
    expect(parseVisoMask("/***PS3***/GAMES/MyGame")).toEqual({
      ps3Mode: true,
      path: "/GAMES/MyGame",
    });
  });

  it("detects the DVD mask", () => {
    expect(parseVisoMask("/***DVD***/GAMES/MyGame")).toEqual({
      ps3Mode: false,
      path: "/GAMES/MyGame",
    });
  });

  it("handles a bare mask", () => {
    expect(parseVisoMask("/***PS3***")).toEqual({
      ps3Mode: true,
      path: "/",
    });
  });

  it("returns undefined without a mask", () => {
    expect(parseVisoMask("/GAMES/MyGame")).toBeUndefined();
    expect(parseVisoMask("/PS3ISO/game.iso")).toBeUndefined();
  });

  it("does not match partial mask names", () => {
    expect(parseVisoMask("/***PS3***/x")).not.toBeUndefined();
    expect(parseVisoMask("/***PS3**/x")).toBeUndefined();
    expect(parseVisoMask("/x/***PS3***/GAMES/y")).toBeUndefined();
  });
});
