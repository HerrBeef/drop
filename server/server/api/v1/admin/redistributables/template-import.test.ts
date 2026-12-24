import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeEvent } from "~/tests/helpers";
import importHandler from "./import.post";
import syncHandler from "./[id]/sync.post";

const mocks = vi.hoisted(() => ({
  allowSystemACL: vi.fn(),
  redistributableFindUnique: vi.fn(),
  redistributableCreate: vi.fn(),
  redistributableUpdate: vi.fn(),
  platformDeleteMany: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("~/server/internal/acls", () => ({
  default: { allowSystemACL: mocks.allowSystemACL },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    redistributable: {
      findUnique: mocks.redistributableFindUnique,
      create: mocks.redistributableCreate,
      update: mocks.redistributableUpdate,
    },
    redistributablePlatform: {
      deleteMany: mocks.platformDeleteMany,
    },
    $transaction: mocks.transaction,
  },
}));

function makeBody() {
  return {
    sourceUrl: "https://example.com/templates/test-runtime.json",
    template: {
      schemaVersion: 1,
      id: "test-runtime",
      name: "Test Runtime",
      version: "1.0.0",
      publisher: "Test Publisher",
      description: "A test redistributable",
      category: "runtime",
      notes: "Review before installing",
      platforms: [
        {
          platform: "windows",
          hostPlatform: "windows",
          sourceType: "url",
          downloadUrl: "https://example.com/runtime.exe",
          sha256: "a".repeat(64),
          size: 1024,
          installCommand: '"{file}" /quiet',
          installMode: "native",
          detectionType: "file",
          detectionValue: "C:\\runtime.dll",
        },
      ],
    },
  };
}

describe("community template import and sync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.allowSystemACL.mockResolvedValue(true);
    mocks.redistributableFindUnique.mockResolvedValue(null);
    mocks.redistributableCreate.mockResolvedValue({ id: "r1" });
    mocks.redistributableUpdate.mockResolvedValue({ id: "r1" });
    mocks.platformDeleteMany.mockResolvedValue({ count: 1 });
    mocks.transaction.mockImplementation((callback: (tx: unknown) => unknown) =>
      callback({
        redistributable: {
          findUnique: mocks.redistributableFindUnique,
          update: mocks.redistributableUpdate,
        },
        redistributablePlatform: {
          deleteMany: mocks.platformDeleteMany,
        },
      }),
    );
  });

  it("rejects unauthorized imports", async () => {
    mocks.allowSystemACL.mockResolvedValue(false);

    await expect(
      importHandler(makeEvent({ body: makeBody() })),
    ).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(mocks.redistributableCreate).not.toHaveBeenCalled();
  });

  it("imports a valid template with its source metadata", async () => {
    await importHandler(makeEvent({ body: makeBody() }));

    expect(mocks.redistributableCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Test Runtime",
          notes: "Review before installing",
          templateId: "test-runtime",
          templateVersion: "1",
          templateUrl: "https://example.com/templates/test-runtime.json",
          platforms: expect.objectContaining({
            create: expect.arrayContaining([
              expect.objectContaining({
                platform: "Windows",
                hostPlatform: "Windows",
                sourceType: "Url",
              }),
            ]),
          }),
        }),
      }),
    );
  });

  it("rejects a duplicate template import", async () => {
    mocks.redistributableFindUnique.mockResolvedValue({ id: "existing" });

    await expect(
      importHandler(makeEvent({ body: makeBody() })),
    ).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(mocks.redistributableCreate).not.toHaveBeenCalled();
  });

  it("rejects invalid templates before writing", async () => {
    const body = makeBody();
    body.template.platforms[0].installCommand = "setup.exe /quiet";

    await expect(importHandler(makeEvent({ body }))).rejects.toMatchObject({
      statusCode: 400,
    });
    expect(mocks.redistributableFindUnique).not.toHaveBeenCalled();
    expect(mocks.redistributableCreate).not.toHaveBeenCalled();
  });

  it("rejects sync when the redistributable does not exist", async () => {
    await expect(
      syncHandler(makeEvent({ params: { id: "missing" }, body: makeBody() })),
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.platformDeleteMany).not.toHaveBeenCalled();
  });

  it("rejects sync when the template ID does not match", async () => {
    mocks.redistributableFindUnique.mockResolvedValue({
      id: "r1",
      templateId: "another-template",
    });

    await expect(
      syncHandler(makeEvent({ params: { id: "r1" }, body: makeBody() })),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(mocks.platformDeleteMany).not.toHaveBeenCalled();
  });

  it("synchronizes the selected import atomically", async () => {
    mocks.redistributableFindUnique.mockResolvedValue({
      id: "r1",
      templateId: "test-runtime",
    });

    await syncHandler(makeEvent({ params: { id: "r1" }, body: makeBody() }));

    expect(mocks.transaction).toHaveBeenCalledOnce();
    expect(mocks.platformDeleteMany).toHaveBeenCalledWith({
      where: { redistributableId: "r1" },
    });
    expect(mocks.redistributableUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "r1" },
        data: expect.objectContaining({
          templateId: "test-runtime",
          templateVersion: "1",
          templateUrl: "https://example.com/templates/test-runtime.json",
        }),
      }),
    );
  });
});
