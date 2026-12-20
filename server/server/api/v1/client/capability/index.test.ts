import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent } from "~/tests/helpers";
import handler from "./index.post";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  validateCapabilityConfiguration: vi.fn(),
  upsertClientCapability: vi.fn(),
  push: vi.fn(),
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
  },
}));

vi.mock("~/server/internal/clients/capabilities", () => ({
  default: {
    validateCapabilityConfiguration: mocks.validateCapabilityConfiguration,
    upsertClientCapability: mocks.upsertClientCapability,
  },
  validCapabilities: ["peerAPI", "userStatus", "cloudSaves", "trackPlaytime"],
}));

vi.mock("~/server/internal/notifications", () => ({
  default: { push: mocks.push },
}));

describe("POST /api/v1/client/capability", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.validateCapabilityConfiguration.mockResolvedValue(true);
    mocks.upsertClientCapability.mockResolvedValue(undefined);
    mocks.push.mockResolvedValue(undefined);
    mocks.clientFindUnique.mockImplementation((args: { select?: unknown }) =>
      args?.select
        ? Promise.resolve({ user: { id: "user-1" } })
        : Promise.resolve({ id: "client-1", name: "Living Room PC" }),
    );
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(
      handler(
        makeClientEvent({
          body: { capability: "cloudSaves", configuration: {} },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the capability is not a string", async () => {
    await expect(
      handler(makeClientEvent({ body: { capability: 42, configuration: {} } })),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 when the configuration is not an object", async () => {
    await expect(
      handler(
        makeClientEvent({
          body: { capability: "cloudSaves", configuration: "x" },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for an unknown capability", async () => {
    await expect(
      handler(
        makeClientEvent({ body: { capability: "bogus", configuration: {} } }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("rejects with 400 for an invalid capability configuration", async () => {
    mocks.validateCapabilityConfiguration.mockResolvedValue(false);
    await expect(
      handler(
        makeClientEvent({
          body: { capability: "cloudSaves", configuration: {} },
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(mocks.upsertClientCapability).not.toHaveBeenCalled();
  });

  it("upserts the capability and notifies the user", async () => {
    const result = await handler(
      makeClientEvent({
        body: { capability: "cloudsaves", configuration: { slot: 1 } },
      }),
    );

    expect(result).toEqual({});
    // Capability names are matched case-insensitively
    expect(mocks.upsertClientCapability).toHaveBeenCalledWith(
      "cloudSaves",
      { slot: 1 },
      "client-1",
    );
    expect(mocks.push).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({
        nonce: "capability-client-1-cloudSaves",
        acls: ["user:clients:read"],
      }),
    );
  });
});
