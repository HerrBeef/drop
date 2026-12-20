import net from "node:net";
import path from "node:path";
import { logger } from "../logging";
import {
  CLOSEFILE_NAME,
  COMMAND_LENGTH,
  MAX_READ_SIZE,
  OpCode,
  int32Result,
  int64Result,
  normalizeVirtualPath,
  openDirResult,
  openFileError,
  openFileResult,
  parseOpCode,
  parsePathLength,
  parseReadCD2048Params,
  parseReadFileParams,
  parseWriteFileLength,
  readDirEntryResult,
  readDirEntryV2Result,
  readDirResult,
  readFileResultLen,
  statFileResult,
  type VfsEntry,
} from "./protocol";
import type { Ps3netsrvFileHandle, Ps3netsrvVfs } from "./vfs";

const PSX_PREFIX_SIZE = 24;
const RAW_SECTOR_SIZE = 2352;
const COOKED_SECTOR_SIZE = 2048;

class SocketReader {
  private buffer: Buffer = Buffer.alloc(0);
  private ended = false;
  private waiter: (() => void) | null = null;

  constructor(socket: net.Socket) {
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

  private async waitForData(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.waiter = resolve;
    });
    this.waiter = null;
  }

  /** Reads exactly length bytes, or returns null when the connection ends. */
  async readExact(length: number): Promise<Buffer | null> {
    while (this.buffer.length < length) {
      if (this.ended) return null;
      await this.waitForData();
    }

    const out = this.buffer.subarray(0, length);
    this.buffer = this.buffer.subarray(length);
    return out;
  }

  /** Consumes and discards exactly length bytes. */
  async skipExact(length: number): Promise<boolean> {
    let remaining = length;
    while (remaining > 0) {
      const chunk = await this.readExact(Math.min(remaining, 65536));
      if (!chunk) return false;
      remaining -= chunk.length;
    }
    return true;
  }
}

interface SessionState {
  file: Ps3netsrvFileHandle | null;
  dir: {
    path: string;
    entries: VfsEntry[];
    index: number;
    subdirs: boolean;
  } | null;
}

function detectSectorSize(size: bigint): number {
  if (size % BigInt(RAW_SECTOR_SIZE) === 0n) return RAW_SECTOR_SIZE;
  if (size % BigInt(COOKED_SECTOR_SIZE) === 0n) return COOKED_SECTOR_SIZE;
  return RAW_SECTOR_SIZE;
}

/**
 * Read-only ps3netsrv server. Speaks the webMAN MOD net server protocol so
 * real PlayStation 3 consoles can browse and mount games hosted by Headwater.
 *
 * The protocol has no authentication; keep the bind address on a trusted
 * network. Write operations are always rejected.
 */
export class Ps3netsrvServer {
  private server: net.Server | null = null;
  private sockets: Set<net.Socket> = new Set();

  constructor(private vfs: Ps3netsrvVfs) {}

  get running(): boolean {
    return this.server !== null;
  }

  async start(port: number, host: string): Promise<void> {
    if (this.server) return;

    const server = net.createServer((socket) => {
      this.sockets.add(socket);
      socket.on("close", () => this.sockets.delete(socket));
      void this.handleConnection(socket);
    });

    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => {
        server.off("error", reject);
        resolve();
      });
    });

    this.server = server;
    logger.info(`ps3netsrv listening on ${host}:${port}`);
  }

  async stop(): Promise<void> {
    const server = this.server;
    if (!server) return;
    this.server = null;

    for (const socket of this.sockets) {
      socket.destroy();
    }
    this.sockets.clear();

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    logger.info("ps3netsrv stopped");
  }

  address(): net.AddressInfo | null {
    const address = this.server?.address();
    return address && typeof address === "object" ? address : null;
  }

  private send(socket: net.Socket, data: Buffer): Promise<void> {
    return new Promise((resolve, reject) => {
      socket.write(data, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  private async closeFile(state: SessionState): Promise<void> {
    if (!state.file) return;
    try {
      await state.file.close();
    } catch (e) {
      logger.warn(`ps3netsrv: failed to close file: ${e}`);
    }
    state.file = null;
  }

  private async handleConnection(socket: net.Socket): Promise<void> {
    const reader = new SocketReader(socket);
    const state: SessionState = { file: null, dir: null };
    const remote = `${socket.remoteAddress}:${socket.remotePort}`;
    logger.info(`ps3netsrv: client connected: ${remote}`);

    try {
      while (true) {
        const command = await reader.readExact(COMMAND_LENGTH);
        if (!command) break;

        const keepGoing = await this.handleCommand(
          parseOpCode(command),
          command,
          reader,
          socket,
          state,
        );
        if (!keepGoing) break;
      }
    } catch (e) {
      logger.warn(`ps3netsrv: session error for ${remote}: ${e}`);
    } finally {
      await this.closeFile(state);
      socket.destroy();
      logger.info(`ps3netsrv: client disconnected: ${remote}`);
    }
  }

  private async readPath(
    command: Buffer,
    reader: SocketReader,
  ): Promise<string | null> {
    const pathLength = parsePathLength(command);
    const raw = await reader.readExact(pathLength);
    return raw ? raw.toString("utf8") : null;
  }

  /** Returns false when the connection should be closed. */
  private async handleCommand(
    opCode: number,
    command: Buffer,
    reader: SocketReader,
    socket: net.Socket,
    state: SessionState,
  ): Promise<boolean> {
    switch (opCode) {
      case OpCode.OpenFile: {
        const rawPath = await this.readPath(command, reader);
        if (rawPath === null) return false;

        const cleaned = path.posix.normalize(rawPath.replaceAll("\\", "/"));
        if (path.posix.basename(cleaned) === CLOSEFILE_NAME) {
          await this.closeFile(state);
          await this.send(socket, openFileResult(0n, 0n));
          return true;
        }

        const virtualPath = normalizeVirtualPath(rawPath);
        await this.closeFile(state);
        if (!virtualPath) {
          await this.send(socket, openFileError());
          return true;
        }

        const handle = await this.vfs.openFile(virtualPath);
        if (!handle) {
          await this.send(socket, openFileError());
          return true;
        }

        state.file = handle;
        await this.send(socket, openFileResult(handle.size, handle.mtime));
        return true;
      }

      case OpCode.ReadFile:
      case OpCode.ReadFileCritical: {
        const critical = opCode === OpCode.ReadFileCritical;
        const { bytesToRead, offset } = parseReadFileParams(command);

        if (!state.file) {
          if (critical) return false;
          await this.send(socket, readFileResultLen(0));
          return true;
        }

        try {
          const data = await state.file.read(offset, bytesToRead);
          if (critical) {
            await this.send(socket, data);
          } else {
            await this.send(socket, readFileResultLen(data.length));
            await this.send(socket, data);
          }
          return true;
        } catch {
          if (critical) return false;
          await this.send(socket, readFileResultLen(0));
          return true;
        }
      }

      case OpCode.ReadCD2048Critical: {
        const { startSector, sectorsToRead } = parseReadCD2048Params(command);
        if (!state.file) return false;
        if (sectorsToRead * COOKED_SECTOR_SIZE > MAX_READ_SIZE) return false;

        const sectorSize = detectSectorSize(state.file.size);
        let offset =
          BigInt(PSX_PREFIX_SIZE) + BigInt(startSector) * BigInt(sectorSize);

        const parts: Buffer[] = [];
        for (let i = 0; i < sectorsToRead; i++) {
          const chunk = await state.file.read(offset, COOKED_SECTOR_SIZE);
          if (chunk.length === 0) return false;
          parts.push(chunk);
          offset += BigInt(sectorSize);
        }

        await this.send(socket, Buffer.concat(parts));
        return true;
      }

      case OpCode.OpenDir: {
        const rawPath = await this.readPath(command, reader);
        if (rawPath === null) return false;

        const subdirs = rawPath.endsWith("//");
        const virtualPath = normalizeVirtualPath(rawPath);
        const entries = virtualPath
          ? await this.vfs.listDir(virtualPath)
          : undefined;

        if (!virtualPath || !entries) {
          await this.send(socket, openDirResult(false));
          return true;
        }

        state.dir = { path: virtualPath, entries, index: 0, subdirs };
        await this.send(socket, openDirResult(true));
        return true;
      }

      case OpCode.ReadDirEntry:
      case OpCode.ReadDirEntryV2: {
        const v2 = opCode === OpCode.ReadDirEntryV2;
        const dir = state.dir;

        if (!dir || dir.index >= dir.entries.length) {
          state.dir = null;
          await this.send(
            socket,
            v2 ? readDirEntryV2Result(null) : readDirEntryResult(null),
          );
          return true;
        }

        const entry = dir.entries[dir.index++];
        await this.send(
          socket,
          v2 ? readDirEntryV2Result(entry) : readDirEntryResult(entry),
        );
        return true;
      }

      case OpCode.ReadDir: {
        let entries = state.dir?.entries ?? [];

        if (state.dir?.subdirs) {
          const expanded: VfsEntry[] = [];
          for (const entry of entries) {
            if (!entry.isDirectory) {
              expanded.push(entry);
              continue;
            }
            const sub = await this.vfs.listDir(
              path.posix.join(state.dir.path, entry.name),
            );
            if (!sub) continue;
            for (const child of sub) {
              expanded.push({ ...child, name: `${entry.name}/${child.name}` });
            }
          }
          entries = expanded;
        }

        await this.send(socket, readDirResult(entries));
        return true;
      }

      case OpCode.StatFile: {
        const rawPath = await this.readPath(command, reader);
        if (rawPath === null) return false;

        const virtualPath = normalizeVirtualPath(rawPath);
        const entry = virtualPath
          ? await this.vfs.stat(virtualPath)
          : undefined;
        await this.send(socket, statFileResult(entry ?? null));
        return true;
      }

      case OpCode.GetDirSize: {
        const rawPath = await this.readPath(command, reader);
        if (rawPath === null) return false;

        const virtualPath = normalizeVirtualPath(rawPath);
        const size = virtualPath
          ? await this.vfs.dirSize(virtualPath)
          : undefined;
        await this.send(socket, int64Result(size ?? -1n));
        return true;
      }

      case OpCode.CreateFile:
      case OpCode.DeleteFile:
      case OpCode.Mkdir:
      case OpCode.Rmdir: {
        const rawPath = await this.readPath(command, reader);
        if (rawPath === null) return false;
        await this.send(socket, int32Result(-1));
        return true;
      }

      case OpCode.WriteFile: {
        const bytesToWrite = parseWriteFileLength(command);
        const consumed = await reader.skipExact(bytesToWrite);
        if (!consumed) return false;
        await this.send(socket, int32Result(-1));
        return true;
      }

      default:
        logger.warn(`ps3netsrv: unknown opcode ${opCode}, closing connection`);
        return false;
    }
  }
}
