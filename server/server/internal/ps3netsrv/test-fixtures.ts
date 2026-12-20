import fs from "node:fs";
import path from "node:path";

/** Builds a minimal PARAM.SFO buffer containing the given string fields. */
export function buildSfo(fields: Record<string, string>): Buffer {
  const keys = Object.keys(fields);
  const keyTableStart = 20 + keys.length * 16;

  const keyParts: Buffer[] = [];
  const keyOffsets: number[] = [];
  let keyTableLength = 0;
  for (const key of keys) {
    keyOffsets.push(keyTableLength);
    const buf = Buffer.from(`${key}\0`, "utf8");
    keyParts.push(buf);
    keyTableLength += buf.length;
  }

  const dataTableStart = keyTableStart + keyTableLength;
  const dataParts: Buffer[] = [];
  const dataOffsets: number[] = [];
  let dataTableLength = 0;
  for (const key of keys) {
    dataOffsets.push(dataTableLength);
    const buf = Buffer.from(`${fields[key]}\0`, "utf8");
    dataParts.push(buf);
    dataTableLength += buf.length;
  }

  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x00505346, 0); // "\0PSF"
  header.writeUInt32LE(0x101, 4);
  header.writeUInt32LE(keyTableStart, 8);
  header.writeUInt32LE(dataTableStart, 12);
  header.writeUInt32LE(keys.length, 16);

  const index = Buffer.alloc(keys.length * 16);
  keys.forEach((key, i) => {
    const offset = i * 16;
    const value = Buffer.from(`${fields[key]}\0`, "utf8");
    index.writeUInt16LE(keyOffsets[i], offset);
    index.writeUInt16LE(0x0004, offset + 2);
    index.writeUInt32LE(value.length, offset + 4);
    index.writeUInt32LE(value.length, offset + 8);
    index.writeUInt32LE(dataOffsets[i], offset + 12);
  });

  return Buffer.concat([header, index, ...keyParts, ...dataParts]);
}

/** Deterministic pseudo-random buffer for test file contents. */
export function pattern(length: number, seed: number): Buffer {
  const buf = Buffer.alloc(length);
  for (let i = 0; i < length; i++) buf[i] = (i * 7 + seed) % 251;
  return buf;
}

/** Creates a folder-based PS3 game dump on disk and returns its root. */
export function createJbDump(
  parentDir: string,
  name: string,
  files: Record<string, Buffer>,
): string {
  const root = path.join(parentDir, name);
  for (const [relative, contents] of Object.entries(files)) {
    const fullPath = path.join(root, relative);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, contents);
  }
  return root;
}
