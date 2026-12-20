import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildVirtualIso,
  findParamSfo,
  VirtualIsoHandle,
  type BuiltVirtualIso,
} from "./viso";
import { SECTOR_SIZE } from "./iso9660";
import { buildSfo, pattern } from "./test-fixtures";

/** Finds a directory record by its identifier bytes within the fs structures. */
function findRecord(
  fsBuf: Buffer,
  identifier: Buffer,
  occurrence = 0,
): {
  start: number;
  size: number;
  flags: number;
  extentLocation: number;
  extentLength: number;
} {
  let found = -1;
  let seen = 0;
  let index = fsBuf.indexOf(identifier);
  while (index !== -1) {
    if (seen === occurrence) {
      found = index;
      break;
    }
    seen++;
    index = fsBuf.indexOf(identifier, index + 1);
  }
  if (found === -1) throw new Error(`identifier not found: ${identifier}`);

  const start = found - 33;
  return {
    start,
    size: fsBuf.readUInt8(start),
    flags: fsBuf.readUInt8(start + 25),
    extentLocation: fsBuf.readUInt32LE(start + 2),
    extentLength: fsBuf.readUInt32LE(start + 10),
  };
}

describe("buildVirtualIso", () => {
  let tempDir: string;
  let root: string;
  let built: BuiltVirtualIso;
  const now = new Date("2026-01-02T03:04:05.000Z");

  const files: Record<string, Buffer> = {
    "PS3_DISC.SFB": pattern(64, 1),
    "PS3_GAME/PARAM.SFO": buildSfo({
      TITLE_ID: "BCES00104",
      TITLE: "Test Game",
    }),
    "PS3_GAME/ICON0.PNG": pattern(300, 2),
    "PS3_GAME/USRDIR/EBOOT.BIN": pattern(5000, 3),
    "PS3_GAME/USRDIR/data.dat": pattern(SECTOR_SIZE * 2 + 100, 4),
    "PS3_UPDATE/PS3UPDAT.PUP": pattern(1000, 5),
  };

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "viso-test-"));
    root = path.join(tempDir, "TestGame");
    for (const [relative, contents] of Object.entries(files)) {
      const fullPath = path.join(root, relative);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, contents);
    }

    built = buildVirtualIso({
      root,
      ps3Mode: true,
      now,
      randomBytes: (size) => Buffer.alloc(size, 0xab),
    });
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("lays out metadata followed by file data", () => {
    expect(built.fsBuf.length % SECTOR_SIZE).toBe(0);
    expect(built.files.length).toBe(Object.keys(files).length);
    const firstFileSector = Math.min(...built.files.map((f) => f.rLBA));
    expect(firstFileSector * SECTOR_SIZE).toBe(built.fsBuf.length);
  });

  it("aligns the total size to 32 sectors with a padding area", () => {
    expect(built.totalSize % (32 * SECTOR_SIZE)).toBe(0);
    expect(built.padAreaStart).toBeLessThan(built.totalSize);
    expect(built.totalSize - built.padAreaStart).toBeGreaterThanOrEqual(
      32 * SECTOR_SIZE,
    );
  });

  it("writes the PS3 disc ranges sector", () => {
    const sector0 = built.fsBuf.subarray(0, SECTOR_SIZE);
    expect(sector0.readUInt32BE(0)).toBe(1);
    expect(sector0.readUInt32BE(8)).toBe(0);
    expect(sector0.readUInt32BE(12)).toBe(built.totalSize / SECTOR_SIZE - 1);
  });

  it("writes the PS3 disc info sector with the title id", () => {
    const sector1 = built.fsBuf.subarray(SECTOR_SIZE, 2 * SECTOR_SIZE);
    expect(sector1.subarray(0, 16).toString("ascii")).toBe(
      "PlayStation3".padEnd(16, "\0"),
    );
    expect(sector1.subarray(16, 48).toString("ascii")).toBe(
      "BCES-00104".padEnd(32, " "),
    );
    expect(sector1.subarray(64, 64 + 0x1b0).every((b) => b === 0xab)).toBe(
      true,
    );
  });

  it("writes a primary volume descriptor", () => {
    const pvd = built.fsBuf.subarray(16 * SECTOR_SIZE, 17 * SECTOR_SIZE);
    expect(pvd.readUInt8(0)).toBe(1);
    expect(pvd.subarray(1, 6).toString("ascii")).toBe("CD001");
    expect(pvd.readUInt8(6)).toBe(1);
    expect(pvd.readUInt32LE(80)).toBe(built.totalSize / SECTOR_SIZE);
    expect(pvd.readUInt32BE(84)).toBe(built.totalSize / SECTOR_SIZE);
    expect(pvd.readUInt16LE(128)).toBe(SECTOR_SIZE);
    expect(pvd.subarray(40, 72).toString("ascii")).toBe(
      "PS3VOLUME".padEnd(32, " "),
    );
    // root directory record
    expect(pvd.readUInt8(156)).toBe(34);
    expect(pvd.readUInt8(156 + 25)).toBe(0x02); // directory flag
  });

  it("writes a Joliet supplementary volume descriptor and terminator", () => {
    const svd = built.fsBuf.subarray(17 * SECTOR_SIZE, 18 * SECTOR_SIZE);
    expect(svd.readUInt8(0)).toBe(2);
    expect(svd.subarray(1, 6).toString("ascii")).toBe("CD001");
    expect(svd.subarray(88, 91).toString("ascii")).toBe("%/@");

    const terminator = built.fsBuf.subarray(18 * SECTOR_SIZE, 19 * SECTOR_SIZE);
    expect(terminator.readUInt8(0)).toBe(255);
    expect(terminator.subarray(1, 6).toString("ascii")).toBe("CD001");
  });

  it("writes ISO directory records with uppercased versioned identifiers", () => {
    const record = findRecord(built.fsBuf, Buffer.from("EBOOT.BIN;1", "ascii"));
    expect(record.extentLength).toBe(files["PS3_GAME/USRDIR/EBOOT.BIN"].length);
    expect(record.flags & 0x80).toBe(0);

    const eboot = built.files.find((f) =>
      f.absolutePath.endsWith("EBOOT.BIN"),
    )!;
    expect(record.extentLocation).toBe(eboot.rLBA);
  });

  it("writes Joliet directory records with UTF-16BE identifiers", () => {
    const identifier = Buffer.from("EBOOT.BIN;1", "utf16le");
    // swap to big endian
    for (let i = 0; i < identifier.length; i += 2) {
      const tmp = identifier[i];
      identifier[i] = identifier[i + 1];
      identifier[i + 1] = tmp;
    }
    const record = findRecord(built.fsBuf, identifier);
    expect(record.extentLength).toBe(files["PS3_GAME/USRDIR/EBOOT.BIN"].length);
  });

  it("marks multi-extent files and splits their extents", () => {
    const bigSize = 0x100000000 + 12345; // 4 GiB + a bit
    const bigPath = path.join(root, "PS3_GAME", "USRDIR", "bigfile.bin");
    const fd = fs.openSync(bigPath, "w");
    fs.ftruncateSync(fd, bigSize);
    fs.closeSync(fd);

    try {
      const withBig = buildVirtualIso({
        root,
        ps3Mode: true,
        now,
        randomBytes: (size) => Buffer.alloc(size, 0xab),
      });

      const identifier = Buffer.from("BIGFILE.BIN;1", "ascii");
      const first = findRecord(withBig.fsBuf, identifier, 0);
      const second = findRecord(withBig.fsBuf, identifier, 1);

      expect(first.flags & 0x80).toBe(0x80);
      expect(first.extentLength).toBe(0xfffff800);
      expect(second.flags & 0x80).toBe(0);
      expect(second.extentLength).toBe(bigSize - 0xfffff800);
      expect(second.extentLocation).toBe(
        first.extentLocation + Math.ceil(0xfffff800 / SECTOR_SIZE),
      );

      const big = withBig.files.find((f) => f.absolutePath === bigPath)!;
      expect(big.size).toBe(bigSize);
    } finally {
      fs.rmSync(bigPath, { force: true });
    }
  }, 30000);

  it("builds a generic virtual ISO without PS3 sectors", () => {
    const plainRoot = path.join(tempDir, "PlainFolder");
    fs.mkdirSync(path.join(plainRoot, "sub"), { recursive: true });
    fs.writeFileSync(path.join(plainRoot, "sub", "file.txt"), "hello");

    const plain = buildVirtualIso({ root: plainRoot, ps3Mode: false, now });
    expect(
      plain.fsBuf.subarray(0, 16 * SECTOR_SIZE).every((b) => b === 0),
    ).toBe(true);

    const pvd = plain.fsBuf.subarray(16 * SECTOR_SIZE, 17 * SECTOR_SIZE);
    expect(pvd.subarray(40, 72).toString("ascii")).toBe(
      "PLAINFOLDER".padEnd(32, " "),
    );
  });

  it("rejects a root that is not a directory", () => {
    expect(() =>
      buildVirtualIso({
        root: path.join(root, "PS3_DISC.SFB"),
        ps3Mode: false,
      }),
    ).toThrow();
  });

  it("rejects PS3 mode without a readable TITLE_ID", () => {
    const plainRoot = path.join(tempDir, "PlainFolder");
    expect(() =>
      buildVirtualIso({ root: plainRoot, ps3Mode: true, now }),
    ).toThrow(/TITLE_ID/);
  });
});

describe("findParamSfo", () => {
  it("finds PARAM.SFO in PS3_GAME case variations", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "sfo-test-"));
    try {
      expect(findParamSfo(tempDir)).toBeUndefined();

      fs.mkdirSync(path.join(tempDir, "ps3_game"), { recursive: true });
      fs.writeFileSync(path.join(tempDir, "ps3_game", "param.sfo"), "x");
      expect(findParamSfo(tempDir)).toBe(
        path.join(tempDir, "ps3_game", "param.sfo"),
      );
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe("VirtualIsoHandle", () => {
  let tempDir: string;
  let root: string;
  let handle: VirtualIsoHandle;
  let built: BuiltVirtualIso;

  const eboot = pattern(5000, 3);
  const data = pattern(SECTOR_SIZE * 2 + 100, 4);

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "viso-handle-test-"));
    root = path.join(tempDir, "TestGame");
    const files: Record<string, Buffer> = {
      "PS3_GAME/PARAM.SFO": buildSfo({ TITLE_ID: "BCES00104" }),
      "PS3_GAME/USRDIR/EBOOT.BIN": eboot,
      "PS3_GAME/USRDIR/data.dat": data,
    };
    for (const [relative, contents] of Object.entries(files)) {
      const fullPath = path.join(root, relative);
      fs.mkdirSync(path.dirname(fullPath), { recursive: true });
      fs.writeFileSync(fullPath, contents);
    }

    built = buildVirtualIso({
      root,
      ps3Mode: true,
      now: new Date("2026-01-02T03:04:05.000Z"),
      randomBytes: (size) => Buffer.alloc(size, 0xab),
    });
    handle = new VirtualIsoHandle(built, new Date("2026-01-02T03:04:05.000Z"));
  });

  afterAll(async () => {
    await handle.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("reports the virtual size and mtime", () => {
    expect(handle.size).toBe(BigInt(built.totalSize));
    expect(handle.mtime).toBe(
      BigInt(Math.floor(new Date("2026-01-02T03:04:05.000Z").getTime() / 1000)),
    );
  });

  it("reads metadata sectors", async () => {
    const pvd = await handle.read(BigInt(16 * SECTOR_SIZE), SECTOR_SIZE);
    expect(pvd.readUInt8(0)).toBe(1);
    expect(pvd.subarray(1, 6).toString("ascii")).toBe("CD001");
  });

  it("reads file data at its extent", async () => {
    const ebootFile = built.files.find((f) =>
      f.absolutePath.endsWith("EBOOT.BIN"),
    )!;
    const read = await handle.read(
      BigInt(ebootFile.rLBA * SECTOR_SIZE),
      eboot.length,
    );
    expect(read.equals(eboot)).toBe(true);
  });

  it("zero-pads the sector tail of a file", async () => {
    const ebootFile = built.files.find((f) =>
      f.absolutePath.endsWith("EBOOT.BIN"),
    )!;
    const fileStart = ebootFile.rLBA * SECTOR_SIZE;
    const tail = await handle.read(
      BigInt(fileStart + eboot.length),
      SECTOR_SIZE - (eboot.length % SECTOR_SIZE),
    );
    expect(tail.every((b) => b === 0)).toBe(true);
  });

  it("reads across the metadata and file boundary", async () => {
    const boundary = built.fsBuf.length;
    const read = await handle.read(BigInt(boundary - 100), 200);
    expect(read.length).toBe(200);
    expect(
      read.subarray(0, 100).equals(built.fsBuf.subarray(boundary - 100)),
    ).toBe(true);

    const firstFile = built.files[0];
    const source = fs.readFileSync(firstFile.absolutePath);
    expect(read.subarray(100, 100 + source.length).equals(source)).toBe(true);
  });

  it("reads across consecutive files", async () => {
    const ebootFile = built.files.find((f) =>
      f.absolutePath.endsWith("EBOOT.BIN"),
    )!;
    const dataFile = built.files.find((f) =>
      f.absolutePath.endsWith("data.dat"),
    )!;
    const ebootEnd = ebootFile.rLBA * SECTOR_SIZE + eboot.length;

    const read = await handle.read(
      BigInt(ebootEnd - 50),
      50 + (SECTOR_SIZE - (eboot.length % SECTOR_SIZE)) + 100,
    );
    // last 50 bytes of eboot
    expect(read.subarray(0, 50).equals(eboot.subarray(eboot.length - 50))).toBe(
      true,
    );
    // sector tail zeros
    const tailLength = SECTOR_SIZE - (eboot.length % SECTOR_SIZE);
    expect(read.subarray(50, 50 + tailLength).every((b) => b === 0)).toBe(true);
    // start of the next file
    expect(read.subarray(50 + tailLength).equals(data.subarray(0, 100))).toBe(
      true,
    );
    expect(dataFile.rLBA * SECTOR_SIZE).toBe(
      ebootFile.rLBA * SECTOR_SIZE +
        Math.ceil(eboot.length / SECTOR_SIZE) * SECTOR_SIZE,
    );
  });

  it("reads the padding area as zeros", async () => {
    const read = await handle.read(BigInt(built.padAreaStart), 4096);
    expect(read.length).toBe(4096);
    expect(read.every((b) => b === 0)).toBe(true);
  });

  it("returns empty reads past the end", async () => {
    const read = await handle.read(BigInt(built.totalSize), 100);
    expect(read.length).toBe(0);
  });

  it("caps read sizes", async () => {
    const read = await handle.read(0n, 64 * 1024 * 1024);
    expect(read.length).toBeLessThanOrEqual(16 * 1024 * 1024);
  });

  it("throws when reading after close", async () => {
    const closing = new VirtualIsoHandle(built, new Date());
    await closing.close();
    await expect(closing.read(0n, 10)).rejects.toThrow(/closed/);
  });
});
