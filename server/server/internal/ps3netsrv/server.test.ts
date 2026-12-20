import { describe, it, expect, beforeAll, afterAll } from "vitest";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Ps3netsrvServer } from "./server";
import {
  OpCode,
  COMMAND_LENGTH,
  MAX_DIR_ENTRY_NAME,
  parseVisoMask,
} from "./protocol";
import { SECTOR_SIZE } from "./iso9660";
import type { Ps3netsrvFileHandle, Ps3netsrvVfs } from "./vfs";
import type { VfsEntry } from "./protocol";
import {
  buildVirtualIso,
  VirtualIsoHandle,
  type BuiltVirtualIso,
} from "./viso";
import { buildSfo, createJbDump, pattern } from "./test-fixtures";

const FILE_CONTENTS = Buffer.alloc(256 * 1024);
for (let i = 0; i < FILE_CONTENTS.length; i++) {
  FILE_CONTENTS[i] = i % 251;
}

class FakeFileHandle implements Ps3netsrvFileHandle {
  constructor(
    public size: bigint,
    public mtime: bigint,
  ) {}

  async read(offset: bigint, length: number): Promise<Buffer> {
    const start = Number(offset);
    const end = Math.min(start + length, Number(this.size));
    return FILE_CONTENTS.subarray(start, end);
  }

  async close(): Promise<void> {}
}

class FakeVfs implements Ps3netsrvVfs {
  async stat(p: string): Promise<VfsEntry | undefined> {
    if (p === "/") return { name: "", isDirectory: true, size: 0n, mtime: 0n };
    if (p === "/PS3ISO")
      return { name: "PS3ISO", isDirectory: true, size: 0n, mtime: 0n };
    if (p === "/PS3ISO/game.iso")
      return {
        name: "game.iso",
        isDirectory: false,
        size: BigInt(FILE_CONTENTS.length),
        mtime: 1700000000n,
      };
    return undefined;
  }

  async listDir(p: string): Promise<VfsEntry[] | undefined> {
    if (p === "/")
      return [{ name: "PS3ISO", isDirectory: true, size: 0n, mtime: 0n }];
    if (p === "/PS3ISO") {
      const entry = await this.stat("/PS3ISO/game.iso");
      return entry ? [entry] : [];
    }
    return undefined;
  }

  async openFile(p: string): Promise<Ps3netsrvFileHandle | undefined> {
    const entry = await this.stat(p);
    if (!entry || entry.isDirectory) return undefined;
    return new FakeFileHandle(entry.size, entry.mtime);
  }

  async dirSize(p: string): Promise<bigint | undefined> {
    if (p === "/PS3ISO" || p === "/") return BigInt(FILE_CONTENTS.length);
    const entry = await this.stat(p);
    return entry?.size;
  }
}

class TestClient {
  private socket: net.Socket;
  private buffer: Buffer = Buffer.alloc(0);
  private waiter: (() => void) | null = null;
  private ended = false;

  private constructor(socket: net.Socket) {
    this.socket = socket;
    socket.on("data", (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.waiter?.();
    });
    const onEnd = () => {
      this.ended = true;
      this.waiter?.();
    };
    socket.on("end", onEnd);
    socket.on("close", onEnd);
    socket.on("error", onEnd);
  }

  static async connect(port: number): Promise<TestClient> {
    const socket = net.connect(port, "127.0.0.1");
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", () => resolve());
      socket.once("error", reject);
    });
    return new TestClient(socket);
  }

  get closed(): boolean {
    return this.ended;
  }

  close() {
    this.socket.destroy();
  }

  private async waitForData(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.waiter = resolve;
    });
    this.waiter = null;
  }

  async readExact(length: number): Promise<Buffer | null> {
    while (this.buffer.length < length) {
      if (this.ended) return null;
      await this.waitForData();
    }
    const out = this.buffer.subarray(0, length);
    this.buffer = this.buffer.subarray(length);
    return out;
  }

  async command(
    opCode: number,
    data: Buffer = Buffer.alloc(14),
    payload?: Buffer,
  ): Promise<void> {
    const command = Buffer.alloc(COMMAND_LENGTH);
    command.writeUInt16BE(opCode, 0);
    data.copy(command, 2);
    this.socket.write(command);
    if (payload) this.socket.write(payload);
  }

  async pathCommand(opCode: number, path: string): Promise<void> {
    const data = Buffer.alloc(14);
    data.writeUInt16BE(path.length, 0);
    await this.command(opCode, data, Buffer.from(path, "utf8"));
  }

  async readFileCommand(
    opCode: number,
    bytesToRead: number,
    offset: bigint,
  ): Promise<void> {
    const data = Buffer.alloc(14);
    data.writeUInt32BE(bytesToRead, 2);
    data.writeBigUInt64BE(offset, 6);
    await this.command(opCode, data);
  }
}

describe("Ps3netsrvServer", () => {
  let server: Ps3netsrvServer;
  let port: number;
  let client: TestClient;

  beforeAll(async () => {
    server = new Ps3netsrvServer(new FakeVfs());
    await server.start(0, "127.0.0.1");
    port = server.address()!.port;
  });

  afterAll(async () => {
    await server.stop();
  });

  async function freshClient(): Promise<TestClient> {
    client?.close();
    client = await TestClient.connect(port);
    return client;
  }

  it("lists the root directory via ReadDirEntry", async () => {
    const c = await freshClient();

    await c.pathCommand(OpCode.OpenDir, "/");
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(0);

    await c.command(OpCode.ReadDirEntry);
    const entry = (await c.readExact(11))!;
    expect(entry.readBigInt64BE(0)).toBe(0n);
    expect(entry.readUInt8(10)).toBe(1);
    const nameLen = entry.readUInt16BE(8);
    expect((await c.readExact(nameLen))!.toString()).toBe("PS3ISO");

    await c.command(OpCode.ReadDirEntry);
    const end = (await c.readExact(11))!;
    expect(end.readBigInt64BE(0)).toBe(-1n);
  });

  it("lists ISOs via ReadDirEntryV2 with size and mtime", async () => {
    const c = await freshClient();

    await c.pathCommand(OpCode.OpenDir, "/PS3ISO");
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(0);

    await c.command(OpCode.ReadDirEntryV2);
    const entry = (await c.readExact(35))!;
    expect(entry.readBigInt64BE(0)).toBe(BigInt(FILE_CONTENTS.length));
    expect(entry.readBigUInt64BE(8)).toBe(1700000000n);
    expect(entry.readUInt8(34)).toBe(0);
    const nameLen = entry.readUInt16BE(32);
    expect((await c.readExact(nameLen))!.toString()).toBe("game.iso");
  });

  it("fails to open a directory that does not exist", async () => {
    const c = await freshClient();
    await c.pathCommand(OpCode.OpenDir, "/NOPE");
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(-1);
  });

  it("stats files and reports errors for unknown paths", async () => {
    const c = await freshClient();

    await c.pathCommand(OpCode.StatFile, "/PS3ISO/game.iso");
    const stat = (await c.readExact(33))!;
    expect(stat.readBigInt64BE(0)).toBe(BigInt(FILE_CONTENTS.length));
    expect(stat.readUInt8(32)).toBe(0);

    await c.pathCommand(OpCode.StatFile, "/PS3ISO/missing.iso");
    const missing = (await c.readExact(33))!;
    expect(missing.readBigInt64BE(0)).toBe(-1n);
  });

  it("rejects path traversal attempts", async () => {
    const c = await freshClient();

    await c.pathCommand(OpCode.StatFile, "/PS3ISO/../../../etc/passwd");
    expect((await c.readExact(33))!.readBigInt64BE(0)).toBe(-1n);

    await c.pathCommand(OpCode.OpenFile, "/../etc/passwd");
    expect((await c.readExact(16))!.readBigInt64BE(0)).toBe(-1n);
  });

  it("opens a file and reads it with ReadFile and ReadFileCritical", async () => {
    const c = await freshClient();

    await c.pathCommand(OpCode.OpenFile, "/PS3ISO/game.iso");
    const opened = (await c.readExact(16))!;
    expect(opened.readBigInt64BE(0)).toBe(BigInt(FILE_CONTENTS.length));
    expect(opened.readBigUInt64BE(8)).toBe(1700000000n);

    await c.readFileCommand(OpCode.ReadFile, 100, 0n);
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(100);
    expect(
      (await c.readExact(100))!.equals(FILE_CONTENTS.subarray(0, 100)),
    ).toBe(true);

    await c.readFileCommand(OpCode.ReadFileCritical, 50, 1000n);
    expect(
      (await c.readExact(50))!.equals(FILE_CONTENTS.subarray(1000, 1050)),
    ).toBe(true);

    const closeData = Buffer.alloc(14);
    closeData.writeUInt16BE("/CLOSEFILE".length, 0);
    await c.command(OpCode.OpenFile, closeData, Buffer.from("/CLOSEFILE"));
    expect((await c.readExact(16))!.readBigInt64BE(0)).toBe(0n);

    await c.readFileCommand(OpCode.ReadFile, 100, 0n);
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(0);
  });

  it("returns an error when opening a missing file", async () => {
    const c = await freshClient();
    await c.pathCommand(OpCode.OpenFile, "/PS3ISO/missing.iso");
    expect((await c.readExact(16))!.readBigInt64BE(0)).toBe(-1n);
  });

  it("returns short reads at end of file", async () => {
    const c = await freshClient();

    await c.pathCommand(OpCode.OpenFile, "/PS3ISO/game.iso");
    await c.readExact(16);

    await c.readFileCommand(
      OpCode.ReadFile,
      1000,
      BigInt(FILE_CONTENTS.length - 100),
    );
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(100);
    expect((await c.readExact(100))!.length).toBe(100);
  });

  it("rejects write operations but keeps the session usable", async () => {
    const c = await freshClient();

    await c.pathCommand(OpCode.CreateFile, "/PS3ISO/new.iso");
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(-1);

    const writeData = Buffer.alloc(14);
    writeData.writeUInt32BE(5, 2);
    await c.command(OpCode.WriteFile, writeData, Buffer.from("hello"));
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(-1);

    await c.pathCommand(OpCode.DeleteFile, "/PS3ISO/game.iso");
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(-1);

    await c.pathCommand(OpCode.StatFile, "/PS3ISO/game.iso");
    expect((await c.readExact(33))!.readBigInt64BE(0)).toBe(
      BigInt(FILE_CONTENTS.length),
    );
  });

  it("serves ReadDir with fixed-size entries", async () => {
    const c = await freshClient();

    await c.pathCommand(OpCode.OpenDir, "/PS3ISO");
    await c.readExact(4);

    await c.command(OpCode.ReadDir);
    const header = (await c.readExact(8))!;
    expect(header.readBigInt64BE(0)).toBe(1n);

    const entrySize = 8 + 8 + 1 + MAX_DIR_ENTRY_NAME;
    const entry = (await c.readExact(entrySize))!;
    expect(entry.readBigInt64BE(0)).toBe(BigInt(FILE_CONTENTS.length));
    expect(entry.subarray(17, 17 + 8).toString()).toBe("game.iso");
  });

  it("serves GetDirSize", async () => {
    const c = await freshClient();
    await c.pathCommand(OpCode.GetDirSize, "/PS3ISO");
    expect((await c.readExact(8))!.readBigInt64BE(0)).toBe(
      BigInt(FILE_CONTENTS.length),
    );
  });

  it("closes the connection on unknown opcodes", async () => {
    const c = await freshClient();
    await c.command(0x9999);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(c.closed).toBe(true);
  });

  it("supports multiple sequential clients", async () => {
    const first = await freshClient();
    await first.pathCommand(OpCode.StatFile, "/PS3ISO/game.iso");
    expect((await first.readExact(33))!.readBigInt64BE(0)).toBe(
      BigInt(FILE_CONTENTS.length),
    );

    const second = await freshClient();
    await second.pathCommand(OpCode.StatFile, "/PS3ISO/game.iso");
    expect((await second.readExact(33))!.readBigInt64BE(0)).toBe(
      BigInt(FILE_CONTENTS.length),
    );
  });
});

describe("Ps3netsrvServer with JB folder virtual ISOs", () => {
  let tempDir: string;
  let jbRoot: string;
  let server: Ps3netsrvServer;
  let port: number;
  let reference: BuiltVirtualIso;
  const eboot = pattern(5000, 3);

  class JBTestVfs implements Ps3netsrvVfs {
    async stat(p: string): Promise<VfsEntry | undefined> {
      if (p === "/GAMES") {
        return { name: "GAMES", isDirectory: true, size: 0n, mtime: 0n };
      }
      if (p === "/GAMES/TestGame") {
        return { name: "TestGame", isDirectory: true, size: 0n, mtime: 0n };
      }
      return undefined;
    }

    async listDir(p: string): Promise<VfsEntry[] | undefined> {
      if (p === "/GAMES") {
        return [{ name: "TestGame", isDirectory: true, size: 0n, mtime: 0n }];
      }
      return undefined;
    }

    async openFile(p: string): Promise<Ps3netsrvFileHandle | undefined> {
      const masked = parseVisoMask(p);
      if (!masked || masked.path !== "/GAMES/TestGame") return undefined;

      const built = buildVirtualIso({
        root: jbRoot,
        ps3Mode: masked.ps3Mode,
        randomBytes: (size) => Buffer.alloc(size, 0xab),
      });
      return new VirtualIsoHandle(built, new Date());
    }

    async dirSize(): Promise<bigint | undefined> {
      return undefined;
    }
  }

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "ps3netsrv-jb-test-"));
    jbRoot = createJbDump(tempDir, "TestGame", {
      "PS3_GAME/PARAM.SFO": buildSfo({ TITLE_ID: "BCES00104" }),
      "PS3_GAME/ICON0.PNG": pattern(300, 2),
      "PS3_GAME/USRDIR/EBOOT.BIN": eboot,
    });
    reference = buildVirtualIso({
      root: jbRoot,
      ps3Mode: true,
      randomBytes: (size) => Buffer.alloc(size, 0xab),
    });

    server = new Ps3netsrvServer(new JBTestVfs());
    await server.start(0, "127.0.0.1");
    port = server.address()!.port;
  });

  afterAll(async () => {
    await server.stop();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("lists JB games under /GAMES", async () => {
    const c = await TestClient.connect(port);
    await c.pathCommand(OpCode.OpenDir, "/GAMES");
    expect((await c.readExact(4))!.readInt32BE(0)).toBe(0);

    await c.command(OpCode.ReadDirEntry);
    const entry = (await c.readExact(11))!;
    expect(entry.readUInt8(10)).toBe(1);
    const nameLen = entry.readUInt16BE(8);
    expect((await c.readExact(nameLen))!.toString()).toBe("TestGame");
    c.close();
  });

  it("stats a JB game as a directory for the webMAN mount check", async () => {
    const c = await TestClient.connect(port);
    await c.pathCommand(OpCode.StatFile, "/GAMES/TestGame");
    const stat = (await c.readExact(33))!;
    expect(stat.readUInt8(32)).toBe(1);
    c.close();
  });

  it("mounts a JB folder as a PS3 virtual ISO", async () => {
    const c = await TestClient.connect(port);
    await c.pathCommand(OpCode.OpenFile, "/***PS3***/GAMES/TestGame");
    const opened = (await c.readExact(16))!;
    expect(opened.readBigInt64BE(0)).toBe(BigInt(reference.totalSize));

    // Primary volume descriptor.
    await c.readFileCommand(
      OpCode.ReadFileCritical,
      SECTOR_SIZE,
      BigInt(16 * SECTOR_SIZE),
    );
    const pvd = (await c.readExact(SECTOR_SIZE))!;
    expect(pvd.readUInt8(0)).toBe(1);
    expect(pvd.subarray(1, 6).toString("ascii")).toBe("CD001");

    // Disc info sector carries the product id from PARAM.SFO.
    await c.readFileCommand(
      OpCode.ReadFileCritical,
      SECTOR_SIZE,
      BigInt(SECTOR_SIZE),
    );
    const info = (await c.readExact(SECTOR_SIZE))!;
    expect(info.subarray(16, 48).toString("ascii")).toBe(
      "BCES-00104".padEnd(32, " "),
    );

    // File data is served from the source dump at its extent.
    const ebootFile = reference.files.find((f) =>
      f.absolutePath.endsWith("EBOOT.BIN"),
    )!;
    await c.readFileCommand(
      OpCode.ReadFileCritical,
      eboot.length,
      BigInt(ebootFile.rLBA * SECTOR_SIZE),
    );
    expect((await c.readExact(eboot.length))!.equals(eboot)).toBe(true);
    c.close();
  });

  it("mounts a JB folder as a generic DVD virtual ISO", async () => {
    const c = await TestClient.connect(port);
    await c.pathCommand(OpCode.OpenFile, "/***DVD***/GAMES/TestGame");
    const opened = (await c.readExact(16))!;
    expect(opened.readBigInt64BE(0)).toBeGreaterThan(0n);

    // Generic mode has an empty system area.
    await c.readFileCommand(OpCode.ReadFileCritical, SECTOR_SIZE, 0n);
    expect((await c.readExact(SECTOR_SIZE))!.every((b) => b === 0)).toBe(true);
    c.close();
  });

  it("rejects masked opens of unknown games and traversal attempts", async () => {
    const c = await TestClient.connect(port);

    await c.pathCommand(OpCode.OpenFile, "/***PS3***/GAMES/Unknown");
    expect((await c.readExact(16))!.readBigInt64BE(0)).toBe(-1n);

    // Path normalization neutralizes the mask before it reaches the VFS.
    await c.pathCommand(OpCode.OpenFile, "/***PS3***/../GAMES/TestGame");
    expect((await c.readExact(16))!.readBigInt64BE(0)).toBe(-1n);
    c.close();
  });
});
