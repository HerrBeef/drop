/**
 * Minimal PARAM.SFO parser, used to read the TITLE_ID of a PS3 game dump.
 * See https://psdevwiki.com/ps3/PARAM.SFO for the file format.
 */

const SFO_MAGIC = 0x00505346; // "\0PSF" little endian

interface SfoIndexEntry {
  keyOffset: number;
  dataFormat: number;
  dataLength: number;
  dataMaxLength: number;
  dataOffset: number;
}

/** Reads a string field from a PARAM.SFO buffer. Returns undefined if absent. */
export function readSfoField(
  buffer: Buffer,
  field: string,
): string | undefined {
  if (buffer.length < 20) return undefined;
  if (buffer.readUInt32LE(0) !== SFO_MAGIC) return undefined;

  const keyTableStart = buffer.readUInt32LE(8);
  const dataTableStart = buffer.readUInt32LE(12);
  const entriesCount = buffer.readUInt32LE(16);

  for (let i = 0; i < entriesCount; i++) {
    const entryOffset = 20 + i * 16;
    if (entryOffset + 16 > buffer.length) return undefined;

    const entry: SfoIndexEntry = {
      keyOffset: buffer.readUInt16LE(entryOffset),
      dataFormat: buffer.readUInt16LE(entryOffset + 2),
      dataLength: buffer.readUInt32LE(entryOffset + 4),
      dataMaxLength: buffer.readUInt32LE(entryOffset + 8),
      dataOffset: buffer.readUInt32LE(entryOffset + 12),
    };

    const keyOffset = keyTableStart + entry.keyOffset;
    if (keyOffset >= buffer.length) continue;

    const keyEnd = buffer.indexOf(0, keyOffset);
    if (keyEnd === -1) continue;

    const key = buffer.toString("utf8", keyOffset, keyEnd);
    if (key !== field) continue;

    const valueOffset = dataTableStart + entry.dataOffset;
    const valueLength = Math.max(0, entry.dataLength - 1); // null terminated
    if (valueOffset + valueLength > buffer.length) return undefined;

    return buffer.toString("utf8", valueOffset, valueOffset + valueLength);
  }

  return undefined;
}
