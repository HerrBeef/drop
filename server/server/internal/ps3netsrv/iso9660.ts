/**
 * Minimal ISO 9660 (ECMA-119) encoding helpers, sufficient to build the
 * virtual ISOs that ps3netsrv serves for folder-based game dumps.
 *
 * Layout of the generated image (sector size 2048):
 *   0-15   system area (PS3 mode: sector 0 disc ranges, sector 1 disc info)
 *   16-18  volume descriptors (primary, Joliet supplementary, terminator)
 *   19     empty sector
 *   20..   path tables (ISO L, ISO M, Joliet L, Joliet M)
 *   ..     directory records (ISO, then Joliet), one directory per sector run
 *   ..     file data, sector aligned
 *   ..     padding area
 *
 * Reference: ECMA-119 and https://github.com/xakep666/ps3netsrv-go
 * (pkg/fs/viso), whose layout this mirrors for compatibility with real
 * PlayStation 3 consoles.
 */

export const SECTOR_SIZE = 2048;
export const SYSTEM_AREA_SECTORS = 16;
export const VOLUME_DESCRIPTOR_SECTORS = 3;

export const DIR_FLAG_DIRECTORY = 0x02;
export const DIR_FLAG_MULTI_EXTENT = 0x80;

export const MULTI_EXTENT_PART_SIZE = 0xfffff800;
export const MAX_PART_SIZE = 0xffffffff;

export function alignToSector(value: number): number {
  return Math.ceil(value / SECTOR_SIZE) * SECTOR_SIZE;
}

export function sectorsOf(bytes: number): number {
  return Math.ceil(bytes / SECTOR_SIZE);
}

/** Encodes a string as UTF-16BE without BOM (used for Joliet identifiers). */
export function utf16be(value: string): Buffer {
  const buf = Buffer.alloc(value.length * 2);
  for (let i = 0; i < value.length; i++) {
    buf.writeUInt16BE(value.charCodeAt(i), i * 2);
  }
  return buf;
}

/**
 * Encodes a file or directory identifier. ISO identifiers are uppercased
 * ASCII, Joliet identifiers are UTF-16BE. File identifiers carry the ";1"
 * version suffix, appended by the caller.
 */
export function encodeIdentifier(name: string, joliet: boolean): Buffer {
  if (joliet) return utf16be(name);
  return Buffer.from(name.toUpperCase(), "ascii");
}

export class ByteWriter {
  private chunks: Buffer[] = [];
  private length = 0;

  get size(): number {
    return this.length;
  }

  byte(value: number): void {
    const buf = Buffer.alloc(1);
    buf.writeUInt8(value & 0xff, 0);
    this.chunks.push(buf);
    this.length += 1;
  }

  bytes(value: Buffer): void {
    this.chunks.push(value);
    this.length += value.length;
  }

  zeros(count: number): void {
    if (count <= 0) return;
    this.chunks.push(Buffer.alloc(count));
    this.length += count;
  }

  u16le(value: number): void {
    const buf = Buffer.alloc(2);
    buf.writeUInt16LE(value & 0xffff, 0);
    this.bytes(buf);
  }

  u16be(value: number): void {
    const buf = Buffer.alloc(2);
    buf.writeUInt16BE(value & 0xffff, 0);
    this.bytes(buf);
  }

  u16both(value: number): void {
    this.u16le(value);
    this.u16be(value);
  }

  u32le(value: number): void {
    const buf = Buffer.alloc(4);
    buf.writeUInt32LE(value >>> 0, 0);
    this.bytes(buf);
  }

  u32be(value: number): void {
    const buf = Buffer.alloc(4);
    buf.writeUInt32BE(value >>> 0, 0);
    this.bytes(buf);
  }

  u32both(value: number): void {
    this.u32le(value);
    this.u32be(value);
  }

  /** Writes a fixed-length string, padded with the given byte value. */
  fixedString(value: string | Buffer, length: number, pad: number): void {
    const buf = typeof value === "string" ? Buffer.from(value, "ascii") : value;
    if (buf.length > length) {
      throw new Error(`encoded string too large: ${buf.length} > ${length}`);
    }
    this.bytes(buf);
    if (buf.length < length) {
      const padding = Buffer.alloc(length - buf.length, pad);
      this.bytes(padding);
    }
  }

  padToSector(): void {
    const extra = this.length % SECTOR_SIZE;
    if (extra > 0) this.zeros(SECTOR_SIZE - extra);
  }

  concat(): Buffer {
    return Buffer.concat(this.chunks, this.length);
  }
}

/** 7-byte recording timestamp (ECMA-119 9.1.5), UTC. */
export function encodeRecordingTimestamp(writer: ByteWriter, date: Date): void {
  writer.byte(date.getUTCFullYear() - 1900);
  writer.byte(date.getUTCMonth() + 1);
  writer.byte(date.getUTCDate());
  writer.byte(date.getUTCHours());
  writer.byte(date.getUTCMinutes());
  writer.byte(date.getUTCSeconds());
  writer.byte(0); // GMT offset in 15 minute intervals
}

/**
 * 17-byte volume descriptor timestamp (ECMA-119 8.4.26.1).
 * Pass null for an unset timestamp (all '0' characters).
 */
export function encodeVolumeTimestamp(
  writer: ByteWriter,
  date: Date | null,
): void {
  if (date === null) {
    writer.fixedString("0000000000000000", 16, 0);
    writer.byte(0);
    return;
  }

  const pad = (value: number, length: number) =>
    String(value).padStart(length, "0");
  const formatted =
    pad(date.getUTCFullYear(), 4) +
    pad(date.getUTCMonth() + 1, 2) +
    pad(date.getUTCDate(), 2) +
    pad(date.getUTCHours(), 2) +
    pad(date.getUTCMinutes(), 2) +
    pad(date.getUTCSeconds(), 2) +
    pad(Math.floor(date.getUTCMilliseconds() / 10), 2);
  writer.fixedString(formatted, 16, 0);
  writer.byte(0);
}

export interface DirectoryEntryData {
  extentLocation: number;
  extentLength: number;
  recordingTime: Date;
  fileFlags: number;
  volumeSequenceNumber: number;
  /** Raw identifier bytes (already encoded, including 0x00/0x01 dot entries). */
  identifier: Buffer;
  systemUse: Buffer;
}

export function directoryEntrySize(entry: DirectoryEntryData): number {
  const identifierLength = entry.identifier.length;
  const padding = (identifierLength + 1) % 2;
  return 33 + identifierLength + padding + entry.systemUse.length;
}

/**
 * Advances a position past an entry, moving to the next sector when the entry
 * does not fit in the remaining space of the current one. Mirrors the
 * reference implementation, which also moves on an exact fit.
 */
export function addEntrySize(position: number, entrySize: number): number {
  const freeInSector = alignToSector(position) - position;
  if (freeInSector <= entrySize) position += freeInSector;
  return position + entrySize;
}

export function encodeDirectoryEntry(
  writer: ByteWriter,
  entry: DirectoryEntryData,
): void {
  const size = directoryEntrySize(entry);
  const freeInSector = alignToSector(writer.size) - writer.size;
  if (size >= freeInSector) writer.padToSector();

  const start = writer.size;
  writer.byte(size);
  writer.byte(0); // extended attribute record length
  writer.u32both(entry.extentLocation);
  writer.u32both(entry.extentLength);
  encodeRecordingTimestamp(writer, entry.recordingTime);
  writer.byte(entry.fileFlags);
  writer.byte(0); // interleave size
  writer.byte(0); // interleave skip
  writer.u16both(entry.volumeSequenceNumber);
  writer.byte(entry.identifier.length);
  writer.bytes(entry.identifier);
  if ((entry.identifier.length + 1) % 2 > 0) writer.byte(0);
  writer.bytes(entry.systemUse);

  if (writer.size - start !== size) {
    throw new Error("directory entry size mismatch");
  }
}

export interface PathTableEntryData {
  dirLocation: number;
  parentDirNumber: number;
  identifier: Buffer;
}

export function pathTableEntrySize(entry: PathTableEntryData): number {
  return 8 + entry.identifier.length + (entry.identifier.length % 2);
}

export function encodePathTableEntry(
  writer: ByteWriter,
  entry: PathTableEntryData,
  bigEndian: boolean,
): void {
  const start = writer.size;
  writer.byte(entry.identifier.length);
  writer.byte(0); // extended attribute record length
  if (bigEndian) writer.u32be(entry.dirLocation);
  else writer.u32le(entry.dirLocation);
  if (bigEndian) writer.u16be(entry.parentDirNumber);
  else writer.u16le(entry.parentDirNumber);
  writer.bytes(entry.identifier);
  if (entry.identifier.length % 2 > 0) writer.byte(0);

  if (writer.size - start !== pathTableEntrySize(entry)) {
    throw new Error("path table entry size mismatch");
  }
}

export interface VolumeDescriptorOptions {
  type: number;
  volumeIdentifier: Buffer;
  volumeSpaceSize: number;
  escapeSequences: string;
  pathTableSize: number;
  typeLPathTableLoc: number;
  typeMPathTableLoc: number;
  rootDirectoryEntry: DirectoryEntryData;
  volumeSetIdentifier: Buffer;
  creationTime: Date;
  stringPadding: number;
}

/** Encodes a primary or supplementary volume descriptor, padded to a sector. */
export function encodeVolumeDescriptor(
  options: VolumeDescriptorOptions,
): Buffer {
  const writer = new ByteWriter();

  writer.byte(options.type);
  writer.fixedString("CD001", 5, 0);
  writer.byte(1); // version

  writer.byte(0); // reserved
  writer.fixedString("", 32, options.stringPadding); // system identifier
  writer.fixedString(options.volumeIdentifier, 32, options.stringPadding);
  writer.zeros(8); // reserved
  writer.u32both(options.volumeSpaceSize);
  writer.fixedString(options.escapeSequences, 32, 0);
  writer.u16both(1); // volume set size
  writer.u16both(1); // volume sequence number
  writer.u16both(SECTOR_SIZE); // logical block size
  writer.u32both(options.pathTableSize);
  writer.u32le(options.typeLPathTableLoc);
  writer.u32le(0); // optional type L path table location
  writer.u32be(options.typeMPathTableLoc);
  writer.u32be(0); // optional type M path table location

  // root directory entry, fixed 34 bytes (identifier is a single 0x00 byte)
  const root = options.rootDirectoryEntry;
  const rootStart = writer.size;
  writer.byte(34);
  writer.byte(0);
  writer.u32both(root.extentLocation);
  writer.u32both(root.extentLength);
  encodeRecordingTimestamp(writer, root.recordingTime);
  writer.byte(root.fileFlags);
  writer.byte(0);
  writer.byte(0);
  writer.u16both(root.volumeSequenceNumber);
  writer.byte(1);
  writer.byte(0);
  if (writer.size - rootStart !== 34) {
    throw new Error("root directory entry size mismatch");
  }

  writer.fixedString(options.volumeSetIdentifier, 128, options.stringPadding);
  writer.fixedString("", 128, options.stringPadding); // publisher
  writer.fixedString("", 128, options.stringPadding); // data preparer
  writer.fixedString("", 128, options.stringPadding); // application
  writer.fixedString("", 37, options.stringPadding); // copyright file
  writer.fixedString("", 37, options.stringPadding); // abstract file
  writer.fixedString("", 37, options.stringPadding); // bibliographic file
  encodeVolumeTimestamp(writer, options.creationTime);
  encodeVolumeTimestamp(writer, null);
  encodeVolumeTimestamp(writer, null);
  encodeVolumeTimestamp(writer, null);
  writer.byte(1); // file structure version
  writer.byte(0); // reserved
  writer.zeros(512); // application used

  writer.padToSector();
  return writer.concat();
}

/** Encodes the volume descriptor set terminator. */
export function encodeVolumeDescriptorTerminator(): Buffer {
  const writer = new ByteWriter();
  writer.byte(255);
  writer.fixedString("CD001", 5, 0);
  writer.byte(1);
  writer.zeros(SECTOR_SIZE - 7);
  return writer.concat();
}
