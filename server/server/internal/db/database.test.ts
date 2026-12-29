import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  prismaClient: vi.fn(),
  prismaPg: vi.fn(),
}));

vi.mock("~/prisma/client/client", () => ({
  PrismaClient: mocks.prismaClient,
}));

vi.mock("@prisma/adapter-pg", () => ({
  PrismaPg: mocks.prismaPg,
}));

const globalWithPrisma = globalThis as typeof globalThis & {
  prismaGlobal?: unknown;
};
const originalGlobal = globalWithPrisma.prismaGlobal;
const originalNodeEnv = process.env.NODE_ENV;
const originalDatabaseUrl = process.env.DATABASE_URL;

describe("database singleton", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    Reflect.deleteProperty(globalWithPrisma, "prismaGlobal");
    process.env.DATABASE_URL = "postgresql://test";
    process.env.NODE_ENV = "test";
    mocks.prismaPg.mockImplementation(function (
      this: unknown,
      options: unknown,
    ) {
      return { options };
    });
    mocks.prismaClient.mockImplementation(function (
      this: unknown,
      options: unknown,
    ) {
      return { options };
    });
  });

  afterEach(() => {
    if (originalGlobal === undefined) {
      Reflect.deleteProperty(globalWithPrisma, "prismaGlobal");
    } else {
      globalWithPrisma.prismaGlobal = originalGlobal;
    }
    if (originalNodeEnv === undefined)
      Reflect.deleteProperty(process.env, "NODE_ENV");
    else process.env.NODE_ENV = originalNodeEnv;
    if (originalDatabaseUrl === undefined)
      Reflect.deleteProperty(process.env, "DATABASE_URL");
    else process.env.DATABASE_URL = originalDatabaseUrl;
  });

  it("creates the Postgres adapter and Prisma client from the environment", async () => {
    const { default: prisma } = await import("./database");

    expect(mocks.prismaPg).toHaveBeenCalledWith({
      connectionString: "postgresql://test",
    });
    expect(mocks.prismaClient).toHaveBeenCalledWith({
      adapter: { options: { connectionString: "postgresql://test" } },
    });
    expect(prisma).toEqual({
      options: {
        adapter: { options: { connectionString: "postgresql://test" } },
      },
    });
  });

  it("caches the client globally outside production", async () => {
    const first = await import("./database");
    const second = await import("./database");

    expect(globalWithPrisma.prismaGlobal).toBe(first.default);
    expect(second.default).toBe(first.default);
    expect(mocks.prismaClient).toHaveBeenCalledTimes(1);
  });

  it("reuses an existing global client", async () => {
    const existing = { existing: true };
    globalWithPrisma.prismaGlobal = existing;

    const { default: prisma } = await import("./database");

    expect(prisma).toBe(existing);
    expect(mocks.prismaClient).not.toHaveBeenCalled();
  });

  it("does not assign the global client in production", async () => {
    process.env.NODE_ENV = "production";

    const { default: prisma } = await import("./database");

    expect(prisma).toBeDefined();
    expect(globalWithPrisma.prismaGlobal).toBeUndefined();
  });
});
