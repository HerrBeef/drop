import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import listHandler from "./index.get";
import settingsHandler from "./settings.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  saveSlotFindMany: vi.fn(),
  settingsGet: vi.fn(),
}));

vi.mock("~/server/plugins/ca", () => ({
  useCertificateAuthority: () => ({
    fetchClientCertificate: mocks.fetchClientCertificate,
  }),
}));

vi.mock("jsonwebtoken", () => ({
  default: { verify: mocks.jwtVerify },
}));

vi.mock("~/server/internal/db/database", () => ({
  default: {
    client: {
      findUnique: mocks.clientFindUnique,
      updateMany: mocks.clientUpdateMany,
    },
    saveSlot: { findMany: mocks.saveSlotFindMany },
  },
}));

vi.mock("~/server/internal/config/application-configuration", () => ({
  applicationSettings: { get: mocks.settingsGet },
}));

function mockClient(capabilities: string[]) {
  mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
    args?.select
      ? Promise.resolve({ user: { id: "user-1", admin: false } })
      : Promise.resolve({ id: "client-1", name: "PC", capabilities }),
  );
}

describe("GET /api/v1/client/saves", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mockClient(["CloudSaves"]);
  });

  it("rejects with 403 when the client lacks the CloudSaves capability", async () => {
    mockClient([]);
    await expect(listHandler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the user's save slots", async () => {
    const saves = [{ userId: "user-1", gameId: "g1", index: 0 }];
    mocks.saveSlotFindMany.mockResolvedValue(saves);

    const result = await listHandler(makeClientEvent({}));

    expect(result).toEqual(saves);
    expect(mocks.saveSlotFindMany).toHaveBeenCalledWith({
      where: { userId: "user-1" },
    });
  });
});

describe("GET /api/v1/client/saves/settings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mockClient(["CloudSaves"]);
  });

  it("rejects with 403 when the client lacks the CloudSaves capability", async () => {
    mockClient([]);
    await expect(settingsHandler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 403,
    });
  });

  it("returns the save slot limits", async () => {
    mocks.settingsGet.mockImplementation((key: string) => {
      const values: Record<string, number> = {
        saveSlotCountLimit: 10,
        saveSlotSizeLimit: 1024,
        saveSlotHistoryLimit: 5,
      };
      return Promise.resolve(values[key]);
    });

    const result = await settingsHandler(makeClientEvent({}));

    expect(result).toEqual({ slotLimit: 10, sizeLimit: 1024, history: 5 });
  });
});
