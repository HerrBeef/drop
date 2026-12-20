import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  DIR_FLAG_DIRECTORY,
  DIR_FLAG_MULTI_EXTENT,
  MAX_PART_SIZE,
  MULTI_EXTENT_PART_SIZE,
  SECTOR_SIZE,
  SYSTEM_AREA_SECTORS,
  VOLUME_DESCRIPTOR_SECTORS,
  ByteWriter,
  addEntrySize,
  alignToSector,
  directoryEntrySize,
  encodeDirectoryEntry,
  encodeIdentifier,
  encodePathTableEntry,
  encodeVolumeDescriptor,
  encodeVolumeDescriptorTerminator,
  pathTableEntrySize,
  sectorsOf,
  utf16be,
  type DirectoryEntryData,
  type PathTableEntryData,
} from "./iso9660";
import { MAX_READ_SIZE } from "./protocol";
import { readSfoField } from "./sfo";
import type { Ps3netsrvFileHandle } from "./vfs";

const PS3_VOLUME_NAME = "PS3VOLUME";
const CONSOLE_ID = "PlayStation3";
const BASE_PAD_SECTORS = 0x20;
const PATH_TABLE_ITEMS_LIMIT = 0x10000;
const DIR_ENTRY_SYSTEM_USE = Buffer.alloc(6);
const DOT_IDENTIFIER = Buffer.from([0]);
const DOT_DOT_IDENTIFIER = Buffer.from([1]);
const D_CHARS = new Set("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_".split(""));

/**
 * Finds the PARAM.SFO of a PS3 game dump rooted at the given folder,
 * accepting the common case variations of the PS3_GAME directory.
 */
export function findParamSfo(root: string): string | undefined {
  for (const relative of [
    "PS3_GAME/PARAM.SFO",
    "PS3_GAME/param.sfo",
    "ps3_game/PARAM.SFO",
    "ps3_game/param.sfo",
  ]) {
    const candidate = path.join(root, relative);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }
  return undefined;
}

/** Mangles a volume identifier to ISO 9660 d-characters. */
function mangleDCharacters(value: string): string {
  let out = "";
  for (const ch of value) {
    if (D_CHARS.has(ch)) {
      out += ch;
      continue;
    }
    const upper = ch.toUpperCase();
    out += D_CHARS.has(upper) ? upper : "_";
  }
  return out;
}

interface ScannedFile {
  absolutePath: string;
  name: string;
  size: number;
  mtime: Date;
  /** Start sector, relative during the build, absolute afterwards. */
  rLBA: number;
}

interface ScannedDir {
  absolutePath: string;
  name: string;
  mtime: Date;
  parent: ScannedDir | null;
  files: ScannedFile[];
  children: ScannedDir[];
  isoEntries: DirectoryEntryData[];
  jolietEntries: DirectoryEntryData[];
  isoSize: number;
  jolietSize: number;
}

export interface BuiltVirtualIsoFile {
  absolutePath: string;
  size: number;
  /** Absolute start sector of the file data. */
  rLBA: number;
}

export interface BuiltVirtualIso {
  /** Encoded filesystem structures (everything before the file data). */
  fsBuf: Buffer;
  files: BuiltVirtualIsoFile[];
  totalSize: number;
  padAreaStart: number;
}

export interface VirtualIsoOptions {
  /** Absolute path of the folder to expose as a virtual ISO. */
  root: string;
  ps3Mode: boolean;
  /** Injectable clock for tests. */
  now?: Date;
  /** Injectable randomness for tests. */
  randomBytes?: (size: number) => Buffer;
}

function scanTree(root: string): {
  dirs: ScannedDir[];
  filesSizeSectors: number;
} {
  const rootStat = fs.statSync(root);
  if (!rootStat.isDirectory()) throw new Error("not a directory");

  const dirs: ScannedDir[] = [];
  let filesSizeSectors = 0;

  const rootDir: ScannedDir = {
    absolutePath: root,
    name: path.basename(root),
    mtime: rootStat.mtime,
    parent: null,
    files: [],
    children: [],
    isoEntries: [],
    jolietEntries: [],
    isoSize: 0,
    jolietSize: 0,
  };

  const queue: ScannedDir[] = [rootDir];
  while (queue.length > 0) {
    const dir = queue.shift()!;
    const entries = fs
      .readdirSync(dir.absolutePath, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      const fullPath = path.join(dir.absolutePath, entry.name);
      // Skip symlinks entirely: besides avoiding loops, this keeps the
      // virtual ISO confined to the actual dump contents.
      if (fs.lstatSync(fullPath).isSymbolicLink()) continue;

      const stat = fs.statSync(fullPath);
      if (stat.isDirectory()) {
        const child: ScannedDir = {
          absolutePath: fullPath,
          name: entry.name,
          mtime: stat.mtime,
          parent: dir,
          files: [],
          children: [],
          isoEntries: [],
          jolietEntries: [],
          isoSize: 0,
          jolietSize: 0,
        };
        dir.children.push(child);
        queue.push(child);
      } else if (stat.isFile()) {
        dir.files.push({
          absolutePath: fullPath,
          name: entry.name,
          size: stat.size,
          mtime: stat.mtime,
          rLBA: filesSizeSectors,
        });
        filesSizeSectors += sectorsOf(stat.size);
      }
    }

    dirs.push(dir);
  }

  return { dirs, filesSizeSectors };
}

function buildDirEntries(dirs: ScannedDir[]): void {
  let isoRunningSector = 0;
  let jolietRunningSector = 0;

  for (const dir of dirs) {
    for (const joliet of [false, true]) {
      const entries: DirectoryEntryData[] = [];
      let position = 0;

      const dot: DirectoryEntryData = {
        extentLocation: joliet ? jolietRunningSector : isoRunningSector,
        extentLength: 0,
        recordingTime: dir.mtime,
        fileFlags: DIR_FLAG_DIRECTORY,
        volumeSequenceNumber: 1,
        identifier: DOT_IDENTIFIER,
        systemUse: DIR_ENTRY_SYSTEM_USE,
      };
      const dotDot: DirectoryEntryData = {
        extentLocation: 0,
        extentLength: 0,
        recordingTime: dir.parent ? dir.parent.mtime : dir.mtime,
        fileFlags: DIR_FLAG_DIRECTORY,
        volumeSequenceNumber: 1,
        identifier: DOT_DOT_IDENTIFIER,
        systemUse: DIR_ENTRY_SYSTEM_USE,
      };

      if (dir.parent) {
        const parentEntries = joliet
          ? dir.parent.jolietEntries
          : dir.parent.isoEntries;
        dotDot.extentLocation = parentEntries[0].extentLocation;
        dotDot.extentLength = parentEntries[0].extentLength;
      }

      entries.push(dot, dotDot);
      position = addEntrySize(position, directoryEntrySize(dot));
      position = addEntrySize(position, directoryEntrySize(dotDot));

      for (const file of dir.files) {
        const parts =
          file.size > MAX_PART_SIZE
            ? Math.ceil(file.size / MULTI_EXTENT_PART_SIZE)
            : 1;
        let lba = file.rLBA;

        for (let i = 0; i < parts; i++) {
          const entry: DirectoryEntryData = {
            extentLocation: lba,
            extentLength: 0,
            recordingTime: file.mtime,
            fileFlags: 0,
            volumeSequenceNumber: 1,
            identifier: encodeIdentifier(`${file.name};1`, joliet),
            systemUse: DIR_ENTRY_SYSTEM_USE,
          };

          if (parts === 1) {
            entry.extentLength = file.size;
          } else if (i === parts - 1) {
            entry.extentLength = file.size - i * MULTI_EXTENT_PART_SIZE;
          } else {
            entry.extentLength = MULTI_EXTENT_PART_SIZE;
            entry.fileFlags = DIR_FLAG_MULTI_EXTENT;
            lba += sectorsOf(MULTI_EXTENT_PART_SIZE);
          }

          entries.push(entry);
          position = addEntrySize(position, directoryEntrySize(entry));
        }
      }

      for (const child of dir.children) {
        const entry: DirectoryEntryData = {
          extentLocation: 0,
          extentLength: 0,
          recordingTime: child.mtime,
          fileFlags: DIR_FLAG_DIRECTORY,
          volumeSequenceNumber: 1,
          identifier: encodeIdentifier(child.name, joliet),
          systemUse: DIR_ENTRY_SYSTEM_USE,
        };
        entries.push(entry);
        position = addEntrySize(position, directoryEntrySize(entry));
      }

      const totalSize = alignToSector(position);
      dot.extentLength = totalSize;

      if (!dir.parent) {
        dotDot.extentLocation = dot.extentLocation;
        dotDot.extentLength = dot.extentLength;
      } else {
        const parentEntries = joliet
          ? dir.parent.jolietEntries
          : dir.parent.isoEntries;
        const identifier = encodeIdentifier(dir.name, joliet);
        const record = parentEntries.find((e) =>
          e.identifier.equals(identifier),
        );
        if (!record) {
          throw new Error(`child record not found for ${dir.name}`);
        }
        record.extentLocation = dot.extentLocation;
        record.extentLength = dot.extentLength;
      }

      if (joliet) {
        dir.jolietEntries = entries;
        dir.jolietSize = totalSize;
        jolietRunningSector += sectorsOf(totalSize);
      } else {
        dir.isoEntries = entries;
        dir.isoSize = totalSize;
        isoRunningSector += sectorsOf(totalSize);
      }
    }
  }
}

function buildPathTable(
  dirs: ScannedDir[],
  joliet: boolean,
): PathTableEntryData[] {
  const table: PathTableEntryData[] = [];

  for (let i = 0; i < dirs.length && i < PATH_TABLE_ITEMS_LIMIT; i++) {
    const dir = dirs[i];
    const entries = joliet ? dir.jolietEntries : dir.isoEntries;

    if (i === 0) {
      table.push({
        dirLocation: entries[0].extentLocation,
        parentDirNumber: 1,
        identifier: DOT_IDENTIFIER,
      });
      continue;
    }

    const parentIdx = dirs.indexOf(dir.parent!);
    if (parentIdx < 0) throw new Error("unexpectedly no parent");

    table.push({
      dirLocation: entries[0].extentLocation,
      parentDirNumber: parentIdx + 1,
      identifier: encodeIdentifier(dir.name, joliet),
    });
  }

  return table;
}

/**
 * Builds the in-memory representation of a virtual ISO for a folder-based
 * game dump. The layout mirrors ps3netsrv-go's virtual ISO generator, which
 * is known to work with real PlayStation 3 consoles (including the PS3
 * specific system area sectors and the Joliet extension).
 */
export function buildVirtualIso(options: VirtualIsoOptions): BuiltVirtualIso {
  const now = options.now ?? new Date();
  const randomBytes = options.randomBytes ?? crypto.randomBytes;

  const { dirs, filesSizeSectors } = scanTree(options.root);
  buildDirEntries(dirs);

  const isoPathTable = buildPathTable(dirs, false);
  const jolietPathTable = buildPathTable(dirs, true);

  const isoPathTableSize = isoPathTable.reduce(
    (sum, e) => sum + pathTableEntrySize(e),
    0,
  );
  const jolietPathTableSize = jolietPathTable.reduce(
    (sum, e) => sum + pathTableEntrySize(e),
    0,
  );
  const isoPathSectors = sectorsOf(isoPathTableSize);
  const jolietPathSectors = sectorsOf(jolietPathTableSize);

  const isoLBA =
    SYSTEM_AREA_SECTORS +
    VOLUME_DESCRIPTOR_SECTORS +
    1 +
    isoPathSectors * 2 +
    jolietPathSectors * 2;
  const isoDirsSize = dirs.reduce((sum, d) => sum + d.isoSize, 0);
  const jolietDirsSize = dirs.reduce((sum, d) => sum + d.jolietSize, 0);
  const jolietLBA = isoLBA + sectorsOf(isoDirsSize);
  const filesLBA = jolietLBA + sectorsOf(jolietDirsSize);

  const volumeSize = filesLBA + filesSizeSectors;
  let padSectors = BASE_PAD_SECTORS;
  const extraPad = volumeSize % BASE_PAD_SECTORS;
  if (extraPad > 0) padSectors += BASE_PAD_SECTORS - extraPad;
  const volumeSizeWithPad = volumeSize + padSectors;

  // Shift all sector locations to their absolute positions.
  for (const dir of dirs) {
    for (const entry of dir.isoEntries) {
      entry.extentLocation +=
        entry.fileFlags & DIR_FLAG_DIRECTORY ? isoLBA : filesLBA;
    }
    for (const entry of dir.jolietEntries) {
      entry.extentLocation +=
        entry.fileFlags & DIR_FLAG_DIRECTORY ? jolietLBA : filesLBA;
    }
    for (const file of dir.files) file.rLBA += filesLBA;
  }
  for (const entry of isoPathTable) entry.dirLocation += isoLBA;
  for (const entry of jolietPathTable) entry.dirLocation += jolietLBA;

  const volumeName = options.ps3Mode
    ? PS3_VOLUME_NAME
    : path.basename(options.root);
  const mangledName = mangleDCharacters(volumeName);

  const descriptorsLBA = SYSTEM_AREA_SECTORS;
  const pathTableLLBA = descriptorsLBA + VOLUME_DESCRIPTOR_SECTORS + 1;
  const pathTableMLBA = pathTableLLBA + isoPathSectors;
  const jolietPathTableLLBA = pathTableMLBA + isoPathSectors;
  const jolietPathTableMLBA = jolietPathTableLLBA + jolietPathSectors;

  const pvd = encodeVolumeDescriptor({
    type: 1,
    volumeIdentifier: Buffer.from(mangledName, "ascii"),
    volumeSpaceSize: volumeSizeWithPad,
    escapeSequences: "",
    pathTableSize: isoPathTableSize,
    typeLPathTableLoc: pathTableLLBA,
    typeMPathTableLoc: pathTableMLBA,
    rootDirectoryEntry: dirs[0].isoEntries[0],
    volumeSetIdentifier: Buffer.from(mangledName, "ascii"),
    creationTime: now,
    stringPadding: 0x20,
  });

  const svd = encodeVolumeDescriptor({
    type: 2,
    volumeIdentifier: utf16be(mangledName),
    volumeSpaceSize: volumeSizeWithPad,
    escapeSequences: "%/@",
    pathTableSize: jolietPathTableSize,
    typeLPathTableLoc: jolietPathTableLLBA,
    typeMPathTableLoc: jolietPathTableMLBA,
    rootDirectoryEntry: dirs[0].jolietEntries[0],
    volumeSetIdentifier: utf16be(mangledName),
    creationTime: now,
    stringPadding: 0,
  });

  const writer = new ByteWriter();

  if (options.ps3Mode) {
    const paramSfo = findParamSfo(options.root);
    const titleId = paramSfo
      ? readSfoField(fs.readFileSync(paramSfo), "TITLE_ID")
      : undefined;
    if (!titleId) {
      throw new Error("could not read TITLE_ID from PARAM.SFO");
    }
    const productId =
      titleId.length > 4
        ? `${titleId.slice(0, 4)}-${titleId.slice(4)}`
        : titleId;

    // Sector 0: disc ranges.
    const sector0 = new ByteWriter();
    sector0.u32be(1);
    sector0.zeros(4);
    sector0.u32be(0);
    sector0.u32be(volumeSizeWithPad - 1);
    sector0.zeros(SECTOR_SIZE - sector0.size);
    writer.bytes(sector0.concat());

    // Sector 1: disc info.
    const sector1 = new ByteWriter();
    sector1.fixedString(CONSOLE_ID, 16, 0);
    sector1.fixedString(productId, 32, 0x20);
    sector1.zeros(16);
    sector1.bytes(randomBytes(0x1b0));
    sector1.bytes(randomBytes(0x10));
    sector1.zeros(SECTOR_SIZE - sector1.size);
    writer.bytes(sector1.concat());

    writer.zeros((SYSTEM_AREA_SECTORS - 2) * SECTOR_SIZE);
  } else {
    writer.zeros(SYSTEM_AREA_SECTORS * SECTOR_SIZE);
  }

  writer.bytes(pvd);
  writer.bytes(svd);
  writer.bytes(encodeVolumeDescriptorTerminator());
  writer.zeros(SECTOR_SIZE);

  for (const entry of isoPathTable) encodePathTableEntry(writer, entry, false);
  writer.padToSector();
  for (const entry of isoPathTable) encodePathTableEntry(writer, entry, true);
  writer.padToSector();
  for (const entry of jolietPathTable) {
    encodePathTableEntry(writer, entry, false);
  }
  writer.padToSector();
  for (const entry of jolietPathTable) {
    encodePathTableEntry(writer, entry, true);
  }
  writer.padToSector();

  for (const dir of dirs) {
    for (const entry of dir.isoEntries) encodeDirectoryEntry(writer, entry);
    writer.padToSector();
  }
  for (const dir of dirs) {
    for (const entry of dir.jolietEntries) {
      encodeDirectoryEntry(writer, entry);
    }
    writer.padToSector();
  }

  const fsBuf = writer.concat();
  if (fsBuf.length !== filesLBA * SECTOR_SIZE) {
    throw new Error(
      `filesystem structures size mismatch: ${fsBuf.length} != ${filesLBA * SECTOR_SIZE}`,
    );
  }

  const files: BuiltVirtualIsoFile[] = [];
  for (const dir of dirs) {
    for (const file of dir.files) {
      files.push({
        absolutePath: file.absolutePath,
        size: file.size,
        rLBA: file.rLBA,
      });
    }
  }
  files.sort((a, b) => a.rLBA - b.rLBA);

  return {
    fsBuf,
    files,
    totalSize: volumeSizeWithPad * SECTOR_SIZE,
    padAreaStart: volumeSize * SECTOR_SIZE,
  };
}

/**
 * Read handle over a built virtual ISO. Reads are served from the in-memory
 * filesystem structures, from the source files on disk, or as zero padding.
 */
export class VirtualIsoHandle implements Ps3netsrvFileHandle {
  readonly size: bigint;
  readonly mtime: bigint;

  private fds = new Map<string, number>();
  private closed = false;

  constructor(
    private built: BuiltVirtualIso,
    createdAt: Date,
  ) {
    this.size = BigInt(built.totalSize);
    this.mtime = BigInt(Math.floor(createdAt.getTime() / 1000));
  }

  async read(offset: bigint, length: number): Promise<Buffer> {
    if (this.closed) throw new Error("handle is closed");

    const capped = Math.min(length, MAX_READ_SIZE);
    const start = Number(offset);
    if (start >= this.built.totalSize || capped <= 0) return Buffer.alloc(0);

    const end = Math.min(start + capped, this.built.totalSize);
    const out = Buffer.alloc(end - start);
    let pos = start;
    let written = 0;

    if (pos < this.built.fsBuf.length) {
      const count = Math.min(end, this.built.fsBuf.length) - pos;
      this.built.fsBuf.copy(out, 0, pos, pos + count);
      written += count;
      pos += count;
    }

    while (pos < end && pos < this.built.padAreaStart) {
      const file = this.findFile(pos);
      if (!file) {
        // Should not happen with a contiguous layout; zero-fill defensively.
        const stop = Math.min(
          end,
          this.nextFileStart(pos) ?? this.built.padAreaStart,
        );
        written += stop - pos;
        pos = stop;
        continue;
      }

      const fileStart = file.rLBA * SECTOR_SIZE;
      const fileEnd = fileStart + file.size;
      const alignedEnd = fileStart + alignToSector(file.size);
      const chunkEnd = Math.min(end, alignedEnd, this.built.padAreaStart);
      const dataEnd = Math.min(chunkEnd, fileEnd);

      if (pos < dataEnd) {
        const count = dataEnd - pos;
        const fd = this.fdFor(file.absolutePath);
        const bytesRead = fs.readSync(fd, out, written, count, pos - fileStart);
        written += bytesRead;
        pos += bytesRead;
        if (bytesRead < count) break;
      } else {
        // Sector tail padding, out is already zero-initialized.
        const count = chunkEnd - pos;
        written += count;
        pos += count;
      }
    }

    // Padding area reads as zeroes.
    if (pos < end) {
      written += end - pos;
      pos = end;
    }

    return out.subarray(0, written);
  }

  async close(): Promise<void> {
    this.closed = true;
    for (const fd of this.fds.values()) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore close errors
      }
    }
    this.fds.clear();
  }

  private fdFor(absolutePath: string): number {
    const existing = this.fds.get(absolutePath);
    if (existing !== undefined) return existing;

    const fd = fs.openSync(absolutePath, "r");
    this.fds.set(absolutePath, fd);
    return fd;
  }

  private findFile(pos: number): BuiltVirtualIsoFile | undefined {
    const sector = Math.floor(pos / SECTOR_SIZE);
    let lo = 0;
    let hi = this.built.files.length - 1;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const file = this.built.files[mid];
      if (sector < file.rLBA) {
        hi = mid - 1;
      } else if (sector >= file.rLBA + sectorsOf(file.size)) {
        lo = mid + 1;
      } else {
        return file;
      }
    }

    return undefined;
  }

  private nextFileStart(pos: number): number | undefined {
    const sector = Math.floor(pos / SECTOR_SIZE);
    let lo = 0;
    let hi = this.built.files.length;

    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.built.files[mid].rLBA <= sector) lo = mid + 1;
      else hi = mid;
    }

    if (lo >= this.built.files.length) return undefined;
    return this.built.files[lo].rLBA * SECTOR_SIZE;
  }
}
