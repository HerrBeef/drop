import { describe, it, expect, beforeEach } from "vitest";
import { ObjectHandler, ObjectBackend } from "./objectHandler";
import type {
  ObjectMetadata,
  ObjectReference,
  Source,
} from "./objectHandler";
import type { Writable } from "stream";
import { Readable } from "stream";
import type pino from "pino";

class MockObjectBackend extends ObjectBackend {
  private objects = new Map<string, Buffer>();
  private metadata = new Map<string, ObjectMetadata>();

  async fetch(id: ObjectReference): Promise<Source | undefined> {
    const data = this.objects.get(id);
    if (!data) return undefined;
    return Readable.from(data);
  }

  async write(id: ObjectReference, source: Source): Promise<boolean> {
    if (!this.objects.has(id)) return false;
    if (source instanceof Buffer) {
      this.objects.set(id, source);
      return true;
    }
    if (source instanceof Readable) {
      const chunks: Buffer[] = [];
      for await (const chunk of source) {
        chunks.push(chunk as Buffer);
      }
      this.objects.set(id, Buffer.concat(chunks));
      return true;
    }
    return false;
  }

  async startWriteStream(
    _id: ObjectReference,
  ): Promise<Writable | undefined> {
    return undefined;
  }

  async create(
    id: string,
    source: Source,
    metadata: ObjectMetadata,
  ): Promise<ObjectReference | undefined> {
    if (this.objects.has(id) || this.metadata.has(id)) return undefined;
    this.metadata.set(id, metadata);
    this.objects.set(id, Buffer.alloc(0));
    await this.write(id, source);
    return id;
  }

  async createWithWriteStream(
    _id: string,
    _metadata: ObjectMetadata,
  ): Promise<Writable | undefined> {
    return undefined;
  }

  async delete(id: ObjectReference): Promise<boolean> {
    this.objects.delete(id);
    this.metadata.delete(id);
    return true;
  }

  async fetchMetadata(
    id: ObjectReference,
  ): Promise<ObjectMetadata | undefined> {
    return this.metadata.get(id);
  }

  async writeMetadata(
    id: ObjectReference,
    metadata: ObjectMetadata,
  ): Promise<boolean> {
    if (!this.metadata.has(id)) return false;
    this.metadata.set(id, metadata);
    return true;
  }

  async fetchHash(_id: ObjectReference): Promise<string | undefined> {
    return undefined;
  }

  async hasContent(id: ObjectReference): Promise<boolean> {
    const data = this.objects.get(id);
    return data !== undefined && data.length > 0;
  }

  async listAll(): Promise<string[]> {
    return Array.from(this.objects.keys());
  }

  async cleanupMetadata(_taskLogger: pino.Logger): Promise<void> {}

  // Test helpers
  setContent(id: string, content: Buffer) {
    this.objects.set(id, content);
  }

  setMetadata(id: string, metadata: ObjectMetadata) {
    this.metadata.set(id, metadata);
  }
}

describe("ObjectHandler.writeWithPermissions", () => {
  let backend: MockObjectBackend;
  let handler: ObjectHandler;

  const testUserId = "user-123";
  const testObjectId = "object-456";

  beforeEach(() => {
    backend = new MockObjectBackend();
    handler = new ObjectHandler(backend);
  });

  describe("overwrite protection", () => {
    it("blocks overwrite of object with existing content by default", async () => {
      backend.setMetadata(testObjectId, {
        mime: "image/png",
        permissions: [`${testUserId}:write`],
        userMetadata: {},
      });
      backend.setContent(testObjectId, Buffer.from("existing content"));

      const result = await handler.writeWithPermissions(
        testObjectId,
        async () => Buffer.from("new content"),
        testUserId,
      );

      expect(result).toBe(false);
    });

    it("allows write to empty object (created but not yet written)", async () => {
      backend.setMetadata(testObjectId, {
        mime: "image/png",
        permissions: [`${testUserId}:write`],
        userMetadata: {},
      });
      backend.setContent(testObjectId, Buffer.alloc(0));

      const result = await handler.writeWithPermissions(
        testObjectId,
        async () => Buffer.from("new content"),
        testUserId,
      );

      expect(result).toBe(true);
    });

    it("allows overwrite when allowOverwrite is true", async () => {
      backend.setMetadata(testObjectId, {
        mime: "image/png",
        permissions: [`${testUserId}:write`],
        userMetadata: {},
      });
      backend.setContent(testObjectId, Buffer.from("existing content"));

      const result = await handler.writeWithPermissions(
        testObjectId,
        async () => Buffer.from("new content"),
        testUserId,
        true,
      );

      expect(result).toBe(true);
    });

    it("blocks write when user lacks write permission", async () => {
      backend.setMetadata(testObjectId, {
        mime: "image/png",
        permissions: [`${testUserId}:read`],
        userMetadata: {},
      });
      backend.setContent(testObjectId, Buffer.alloc(0));

      const result = await handler.writeWithPermissions(
        testObjectId,
        async () => Buffer.from("new content"),
        testUserId,
      );

      expect(result).toBe(false);
    });

    it("blocks write when object does not exist", async () => {
      const result = await handler.writeWithPermissions(
        "nonexistent",
        async () => Buffer.from("content"),
        testUserId,
      );

      expect(result).toBe(false);
    });

    it("blocks write when user has no permissions at all", async () => {
      backend.setMetadata(testObjectId, {
        mime: "image/png",
        permissions: ["other-user:write"],
        userMetadata: {},
      });
      backend.setContent(testObjectId, Buffer.alloc(0));

      const result = await handler.writeWithPermissions(
        testObjectId,
        async () => Buffer.from("new content"),
        testUserId,
      );

      expect(result).toBe(false);
    });
  });
});

describe("MockObjectBackend.hasContent", () => {
  let backend: MockObjectBackend;

  beforeEach(() => {
    backend = new MockObjectBackend();
  });

  it("returns false for nonexistent object", async () => {
    expect(await backend.hasContent("nonexistent")).toBe(false);
  });

  it("returns false for empty object", async () => {
    backend.setContent("empty", Buffer.alloc(0));
    expect(await backend.hasContent("empty")).toBe(false);
  });

  it("returns true for object with content", async () => {
    backend.setContent("full", Buffer.from("data"));
    expect(await backend.hasContent("full")).toBe(true);
  });
});
