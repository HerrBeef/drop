import { describe, it, expect, beforeEach, vi } from "vitest";
import { makeClientEvent, getResHeader } from "~/tests/helpers";
import handler from "./index.get";

const mocks = vi.hoisted(() => ({
  fetchClientCertificate: vi.fn(),
  jwtVerify: vi.fn(),
  clientFindUnique: vi.fn(),
  clientUpdateMany: vi.fn(),
  fetchWithPermissions: vi.fn(),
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

vi.mock("~/server/internal/objects", () => ({
  default: { fetchWithPermissions: mocks.fetchWithPermissions },
}));

describe("GET /api/v1/client/object/[id]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchClientCertificate.mockResolvedValue({ cert: "cert-pem" });
    mocks.jwtVerify.mockReturnValue({ sub: "client-1" });
    mocks.clientUpdateMany.mockResolvedValue({ count: 1 });
    mocks.clientFindUnique.mockResolvedValue({
      user: { id: "user-1", admin: false },
    });
  });

  it("rejects unauthenticated requests with 403", async () => {
    mocks.fetchClientCertificate.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ params: { id: "obj1" } })),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects with 400 when the id is missing", async () => {
    await expect(handler(makeClientEvent({}))).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("rejects with 404 when the object is not accessible", async () => {
    mocks.fetchWithPermissions.mockResolvedValue(null);
    await expect(
      handler(makeClientEvent({ params: { id: "nope" } })),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it("returns the object data with its content type", async () => {
    const data = Buffer.from("image-bytes");
    mocks.fetchWithPermissions.mockResolvedValue({
      mime: "image/png",
      data,
    });

    const event = makeClientEvent({ params: { id: "obj1" } });
    const result = await handler(event);

    expect(result).toEqual(data);
    expect(mocks.fetchWithPermissions).toHaveBeenCalledWith("obj1", "user-1");
    expect(getResHeader(event, "Content-Type")).toBe("image/png");
  });
});
