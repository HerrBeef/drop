/**
 * ps3netsrv protocol definitions.
 *
 * The protocol is spoken between a PS3 running webMAN MOD (or similar) and a
 * net server over raw TCP, default port 38008. It is request-response: every
 * request starts with a 16 byte command (big-endian opcode followed by 14
 * bytes of opcode-specific data), optionally followed by a payload whose
 * length is encoded in the command. All integers are big-endian.
 *
 * Reference: https://github.com/xakep666/ps3netsrv-go (pkg/proto)
 */

export const PS3NETSRV_DEFAULT_PORT = 38008;

export const OpCode = {
  OpenFile: 0x1224,
  ReadFileCritical: 0x1225,
  ReadCD2048Critical: 0x1226,
  ReadFile: 0x1227,
  CreateFile: 0x1228,
  WriteFile: 0x1229,
  OpenDir: 0x122a,
  ReadDirEntry: 0x122b,
  DeleteFile: 0x122c,
  Mkdir: 0x122d,
  Rmdir: 0x122e,
  ReadDirEntryV2: 0x122f,
  StatFile: 0x1230,
  GetDirSize: 0x1231,
  ReadDir: 0x1232,
} as const;

export const COMMAND_LENGTH = 16;
export const MAX_DIR_ENTRY_NAME = 512;

/** Maximum bytes served per read request, to bound memory usage. */
export const MAX_READ_SIZE = 16 * 1024 * 1024;

/** Special filename that closes the currently open read-only file. */
export const CLOSEFILE_NAME = "CLOSEFILE";

export interface VfsEntry {
  name: string;
  isDirectory: boolean;
  /** File size in bytes, 0 for directories. */
  size: bigint;
  /** Modification time, unix seconds. */
  mtime: bigint;
}

export function parseOpCode(command: Buffer): number {
  return command.readUInt16BE(0);
}

/** Length of the path payload following the command, for path-carrying opcodes. */
export function parsePathLength(command: Buffer): number {
  return command.readUInt16BE(2);
}

export interface ReadFileParams {
  bytesToRead: number;
  offset: bigint;
}

export function parseReadFileParams(command: Buffer): ReadFileParams {
  return {
    bytesToRead: command.readUInt32BE(4),
    offset: command.readBigUInt64BE(8),
  };
}

export interface ReadCD2048Params {
  startSector: number;
  sectorsToRead: number;
}

export function parseReadCD2048Params(command: Buffer): ReadCD2048Params {
  return {
    startSector: command.readUInt32BE(4),
    sectorsToRead: command.readUInt32BE(8),
  };
}

/** Number of payload bytes following a WriteFile command. */
export function parseWriteFileLength(command: Buffer): number {
  return command.readUInt32BE(4);
}

export function int32Result(value: number): Buffer {
  const buf = Buffer.alloc(4);
  buf.writeInt32BE(value, 0);
  return buf;
}

export function int64Result(value: bigint): Buffer {
  const buf = Buffer.alloc(8);
  buf.writeBigInt64BE(value, 0);
  return buf;
}

/** OpenFile response: file size and mtime. A size of -1 signals an error. */
export function openFileResult(fileSize: bigint, modTime: bigint): Buffer {
  const buf = Buffer.alloc(16);
  buf.writeBigInt64BE(fileSize, 0);
  buf.writeBigUInt64BE(modTime, 8);
  return buf;
}

export function openFileError(): Buffer {
  return openFileResult(-1n, 0n);
}

/** OpenDir response: 0 when the path is a directory, -1 otherwise. */
export function openDirResult(success: boolean): Buffer {
  return int32Result(success ? 0 : -1);
}

function writeEntryName(name: string): Buffer {
  return Buffer.from(name, "utf8");
}

/** ReadDirEntry response, followed by the name when one is returned. */
export function readDirEntryResult(entry: VfsEntry | null): Buffer {
  const buf = Buffer.alloc(11);
  if (entry === null) {
    buf.writeBigInt64BE(-1n, 0);
    return buf;
  }

  const name = writeEntryName(entry.name);
  buf.writeBigInt64BE(entry.isDirectory ? 0n : entry.size, 0);
  buf.writeUInt16BE(name.length, 8);
  buf.writeUInt8(entry.isDirectory ? 1 : 0, 10);
  return Buffer.concat([buf, name]);
}

/** ReadDirEntryV2 response, followed by the name when one is returned. */
export function readDirEntryV2Result(entry: VfsEntry | null): Buffer {
  const buf = Buffer.alloc(35);
  if (entry === null) {
    buf.writeBigInt64BE(-1n, 0);
    return buf;
  }

  const name = writeEntryName(entry.name);
  buf.writeBigInt64BE(entry.isDirectory ? 0n : entry.size, 0);
  buf.writeBigUInt64BE(entry.mtime, 8);
  buf.writeBigUInt64BE(entry.mtime, 16);
  buf.writeBigUInt64BE(entry.mtime, 24);
  buf.writeUInt16BE(name.length, 32);
  buf.writeUInt8(entry.isDirectory ? 1 : 0, 34);
  return Buffer.concat([buf, name]);
}

/** StatFile response. A size of -1 signals an error. */
export function statFileResult(entry: VfsEntry | null): Buffer {
  const buf = Buffer.alloc(33);
  if (entry === null) {
    buf.writeBigInt64BE(-1n, 0);
    return buf;
  }

  buf.writeBigInt64BE(entry.isDirectory ? 0n : entry.size, 0);
  buf.writeBigUInt64BE(entry.mtime, 8);
  buf.writeBigUInt64BE(entry.mtime, 16);
  buf.writeBigUInt64BE(entry.mtime, 24);
  buf.writeUInt8(entry.isDirectory ? 1 : 0, 32);
  return buf;
}

/**
 * ReadDir response: count of entries followed by fixed-size directory entries
 * (size, mtime, isDirectory, 512 byte name buffer).
 */
export function readDirResult(entries: VfsEntry[]): Buffer {
  const parts: Buffer[] = [int64Result(BigInt(entries.length))];

  for (const entry of entries) {
    const buf = Buffer.alloc(8 + 8 + 1 + MAX_DIR_ENTRY_NAME);
    buf.writeBigInt64BE(entry.isDirectory ? 0n : entry.size, 0);
    buf.writeBigUInt64BE(entry.mtime, 8);
    buf.writeUInt8(entry.isDirectory ? 1 : 0, 16);
    buf.write(entry.name, 17, MAX_DIR_ENTRY_NAME, "utf8");
    parts.push(buf);
  }

  return Buffer.concat(parts);
}

/** ReadFile response header: number of data bytes that follow. */
export function readFileResultLen(dataLen: number): Buffer {
  return int32Result(dataLen);
}

/**
 * Normalizes a client-supplied path to a canonical virtual path.
 * Returns undefined when the path is invalid or escapes the root.
 */
export function normalizeVirtualPath(rawPath: string): string | undefined {
  const withSlashes = rawPath.replaceAll("\\", "/");
  const segments = withSlashes.split("/");
  const resolved: string[] = [];

  for (const segment of segments) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      if (resolved.length === 0) return undefined;
      resolved.pop();
      continue;
    }
    resolved.push(segment);
  }

  return `/${resolved.join("/")}`;
}

export const PS3_VISO_MASK = "/***PS3***";
export const DVD_VISO_MASK = "/***DVD***";

/**
 * Detects the virtual ISO masks webMAN MOD prefixes to paths when mounting a
 * folder (the PS3_VISO_MASK prefix on /GAMES/MyGame). Returns the mode and
 * the path with
 * the mask stripped, or undefined when no mask is present.
 */
export function parseVisoMask(
  virtualPath: string,
): { ps3Mode: boolean; path: string } | undefined {
  for (const [mask, ps3Mode] of [
    [PS3_VISO_MASK, true],
    [DVD_VISO_MASK, false],
  ] as const) {
    if (virtualPath === mask || virtualPath.startsWith(`${mask}/`)) {
      return {
        ps3Mode,
        path: virtualPath.slice(mask.length) || "/",
      };
    }
  }
  return undefined;
}
